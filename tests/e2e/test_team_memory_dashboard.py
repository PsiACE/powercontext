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
from shutil import copytree, ignore_patterns
from time import monotonic, sleep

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
    tokens = {name: token_urlsafe(32) for name in ("admin", "member", "project-admin")}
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
        access=AccessControlConfig(mode="enforced", background_principal_id="background"),
        auth=BearerAuthConfig(identities_file=identities, administrators=("user:admin",)),
        mcp=McpConfig(enabled=False),
    )
    with TestClient(create_server_app(settings=settings)) as client:
        admin = {"Authorization": f"Bearer {tokens['admin']}"}
        source = _create_scope(client, admin, "Admin Personal")
        member_source = _create_scope(client, admin, "Member Personal")
        project_reference = {"kind": "example.project", "value": "release"}
        target = (
            client
            .post(
                "/v1/scopes",
                headers=admin,
                json={
                    "title": "Release Project",
                    "summary": "Release Project",
                    "idempotency_key": "release-project",
                    "external_references": [project_reference],
                },
            )
            .raise_for_status()
            .json()["scope_id"]
        )
        team = _create_scope(client, admin, "Private Team")
        for scope, user, role in (
            (source, "admin", "scope.contributor"),
            (source, "member", "scope.viewer"),
            (member_source, "member", "scope.contributor"),
            (member_source, "member", "scope.admin"),
            (member_source, "admin", "scope.viewer"),
            (target, "admin", "scope.contributor"),
            (target, "member", "scope.viewer"),
            (target, "project-admin", "scope.viewer"),
            (target, "project-admin", "scope.admin"),
            (team, "admin", "scope.viewer"),
        ):
            response = client.post(
                "/v1/access/bindings/create",
                headers=admin,
                json={
                    "role": role,
                    "subject": {"type": "user", "id": user},
                    "resource": {"type": "scope", "scope_id": scope},
                    "idempotency_key": f"{scope}-{user}-{role}",
                },
            )
            assert response.status_code == 201, response.text

        page = "/dashboard/plugins/team-memory"
        api = page + "/api"
        own = f"{api}/deliveries"
        personal = f"{api}/scopes/{source}"
        shared = f"{api}/scopes/{target}"
        for scope, kind in ((target, "project"), (team, "team")):
            assert (
                client.put(
                    f"{api}/scopes/{scope}/shared-space", headers={**admin, **ORIGIN}, json={"kind": kind}
                ).status_code
                == 200
            )
        member = {**ORIGIN, "Authorization": f"Bearer {tokens['member']}"}
        owner_path = f"{api}/scopes/{member_source}/scope-grants"
        assert client.put(owner_path, headers=member, json={"user_id": "member"}).status_code == 403
        upstream = {"situation": "Incident", "action": "Retry", "outcome": "Recovered", "lesson": "Original lesson"}
        created = client.post(
            f"/v1/scopes/{target}/artifacts", headers=admin, json={"family": "experience", "content": upstream}
        )
        assert created.status_code == 201, created.text
        artifact = created.json()["artifact_id"]
        record = f"{shared}/artifacts/experience/{artifact}"
        created = client.post(
            f"/v1/scopes/{source}/artifacts",
            headers=admin,
            json={"family": "experience", "content": {**upstream, "situation": "Personal experience"}},
        )
        assert created.status_code == 201, created.text

        status = client.get("/v1/plugins/team-memory", headers=admin).raise_for_status().json()
        assert status["kind"] == "application" and status["family"] is None
        derive = {"kind": "dream", "key": "derive_skill", "enabled": True, "expected": False}
        edit = {"revision": 1, "content": {**upstream, "lesson": "Edited lesson"}}
        space_edit = {"title": "Release Operations", "summary": "Release rehearsals", "expected_version": 1}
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

        assert [item["scope_id"] for item in client.get(f"{api}/spaces", headers=ORIGIN).json()["items"]] == [target]
        assert client.get(own, headers=ORIGIN, params={"scope_id": source}).json()["items"] == []
        sources = client.get(f"{api}/delivery-sources", headers=ORIGIN).raise_for_status().json()
        assert {item["scope_id"] for item in sources["items"]} == {member_source}
        assert client.get(f"{personal}/artifacts/experience", headers=ORIGIN).status_code == 404
        assert client.get(f"{personal}/review/experience", headers=ORIGIN).status_code == 404
        assert client.get(f"{shared}/settings", headers=ORIGIN).json() == {"can_manage": False}
        assert client.put(shared, headers=ORIGIN, json=space_edit).status_code == 403
        assert client.patch(f"{shared}/settings", headers=ORIGIN, json=derive).status_code == 403
        assert client.get(f"{shared}/prompts/dream.derive_skill", headers=ORIGIN).status_code == 403
        assert client.get(f"{shared}/members", headers=ORIGIN).status_code == 403
        directory = client.get(f"{shared}/artifacts/experience", headers=ORIGIN).raise_for_status().json()
        assert directory["items"] == [{"artifact_id": artifact, "revision": 1, "title": "Incident"}]
        assert (
            client.post(own, headers=ORIGIN, json={"source_scope_id": source, "target_scope_id": target}).status_code
            == 403
        )
        assert client.get(f"{record}/can-write", headers=ORIGIN).json() is False
        assert client.put(record, headers=ORIGIN, json=edit).status_code == 403
        assert client.get(f"{record}/revisions/1", headers=ORIGIN).json()["content"]["lesson"] == upstream["lesson"]
        assert client.get(f"{api}/scopes/{team}/artifacts/experience", headers=ORIGIN).status_code == 403

        for invalid in (source, team):
            assert (
                client.post(
                    own,
                    headers=ORIGIN,
                    json={
                        "source_scope_id": member_source,
                        "target_scope_id": invalid,
                    },
                ).status_code
                == 404
            )
        member_route = (
            client
            .post(
                own,
                headers=ORIGIN,
                json={
                    "source_scope_id": member_source,
                    "target_scope_id": target,
                },
            )
            .raise_for_status()
            .json()["route_id"]
        )
        assert client.get(own, headers=ORIGIN).json()["items"][0]["enabled"]

        _login(client, tokens["admin"])
        assert {item["scope_id"] for item in client.get(f"{api}/spaces", headers=ORIGIN).json()["items"]} == {
            team,
            target,
        }
        assert client.delete(f"{own}/{member_route}", headers=ORIGIN).status_code == 404
        assert client.get(f"{personal}/artifacts/experience", headers=ORIGIN).status_code == 404
        assert "Personal experience" in client.get("/dashboard/methods", params={"scope": source}).text
        assert client.post(own, json={"source_scope_id": source, "target_scope_id": target}).status_code == 403
        assert client.get(own, headers=ORIGIN).json()["items"] == []
        draft = {"source_scope_id": source, "target_scope_id": target}
        added = client.post(own, headers=ORIGIN, json=draft).raise_for_status().json()
        assert client.post(own, headers=ORIGIN, json=draft).raise_for_status().json() == added
        route = f"{own}/{added['route_id']}"
        saved = client.get(own, headers=ORIGIN).json()["items"][0]
        assert (
            saved["enabled"]
            and saved["source_title"] == "Admin Personal"
            and saved["target_title"] == "Release Project"
        )
        assert saved["source_is_shared"] is False and saved["delivered_at"] is None
        assert client.patch(f"{personal}/settings", headers=ORIGIN, json=derive).status_code == 404
        assert client.patch(f"{shared}/settings", headers=ORIGIN, json=derive).json() == {
            "can_manage": True,
            "dreams": {"derive_skill": True},
        }
        assert client.get(f"{shared}/prompts/dream.derive_skill", headers=ORIGIN).status_code == 200
        assert client.get(f"{shared}/members", headers=ORIGIN).status_code == 200
        assert client.patch(route, headers=ORIGIN, json={"enabled": False, "expected": True}).status_code == 204
        assert client.patch(route, headers=ORIGIN, json={"enabled": False, "expected": True}).status_code == 409

        assert client.get(f"{record}/can-write", headers=ORIGIN).json() is True
        response = client.put(record, headers=ORIGIN, json=edit)
        assert response.status_code == 200, response.text
        assert response.json()["revision"] == 2
        assert client.get(f"{record}/revisions/2", headers=ORIGIN).json()["content"]["lesson"] == "Edited lesson"
        assert client.put(record, headers=ORIGIN, json=edit).status_code == 412
        assert client.delete(route, headers=ORIGIN).status_code == 204
        assert client.get(own, headers=ORIGIN).json()["items"] == []
        _login(client, tokens["member"])
        assert client.get(own, headers=ORIGIN).json()["items"][0]["enabled"] is True
        _login(client, tokens["project-admin"])
        assert client.get(own, headers=ORIGIN).json()["can_create"] is False
        updated = client.put(shared, headers=ORIGIN, json=space_edit).raise_for_status().json()
        assert updated["scope_id"] == target
        assert updated["title"] == "Release Operations"
        assert updated["summary"] == "Release rehearsals"
        assert updated["external_references"] == [project_reference]
        assert updated["version"] == 2
        assert client.put(shared, headers=ORIGIN, json=space_edit).status_code == 409
        assert client.put(f"{api}/scopes/{team}", headers=ORIGIN, json=space_edit).status_code == 403
        assert client.get(f"{shared}/settings", headers=ORIGIN).json() == {
            "can_manage": True,
            "dreams": {"derive_skill": True},
        }
        assert client.patch(
            f"{shared}/settings", headers=ORIGIN, json={**derive, "enabled": False, "expected": True}
        ).raise_for_status().json()["dreams"] == {"derive_skill": False}
        assert client.get(f"{api}/scopes/{team}/settings", headers=ORIGIN).status_code == 403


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


def test_shared_spaces_have_independent_membership(tmp_path: Path, monkeypatch):
    monkeypatch.setenv("POWERCONTEXT_HOME", str(tmp_path))
    identities = tmp_path / "identities.json"
    tokens = {user: token_urlsafe(32) for user in ("admin", "member")}
    identities.write_text(
        json.dumps({
            "identities": [
                {
                    "credential_id": user,
                    "token_digest": hashlib.sha256(token.encode()).hexdigest(),
                    "subject": {"type": "user", "id": user},
                }
                for user, token in tokens.items()
            ],
        })
    )
    identities.chmod(0o600)
    settings = ServerSettings(
        database=SQLiteConfig(url=f"sqlite+aiosqlite:///{tmp_path / 'organization.db'}"),
        runtime=RuntimeConfig(artifact_processing_families=()),
        dashboard=DashboardConfig(enabled=True),
        plugins_dir=Path(__file__).resolve().parents[2] / "plugins",
        access=AccessControlConfig(mode="enforced", background_principal_id="background"),
        auth=BearerAuthConfig(identities_file=identities, administrators=("user:admin",)),
        mcp=McpConfig(enabled=False),
    )
    api = "/dashboard/plugins/team-memory/api"
    with TestClient(create_server_app(settings=settings)) as client:
        headers = {user: {**ORIGIN, "Authorization": f"Bearer {token}"} for user, token in tokens.items()}
        admin, member = headers["admin"], headers["member"]

        def create(kind: str, key: str):
            return {"kind": kind, "idempotency_key": key, "title": "Release workspace", "summary": "Release rehearsals"}

        team_request = create("team", "team")
        assert client.post(f"{api}/spaces", headers=member, json=team_request).status_code == 403
        team = client.post(f"{api}/spaces", headers=admin, json=team_request).raise_for_status().json()["scope_id"]
        replay = client.post(f"{api}/spaces", headers=admin, json=team_request).raise_for_status().json()
        assert replay["scope_id"] == team
        assert client.post(f"{api}/spaces", headers=admin, json=create("project", "team")).status_code == 409
        project = (
            client
            .post(
                f"{api}/spaces",
                headers=admin,
                json=create("project", "independent-project"),
            )
            .raise_for_status()
            .json()["scope_id"]
        )
        assert team != project
        for scope in (team, project):
            descriptor = client.get(f"/v1/scopes/{scope}", headers=admin).raise_for_status().json()
            assert descriptor["parent_scope_id"] is None

        personal = _create_scope(client, admin, "Personal")
        personal_grant = {
            "resource": {"type": "scope", "scope_id": personal},
            "subject": {"type": "user", "id": "admin"},
            "role": "scope.viewer",
            "idempotency_key": "personal-viewer",
        }
        client.post("/v1/access/bindings/create", headers=admin, json=personal_grant).raise_for_status()
        _grant_scope(client, api, personal, "admin", admin)
        selection = [("scope_id", scope) for scope in (personal, team, project)]
        organization = client.get(f"{api}/organization", headers=admin, params=selection).raise_for_status().json()
        assert organization == {"can_create": True, "kinds": {team: "team", project: "project"}}
        assert client.get(f"{api}/spaces", headers=member).raise_for_status().json()["items"] == []

        personal_request = {
            "title": "Member personal",
            "summary": "Private experience",
            "user_id": "member",
            "idempotency_key": "provision-member",
        }
        personal_spaces = f"{api}/personal-spaces"
        personal_subjects = f"{api}/personal-subjects"
        assert client.get(personal_subjects, headers=member, params={"q": "memb"}).status_code == 403
        assert client.get(personal_subjects, headers=admin, params={"q": "memb"}).raise_for_status().json() == {
            "enabled": True,
            "groups": False,
            "items": [{"type": "user", "id": "member", "description": None}],
        }
        assert client.post(personal_spaces, headers=member, json=personal_request).status_code == 403
        assert client.get(f"{api}/deliveries", headers=admin).raise_for_status().json()["can_create_personal"]
        assert not client.get(f"{api}/deliveries", headers=member).raise_for_status().json()["can_create_personal"]
        provisioned = client.post(personal_spaces, headers=admin, json=personal_request).raise_for_status().json()
        provisioned_scope = provisioned["scope_id"]
        assert provisioned == {"scope_id": provisioned_scope, "kind": "personal"}
        assert (
            client.post(personal_spaces, headers=admin, json=personal_request).raise_for_status().json() == provisioned
        )
        assert (
            client.post(personal_spaces, headers=admin, json={**personal_request, "user_id": "admin"}).status_code
            == 409
        )
        descriptor = client.get(f"/v1/scopes/{provisioned_scope}", headers=member).raise_for_status().json()
        assert descriptor["parent_scope_id"] is None
        assert client.get(f"/v1/scopes/{provisioned_scope}", headers=admin).status_code == 403
        profile = client.get(f"{api}/deliveries", headers=member).raise_for_status().json()
        assert profile["items"] == []
        sources = client.get(f"{api}/delivery-sources", headers=member).raise_for_status().json()
        assert provisioned_scope in {item["scope_id"] for item in sources["items"]}
        assert client.get(f"{api}/spaces", headers=member).raise_for_status().json()["items"] == []
        assert provisioned_scope not in {
            item["scope_id"] for item in client.get(f"{api}/spaces", headers=admin).raise_for_status().json()["items"]
        }

        def members(scope: str) -> str:
            return f"{api}/scopes/{scope}/members"

        def grant(scope: str, role: str):
            body = {"subject": {"type": "user", "id": "member"}, "role": role, "idempotency_key": f"grant:{scope}"}
            return client.post(members(scope), headers=admin, json=body).raise_for_status().json()

        role_page = client.get(f"{api}/scopes/{team}/member-roles", headers=admin).raise_for_status().json()
        assert "scope.viewer" in {item["role"] for item in role_page["items"]}
        lookup = f"{api}/scopes/{project}/member-subjects"
        before_grant = client.get(lookup, headers=admin, params={"q": "MEMB"}).raise_for_status().json()
        assert before_grant == {
            "enabled": True,
            "groups": False,
            "items": [{"type": "user", "id": "member", "description": None}],
        }
        assert client.get(lookup, headers=admin, params={"q": "missing"}).raise_for_status().json()["items"] == []
        team_grant, project_grant = grant(team, "scope.viewer"), grant(project, "scope.contributor")
        visible = client.get(f"{api}/spaces", headers=member).raise_for_status().json()
        assert {item["scope_id"] for item in visible["items"]} == {team, project}
        assert client.get(f"/v1/scopes/{personal}", headers=member).status_code == 403
        assert client.get(f"/v1/scopes/{provisioned_scope}", headers=member).status_code == 200
        assert client.get(lookup, headers=member, params={"q": "adm"}).status_code == 403
        assert client.get(members(team), headers=member).status_code == 403
        team_members = client.get(members(team), headers=admin).raise_for_status().json()["items"]
        assert sum(row["subject"]["id"] == "admin" for row in team_members) == 1
        assert {row["binding_id"] for row in team_members if row["subject"]["id"] == "member"} == {
            team_grant["binding_id"],
        }

        revoke = {
            "binding_id": project_grant["binding_id"],
            "expected_version": project_grant["version"],
            "idempotency_key": "wrong-scope",
        }
        assert client.post(f"{members(team)}/revoke", headers=admin, json=revoke).status_code == 404
        revoke = {
            "binding_id": team_grant["binding_id"],
            "expected_version": team_grant["version"],
            "idempotency_key": "remove-team",
        }
        assert client.post(f"{members(team)}/revoke", headers=member, json=revoke).status_code == 403
        assert (
            client.post(
                f"{members(team)}/revoke",
                headers=admin,
                json={**revoke, "expected_version": 42},
            ).status_code
            == 409
        )
        revoked = client.post(f"{members(team)}/revoke", headers=admin, json=revoke).raise_for_status().json()
        assert revoked["state"] == "revoked"
        assert client.get(f"{api}/scopes/{team}", headers=member).status_code == 403
        assert client.get(f"{api}/scopes/{project}", headers=member).status_code == 200
        result = client.get(f"{api}/organization", headers=member, params=selection).raise_for_status().json()
        assert result == {"can_create": False, "kinds": {project: "project"}}


def test_installed_plugin_delivers_with_background_grants_and_stops_on_uninstall(tmp_path: Path, monkeypatch):
    monkeypatch.setenv("POWERCONTEXT_HOME", str(tmp_path))
    plugins = tmp_path / "installed"
    installed = plugins / "team-memory"
    copytree(
        Path(__file__).resolve().parents[2] / "plugins" / "team-memory",
        installed,
        ignore=ignore_patterns("__pycache__"),
    )
    with (installed / "plugin.py").open("a") as entry:
        entry.write('\nplugin = plugin.model_copy(update={"schedule": Interval(seconds=0.6)})\n')
    token = token_urlsafe(32)
    identities = tmp_path / "identities.json"
    operator = {"type": "user", "id": "operator"}
    member = {"type": "user", "id": "member"}
    member_token = token_urlsafe(32)
    background = {"type": "service", "id": "shared-background"}
    identities.write_text(
        json.dumps({
            "identities": [
                {
                    "credential_id": "operator",
                    "token_digest": hashlib.sha256(token.encode()).hexdigest(),
                    "subject": operator,
                },
                {
                    "credential_id": "member",
                    "token_digest": hashlib.sha256(member_token.encode()).hexdigest(),
                    "subject": member,
                },
            ],
        })
    )
    identities.chmod(0o600)
    settings = ServerSettings(
        database=SQLiteConfig(url=f"sqlite+aiosqlite:///{tmp_path / 'scheduled.db'}"),
        runtime=RuntimeConfig(artifact_processing_families=()),
        plugins_dir=plugins,
        plugins_rescan_seconds=0.25,
        access=AccessControlConfig(mode="enforced", background_principal_id=background["id"]),
        auth=BearerAuthConfig(identities_file=identities, administrators=("user:operator",)),
        mcp=McpConfig(enabled=False),
    )
    with TestClient(create_server_app(settings=settings), headers={"Authorization": f"Bearer {token}"}) as client:
        source = _create_scope(client, {}, "Personal")
        target = _create_scope(client, {}, "Project")
        member_headers = {"Authorization": f"Bearer {member_token}"}

        def grant(scope, subject, role):
            response = client.post(
                "/v1/access/bindings/create",
                json={
                    "role": role,
                    "subject": subject,
                    "resource": {"type": "scope", "scope_id": scope},
                    "idempotency_key": f"{scope}-{subject['id']}-{role}",
                },
            )
            assert response.status_code == 201, response.text
            return response.json()

        grant(source, operator, "scope.contributor")
        grant(source, background, "scope.admin")
        grant(source, background, "scope.contributor")
        grant(target, operator, "scope.viewer")
        api = "/v1/plugins/team-memory/api"
        grant(source, member, "scope.contributor")
        source_admin = grant(source, member, "scope.admin")
        assert client.get(f"/v1/scopes/{source}", headers=member_headers).status_code == 200
        client.put(f"{api}/scopes/{target}/shared-space", json={"kind": "project"}).raise_for_status()
        assert client.get(f"{api}/spaces", headers=member_headers).raise_for_status().json()["items"] == []
        members = f"{api}/scopes/{target}/members"
        membership = (
            client
            .post(members, json={"subject": member, "role": "scope.viewer", "idempotency_key": "join-project"})
            .raise_for_status()
            .json()
        )
        route_id = (
            client
            .post(
                f"{api}/deliveries", headers=member_headers, json={"source_scope_id": source, "target_scope_id": target}
            )
            .raise_for_status()
            .json()["route_id"]
        )
        directory = f"/v1/scopes/{target}/artifacts/experience"

        def create_experience(lesson, headers=member_headers):
            response = client.post(
                f"/v1/scopes/{source}/artifacts",
                headers=headers,
                json={
                    "family": "experience",
                    "content": {"situation": "Incident", "action": "Retry", "outcome": "Recovered", "lesson": lesson},
                },
            )
            assert response.status_code == 201, response.text

        def denied_background_check(action, subject, scope=target, operation="plugin.scope.read"):
            audit = (
                client
                .post(
                    "/v1/access/audit/list",
                    json={
                        "resource": {"type": "scope", "scope_id": scope},
                        "action": action,
                        "subject": subject,
                    },
                )
                .raise_for_status()
                .json()
            )
            return any(
                event["transport"] == "background" and event["operation"] == operation and not event["allowed"]
                for event in audit["items"]
            )

        def copies():
            return client.get(directory).raise_for_status().json()["items"]

        create_experience("Deliver with the background role")
        wait_for(lambda: denied_background_check("scope.admin", background))
        assert copies() == []

        parked = tmp_path / "parked"
        installed.rename(parked)
        wait_for(lambda: client.get("/v1/plugins/team-memory").status_code == 404)
        grant(target, background, "scope.admin")
        create_experience("Deliver after reinstall")
        sleep(1.2)
        assert copies() == []

        parked.rename(installed)

        def reinstalled():
            response = client.get("/v1/plugins/team-memory")
            return response.is_success and response.json()["activated_at"] is not None

        wait_for(reinstalled)
        wait_for(lambda: len(copies()) == 2)
        published_ids = {item["artifact_id"] for item in copies()}
        client.post(
            "/v1/access/bindings/revoke",
            json={
                "binding_id": source_admin["binding_id"],
                "expected_version": source_admin["version"],
                "idempotency_key": "remove-source-share",
            },
        ).raise_for_status()
        create_experience("This revision cannot be shared by the member", headers={})
        wait_for(lambda: denied_background_check("artifact.share", member, source, "plugin.artifact.share"))
        wait_for(lambda: client.get(f"{api}/deliveries", headers=member_headers).json()["items"][0]["paused"])
        assert {item["artifact_id"] for item in copies()} == published_ids
        client.post(
            f"{members}/revoke",
            json={
                "binding_id": membership["binding_id"],
                "expected_version": membership["version"],
                "idempotency_key": "leave-project",
            },
        ).raise_for_status()
        assert client.get(f"{api}/spaces", headers=member_headers).raise_for_status().json()["items"] == []
        route = client.get(f"{api}/deliveries", headers=member_headers).raise_for_status().json()["items"][0]
        assert route["route_id"] == route_id and route["enabled"] and route["paused"]
        create_experience("Must stay personal after leaving")
        wait_for(lambda: denied_background_check("scope.read", member))
        assert {item["artifact_id"] for item in copies()} == published_ids


def wait_for(predicate):
    deadline = monotonic() + 60
    while monotonic() < deadline:
        if predicate():
            return
        sleep(0.15)
    assert predicate(), "The expected plugin behavior did not occur"


def _grant_scope(client: TestClient, api: str, scope: str, user_id: str, headers: dict[str, str]) -> None:
    client.put(f"{api}/scopes/{scope}/scope-grants", json={"user_id": user_id}, headers=headers).raise_for_status()


def _login(client: TestClient, token: str) -> None:
    response = client.post("/dashboard/session", headers=ORIGIN, data={"token": token}, follow_redirects=False)
    assert response.status_code == 303, response.text
