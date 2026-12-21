# Copyright (c) 2026 OceanBase.
#
# Licensed under the Apache License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License.
# You may obtain a copy of the License at
#
# http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS,
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
# See the License for the specific language governing permissions and
# limitations under the License.

"""Deliver Experience and submit reviewed Dream requests through the public Client."""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from datetime import datetime
from typing import TypeVar

from powercontext.artifacts import ArtifactRef
from powercontext.client import PowerContextClient
from powercontext.client.errors import ClientError, ServerResponseError
from powercontext.http import (
    ArtifactAddress,
    ArtifactCollectionItem,
    ArtifactReference,
    CreateDreamRunRequest,
    DreamOperation,
    ListArtifactRevisionsRequest,
    ListArtifactsRequest,
    PublishArtifactRequest,
)

from .config import ExperienceDelivery, operation_key
from .store import TeamMemoryStore

_PAGE_SIZE = 100
_MAX_ACTIONS = 32
_Result = TypeVar("_Result")
ScopeRead = Callable[[str, str], Awaitable[bool]]
ArtifactShare = Callable[[str, str, ArtifactRef], Awaitable[bool]]


@dataclass
class CycleReport:
    publications: int = 0
    dreams: int = 0
    failures: list[str] = field(default_factory=list)


def _ref(item: ArtifactCollectionItem) -> ArtifactReference:
    return ArtifactReference(family=item.family, artifact_id=item.artifact_id, revision=item.revision)


class _Automation:
    def __init__(
        self,
        client: PowerContextClient,
        store: TeamMemoryStore,
        user_can_read: ScopeRead,
        user_can_share: ArtifactShare,
    ) -> None:
        self.client = client
        self.store = store
        self.user_can_read = user_can_read
        self.user_can_share = user_can_share
        self.report = CycleReport()

    async def run(self) -> CycleReport:
        for rule in await self.store.deliveries():
            if rule.enabled:
                await self._attempt("publication", self._deliver(rule))
        for scope_id in await self.store.dream_scopes():
            await self._attempt("derive_skill", self._derive(scope_id))
        return self.report

    async def _attempt(self, operation: str, task: Awaitable[_Result]) -> _Result | None:
        try:
            return await task
        except ServerResponseError as error:
            self.report.failures.append(f"{operation}: HTTP {error.status_code}")
        except ClientError:
            self.report.failures.append(f"{operation}: request failed")
        return None

    async def _deliver(self, rule: ExperienceDelivery) -> None:
        cursor = None
        initial_publications = self.report.publications
        while True:
            if not await self._can_deliver(rule):
                return
            page = await self.client.list_artifacts(
                rule.source_scope_id, "experience", ListArtifactsRequest(limit=_PAGE_SIZE, cursor=cursor)
            )
            for head in page.items:
                remaining = _MAX_ACTIONS - (self.report.publications - initial_publications)
                if remaining <= 0:
                    return
                result = await self._attempt("publication", self._deliver_revisions(rule, head, remaining))
                if result is False:
                    return
            cursor = page.next_cursor
            if cursor is None:
                return

    async def _deliver_revisions(self, rule: ExperienceDelivery, head: ArtifactCollectionItem, remaining: int) -> bool:
        previous = await self.store.checkpoint(rule.stream, head.artifact_id)
        if head.revision <= previous:
            return True
        enabled_at = rule.enabled_at
        if enabled_at is None:
            return True
        if head.created_at is not None and head.created_at <= enabled_at:
            await self.store.advance(rule.stream, head.artifact_id, head.revision)
            return True

        revisions = await self._new_revisions(rule.source_scope_id, head, previous, enabled_at)
        for revision in revisions[:remaining]:
            if not await self._can_deliver(rule):
                return False
            user = rule.principal.removeprefix("user:")
            ref = ArtifactRef.model_validate(revision.model_dump())
            if not await self.user_can_share(user, rule.source_scope_id, ref):
                await self.store.mark_source_blocked(rule)
                return False
            source = ArtifactAddress(scope_id=rule.source_scope_id, artifact=revision)
            result = await self.client.publish_artifact(
                PublishArtifactRequest(
                    source=source,
                    target_scope_id=rule.target_scope_id,
                    idempotency_key=operation_key(
                        "publication", rule.publication_stream, revision.artifact_id, revision.revision
                    ),
                )
            )
            # A new publication is eligible while the destination has opted in.
            enabled = await self.store.dream_enabled(result.target.scope_id)
            derive = result.target if enabled else None
            await self.store.advance(rule.stream, head.artifact_id, revision.revision, derive=derive, delivered=rule)
            self.report.publications += 1
        if len(revisions) <= remaining:
            # Old revisions with no recorded commit date cannot be shown to fall inside this opt-in period.
            await self.store.advance(rule.stream, head.artifact_id, head.revision)

        return True

    async def _can_deliver(self, rule: ExperienceDelivery) -> bool:
        return await self.store.delivery_active(rule) and await self.user_can_read(
            rule.principal.removeprefix("user:"), rule.target_scope_id
        )

    async def _new_revisions(
        self, scope_id: str, head: ArtifactCollectionItem, previous: int, enabled_at: datetime
    ) -> list[ArtifactReference]:
        cursor = None
        newest_first = []
        while True:
            page = await self.client.list_artifact_revisions(
                scope_id,
                "experience",
                head.artifact_id,
                ListArtifactRevisionsRequest(limit=_PAGE_SIZE, cursor=cursor),
            )
            for item in page.items:
                if item.revision > head.revision:
                    continue
                if item.revision <= previous or (item.created_at is not None and item.created_at <= enabled_at):
                    return list(reversed(newest_first))
                # Copies created by publication have no local lineage. A subsequent edit
                # adds local lineage and becomes a new version eligible for delivery.
                if item.created_at is not None and (item.sources or item.artifacts):
                    newest_first.append(_ref(item))
            cursor = page.next_cursor
            if cursor is None:
                return list(reversed(newest_first))

    async def _derive(self, scope_id: str) -> None:
        for artifact in await self.store.pending(scope_id, _MAX_ACTIONS):
            if not await self.store.dream_enabled(scope_id):
                return
            await self._attempt("derive_skill", self._submit_derivation(scope_id, artifact))

    async def _submit_derivation(self, scope_id: str, artifact: ArtifactReference) -> None:
        # Preserve request keys and progress from earlier workers.
        key = operation_key("derive_skill", scope_id, [artifact.model_dump(mode="json")], [])
        if not await self.store.checkpoint("dream", key):
            await self.client.create_dream_run(
                scope_id,
                CreateDreamRunRequest(
                    operation=DreamOperation.DERIVE_SKILL,
                    artifacts=[artifact],
                    idempotency_key=key,
                ),
            )
            self.report.dreams += 1
        await self.store.complete_derivation(scope_id, artifact, key)


async def run_cycle(
    client: PowerContextClient, store: TeamMemoryStore, user_can_read: ScopeRead, user_can_share: ArtifactShare
) -> CycleReport:
    """Reconcile one bounded pass, retaining progress across worker restarts."""
    return await _Automation(client, store, user_can_read, user_can_share).run()
