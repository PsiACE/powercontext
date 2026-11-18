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

"""Team memory configuration and editing use the caller's Dashboard identity."""

import hashlib
import json
from pathlib import Path
from secrets import token_urlsafe

from fastapi.testclient import TestClient

from powercontext.builtin.persistence.sqlite import SQLiteConfig
from powercontext.builtin.runtime import InferenceConfig, RuntimeConfig
from powercontext.server.factory import create_server_app
from powercontext.server.settings import (
    AccessControlConfig,
    BearerAuthConfig,
    DashboardConfig,
    McpConfig,
    ServerSettings,
)

ORIGIN = {"Origin": "http://testserver"}


def test_team_memory_dashboard_preserves_access_boundaries(tmp_path: Path):
    identities = tmp_path / "identities.json"
    config = tmp_path / "team-memory.json"
    tokens = {name: token_urlsafe(32) for name in ("admin", "member")}
    identities.write_text(
        json.dumps({
            "identities": [
                {
                    "credential_id": name,
                    "token_digest": hashlib.sha256(token.encode()).hexdigest(),
                    "subject": {"type": "user", "id": name},
                }
                for name, token in tokens.items()
            ]
        })
    )
    identities.chmod(0o600)
    settings = ServerSettings(
        database=SQLiteConfig(url=f"sqlite+aiosqlite:///{tmp_path / 'team-memory.db'}"),
        runtime=RuntimeConfig(artifact_processing_families=()),
        dashboard=DashboardConfig(enabled=True, team_memory_config=config),
        access=AccessControlConfig(mode="enforced"),
        auth=BearerAuthConfig(identities_file=identities, administrators=("user:admin",)),
        mcp=McpConfig(enabled=False),
    )
    with TestClient(create_server_app(settings=settings)) as client:
        admin = {"Authorization": f"Bearer {tokens['admin']}"}
        source = _create_scope(client, admin, "Source Workspace")
        target = _create_scope(client, admin, "Destination Workspace")
        for scope, user, role in (
            (source, "admin", "scope.contributor"),
            (source, "member", "scope.viewer"),
            (target, "admin", "scope.viewer"),
        ):
            response = client.post(
                "/v1/access/bindings/create",
                headers=admin,
                json={
                    "role": role,
                    "subject": {"type": "user", "id": user},
                    "resource": {"type": "scope", "scope_id": scope},
                    "idempotency_key": f"{scope}-{user}",
                },
            )
            assert response.status_code == 201, response.text
        upstream = {"situation": "Incident", "action": "Retry", "outcome": "Recovered", "lesson": "Original lesson"}
        created = client.post(
            f"/v1/scopes/{source}/artifacts", headers=admin, json={"family": "experience", "content": upstream}
        )
        assert created.status_code == 201, created.text
        artifact = created.json()["artifact_id"]
        config.write_text(json.dumps({"publications": [{"source_scope_id": source, "target_scope_id": target}]}))
        form = {"scope": source, "kind": "publication", "key": target, "enabled": "1", "expected": "0"}
        edit = {"scope": source, "family": "experience", "artifact_id": artifact, "expected_revision": "1", **upstream}
        edit["lesson"] = "Edited lesson"
        record_url = "/dashboard/experience"
        record_params = {"scope": source, "artifact": artifact, "revision": 1, "lang": "en"}

        team_memory_url = f"/dashboard/team-memory?scope={source}"
        login_page = client.get(team_memory_url)
        assert login_page.status_code == 401
        assert f'name="next" value="{team_memory_url}"' in login_page.text
        listing = client.post(
            "/dashboard/session", headers=ORIGIN, data={"token": tokens["member"], "next": team_memory_url}
        )
        assert listing.status_code == 200, listing.text
        assert listing.url.path == "/dashboard/team-memory" and listing.url.params["scope"] == source
        assert "Source Workspace" in listing.text
        assert "Destination Workspace" not in listing.text
        assert client.post("/dashboard/team-memory", headers=ORIGIN, data=form).status_code == 403
        assert "Edit content" not in client.get(record_url, params=record_params).text
        assert client.post("/dashboard/artifacts/edit", headers=ORIGIN, data=edit).status_code == 403

        _login(client, tokens["admin"])
        listing = client.get("/dashboard/team-memory", params={"scope": source})
        assert listing.status_code == 200, listing.text
        assert "Destination Workspace" in listing.text
        assert client.post("/dashboard/team-memory", data=form).status_code == 403
        assert (
            client.post("/dashboard/team-memory", headers=ORIGIN, data=form, follow_redirects=False).status_code == 303
        )
        assert json.loads(config.read_text())["publications"][0]["enabled"]
        assert client.post("/dashboard/team-memory", headers=ORIGIN, data=form).status_code == 409

        reading = client.get(record_url, params=record_params)
        assert reading.status_code == 200, reading.text
        assert "Edit content" in reading.text
        response = client.post("/dashboard/artifacts/edit", headers=ORIGIN, data=edit)
        assert response.status_code == 200, response.text
        assert "Edited lesson" in response.text
        assert client.post("/dashboard/artifacts/edit", headers=ORIGIN, data=edit).status_code == 412


def test_dashboard_round_trip_instruction_only_skill(tmp_path: Path):
    settings = ServerSettings(
        database=SQLiteConfig(url=f"sqlite+aiosqlite:///{tmp_path / 'skill.db'}"),
        dashboard=DashboardConfig(enabled=True),
        mcp=McpConfig(enabled=False),
    )
    with TestClient(create_server_app(settings=settings)) as client:
        scope = _create_scope(client, {}, "Project")
        content = {
            "name": "rollback-service",
            "description": "Roll back a service",
            "instructions": "Check status.",
            "validation": ["Confirm the rollback is safe."],
        }
        created = client.post(f"/v1/scopes/{scope}/artifacts", json={"family": "skill", "content": content})
        assert created.status_code == 201, created.text
        artifact = created.json()["artifact_id"]
        response = client.post(
            "/dashboard/artifacts/edit",
            headers=ORIGIN,
            data={
                "scope": scope,
                "family": "skill",
                "artifact_id": artifact,
                "expected_revision": "1",
                **content,
                "instructions": "Check service health first.",
                "validation": "Confirm traffic recovery.",
            },
        )
        assert response.status_code == 200, response.text
        stored = client.get(f"/v1/scopes/{scope}/artifacts/skill/{artifact}").json()
        assert stored["revision"] == 2
        assert (
            stored["content"]["instructions"]
            == "Check service health first.\n\n## Validation\n\n- Confirm traffic recovery."
        )
        reading = client.get("/dashboard/skill", params={"scope": scope, "artifact": artifact, "revision": 2})
        assert 'name="instructions" rows="8" required>Check service health first.</textarea>' in reading.text
        assert 'name="validation" rows="3" required>Confirm traffic recovery.</textarea>' in reading.text


def test_dashboard_round_trip_dream_prompt(tmp_path: Path, monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "test-only")
    settings = ServerSettings(
        database=SQLiteConfig(url=f"sqlite+aiosqlite:///{tmp_path / 'prompt.db'}"),
        inference=InferenceConfig(generation_model="openai:gpt-4o-mini"),
        dashboard=DashboardConfig(enabled=True),
        mcp=McpConfig(enabled=False),
    )
    with TestClient(create_server_app(settings=settings)) as client:
        scope = _create_scope(client, {}, "Project")
        response = client.post(
            "/dashboard/artifacts/edit",
            headers=ORIGIN,
            data={
                "scope": scope,
                "family": "prompt",
                "artifact_id": "dream.derive_skill",
                "expected_revision": "0",
                "mode": "custom",
                "instructions": "Include a preflight check and a rollback condition.",
            },
        )
        assert response.status_code == 200, response.text
        assert "Include a preflight check and a rollback condition." in response.text
        stored = client.get(f"/v1/scopes/{scope}/prompts/dream.derive_skill").json()
        assert stored["mode"] == "custom"
        assert stored["artifact"]["revision"] == 1


def _create_scope(client: TestClient, headers: dict[str, str], name: str) -> str:
    response = client.post(
        "/v1/scopes", headers=headers, json={"title": name, "summary": name, "idempotency_key": name}
    )
    assert response.status_code == 201, response.text
    return response.json()["scope_id"]


def _login(client: TestClient, token: str) -> None:
    response = client.post("/dashboard/session", headers=ORIGIN, data={"token": token}, follow_redirects=False)
    assert response.status_code == 303, response.text
