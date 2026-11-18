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


def test_team_memory_plugin_preserves_access_boundaries(tmp_path: Path, monkeypatch):
    monkeypatch.setenv("POWERCONTEXT_HOME", str(tmp_path))
    identities = tmp_path / "identities.json"
    config = tmp_path / "team-memory.json"
    config.write_text("{}\n", encoding="utf-8")
    monkeypatch.setenv("POWERCONTEXT_TEAM_MEMORY_CONFIG", str(config))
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
        dashboard=DashboardConfig(enabled=True),
        plugins_dir=Path(__file__).resolve().parents[2] / "plugins",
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
        status = client.get("/v1/plugins/team-memory", headers=admin)
        assert status.status_code == 200, status.text
        assert status.json()["kind"] == "application"
        assert status.json()["family"] is None
        page = "/dashboard/plugins/team-memory"
        api = page + "/api"
        workspace = f"{api}/scopes/{source}"
        record = f"{workspace}/artifacts/experience/{artifact}"
        form = {"kind": "publication", "key": target, "enabled": True, "expected": False}
        edit = {"revision": 1, "content": {**upstream, "lesson": "Edited lesson"}}

        team_memory_url = f"{page}?scope={source}"
        login_page = client.get(team_memory_url)
        assert login_page.status_code == 401
        assert f'name="next" value="{team_memory_url}"' in login_page.text
        listing = client.post(
            "/dashboard/session", headers=ORIGIN, data={"token": tokens["member"], "next": team_memory_url}
        )
        assert listing.status_code == 200, listing.text
        assert listing.url.path == page and listing.url.params["scope"] == source
        assert "/ui/index.html" in listing.text
        visible = client.get(f"{api}/spaces", headers=ORIGIN)
        assert visible.status_code == 200, visible.text
        assert [item["scope_id"] for item in visible.json()["items"]] == [source]
        assert client.get(f"{workspace}/settings", headers=ORIGIN).json() == {"can_manage": False}
        directory = client.get(f"{workspace}/artifacts/experience", headers=ORIGIN)
        assert directory.status_code == 200, directory.text
        assert directory.json()["items"] == [{"artifact_id": artifact, "revision": 1, "title": "Incident"}]
        assert client.patch(f"{workspace}/settings", headers=ORIGIN, json=form).status_code == 403
        assert client.get(f"{record}/can-write", headers=ORIGIN).json() is False
        assert client.put(record, headers=ORIGIN, json=edit).status_code == 403
        assert client.get(f"{record}/revisions/1", headers=ORIGIN).json()["content"]["lesson"] == upstream["lesson"]
        assert client.get(f"{api}/scopes/{target}/artifacts/experience", headers=ORIGIN).status_code == 403

        _login(client, tokens["admin"])
        assert client.get("/dashboard/team-memory", params={"scope": source}).url.path == page
        assert client.patch(f"{workspace}/settings", json=form).status_code == 403
        saved = client.patch(f"{workspace}/settings", headers=ORIGIN, json=form)
        assert saved.status_code == 200, saved.text
        assert saved.json()["publications"][0]["enabled"] is True
        assert json.loads(config.read_text())["publications"][0]["enabled"] is True
        assert client.patch(f"{workspace}/settings", headers=ORIGIN, json=form).status_code == 409

        assert client.get(f"{record}/can-write", headers=ORIGIN).json() is True
        response = client.put(record, headers=ORIGIN, json=edit)
        assert response.status_code == 200, response.text
        assert response.json()["revision"] == 2
        assert client.get(f"{record}/revisions/2", headers=ORIGIN).json()["content"]["lesson"] == "Edited lesson"
        assert client.put(record, headers=ORIGIN, json=edit).status_code == 412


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
