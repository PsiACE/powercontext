# Copyright (c) 2026 OceanBase.
#
# Licensed under the Apache License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License.
# You may obtain a copy of the License at
#
#     http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS,
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
# See the License for the specific language governing permissions and
# limitations under the License.

"""Delegate application plugin requests through the public Core routes."""

from __future__ import annotations

from typing import cast
from urllib.parse import quote, urlencode

from fastapi import Request, Response
from fastapi.responses import JSONResponse
from httpx import Response as CoreResponse
from pydantic import JsonValue

from powercontext.artifacts import ArtifactRef
from powercontext.builtin.authz import AccessControlService, ResourceRef
from powercontext.builtin.dream.bindings import DREAM_BINDINGS
from powercontext.builtin.dream.models import DreamOperation
from powercontext.plugins import CoreCall
from powercontext.server.authentication import AuthenticationUnavailableError, SubjectDirectory
from powercontext.server.dashboard.api import DashboardAPI, ReadError

_SCOPE_OPERATIONS = frozenset({
    "scope_update_metadata",
    "scope_roles",
    "scope_bindings_list",
    "scope_binding_create",
    "scope_binding_revoke",
    "scope_subject_search",
})


async def call_core(request: Request, scope: str | None, call: CoreCall) -> Response:
    api = DashboardAPI(request)
    try:
        if scope is None:
            return await forward_unscoped(api, call)
        if scope in {".", ".."} or any(character in scope for character in "/\\"):
            return Response(status_code=422)
        if call.operation == "artifact_can_write":
            if call.family is None or call.identifier is None:
                return Response(status_code=422)
            if call.family == "prompt":
                allowed = await api.allowed("scope.admin", {"type": "scope", "scope_id": scope})
            else:
                allowed = await api.allowed(
                    "artifact.write",
                    {
                        "type": "artifact",
                        "scope_id": scope,
                        "identity": {"family": call.family, "artifact_id": call.identifier},
                    },
                )
            return JSONResponse(allowed)
        if call.operation == "artifact_list":
            if call.family not in {"experience", "skill"}:
                return Response(status_code=422)
            cursor = call.arguments.get("cursor")
            query = call.arguments.get("query")
            if isinstance(query, str) and query:
                page = await api.records(scope, call.family, query=query)
            else:
                page = await api.artifact_directory(
                    scope, call.family, limit=25, cursor=cursor if isinstance(cursor, str) and cursor else None
                )
            items = await artifact_options(api, scope, call, page["items"])
            return JSONResponse({"items": items, "next_cursor": page["next_cursor"]})
        reply = await (
            dream_artifact_progress(api, scope, call)
            if call.operation == "dream_artifact_progress"
            else forward(api, scope, call)
        )
        return Response(
            content=reply.content,
            status_code=reply.status_code,
            headers={name: reply.headers[name] for name in ("content-type", "etag") if name in reply.headers},
        )
    except ReadError as error:
        return Response(status_code=error.status)
    finally:
        await api.client.aclose()


async def artifact_options(api: DashboardAPI, scope: str, call: CoreCall, items) -> list[dict[str, JsonValue]]:
    visible = [item for item in items if "error" not in item]
    publications = None if api.builtin is None else api.builtin.publications
    copied = set()
    if call.family == "experience" and publications is not None:
        copied = await publications.copied_artifact_ids(
            scope, call.family, tuple(item["artifact_id"] for item in visible)
        )
    options = []
    for item in visible:
        option = artifact_option(item, preview=call.arguments.get("preview") is True)
        if item["artifact_id"] in copied:
            option["from_publication"] = True
        options.append(option)
    return options


def artifact_option(item, *, preview: bool) -> dict[str, JsonValue]:
    option: dict[str, JsonValue] = {
        "artifact_id": item["artifact_id"],
        "revision": item["revision"],
        "title": item.get("situation") or item.get("name"),
    }
    if preview:
        option["summary"] = (item.get("lesson") or item.get("description") or "")[:160]
        option["has_local_lineage"] = bool(item.get("sources") or item.get("artifacts"))
    return option


async def forward_unscoped(api: DashboardAPI, call: CoreCall) -> Response:
    if call.operation == "server_user_search":
        access = api.app.state.access_control
        if api.app.state.access_mode != "enforced" or not isinstance(access, AccessControlService):
            return Response(status_code=403)
        resource = {"type": "server", "deployment_id": access.deployment_id}
        if not await api.allowed("server.admin", resource):
            return Response(status_code=403)
        reply = await search_subjects(api, call.arguments.get("query"), groups=False)
        return Response(
            content=reply.content, status_code=reply.status_code, media_type=reply.headers.get("content-type")
        )
    if call.operation != "scope_list":
        return Response(status_code=422)
    return await list_scopes(api, call)


async def list_scopes(api: DashboardAPI, call: CoreCall) -> Response:
    cursor = call.arguments.get("cursor")
    if api.app.state.access_mode == "enforced":
        action = call.arguments.get("action", "scope.read")
        if action not in ("scope.read", "scope.admin"):
            return Response(status_code=422)
        query: dict[str, JsonValue] = {"action": action, "resource_type": "scope", "limit": 50}
        if isinstance(cursor, str) and cursor:
            query["cursor"] = cursor
        page = await api.read("/v1/access/resources/list", query)
        ids = []
        for item in page["items"]:
            scope = item["scope_id"]
            if action == "scope.read" or await api.allowed("scope.read", {"type": "scope", "scope_id": scope}):
                ids.append(scope)
        scopes = await scope_titles(api, tuple(ids))
        return JSONResponse({"items": scopes, "next_cursor": page["next_cursor"]})
    params = {"limit": "50"}
    if isinstance(cursor, str) and cursor:
        params["cursor"] = cursor
    return JSONResponse(await api.read("/v1/scopes?" + urlencode(params)))


async def scope_titles(api: DashboardAPI, scope_ids: tuple[str, ...]) -> list[dict[str, str]]:
    if not scope_ids:
        return []
    if api.builtin is not None:
        scopes = await api.builtin.scopes.list(scope_ids=scope_ids)
        return [{"scope_id": scope.scope_id, "title": scope.title} for scope in scopes]
    items = []
    for scope_id in scope_ids:
        try:
            scope = await api.read(f"/v1/scopes/{quote(scope_id, safe='')}")
        except ReadError as error:
            if error.status not in {403, 404}:
                raise
        else:
            items.append({"scope_id": scope_id, "title": scope["title"]})
    return items


async def forward(api: DashboardAPI, scope: str, call: CoreCall):
    operation = call.operation
    base = f"/v1/scopes/{quote(scope, safe='')}"
    artifacts = f"{base}/artifacts"
    identifier = call.identifier
    arguments = call.arguments
    if operation in _SCOPE_OPERATIONS:
        return await forward_scope(api, scope, base, call)
    if operation == "dream_create":
        return await api.send("POST", f"{base}/dream", arguments)
    if operation.startswith("candidate"):
        return await forward_candidate(api, scope, call)
    if operation == "prompt_get" and identifier is not None:
        return await api.send("GET", f"{base}/prompts/{identifier}")
    if operation == "prompt_create" and identifier is not None:
        return await api.send("POST", artifacts, {"family": "prompt", "prompt_key": identifier, "content": arguments})
    if call.family is None:
        raise ReadError(422, "invalid_request")
    family_path = f"{artifacts}/{call.family}"
    if identifier is None or call.revision is None:
        raise ReadError(422, "invalid_request")
    if operation == "artifact_revision":
        return await api.send("GET", f"{family_path}/{identifier}/revisions/{call.revision}")
    if operation == "artifact_replace":
        return await api.send(
            "PUT",
            f"{family_path}/{identifier}",
            {"content": arguments},
            headers={"If-Match": f'"revision:{call.revision}"'},
        )
    raise ReadError(422, "invalid_request")


async def dream_artifact_progress(api: DashboardAPI, scope: str, call: CoreCall) -> CoreResponse:
    from powercontext.server.app import _dream_principal

    operation = call.arguments.get("operation")
    if (
        call.family is None
        or call.identifier is None
        or call.revision is None
        or not isinstance(operation, str)
        or operation not in DREAM_BINDINGS
    ):
        return CoreResponse(422)
    if api.builtin is None:
        return CoreResponse(503)
    artifact = ArtifactRef(family=call.family, artifact_id=call.identifier, revision=call.revision)
    try:
        run = await api.builtin.dream.for_scope(scope, principal_id=_dream_principal(api.request)).latest_for_artifact(
            cast(DreamOperation, operation), artifact, target_only=call.arguments.get("target_only") is True
        )
    except Exception as error:
        raise ReadError.from_exception(error) from error
    if run is None:
        return CoreResponse(200, json={})
    return CoreResponse(
        200,
        json={
            "status": run.status,
            "outcome": run.outcome,
            "candidate_id": None if run.candidate is None else run.candidate.candidate_id,
        },
    )


async def forward_scope(api: DashboardAPI, scope: str, base: str, call: CoreCall) -> CoreResponse:
    arguments = call.arguments
    if call.operation == "scope_update_metadata":
        current = await api.read(base)
        return await api.send(
            "PUT",
            base,
            {
                **{name: arguments.get(name) for name in ("title", "summary", "expected_version")},
                **{name: current[name] for name in ("parent_scope_id", "context_references", "external_references")},
            },
        )
    if api.app.state.access_mode == "disabled":
        return CoreResponse(200, json={"enabled": False}) if call.operation == "scope_roles" else CoreResponse(403)
    resource: dict[str, JsonValue] = {"type": "scope", "scope_id": scope}
    if call.operation == "scope_roles":
        result = await api.read("/v1/access/roles/list", {"resource_type": "scope"})
        return CoreResponse(200, json={**result, "enabled": True})
    if call.operation == "scope_subject_search":
        if not await api.allowed("scope.admin", resource):
            return CoreResponse(403)
        access = api.app.state.access_control
        groups = isinstance(access, AccessControlService) and access.provider_capabilities.group_subjects
        return await search_subjects(api, call.arguments.get("query"), groups=groups)
    if call.operation == "scope_bindings_list":
        page = await api.read(
            "/v1/access/bindings/list",
            {
                **arguments,
                "management_resource": resource,
                "state": "active",
                "limit": 50,
            },
        )
        items = [row for row in page["items"] if row["resource"] == resource]
        return CoreResponse(200, json={"items": items, "next_cursor": page["next_cursor"]})
    if call.operation == "scope_binding_create":
        return await api.send("POST", "/v1/access/bindings/create", {**arguments, "resource": resource})
    return await revoke_scope_binding(api, scope, resource, arguments)


async def revoke_scope_binding(
    api: DashboardAPI, scope: str, resource: dict[str, JsonValue], arguments: dict[str, JsonValue]
) -> CoreResponse:
    if not await api.allowed("scope.admin", resource):
        return CoreResponse(403)
    access = api.app.state.access_control
    if not isinstance(access, AccessControlService) or access.relationships is None:
        return CoreResponse(503)
    identifier = arguments.get("binding_id")
    if not isinstance(identifier, str):
        return CoreResponse(422)
    binding = await access.relationships.get_binding(identifier)
    if binding is None or binding.resource != ResourceRef.scope(scope):
        return CoreResponse(404)
    return await api.send("POST", "/v1/access/bindings/revoke", arguments)


async def search_subjects(api: DashboardAPI, query: JsonValue, *, groups: bool) -> CoreResponse:
    provider = api.app.state.authentication_provider
    if not isinstance(provider, SubjectDirectory):
        return CoreResponse(200, json={"enabled": False, "groups": False, "items": []})
    if not isinstance(query, str) or len(query) > 255:
        return CoreResponse(422)
    if not query.strip():
        return CoreResponse(200, json={"enabled": True, "groups": groups, "items": []})
    try:
        subjects = await provider.search_subjects(query.strip(), limit=25)
    except AuthenticationUnavailableError:
        return CoreResponse(503)
    items = [
        {"type": item.type, "id": item.id, "description": item.description}
        for item in dict.fromkeys(subjects[:25])
        if item.type == "user" or (item.type == "group" and groups)
    ]
    return CoreResponse(200, json={"enabled": True, "groups": groups, "items": items})


async def forward_candidate(api: DashboardAPI, scope: str, call: CoreCall):
    body: dict[str, JsonValue] = {**call.arguments, "scope_id": scope}
    if call.operation == "candidates_list":
        return await api.send("POST", "/v1/candidates/list", body)
    if call.identifier is None:
        raise ReadError(422, "invalid_request")
    suffix = call.operation.removeprefix("candidate_")
    return await api.send("POST", f"/v1/candidates/{suffix}", {**body, "candidate_id": call.identifier})
