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
import os
from pathlib import Path
from typing import cast

import httpx
import pytest

from powercontext.builtin.artifacts.profile.service import ProfileGenerationInput
from powercontext.builtin.artifacts.skill import SkillContent
from powercontext.builtin.dream.generation import DreamGenerationInput
from powercontext.builtin.dream.models import DreamPlan
from powercontext.builtin.inference.models import GenerationResult, InferenceUsage
from powercontext.builtin.persistence.sqlite import SQLiteConfig
from powercontext.builtin.runtime import BuiltinConfig
from powercontext.client import PowerContextClient
from powercontext.http import (
    ApproveCandidateRequest,
    CaptureContentSourceRequest,
    CreateArtifactRequest,
    CreateScopeRequest,
    FlushProfileRequest,
    ListArtifactsRequest,
    PutProfilePolicyRequest,
    RecordSkillUsageRequest,
    ReplaceArtifactRequest,
)
from powercontext.server.app import ServerApplication, create_app
from powercontext.team_memory.automation import run_cycle
from powercontext.team_memory.config import (
    AutomationConfigurationError,
    set_dream_enabled,
    set_publication_enabled,
)
from tests.e2e.dream_support import open_dream_runtime, process_pending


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


def test_automation_replays_delivery_and_derives_from_persisted_target_references(tmp_path: Path) -> None:
    async def scenario() -> None:
        config_path = tmp_path / "team-memory.json"
        state_path = tmp_path / "progress.sqlite"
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
                config_path.write_text(
                    json.dumps({
                        "publications": [{**route, "derive_from_experience_ids": [item.artifact_id]}, reverse],
                        "dreams": [{"scope_id": target.scope_id}],
                    }),
                    encoding="utf-8",
                )
                before = await run_cycle(client, config_path, state_path)
                assert before.publications == before.dreams == 0

                set_publication_enabled(config_path, **route, expected_enabled=False, enabled=True)
                set_publication_enabled(config_path, **reverse, expected_enabled=False, enabled=True)
                await _replace(client, source.scope_id, item.artifact_id, 2)
                await _replace(client, source.scope_id, item.artifact_id, 3)

                first = await run_cycle(client, config_path, state_path)
                assert first.publications == 0
                assert first.failures == ["publication: request failed"]
                assert (
                    len((await client.list_artifacts(target.scope_id, "experience", ListArtifactsRequest())).items) == 1
                )

                retry = await run_cycle(client, config_path, state_path)
                assert retry.publications == 2
                assert retry.dreams == 0
                assert retry.failures == []
                copies = await client.list_artifacts(target.scope_id, "experience", ListArtifactsRequest())
                assert len(copies.items) == 2
                originals = await client.list_artifacts(source.scope_id, "experience", ListArtifactsRequest())
                assert [item.artifact_id] == [original.artifact_id for original in originals.items]
                bodies = [
                    await client.get_artifact_revision(target.scope_id, "experience", copy.artifact_id, copy.revision)
                    for copy in copies.items
                ]
                assert {body.content["lesson"] for body in bodies} == {"Lesson 2.", "Lesson 3."}

                set_publication_enabled(config_path, **route, expected_enabled=True, enabled=False)
                await _replace(client, source.scope_id, item.artifact_id, 4)
                set_dream_enabled(
                    config_path,
                    scope_id=target.scope_id,
                    operation="derive_skill",
                    expected_enabled=False,
                    enabled=True,
                )
                derived = await run_cycle(client, config_path, state_path)
                assert derived.publications == 0
                assert derived.dreams == 2
                assert derived.failures == []
                runs = await client.list_dream_runs(target.scope_id)
                assert len(runs.runs) == 2
                assert all(run.operation == "derive_skill" and run.status == "queued" for run in runs.runs)

                again = await run_cycle(client, config_path, state_path)
                assert again.publications == again.dreams == 0
                assert again.failures == []
                assert len((await client.list_dream_runs(target.scope_id)).runs) == 2
                assert (
                    len((await client.list_artifacts(target.scope_id, "experience", ListArtifactsRequest())).items) == 2
                )

    asyncio.run(scenario())


def test_automation_keeps_publishing_after_an_individual_artifact_is_denied(tmp_path: Path) -> None:
    async def scenario() -> None:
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
                config = tmp_path / "team-memory.json"
                state = tmp_path / "progress.sqlite"
                config.write_text(
                    json.dumps({
                        "publications": [
                            {
                                "source_scope_id": source.scope_id,
                                "target_scope_id": target.scope_id,
                                "enabled": True,
                                "enabled_at": "2020-01-01T00:00:00Z",
                            }
                        ],
                    })
                )
                items = [
                    await client.create_artifact(
                        source.scope_id,
                        CreateArtifactRequest.model_validate({"family": "experience", "content": _experience(lesson)}),
                    )
                    for lesson in ("First lesson.", "Second lesson.")
                ]
                transport.artifact_id = min(item.artifact_id for item in items)
                report = await run_cycle(client, config, state)
                assert report.publications == 1
                assert report.failures == ["publication: HTTP 403"]
                assert (await run_cycle(client, config, state)).publications == 0

    asyncio.run(scenario())


def test_dashboard_automation_switch_only_changes_a_preconfigured_route(tmp_path: Path) -> None:
    config_path = tmp_path / "team-memory.json"
    route = {"source_scope_id": "source", "target_scope_id": "team"}
    config_path.write_text(json.dumps({"publications": [route]}), encoding="utf-8")
    if os.name == "posix":
        config_path.chmod(0o640)
    original_permissions = config_path.stat()
    with pytest.raises(AutomationConfigurationError, match="rule_not_found"):
        set_publication_enabled(
            config_path, source_scope_id="source", target_scope_id="unconfigured", expected_enabled=False, enabled=True
        )
    published = set_publication_enabled(config_path, **route, expected_enabled=False, enabled=True)
    timestamp = published.publications[0].enabled_at
    assert timestamp is not None
    updated_permissions = config_path.stat()
    assert (updated_permissions.st_mode, updated_permissions.st_uid, updated_permissions.st_gid) == (
        original_permissions.st_mode,
        original_permissions.st_uid,
        original_permissions.st_gid,
    )
    with pytest.raises(AutomationConfigurationError, match="conflict"):
        set_publication_enabled(config_path, **route, expected_enabled=False, enabled=True)
    unchanged = set_publication_enabled(config_path, **route, expected_enabled=True, enabled=True)
    assert unchanged.publications[0].enabled_at == timestamp


def test_automation_admits_exact_revision_inputs_from_existing_receipts(tmp_path: Path) -> None:
    async def scenario() -> None:
        config_path = tmp_path / "team-memory.json"
        state_path = tmp_path / "progress.sqlite"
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
                config_path.write_text(
                    json.dumps({
                        "dreams": [
                            {
                                "scope_id": scope_id,
                                "refine_experience": True,
                                "refinements": [
                                    {
                                        "target": {
                                            "family": "experience",
                                            "artifact_id": experience.artifact_id,
                                            "revision": 2,
                                        },
                                        "sources": [evidence.source.model_dump(mode="json", exclude_none=True)],
                                    },
                                    {
                                        "target": {
                                            "family": "experience",
                                            "artifact_id": experience.artifact_id,
                                            "revision": 1,
                                        },
                                        "sources": [evidence.source.model_dump(mode="json", exclude_none=True)],
                                    },
                                ],
                                "revise_skill": True,
                                "skill_revisions": [
                                    {
                                        "target": target_skill,
                                        "sources": [usage.source.model_dump(mode="json", exclude_none=True)],
                                    }
                                ],
                            }
                        ]
                    }),
                    encoding="utf-8",
                )

                report = await run_cycle(client, config_path, state_path)
                assert report.failures == ["refine_experience: HTTP 409"]
                runs = (await client.list_dream_runs(scope_id)).runs
                assert {run.operation: run.target.artifact_id for run in runs if run.target is not None} == {
                    "refine_experience": experience.artifact_id,
                    "revise_skill": skill.artifact_id,
                }
                skill_run = next(run for run in runs if run.operation == "revise_skill")
                await process_pending(runtime)
                await process_pending(runtime)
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
                replay = await run_cycle(client, config_path, state_path)
                assert replay.dreams == 0
                assert len((await client.list_dream_runs(scope_id)).runs) == 2

    asyncio.run(scenario())
