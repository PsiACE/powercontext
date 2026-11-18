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

"""Expose the configured business automation through the current Scope permissions."""

import asyncio
from typing import cast

from fastapi import Request

from powercontext.server.dashboard.api import DashboardAPI, ReadError, segment
from powercontext.server.dashboard.session import same_origin
from powercontext.team_memory.config import (
    AutomationConfigurationError,
    DreamAutomationOperation,
    load_config,
    set_dream_enabled,
    set_publication_enabled,
)

DREAM_OPERATIONS = ("refine_experience", "derive_skill", "revise_skill")


def config_path(request: Request):
    path = getattr(request.app.state, "dashboard_team_memory_config", None)
    if path is None:
        raise ReadError(404, "not_found")
    return path


async def load_team_memory(api: DashboardAPI, request: Request, ctx):
    try:
        config = await asyncio.to_thread(load_config, config_path(request))
    except (OSError, ValueError) as error:
        raise ReadError(503, "service_unavailable") from error
    ids = dict.fromkeys(
        [scope for rule in config.publications for scope in (rule.source_scope_id, rule.target_scope_id)]
        + [rule.scope_id for rule in config.dreams]
    )
    spaces = {}
    for scope_id in ids:
        try:
            descriptor = await api.read(f"/v1/scopes/{segment(scope_id)}")
        except ReadError as error:
            if error.status not in {403, 404}:
                raise
        else:
            spaces[scope_id] = descriptor["title"]
    ctx["team_memory_spaces"] = spaces
    scope = ctx["scope"]
    if scope is not None and scope not in spaces:
        raise ReadError(404, "not_found")
    ctx["team_memory_publications"] = []
    ctx["team_memory_dreams"] = {}
    if scope is None or not await api.allowed("scope.admin", {"type": "scope", "scope_id": scope}):
        return
    ctx["team_memory_publications"] = [
        {
            "target": rule.target_scope_id,
            "title": spaces.get(rule.target_scope_id, rule.target_scope_id),
            "enabled": rule.enabled,
        }
        for rule in config.publications
        if rule.source_scope_id == scope
    ]
    for rule in config.dreams:
        if rule.scope_id == scope:
            ctx["team_memory_dreams"] = {operation: getattr(rule, operation) for operation in DREAM_OPERATIONS}
            break


async def submit_team_memory(api: DashboardAPI, request: Request) -> str:
    if not same_origin(request):
        raise ReadError(403, "forbidden")
    path = config_path(request)
    form = await request.form()
    scope, kind, key, enabled, expected = (form.get(name) for name in ("scope", "kind", "key", "enabled", "expected"))
    if (
        not isinstance(scope, str)
        or not scope
        or not isinstance(key, str)
        or not key
        or enabled not in {"0", "1"}
        or expected not in {"0", "1"}
    ):
        raise ReadError(422, "invalid_request")
    if not await api.allowed("scope.admin", {"type": "scope", "scope_id": scope}):
        raise ReadError(403, "forbidden")
    settings = {"enabled": enabled == "1", "expected_enabled": expected == "1"}
    try:
        if kind == "publication":
            await asyncio.to_thread(
                set_publication_enabled, path, source_scope_id=scope, target_scope_id=key, **settings
            )
        elif kind == "dream" and key in DREAM_OPERATIONS:
            await asyncio.to_thread(
                set_dream_enabled, path, scope_id=scope, operation=cast(DreamAutomationOperation, key), **settings
            )
        else:
            raise ReadError(422, "invalid_request")
    except AutomationConfigurationError as error:
        if error.code == "rule_not_found":
            raise ReadError(404, "not_found") from error
        if error.code == "conflict":
            raise ReadError(409, "conflict") from error
        raise ReadError(503, "service_unavailable") from error
    except (OSError, ValueError) as error:
        raise ReadError(503, "service_unavailable") from error
    return scope
