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

"""Delegate scoped application plugin requests through the public Core routes."""

from __future__ import annotations

from urllib.parse import quote

from fastapi import Request, Response
from fastapi.responses import JSONResponse
from pydantic import JsonValue

from powercontext.plugins import CoreCall
from powercontext.server.dashboard.api import DashboardAPI, ReadError


async def call_core(request: Request, scope: str, call: CoreCall) -> Response:
    if scope in {".", ".."} or any(character in scope for character in "/\\"):
        return Response(status_code=422)
    api = DashboardAPI(request)
    try:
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
            items = [
                {
                    "artifact_id": item["artifact_id"],
                    "revision": item["revision"],
                    "title": item.get("situation") or item.get("name"),
                }
                for item in page["items"]
                if "error" not in item
            ]
            return JSONResponse({"items": items, "next_cursor": page["next_cursor"]})
        reply = await forward(api, scope, call)
        return Response(
            content=reply.content,
            status_code=reply.status_code,
            headers={name: reply.headers[name] for name in ("content-type", "etag") if name in reply.headers},
        )
    except ReadError as error:
        return Response(status_code=error.status)
    finally:
        await api.client.aclose()


async def forward(api: DashboardAPI, scope: str, call: CoreCall):
    operation = call.operation
    base = f"/v1/scopes/{quote(scope, safe='')}"
    artifacts = f"{base}/artifacts"
    identifier = call.identifier
    arguments = call.arguments
    if operation.startswith("candidate"):
        body: dict[str, JsonValue] = {**arguments, "scope_id": scope}
        if operation == "candidates_list":
            return await api.send("POST", "/v1/candidates/list", body)
        if identifier is None:
            raise ReadError(422, "invalid_request")
        suffix = operation.removeprefix("candidate_")
        return await api.send("POST", f"/v1/candidates/{suffix}", {**body, "candidate_id": identifier})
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
