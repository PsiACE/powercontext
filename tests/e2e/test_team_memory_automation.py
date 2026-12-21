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

import asyncio
import json
from contextlib import asynccontextmanager
from importlib import import_module
from pathlib import Path
from typing import cast

import httpx
import pytest

from powercontext.artifacts import ArtifactRef
from powercontext.builtin.artifacts.profile.service import ProfileGenerationInput
from powercontext.builtin.artifacts.skill import SkillContent
from powercontext.builtin.dream.generation import DreamGenerationInput
from powercontext.builtin.dream.models import DreamPlan
from powercontext.builtin.inference.models import GenerationResult, InferenceUsage
from powercontext.builtin.persistence.sqlite import SQLiteConfig
from powercontext.builtin.plugins.storage import SQLitePluginStorage
from powercontext.builtin.runtime import BuiltinConfig
from powercontext.client import PowerContextClient
from powercontext.client.errors import ServerResponseError
from powercontext.http import (
    ApproveCandidateRequest,
    CaptureContentSourceRequest,
    CreateArtifactRequest,
    CreateDreamRunRequest,
    CreateScopeRequest,
    FlushProfileRequest,
    ListArtifactsRequest,
    PutProfilePolicyRequest,
    RecordSkillUsageRequest,
    ReplaceArtifactRequest,
)
from powercontext.server.app import ServerApplication, create_app
from tests.e2e.dream_support import open_dream_runtime, process_pending


@pytest.fixture
def team_memory(monkeypatch):
    monkeypatch.syspath_prepend(str(Path(__file__).resolve().parents[2] / "plugins" / "team-memory"))
    return (
        import_module("pc_team_memory.automation"),
        import_module("pc_team_memory.config"),
        import_module("pc_team_memory.store"),
    )


@asynccontextmanager
async def open_store(module, directory: Path):
    storage = SQLitePluginStorage(directory / "team-memory.sqlite3")
    try:
        store = module.TeamMemoryStore(storage.engine())
        await store.initialize()
        yield store
    finally:
        await storage.aclose()


class _LostPublicationResponse(httpx.AsyncBaseTransport):
    def __init__(self, delegate: httpx.AsyncBaseTransport) -> None:
        self.delegate = delegate
        self.lost = False

    async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
        result = await self.delegate.handle_async_request(request)
        if not self.lost and request.url.path == "/v1/artifact-publications" and result.is_success:
            self.lost = True
            await result.aclose()
            raise httpx.ReadError("The connection closed after publication.")  # noqa: TRY003
        return result


class _DeniedPublication(httpx.AsyncBaseTransport):
    def __init__(self, delegate: httpx.AsyncBaseTransport) -> None:
        self.delegate = delegate
        self.artifact_id: str | None = None

    async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
        if request.url.path == "/v1/artifact-publications":
            source = json.loads(request.content)["source"]
            if source["artifact"]["artifact_id"] == self.artifact_id:
                return httpx.Response(403, json={"error": {"code": "access_denied", "message": "Forbidden."}})
        return await self.delegate.handle_async_request(request)


class _UnexpectedGeneration:
    config_id = "automation-admission"

    async def generate(self, _request, /):
        raise AssertionError("The automation submits work to the real Dream queue.")  # noqa: TRY003


class _ReviseFromUsage:
    config_id = "automation-usage"

    async def generate(self, request: DreamGenerationInput, /) -> GenerationResult[DreamPlan]:
        if request.operation == "refine_experience":
            return GenerationResult(
                output=DreamPlan(outcome="no_change", reason="The Experience is already current."),
                usage=InferenceUsage(requests=1),
            )
        assert request.operation == "revise_skill"
        (observation,) = (item for item in request.evidence.evidence if item.kind == "source")
        assert json.loads(observation.text) == {
            "selected": True,
            "invoked": "true",
            "validation": "failed",
            "outcome": "failure",
        }
        return GenerationResult(
            output=DreamPlan(
                outcome="proposed",
                reason="The original check did not prevent duplicate work.",
                intent="correct",
                proposal=SkillContent(
                    name="retry-with-key",
                    description="Retry an operation safely.",
                    instructions="Check the receipt before retrying.",
                    validation=("Check the operation produced only one write.",),
                ),
                evidence_ids=(observation.evidence_id,),
            ),
            usage=InferenceUsage(requests=1),
        )


class _ProfileFromOrdinarySources:
    async def generate(self, request: ProfileGenerationInput, /) -> str:
        (ordinary_evidence,) = request.sources
        assert "A new Task Outcome shows duplicate writes" in ordinary_evidence
        return "The team records follow-up outcomes."


def _experience(lesson: str) -> dict[str, str]:
    return {
        "situation": "A task timed out.",
        "action": "Retry a committed operation.",
        "outcome": "The operation was applied once.",
        "lesson": lesson,
    }


async def _replace(client: PowerContextClient, scope_id: str, artifact_id: str, revision: int) -> None:
    result = await client.replace_artifact(
        scope_id,
        "experience",
        artifact_id,
        ReplaceArtifactRequest.model_validate({"content": _experience(f"Lesson {revision}.")}),
        expected_etag=f'"revision:{revision - 1}"',
    )
    assert result.revision == revision


async def readable_scope(user_id: str, _scope_id: str) -> bool:
    return user_id in {"owner", "collaborator"}


async def shareable_artifact(user_id: str, scope_id: str, _artifact) -> bool:
    return await readable_scope(user_id, scope_id)


def test_automation_replays_delivery_and_derives_from_persisted_target_references(tmp_path: Path, team_memory) -> None:
    automation, _, store_module = team_memory

    async def scenario(store) -> None:
        database = SQLiteConfig(url=f"sqlite+aiosqlite:///{tmp_path / 'core.sqlite'}")
        async with open_dream_runtime(
            BuiltinConfig(database=database), dream_generator=_UnexpectedGeneration()
        ) as runtime:
            app = create_app(application=cast(ServerApplication, runtime))
            transport = _LostPublicationResponse(httpx.ASGITransport(app=app))
            base_url = "http://localhost"
            async with httpx.AsyncClient(transport=transport, base_url=base_url) as http:
                client = PowerContextClient(base_url, http_client=http)
                source = await client.create_scope(
                    CreateScopeRequest(title="Personal", summary="Source memories", idempotency_key="source")
                )
                target = await client.create_scope(
                    CreateScopeRequest(title="Team", summary="Team memories", idempotency_key="target")
                )
                item = await client.create_artifact(
                    source.scope_id,
                    CreateArtifactRequest.model_validate({
                        "family": "experience",
                        "content": _experience("Old lesson."),
                    }),
                )
                route = {"source_scope_id": source.scope_id, "target_scope_id": target.scope_id}
                reverse = {"source_scope_id": target.scope_id, "target_scope_id": source.scope_id}
                await store.register_existing_space(target.scope_id, "team")
                delivery = await store.add_delivery(principal="user:owner", **route)
                await store.add_delivery(principal="user:owner", **reverse)
                before = await automation.run_cycle(client, store, readable_scope, shareable_artifact)
                assert before.publications == before.dreams == 0

                await _replace(client, source.scope_id, item.artifact_id, 2)

                first = await automation.run_cycle(client, store, readable_scope, shareable_artifact)
                assert first.publications == 0
                assert first.failures == ["publication: request failed"]
                assert (
                    len((await client.list_artifacts(target.scope_id, "experience", ListArtifactsRequest())).items) == 1
                )

                retry = await automation.run_cycle(client, store, readable_scope, shareable_artifact)
                assert (retry.publications, retry.dreams, retry.failures) == (1, 0, [])
                await store.set_dream_enabled(
                    scope_id=target.scope_id,
                    expected_enabled=False,
                    enabled=True,
                )
                assert (await automation.run_cycle(client, store, readable_scope, shareable_artifact)).dreams == 0
                await _replace(client, source.scope_id, item.artifact_id, 3)
                await _replace(client, source.scope_id, item.artifact_id, 4)
                derived = await automation.run_cycle(client, store, readable_scope, shareable_artifact)
                assert (derived.publications, derived.dreams, derived.failures) == (2, 2, [])

                copies = await client.list_artifacts(target.scope_id, "experience", ListArtifactsRequest())
                assert len(copies.items) == 3
                originals = await client.list_artifacts(source.scope_id, "experience", ListArtifactsRequest())
                assert [item.artifact_id] == [original.artifact_id for original in originals.items]
                bodies = [
                    await client.get_artifact_revision(target.scope_id, "experience", copy.artifact_id, copy.revision)
                    for copy in copies.items
                ]
                assert {body.content["lesson"] for body in bodies} == {"Lesson 2.", "Lesson 3.", "Lesson 4."}

                await store.set_delivery_enabled(
                    delivery.principal, delivery.route_id, expected_enabled=True, enabled=False
                )
                await _replace(client, source.scope_id, item.artifact_id, 5)
                again = await automation.run_cycle(client, store, readable_scope, shareable_artifact)
                assert (again.publications, again.dreams, again.failures) == (0, 0, [])
                runs = await client.list_dream_runs(target.scope_id)
                assert len(runs.runs) == 2
                assert all(run.operation == "derive_skill" and run.status == "queued" for run in runs.runs)
                dream = runtime.dream.for_scope(target.scope_id)
                matched_runs = set()
                for body in bodies:
                    ref = ArtifactRef(family="experience", artifact_id=body.artifact_id, revision=body.revision)
                    matched = await dream.latest_for_artifact("derive_skill", ref, target_only=False)
                    if body.content["lesson"] == "Lesson 2.":
                        assert matched is None
                    else:
                        assert matched is not None and matched.status == "queued"
                        matched_runs.add(matched.run_id)
                assert matched_runs == {run.run_id for run in runs.runs}
                assert (
                    len((await client.list_artifacts(target.scope_id, "experience", ListArtifactsRequest())).items) == 3
                )
                await store.set_delivery_enabled(
                    delivery.principal, delivery.route_id, expected_enabled=False, enabled=True
                )
                collaborator = await store.add_delivery(principal="user:collaborator", **route)
                await _replace(client, source.scope_id, item.artifact_id, 6)
                await automation.run_cycle(client, store, readable_scope, shareable_artifact)
                assert await store.checkpoint(delivery.stream, item.artifact_id) == 6
                assert await store.checkpoint(collaborator.stream, item.artifact_id) == 6
                assert (
                    len((await client.list_artifacts(target.scope_id, "experience", ListArtifactsRequest())).items) == 4
                )
                assert len((await client.list_dream_runs(target.scope_id)).runs) == 3

    async def run():
        async with open_store(store_module, tmp_path) as store:
            await scenario(store)

    asyncio.run(run())


def test_automation_keeps_publishing_after_an_individual_artifact_is_denied(tmp_path: Path, team_memory) -> None:
    automation, _, store_module = team_memory

    async def scenario(store) -> None:
        database = SQLiteConfig(url=f"sqlite+aiosqlite:///{tmp_path / 'core.sqlite'}")
        async with open_dream_runtime(
            BuiltinConfig(database=database), dream_generator=_UnexpectedGeneration()
        ) as runtime:
            app = create_app(application=cast(ServerApplication, runtime))
            transport = _DeniedPublication(httpx.ASGITransport(app=app))
            async with httpx.AsyncClient(transport=transport, base_url="http://localhost") as http:
                client = PowerContextClient("http://localhost", http_client=http)
                source = await client.create_scope(
                    CreateScopeRequest(title="Source", summary="Source memory", idempotency_key="source")
                )
                target = await client.create_scope(
                    CreateScopeRequest(title="Team", summary="Team memory", idempotency_key="target")
                )
                route = {"source_scope_id": source.scope_id, "target_scope_id": target.scope_id}
                await store.register_existing_space(target.scope_id, "team")
                await store.add_delivery(principal="user:owner", **route)
                items = [
                    await client.create_artifact(
                        source.scope_id,
                        CreateArtifactRequest.model_validate({"family": "experience", "content": _experience(lesson)}),
                    )
                    for lesson in ("First lesson.", "Second lesson.")
                ]
                transport.artifact_id = min(item.artifact_id for item in items)
                report = await automation.run_cycle(client, store, readable_scope, shareable_artifact)
                assert report.publications == 1
                assert report.failures == ["publication: HTTP 403"]
                assert (await automation.run_cycle(client, store, readable_scope, shareable_artifact)).publications == 0

    async def run():
        async with open_store(store_module, tmp_path) as store:
            await scenario(store)

    asyncio.run(run())


def test_publication_toggle_preserves_the_opt_in_period_on_retry(tmp_path: Path, team_memory) -> None:
    _, config_module, store_module = team_memory

    async def scenario():
        async with open_store(store_module, tmp_path) as store:
            route = {"principal": "user:owner", "source_scope_id": "source", "target_scope_id": "team"}
            delivery = await store.add_delivery(**route)
            retry = await store.add_delivery(**route)
            assert retry.enabled_at == delivery.enabled_at
            with pytest.raises(config_module.AutomationConfigurationError, match="conflict"):
                await store.set_delivery_enabled(
                    delivery.principal, delivery.route_id, expected_enabled=False, enabled=True
                )
            await store.set_delivery_enabled(delivery.principal, delivery.route_id, expected_enabled=True, enabled=True)
            assert (await store.deliveries())[0].enabled_at == delivery.enabled_at

    asyncio.run(scenario())


def test_manual_dream_reuses_existing_experience_and_skill_evidence(tmp_path: Path, team_memory) -> None:
    automation, _, store_module = team_memory

    async def scenario() -> None:
        database = SQLiteConfig(url=f"sqlite+aiosqlite:///{tmp_path / 'core.sqlite'}")
        async with open_dream_runtime(
            BuiltinConfig(database=database),
            dream_generator=_ReviseFromUsage(),
            profile_generator=_ProfileFromOrdinarySources(),
        ) as runtime:
            app = create_app(application=cast(ServerApplication, runtime))
            base_url = "http://localhost"
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url=base_url) as http:
                client = PowerContextClient(base_url, http_client=http)
                team = await client.create_scope(
                    CreateScopeRequest(title="Team", summary="Team memories", idempotency_key="team")
                )
                scope_id = team.scope_id
                experience = await client.create_artifact(
                    scope_id,
                    CreateArtifactRequest.model_validate({"family": "experience", "content": _experience("Initial.")}),
                )
                evidence = await client.capture_content_source(
                    CaptureContentSourceRequest(
                        scope_id=scope_id,
                        source_id="follow-up",
                        content="A new Task Outcome shows duplicate writes when retries lack an idempotency key.",
                    )
                )
                skill = await client.create_artifact(
                    scope_id,
                    CreateArtifactRequest.model_validate({
                        "family": "skill",
                        "content": {
                            "name": "retry-with-key",
                            "description": "Retry an operation safely.",
                            "instructions": "Retry using the original operation key.",
                            "validation": ["Check the operation produced only one write."],
                        },
                    }),
                )
                skill_revision = await client.get_artifact_revision(scope_id, "skill", skill.artifact_id, 1)
                target_skill = {"family": "skill", "artifact_id": skill.artifact_id, "revision": 1}
                usage = await client.record_skill_usage(
                    RecordSkillUsageRequest.model_validate({
                        "scope_id": scope_id,
                        "observation_id": "failed-usage",
                        "skill_ref": target_skill,
                        "package_digest": f"sha256:{skill_revision.content['package']['tree_digest']}",
                        "target_id": "team-agent",
                        "selected": True,
                        "invoked": "true",
                        "validation": "failed",
                        "outcome": "failure",
                    })
                )
                async with open_store(store_module, tmp_path) as store:
                    report = await automation.run_cycle(client, store, readable_scope, shareable_artifact)
                    assert (report.publications, report.dreams, report.failures) == (0, 0, [])
                    assert not (await client.list_dream_runs(scope_id)).runs

                    def revision_request(operation, target, receipt, key):
                        return CreateDreamRunRequest.model_validate({
                            "operation": operation,
                            "target": target,
                            "artifacts": [target],
                            "sources": [{"source_type": receipt.source.name, "source_id": receipt.source.source_id}],
                            "idempotency_key": key,
                        })

                    target_experience = {"family": "experience", "artifact_id": experience.artifact_id, "revision": 1}
                    stale = revision_request(
                        "refine_experience",
                        {**target_experience, "revision": 2},
                        evidence,
                        "stale-experience",
                    )
                    with pytest.raises(ServerResponseError) as error:
                        await client.create_dream_run(scope_id, stale)
                    assert error.value.status_code == 409
                    refine_run = await client.create_dream_run(
                        scope_id,
                        revision_request("refine_experience", target_experience, evidence, "refine-experience"),
                    )
                    skill_run = await client.create_dream_run(
                        scope_id,
                        revision_request("revise_skill", target_skill, usage, "revise-skill"),
                    )
                    await process_pending(runtime)
                    await process_pending(runtime)
                    exact_target = ArtifactRef.model_validate(target_experience)
                    progress = await runtime.dream.for_scope(scope_id).latest_for_artifact(
                        "refine_experience", exact_target, target_only=True
                    )
                    assert progress is not None and progress.run_id == refine_run.run_id
                    assert progress.status == "succeeded" and progress.outcome == "no_change"
                    assert progress.candidate is None
                    completed = await client.get_dream_run(scope_id, skill_run.run_id)
                    assert completed.status == "succeeded", completed.error
                    assert completed.candidate is not None
                    approved = await client.approve_candidate(
                        ApproveCandidateRequest(
                            scope_id=scope_id,
                            candidate_id=completed.candidate.candidate_id,
                            expected_version=completed.candidate.version,
                        )
                    )
                    assert approved.result_artifact is not None
                    assert approved.result_artifact.revision == 2
                    assert approved.result_artifact.artifact_id == skill.artifact_id
                    assert all(
                        source.source_type != "skill-usage" for source in (await client.list_sources(scope_id)).items
                    )
                    assert (
                        await http.get(f"/v1/scopes/{scope_id}/sources/skill-usage/{usage.source.source_id}")
                    ).status_code == 404
                    await client.put_profile_policy(
                        scope_id, PutProfilePolicyRequest(generation_enabled=True, expected_version=0)
                    )
                    profile = await client.flush_profile(FlushProfileRequest(scope_id=scope_id))
                    assert profile.processed_source_count == 1
                    assert profile.current_cursor == profile.high_watermark
                    again = await client.flush_profile(FlushProfileRequest(scope_id=scope_id))
                    assert again.status == "noop"
                    assert again.processed_source_count == 0
                    assert again.previous_cursor == again.current_cursor == profile.current_cursor
                    replay = await automation.run_cycle(client, store, readable_scope, shareable_artifact)
                    assert replay.dreams == 0
                    assert len((await client.list_dream_runs(scope_id)).runs) == 2

    asyncio.run(scenario())
