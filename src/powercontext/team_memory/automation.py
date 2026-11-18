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

import json
import sqlite3
from collections.abc import Awaitable
from contextlib import closing
from dataclasses import dataclass, field
from datetime import datetime
from hashlib import sha256
from pathlib import Path
from typing import Any, TypeVar

from filelock import FileLock

from powercontext.client import PowerContextClient
from powercontext.client.errors import ClientError, ServerResponseError
from powercontext.http import (
    ArtifactAddress,
    ArtifactCollectionItem,
    ArtifactReference,
    CreateDreamRunRequest,
    DreamOperation,
    DreamSourceReference,
    ListArtifactRevisionsRequest,
    ListArtifactsRequest,
    PublishArtifactRequest,
)
from powercontext.team_memory.config import DreamAutomation, ExperiencePublication, load_config

_PAGE_SIZE = 100
_MAX_ACTIONS = 32
_Result = TypeVar("_Result")


@dataclass
class CycleReport:
    publications: int = 0
    dreams: int = 0
    failures: list[str] = field(default_factory=list)


class _Progress:
    """Persist only identifiers and progress; content and credentials stay with Core."""

    def __init__(self, connection: sqlite3.Connection) -> None:
        self.connection = connection
        connection.executescript("""
            CREATE TABLE IF NOT EXISTS checkpoints (
                stream TEXT NOT NULL,
                subject TEXT NOT NULL,
                position INTEGER NOT NULL,
                PRIMARY KEY (stream, subject)
            );
            CREATE TABLE IF NOT EXISTS pending_derivations (
                scope_id TEXT NOT NULL,
                artifact_id TEXT NOT NULL,
                revision INTEGER NOT NULL,
                PRIMARY KEY (scope_id, artifact_id, revision)
            );
        """)

    def checkpoint(self, stream: str, subject: str) -> int:
        row = self.connection.execute(
            "SELECT position FROM checkpoints WHERE stream = ? AND subject = ?",
            (stream, subject),
        ).fetchone()
        return 0 if row is None else int(row[0])

    def advance(self, stream: str, subject: str, position: int, *, derive: ArtifactAddress | None = None) -> None:
        with self.connection:
            self.connection.execute(
                """
                INSERT INTO checkpoints(stream, subject, position) VALUES (?, ?, ?)
                ON CONFLICT(stream, subject) DO UPDATE SET position = MAX(position, excluded.position)
                """,
                (stream, subject, position),
            )
            if derive is not None:
                self.connection.execute(
                    """
                    INSERT OR IGNORE INTO pending_derivations(scope_id, artifact_id, revision) VALUES (?, ?, ?)
                    """,
                    (derive.scope_id, derive.artifact.artifact_id, derive.artifact.revision),
                )

    def pending(self, scope_id: str) -> tuple[ArtifactReference, ...]:
        rows = self.connection.execute(
            """
            SELECT artifact_id, revision FROM pending_derivations
            WHERE scope_id = ? ORDER BY rowid LIMIT ?
            """,
            (scope_id, _MAX_ACTIONS),
        )
        return tuple(
            ArtifactReference(family="experience", artifact_id=artifact_id, revision=revision)
            for artifact_id, revision in rows
        )

    def complete_derivation(self, scope_id: str, artifact: ArtifactReference) -> None:
        with self.connection:
            self.connection.execute(
                "DELETE FROM pending_derivations WHERE scope_id = ? AND artifact_id = ? AND revision = ?",
                (scope_id, artifact.artifact_id, artifact.revision),
            )


def _key(kind: str, *values: Any) -> str:
    payload = json.dumps(values, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return f"team-memory:{kind}:{sha256(payload).hexdigest()}"


def _ref(item: ArtifactCollectionItem) -> ArtifactReference:
    return ArtifactReference(family=item.family, artifact_id=item.artifact_id, revision=item.revision)


class _Automation:
    def __init__(self, client: PowerContextClient, config_path: Path, progress: _Progress) -> None:
        self.client = client
        self.config_path = config_path
        self.progress = progress
        self.report = CycleReport()

    async def run(self) -> CycleReport:
        settings = load_config(self.config_path)
        for rule in settings.publications:
            if rule.enabled:
                await self._attempt("publication", self._deliver(rule))
        for rule in settings.dreams:
            if rule.derive_skill:
                await self._attempt("derive_skill", self._derive(rule))
            if rule.refine_experience:
                await self._attempt("refine_experience", self._revise(rule, DreamOperation.REFINE_EXPERIENCE))
            if rule.revise_skill:
                await self._attempt("revise_skill", self._revise(rule, DreamOperation.REVISE_SKILL))
        return self.report

    async def _attempt(self, operation: str, task: Awaitable[_Result]) -> _Result | None:
        try:
            return await task
        except ServerResponseError as error:
            self.report.failures.append(f"{operation}: HTTP {error.status_code}")
        except ClientError:
            self.report.failures.append(f"{operation}: request failed")
        return None

    async def _deliver(self, rule: ExperiencePublication) -> None:
        stream = _key("publication", rule.source_scope_id, rule.target_scope_id)
        cursor = None
        initial_publications = self.report.publications
        while True:
            if rule not in load_config(self.config_path).publications:
                return
            page = await self.client.list_artifacts(
                rule.source_scope_id, "experience", ListArtifactsRequest(limit=_PAGE_SIZE, cursor=cursor)
            )
            for head in page.items:
                remaining = _MAX_ACTIONS - (self.report.publications - initial_publications)
                if remaining <= 0:
                    return
                await self._attempt("publication", self._deliver_revisions(rule, stream, head, remaining))
            cursor = page.next_cursor
            if cursor is None:
                return

    async def _deliver_revisions(
        self, rule: ExperiencePublication, stream: str, head: ArtifactCollectionItem, remaining: int
    ) -> None:
        previous = self.progress.checkpoint(stream, head.artifact_id)
        if head.revision <= previous:
            return
        enabled_at = rule.enabled_at
        if enabled_at is None:
            return
        if head.created_at is not None and head.created_at <= enabled_at:
            self.progress.advance(stream, head.artifact_id, head.revision)
            return

        revisions = await self._new_revisions(rule.source_scope_id, head, previous, enabled_at)
        for revision in revisions[:remaining]:
            if rule not in load_config(self.config_path).publications:
                return
            source = ArtifactAddress(scope_id=rule.source_scope_id, artifact=revision)
            result = await self.client.publish_artifact(
                PublishArtifactRequest(
                    source=source,
                    target_scope_id=rule.target_scope_id,
                    idempotency_key=_key("publication", stream, revision.artifact_id, revision.revision),
                )
            )
            derive = result.target if revision.artifact_id in rule.derive_from_experience_ids else None
            self.progress.advance(stream, head.artifact_id, revision.revision, derive=derive)
            self.report.publications += 1
        if len(revisions) <= remaining:
            # Old revisions with no recorded commit date cannot be shown to fall inside this opt-in period.
            self.progress.advance(stream, head.artifact_id, head.revision)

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

    async def _derive(self, rule: DreamAutomation) -> None:
        operation = DreamOperation.DERIVE_SKILL
        for artifact in self.progress.pending(rule.scope_id):
            submitted = await self._attempt(operation.value, self._submit(rule, operation, artifacts=[artifact]))
            if submitted is False:
                return
            if submitted:
                self.progress.complete_derivation(rule.scope_id, artifact)

        if not rule.derive_experience_ids:
            return
        artifacts = []
        for artifact_id in sorted(rule.derive_experience_ids):
            head = await self.client.get_artifact(rule.scope_id, "experience", artifact_id)
            if head is None:
                return
            artifacts.append(ArtifactReference(family="experience", artifact_id=artifact_id, revision=head.revision))
        await self._submit(rule, operation, artifacts=artifacts)

    async def _revise(self, rule: DreamAutomation, operation: DreamOperation) -> None:
        selections = rule.refinements if operation is DreamOperation.REFINE_EXPERIENCE else rule.skill_revisions
        for selection in selections:
            submitted = await self._attempt(
                operation.value,
                self._submit(
                    rule,
                    operation,
                    artifacts=[selection.target],
                    sources=selection.dream_sources(),
                    target=selection.target,
                ),
            )
            if submitted is False:
                return

    async def _submit(
        self,
        rule: DreamAutomation,
        operation: DreamOperation,
        *,
        artifacts: list[ArtifactReference],
        sources: list[DreamSourceReference] | None = None,
        target: ArtifactReference | None = None,
    ) -> bool:
        if rule not in load_config(self.config_path).dreams:
            return False
        by_reference = {source.model_dump_json(): source for source in sources or ()}
        source_refs = [by_reference[key] for key in sorted(by_reference)]
        key = _key(
            operation.value,
            rule.scope_id,
            [item.model_dump(mode="json") for item in artifacts],
            [item.model_dump(mode="json") for item in source_refs],
        )
        if not self.progress.checkpoint("dream", key):
            await self.client.create_dream_run(
                rule.scope_id,
                CreateDreamRunRequest(
                    operation=operation,
                    artifacts=artifacts,
                    sources=source_refs,
                    target=target,
                    idempotency_key=key,
                ),
            )
            self.progress.advance("dream", key, 1)
            self.report.dreams += 1
        return True


async def run_cycle(client: PowerContextClient, config_path: Path, state_path: Path) -> CycleReport:
    """Reconcile one bounded pass, retaining progress across worker restarts."""
    _prepare_progress_path(config_path, state_path)
    # Core also deduplicates requests when its response is lost before progress is recorded.
    with (
        FileLock(state_path.with_name(f"{state_path.name}.lock"), timeout=0),
        closing(sqlite3.connect(state_path)) as database,
    ):
        return await _Automation(client, config_path, _Progress(database)).run()


def _prepare_progress_path(config_path: Path, state_path: Path) -> None:
    if config_path.resolve() == state_path.resolve():
        raise ValueError("automation config and progress paths must differ")  # noqa: TRY003
    state_path.parent.mkdir(parents=True, exist_ok=True)
