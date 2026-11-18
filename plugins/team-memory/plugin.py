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

"""Team memory workspace and automation policy."""

from __future__ import annotations

import asyncio
import os
from pathlib import Path
from typing import Literal, get_args

from pydantic import BaseModel, JsonValue

from powercontext.paths import powercontext_data_dir
from powercontext.plugins import (
    ApiError,
    ApiRequest,
    ApplicationPlugin,
    CoreCall,
    PluginApi,
    PluginContext,
    PluginPages,
    Route,
)
from powercontext.team_memory.config import (
    AutomationConfigurationError,
    DreamAutomationOperation,
    TeamMemoryConfig,
    load_config,
    set_dream_enabled,
    set_publication_enabled,
)

OPERATIONS = get_args(DreamAutomationOperation)
PROMPTS = frozenset(f"dream.{operation}" for operation in OPERATIONS)


class Toggle(BaseModel):
    kind: Literal["publication", "dream"]
    key: str
    enabled: bool
    expected: bool


class Replace(BaseModel):
    revision: int
    content: dict[str, JsonValue]


class Decision(BaseModel):
    expected_version: int
    reason: str | None = None


def query(request: ApiRequest, field: str, default: str = "") -> str:
    return next(iter(request.query.get(field, ())), default)


def record_family(value: str) -> Literal["experience", "skill"]:
    if value == "experience":
        return "experience"
    if value == "skill":
        return "skill"
    raise ApiError(404, "family_not_found", "The family is unavailable in team memory.")


def prompt_key(value: str) -> str:
    if value not in PROMPTS:
        raise ApiError(404, "prompt_not_found", "The prompt is unavailable in team memory.")
    return value


def configured_scopes(config: TeamMemoryConfig) -> dict[str, None]:
    return dict.fromkeys(
        [scope for rule in config.publications for scope in (rule.source_scope_id, rule.target_scope_id)]
        + [rule.scope_id for rule in config.dreams]
    )


class TeamMemory:
    def __init__(self, ctx: PluginContext, config_path: Path) -> None:
        self.ctx = ctx
        self.config_path = config_path

    async def config(self) -> TeamMemoryConfig:
        try:
            return await asyncio.to_thread(load_config, self.config_path)
        except (OSError, ValueError) as error:
            raise ApiError(409, "configuration_unavailable", "Team memory configuration is unavailable.") from error

    async def configured(self, request: ApiRequest) -> tuple[str, TeamMemoryConfig]:
        scope = request.path_params["scope_id"]
        config = await self.config()
        if scope not in configured_scopes(config):
            raise ApiError(404, "scope_not_configured", "The Scope is not configured in team memory.")
        return scope, config

    async def spaces(self, request: ApiRequest):
        items = []
        for scope in configured_scopes(await self.config()):
            if await self.ctx.allowed("scope.read", scope):
                descriptor = await self.ctx.scopes.get(scope)
                if descriptor is not None:
                    items.append(descriptor.model_dump(mode="json"))
        return {"items": items}

    async def settings(self, request: ApiRequest):
        scope, config = await self.configured(request)
        if not await self.ctx.allowed("scope.admin", scope):
            return {"can_manage": False}
        publications = []
        for rule in config.publications:
            if rule.source_scope_id != scope:
                continue
            target = rule.target_scope_id
            title = target
            if await self.ctx.allowed("scope.read", target):
                descriptor = await self.ctx.scopes.get(target)
                if descriptor is not None:
                    title = descriptor.title
            publications.append({"key": target, "title": title, "enabled": rule.enabled})
        team = next((rule for rule in config.dreams if rule.scope_id == scope), None)
        dreams = {} if team is None else {key: getattr(team, key) for key in OPERATIONS}
        return {"can_manage": True, "publications": publications, "dreams": dreams}

    async def toggle(self, request: ApiRequest):
        scope, _ = await self.configured(request)
        await self.ctx.require("scope.admin", scope)
        change: Toggle = request.body
        expected = {"enabled": change.enabled, "expected_enabled": change.expected}
        try:
            if change.kind == "publication":
                await asyncio.to_thread(
                    set_publication_enabled,
                    self.config_path,
                    source_scope_id=scope,
                    target_scope_id=change.key,
                    **expected,
                )
            else:
                from typing import cast

                if change.key not in OPERATIONS:
                    raise ApiError(422, "invalid_operation", "The Dream operation cannot be configured.")
                await asyncio.to_thread(
                    set_dream_enabled,
                    self.config_path,
                    scope_id=scope,
                    operation=cast(DreamAutomationOperation, change.key),
                    **expected,
                )
        except AutomationConfigurationError as error:
            status = 409 if error.code == "conflict" else 404
            raise ApiError(status, error.code, "The setting changed or is unavailable. Refresh and retry.") from error
        except (OSError, ValueError) as error:
            raise ApiError(409, "configuration_unavailable", "Team memory configuration is unavailable.") from error
        return await self.settings(request)

    async def list_artifacts(self, request: ApiRequest) -> CoreCall:
        await self.configured(request)
        cursor = query(request, "cursor")
        search = query(request, "q").strip()
        if len(search) > 2000:
            raise ApiError(422, "invalid_query", "The search query is too long.")
        return CoreCall(
            operation="artifact_list",
            family=record_family(request.path_params["family"]),
            arguments={"query": search, "cursor": cursor},
        )

    async def read_artifact(self, request: ApiRequest) -> CoreCall:
        await self.configured(request)
        path = request.path_params
        return CoreCall(
            operation="artifact_revision",
            family=record_family(path["family"]),
            identifier=path["artifact_id"],
            revision=positive_revision(path["revision"]),
        )

    async def write_artifact(self, request: ApiRequest) -> CoreCall:
        await self.configured(request)
        path = request.path_params
        edit: Replace = request.body
        return CoreCall(
            operation="artifact_replace",
            family=record_family(path["family"]),
            identifier=path["artifact_id"],
            revision=positive_revision(str(edit.revision)),
            arguments=edit.content,
        )

    async def can_write(self, request: ApiRequest) -> CoreCall:
        await self.configured(request)
        path = request.path_params
        return CoreCall(
            operation="artifact_can_write",
            family=record_family(path["family"]),
            identifier=path["artifact_id"],
        )

    async def read_prompt(self, request: ApiRequest) -> CoreCall:
        await self.configured(request)
        return CoreCall(operation="prompt_get", identifier=prompt_key(request.path_params["prompt_key"]))

    async def write_prompt(self, request: ApiRequest) -> CoreCall:
        await self.configured(request)
        key = prompt_key(request.path_params["prompt_key"])
        edit: Replace = request.body
        if edit.revision == 0:
            return CoreCall(operation="prompt_create", identifier=key, arguments=edit.content)
        return CoreCall(
            operation="artifact_replace",
            family="prompt",
            identifier=key,
            revision=positive_revision(str(edit.revision)),
            arguments=edit.content,
        )

    async def list_candidates(self, request: ApiRequest) -> CoreCall:
        await self.configured(request)
        arguments = {
            "status": query(request, "status", "pending"),
            "family": record_family(request.path_params["family"]),
            "candidate_kind": "artifact",
        }
        cursor = query(request, "cursor")
        if cursor:
            arguments["cursor"] = cursor
        return CoreCall(operation="candidates_list", arguments=arguments)

    async def read_candidate(self, request: ApiRequest) -> CoreCall:
        await self.configured(request)
        return CoreCall(operation="candidate_get", identifier=request.path_params["candidate_id"])

    async def decide(self, request: ApiRequest) -> CoreCall:
        await self.configured(request)
        decision: Decision = request.body
        identifier = request.path_params["candidate_id"]
        action = request.path_params["decision"]
        if action == "approve":
            return CoreCall(
                operation="candidate_approve",
                identifier=identifier,
                arguments={"expected_version": decision.expected_version},
            )
        if action == "reject" and decision.reason and decision.reason.strip():
            return CoreCall(
                operation="candidate_reject",
                identifier=identifier,
                arguments={"expected_version": decision.expected_version, "reason": decision.reason},
            )
        raise ApiError(422, "invalid_decision", "Enter a reason to reject a proposal.")


def positive_revision(value: str) -> int:
    if not value.isascii() or not value.isdecimal() or len(value) > 18 or int(value) < 1:
        raise ApiError(422, "invalid_revision", "The revision must be a positive integer.")
    return int(value)


def config_path() -> Path:
    config = os.environ.get("POWERCONTEXT_TEAM_MEMORY_CONFIG")
    return Path(config).expanduser().resolve() if config else powercontext_data_dir() / "team-memory.json"


async def setup(ctx: PluginContext) -> TeamMemory:
    return TeamMemory(ctx, await asyncio.to_thread(config_path))


SCOPE = "/scopes/{scope_id}"
ARTIFACT = SCOPE + "/artifacts/{family}/{artifact_id}"
CANDIDATE = SCOPE + "/candidates/{candidate_id}"
PROMPT = SCOPE + "/prompts/{prompt_key}"


def scoped(method, path, handler, model=None):
    return Route(
        method=method,
        path=path,
        handler=handler,
        scope_param="scope_id",
        access="scope.read",
        body="json" if model else "none",
        request_model=model,
    )


plugin = ApplicationPlugin(
    setup=setup,
    api=PluginApi(
        routes=(
            Route(method="GET", path="/spaces", handler="spaces", access="authenticated"),
            scoped("GET", SCOPE + "/settings", "settings"),
            scoped("PATCH", SCOPE + "/settings", "toggle", Toggle),
            scoped("GET", SCOPE + "/artifacts/{family}", "list_artifacts"),
            scoped("GET", ARTIFACT + "/revisions/{revision}", "read_artifact"),
            scoped("PUT", ARTIFACT, "write_artifact", Replace),
            scoped("GET", ARTIFACT + "/can-write", "can_write"),
            scoped("GET", PROMPT, "read_prompt"),
            scoped("PUT", PROMPT, "write_prompt", Replace),
            scoped("GET", SCOPE + "/review/{family}", "list_candidates"),
            scoped("GET", CANDIDATE, "read_candidate"),
            scoped("POST", CANDIDATE + "/{decision}", "decide", Decision),
        )
    ),
    pages=PluginPages(title={"en": "Team and project memory", "zh": "团队与项目记忆"}),
)
