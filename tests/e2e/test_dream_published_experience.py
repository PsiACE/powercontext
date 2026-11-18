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
from hashlib import sha256
from pathlib import Path
from typing import cast

import httpx
import pytest
from starlette.middleware import Middleware

from powercontext.builtin.artifacts.skill import SkillContent
from powercontext.builtin.authz import AccessRole, PrincipalRef, ResourceRef
from powercontext.builtin.authz.composition import open_builtin_access_control
from powercontext.builtin.authz.service import AccessAuditContext, CreateBinding
from powercontext.builtin.dream.generation import DreamGenerationInput
from powercontext.builtin.dream.models import DreamPlan
from powercontext.builtin.inference.models import GenerationResult, InferenceUsage
from powercontext.builtin.persistence.sqlite import SQLiteConfig
from powercontext.builtin.runtime import BuiltinConfig
from powercontext.client import ForbiddenResponseError, PowerContextClient
from powercontext.http import (
    ApproveCandidateRequest,
    ArtifactAddress,
    CaptureContentSourceRequest,
    CreateDreamRunRequest,
    CreateScopeRequest,
    DreamOperation,
    ExperienceProposal,
    ProposeExperienceRequest,
    PublishArtifactRequest,
)
from powercontext.server.app import ServerApplication, create_app
from powercontext.server.authentication import MultiBearerAuthenticationProvider
from powercontext.server.middleware import AuthenticationMiddleware
from tests.e2e.dream_support import open_dream_runtime, process_pending


class _SkillFromExperience:
    config_id = "published-experience-derivation"

    async def generate(self, request: DreamGenerationInput, /) -> GenerationResult[DreamPlan]:
        assert request.operation == "derive_skill"
        assert not request.evidence.incomplete
        assert request.evidence.root_groups == ()
        (experience,) = request.evidence.evidence
        assert experience.kind == "experience"
        assert json.loads(experience.text)["lesson"] == "Use a stable operation key."
        return GenerationResult(
            output=DreamPlan(
                outcome="proposed",
                intent="derive",
                reason="The selected Experience shows how to retry safely.",
                proposal=SkillContent(
                    name="retry-a-task",
                    description="Retry a previously attempted task safely.",
                    instructions="Repeat a failed task with its original operation key.",
                    validation=("Check that the result was only committed once.",),
                ),
                evidence_ids=(experience.evidence_id,),
            ),
            usage=InferenceUsage(requests=1),
        )


def test_derive_skill_from_published_experience_without_source_scope_access(tmp_path: Path) -> None:
    async def scenario() -> None:
        admin = PrincipalRef(type="service", id="admin")
        author = PrincipalRef(type="user", id="team-author")
        credentials = tmp_path / "identities.json"
        credentials.write_text(
            json.dumps({
                "identities": [
                    {
                        "credential_id": principal.id,
                        "subject": {"type": principal.type, "id": principal.id},
                        "token_digest": sha256(principal.id.encode()).hexdigest(),
                    }
                    for principal in (admin, author)
                ]
            }),
            encoding="utf-8",
        )
        credentials.chmod(0o600)
        provider = MultiBearerAuthenticationProvider(credentials)
        audit = AccessAuditContext(transport="http", operation="published_experience_derivation")
        database = SQLiteConfig(url=f"sqlite+aiosqlite:///{tmp_path / 'dream.db'}")
        async with (
            open_builtin_access_control(database, bootstrap_administrators=(admin,)) as access,
            open_dream_runtime(BuiltinConfig(database=database), dream_generator=_SkillFromExperience()) as runtime,
        ):
            app = create_app(
                application=cast(ServerApplication, runtime),
                access_control=access,
                access_mode="enforced",
                authentication_provider=provider,
                middleware=[Middleware(AuthenticationMiddleware, provider=provider)],
            )
            base_url = "http://localhost"
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url=base_url) as transport:
                publisher = PowerContextClient(base_url, token=admin.id, http_client=transport)
                contributor = PowerContextClient(base_url, token=author.id, http_client=transport)
                origin = await publisher.create_scope(
                    CreateScopeRequest(title="Origin", summary="Source Scope", idempotency_key="origin")
                )
                target = await publisher.create_scope(
                    CreateScopeRequest(title="Team", summary="Target Scope", idempotency_key="team")
                )
                for principal, scope in ((admin, origin), (author, target)):
                    for role in (AccessRole.SCOPE_CONTRIBUTOR, AccessRole.SCOPE_REVIEWER):
                        await access.create_binding(
                            admin,
                            CreateBinding(
                                subject=principal,
                                resource=ResourceRef.scope(scope.scope_id),
                                role=role,
                                idempotency_key=f"{principal.id}-{role}",
                            ),
                            context=audit,
                        )

                source = await publisher.capture_content_source(
                    CaptureContentSourceRequest(
                        scope_id=origin.scope_id,
                        source_id="origin-task-log",
                        content="The private task log confirms a single commit after a retry.",
                    )
                )
                candidate = await publisher.propose_experience(
                    ProposeExperienceRequest(
                        scope_id=origin.scope_id,
                        proposal=ExperienceProposal(
                            situation="A timed-out task might have committed.",
                            action="Retry using the same operation key.",
                            outcome="A single result was committed.",
                            lesson="Use a stable operation key.",
                        ),
                        source_refs=[source.source],
                        artifact_refs=[],
                    )
                )
                reviewed = await publisher.approve_candidate(
                    ApproveCandidateRequest(
                        scope_id=origin.scope_id,
                        candidate_id=candidate.candidate_id,
                        expected_version=candidate.version,
                    )
                )
                assert reviewed.result_artifact is not None
                origin_ref = reviewed.result_artifact
                publication = await publisher.publish_artifact(
                    PublishArtifactRequest(
                        source=ArtifactAddress(scope_id=origin.scope_id, artifact=origin_ref),
                        target_scope_id=target.scope_id,
                        idempotency_key="deliver-experience",
                    )
                )
                with pytest.raises(ForbiddenResponseError):
                    await contributor.get_artifact_revision(
                        origin.scope_id, "experience", origin_ref.artifact_id, origin_ref.revision
                    )

                copy_ref = publication.target.artifact
                run = await contributor.create_dream_run(
                    target.scope_id,
                    CreateDreamRunRequest(
                        operation=DreamOperation.DERIVE_SKILL,
                        artifacts=[copy_ref],
                        idempotency_key="derive-from-copy",
                    ),
                )
                await process_pending(runtime)
                completed = await contributor.get_dream_run(target.scope_id, run.run_id)
                assert completed.outcome == "proposed", (completed.status, completed.error)
                assert completed.candidate is not None
                skill = await contributor.approve_candidate(
                    ApproveCandidateRequest(
                        scope_id=target.scope_id,
                        candidate_id=completed.candidate.candidate_id,
                        expected_version=completed.candidate.version,
                    )
                )
                assert skill.status == "approved"
                assert skill.artifact_refs == [copy_ref]
                assert skill.source_refs == []
                assert skill.result_artifact is not None
                stored = await contributor.get_artifact_revision(
                    target.scope_id, "skill", skill.result_artifact.artifact_id, skill.result_artifact.revision
                )
                assert stored.artifacts == [copy_ref]
                assert stored.sources == []

    asyncio.run(scenario())
