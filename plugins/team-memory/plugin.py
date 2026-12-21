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

from hashlib import sha256
from typing import Annotated, Literal

from pc_team_memory.automation import run_cycle
from pc_team_memory.config import AutomationConfigurationError, ScopeId, SharedSpaceKind, SpaceKind
from pc_team_memory.store import TeamMemoryStore
from pydantic import BaseModel, ConfigDict, Field, JsonValue, StringConstraints
from sqlalchemy.exc import SQLAlchemyError

from powercontext.client import PowerContextClient
from powercontext.http import AccessRole, AccessSubject, CreateDreamRunRequest, RevokeAccessBindingRequest
from powercontext.plugins import (
    AccessDenied,
    ApiError,
    ApiRequest,
    ApplicationPlugin,
    CoreCall,
    Interval,
    PluginApi,
    PluginContext,
    PluginPages,
    Route,
)

OPERATIONS = ("refine_experience", "derive_skill", "revise_skill")
PROMPTS = frozenset(f"dream.{operation}" for operation in OPERATIONS)


class Toggle(BaseModel):
    kind: Literal["dream"]
    key: str
    enabled: bool
    expected: bool


class DeliveryDraft(BaseModel):
    model_config = ConfigDict(extra="forbid")

    source_scope_id: ScopeId
    target_scope_id: ScopeId


class DeliveryToggle(BaseModel):
    enabled: bool
    expected: bool


SpaceTitle = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=256)]
SpaceSummary = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]
CreationKey = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=256)]


class CreateSpace(BaseModel):
    model_config = ConfigDict(extra="forbid")

    kind: SharedSpaceKind
    title: SpaceTitle
    summary: SpaceSummary
    idempotency_key: CreationKey


class UpdateSpace(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: SpaceTitle
    summary: SpaceSummary
    expected_version: int = Field(strict=True, ge=1)


class ScopeBeneficiary(BaseModel):
    model_config = ConfigDict(extra="forbid")

    user_id: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=255)]


class CreatePersonalSpace(ScopeBeneficiary):
    title: SpaceTitle
    summary: SpaceSummary
    idempotency_key: CreationKey


class SharedSpace(BaseModel):
    kind: SharedSpaceKind


class MemberGrant(BaseModel):
    model_config = ConfigDict(extra="forbid")

    subject: AccessSubject
    role: AccessRole
    idempotency_key: str = Field(min_length=1, max_length=255)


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


class TeamMemory:
    def __init__(self, ctx: PluginContext, store: TeamMemoryStore) -> None:
        self.ctx = ctx
        self.store = store

    async def spaces(self, request: ApiRequest):
        cursor = query(request, "cursor")
        if len(cursor) > 256:
            raise ApiError(422, "invalid_cursor", "The workspace cursor is invalid.")
        limit = 50
        items = []
        while True:
            rows = await self.store.shared_page(cursor, limit)
            visible = await self.ctx.scopes.readable(tuple(scope for scope, _ in rows))
            for scope, kind in rows:
                if scope in visible and (descriptor := await self.ctx.scopes.get(scope)) is not None:
                    if len(items) == limit:
                        return {"items": items, "next_cursor": items[-1]["scope_id"]}
                    items.append({**descriptor.model_dump(mode="json"), "kind": kind})
            if len(rows) < limit:
                return {"items": items, "next_cursor": None}
            cursor = rows[-1][0]

    async def space(self, request: ApiRequest):
        scope = request.path_params["scope_id"]
        kind = await self._require_shared(scope)
        descriptor = await self.ctx.scopes.get(scope)
        if descriptor is None:
            raise ApiError(404, "scope_not_found", "The Scope is unavailable.")
        return {**descriptor.model_dump(mode="json"), "kind": kind}

    async def update_space(self, request: ApiRequest) -> CoreCall:
        await self._require_shared_admin(request)
        update: UpdateSpace = request.body
        return CoreCall(operation="scope_update_metadata", arguments=update.model_dump(mode="json"))

    async def organization(self, request: ApiRequest):
        ids = tuple(dict.fromkeys(request.query.get("scope_id", ())))
        if len(ids) > 50 or any(not item.strip() or len(item) > 256 for item in ids):
            raise ApiError(422, "invalid_scope_selection", "Select up to 50 Scopes.")
        kinds: dict[str, str] = dict(await self.store.shared_spaces(ids))
        visible = await self.ctx.scopes.readable(tuple(scope for scope in ids if scope in kinds))
        return {
            "kinds": {scope: kinds[scope] for scope in visible},
            "can_create": await self.ctx.allowed("server.admin"),
        }

    async def create_space(self, request: ApiRequest):
        await self.ctx.require("server.admin")
        draft: CreateSpace = request.body
        key, registration = await self._reserve_creation(request.caller.principal_id, draft, draft.kind)
        if registration.scope_id is None:
            scope = await self.ctx.scopes.create(
                title=draft.title,
                summary=draft.summary,
                idempotency_key=key,
                grant_creator_read=True,
            )
            await self._write_settings(self.store.register_space, key=key, scope_id=scope.scope_id)
        else:
            scope = await self.ctx.scopes.get(registration.scope_id)
            if scope is None:
                raise ApiError(404, "scope_not_found", "The registered Scope is unavailable.")
        return {**scope.model_dump(mode="json"), "kind": draft.kind}

    async def create_personal_space(self, request: ApiRequest):
        await self.ctx.require("server.admin")
        self._require_user_grants()
        draft: CreatePersonalSpace = request.body
        key, registration = await self._reserve_creation(request.caller.principal_id, draft, "personal")
        scope_id = registration.scope_id
        if scope_id is None:
            scope = await self.ctx.scopes.create(title=draft.title, summary=draft.summary, idempotency_key=key)
            scope_id = scope.scope_id
            await self._grant_scope(scope_id, draft.user_id)
            await self._write_settings(self.store.register_space, key=key, scope_id=scope_id)
        return {"scope_id": scope_id, "kind": "personal"}

    async def personal_subjects(self, request: ApiRequest) -> CoreCall:
        await self.ctx.require("server.admin")
        self._require_user_grants()
        return CoreCall(operation="server_user_search", arguments={"query": query(request, "q")})

    async def _reserve_creation(self, principal: str, draft: CreateSpace | CreatePersonalSpace, kind: SpaceKind):
        key = sha256(f"{principal}\0{draft.idempotency_key}".encode()).hexdigest()
        digest = sha256(draft.model_dump_json(exclude={"idempotency_key"}).encode()).hexdigest()
        registration = await self._write_settings(self.store.reserve_space, key=key, kind=kind, request_digest=digest)
        return key, registration

    async def register_space(self, request: ApiRequest):
        scope = request.path_params["scope_id"]
        await self.ctx.require("server.admin")
        await self.ctx.require("scope.admin", scope)
        descriptor = await self.ctx.scopes.get(scope)
        if descriptor is None:
            raise ApiError(404, "scope_not_found", "The Scope is unavailable.")
        kind = request.body.kind
        await self._write_settings(self.store.register_existing_space, scope, kind)
        return {**descriptor.model_dump(mode="json"), "kind": kind}

    async def grant_existing_scope(self, request: ApiRequest) -> None:
        scope = request.path_params["scope_id"]
        await self.ctx.require("server.admin")
        self._require_user_grants()
        await self.ctx.require("scope.admin", scope)
        if await self.ctx.scopes.get(scope) is None:
            raise ApiError(404, "scope_not_found", "The Scope is unavailable.")
        await self._grant_scope(scope, request.body.user_id)

    def _require_user_grants(self) -> None:
        if not self.ctx.scopes.user_grants_available:
            raise AccessDenied("scope.admin")

    async def _grant_scope(self, scope: str, user_id: str) -> None:
        key = sha256(f"{scope}\0user:{user_id}".encode()).hexdigest()
        for role in ("scope.contributor", "scope.admin"):
            await self.ctx.scopes.grant_user(
                scope, user_id, role=role, idempotency_key=f"team-memory:personal:{key}:{role}"
            )

    async def delivery_sources(self, request: ApiRequest) -> CoreCall:
        cursor = query(request, "cursor")
        return CoreCall(operation="scope_list", arguments={"cursor": cursor, "action": "scope.admin"})

    async def my_deliveries(self, request: ApiRequest):
        principal = request.caller.principal_id
        dashboard_scope = query(request, "scope_id")
        if len(dashboard_scope) > 256 or dashboard_scope != dashboard_scope.strip():
            raise ApiError(422, "invalid_scope_selection", "Select a valid Dashboard Scope.")
        can_create = await self.ctx.allowed("server.admin")
        can_create_personal = can_create and self.ctx.scopes.user_grants_available
        context_scope = None
        if dashboard_scope and await self.ctx.allowed("scope.read", dashboard_scope):
            descriptor = await self.ctx.scopes.get(dashboard_scope)
            if descriptor is not None:
                context_scope = {
                    **descriptor.model_dump(mode="json"),
                    "can_manage": can_create and await self.ctx.allowed("scope.admin", dashboard_scope),
                    "is_shared": bool(await self.store.shared_spaces((dashboard_scope,))),
                }
        rules = await self.store.deliveries(principal)
        results = await self.store.delivery_results(principal)
        ids = tuple(dict.fromkeys(scope for rule in rules for scope in (rule.source_scope_id, rule.target_scope_id)))
        visible = await self.ctx.scopes.readable(ids)
        catalog = {}
        for scope in visible:
            item = await self.ctx.scopes.get(scope)
            if item is not None:
                catalog[scope] = item.title
        shared = await self.store.shared_spaces(ids)
        items = []
        for rule in rules:
            delivered_at, blocked_for = results.get(rule.route_id, (None, None))
            target_available = (
                rule.target_scope_id in catalog
                and rule.target_scope_id in shared
                and await self.ctx.user_can_read_scope(principal.removeprefix("user:"), rule.target_scope_id)
            )
            blocked = bool(rule.enabled_at) and blocked_for == rule.enabled_at
            items.append({
                "route_id": rule.route_id,
                "source_scope_id": rule.source_scope_id,
                "source_title": catalog.get(rule.source_scope_id),
                "source_is_shared": rule.source_scope_id in shared if rule.source_scope_id in catalog else None,
                "target_scope_id": rule.target_scope_id,
                "target_title": catalog.get(rule.target_scope_id),
                "enabled": rule.enabled,
                "available": target_available and rule.source_scope_id in catalog,
                "paused": rule.enabled and (not target_available or blocked),
                "delivered_at": None if delivered_at is None else delivered_at.isoformat(),
            })
        return {
            "can_create": can_create,
            "can_create_personal": can_create_personal,
            "context_scope": context_scope,
            "items": items,
        }

    async def settings(self, request: ApiRequest):
        scope = request.path_params["scope_id"]
        await self._require_shared(scope)
        if not await self.ctx.allowed("scope.admin", scope):
            return {"can_manage": False}
        return {"can_manage": True, "dreams": {"derive_skill": await self.store.dream_enabled(scope)}}

    async def _require_shared(self, scope: str) -> SharedSpaceKind:
        kind = (await self.store.shared_spaces((scope,))).get(scope)
        if kind is None:
            raise ApiError(404, "shared_space_not_found", "This Scope is outside the shared space directory.")
        return kind

    async def _require_delivery(self, principal: str, source: str, target: str) -> None:
        if not principal.startswith("user:"):
            raise AccessDenied("user")
        if source == target:
            raise ApiError(422, "same_scope", "Select distinct source and target Scopes.")
        await self.ctx.require("scope.admin", source)
        if source not in await self.ctx.scopes.readable((source,)):
            raise AccessDenied("scope.read")
        if target not in await self.store.shared_spaces((target,)) or target not in await self.ctx.scopes.readable((
            target,
        )):
            raise ApiError(404, "target_not_found", "The destination is not an available team or project.")
        if not await self.ctx.user_can_read_scope(principal.removeprefix("user:"), target):
            raise ApiError(422, "unattended_read_required", "Automatic delivery requires individual read access.")

    async def _write_settings(self, mutation, *args, **kwargs):
        try:
            return await mutation(*args, **kwargs)
        except AutomationConfigurationError as error:
            status = 409 if error.code == "conflict" else 404
            raise ApiError(status, error.code, "The setting changed or is unavailable. Refresh and retry.") from error
        except (SQLAlchemyError, ValueError) as error:
            raise ApiError(409, "configuration_unavailable", "Team memory configuration is unavailable.") from error

    async def create_delivery(self, request: ApiRequest):
        principal = request.caller.principal_id
        draft: DeliveryDraft = request.body
        await self._require_delivery(principal, draft.source_scope_id, draft.target_scope_id)
        rule = await self._write_settings(
            self.store.add_delivery,
            principal=principal,
            source_scope_id=draft.source_scope_id,
            target_scope_id=draft.target_scope_id,
        )
        return {"route_id": rule.route_id}

    async def delete_delivery(self, request: ApiRequest) -> None:
        await self._write_settings(
            self.store.remove_delivery, request.caller.principal_id, request.path_params["route_id"]
        )

    async def toggle_delivery(self, request: ApiRequest) -> None:
        principal = request.caller.principal_id
        route_id = request.path_params["route_id"]
        change: DeliveryToggle = request.body
        if change.enabled:
            rule = await self._write_settings(self.store.delivery, principal, route_id)
            await self._require_delivery(principal, rule.source_scope_id, rule.target_scope_id)
        await self._write_settings(
            self.store.set_delivery_enabled,
            principal,
            route_id,
            enabled=change.enabled,
            expected_enabled=change.expected,
        )

    async def toggle(self, request: ApiRequest):
        scope = request.path_params["scope_id"]
        change: Toggle = request.body
        expected = {"enabled": change.enabled, "expected_enabled": change.expected}
        await self._require_shared_admin(request)
        if change.key != "derive_skill":
            raise ApiError(422, "invalid_operation", "Only automatic Skill derivation can be configured.")
        await self._write_settings(self.store.set_dream_enabled, scope_id=scope, **expected)
        return await self.settings(request)

    async def submit_dream(self, request: ApiRequest) -> CoreCall:
        await self._require_shared(request.path_params["scope_id"])
        submission: CreateDreamRunRequest = request.body
        if submission.operation not in OPERATIONS:
            raise ApiError(422, "invalid_operation", "This Dream operation is unavailable in team memory.")
        return CoreCall(operation="dream_create", arguments=submission.model_dump(mode="json", exclude_unset=True))

    async def experience_dream_progress(self, request: ApiRequest) -> CoreCall:
        await self._require_shared(request.path_params["scope_id"])
        operation = query(request, "operation")
        if operation not in {"derive_skill", "refine_experience"}:
            raise ApiError(422, "invalid_operation", "This Dream operation does not apply to an Experience.")
        return CoreCall(
            operation="dream_artifact_progress",
            family="experience",
            identifier=request.path_params["artifact_id"],
            revision=positive_revision(request.path_params["revision"]),
            arguments={"operation": operation, "target_only": operation == "refine_experience"},
        )

    async def _require_shared_admin(self, request: ApiRequest) -> None:
        scope = request.path_params["scope_id"]
        await self._require_shared(scope)
        await self.ctx.require("scope.admin", scope)

    async def member_roles(self, request: ApiRequest) -> CoreCall:
        await self._require_shared_admin(request)
        return CoreCall(operation="scope_roles")

    async def members(self, request: ApiRequest) -> CoreCall:
        await self._require_shared_admin(request)
        cursor = query(request, "cursor")
        return CoreCall(operation="scope_bindings_list", arguments={"cursor": cursor} if cursor else {})

    async def member_subjects(self, request: ApiRequest) -> CoreCall:
        await self._require_shared_admin(request)
        return CoreCall(operation="scope_subject_search", arguments={"query": query(request, "q")})

    async def add_member(self, request: ApiRequest) -> CoreCall:
        await self._require_shared_admin(request)
        grant: MemberGrant = request.body
        return CoreCall(operation="scope_binding_create", arguments=grant.model_dump(mode="json"))

    async def remove_member_binding(self, request: ApiRequest) -> CoreCall:
        await self._require_shared_admin(request)
        revoke: RevokeAccessBindingRequest = request.body
        return CoreCall(operation="scope_binding_revoke", arguments=revoke.model_dump(mode="json"))

    async def list_artifacts(self, request: ApiRequest) -> CoreCall:
        await self._require_shared(request.path_params["scope_id"])
        cursor = query(request, "cursor")
        search = query(request, "q").strip()
        if len(search) > 2000:
            raise ApiError(422, "invalid_query", "The search query is too long.")
        return CoreCall(
            operation="artifact_list",
            family=record_family(request.path_params["family"]),
            arguments={"query": search, "cursor": cursor, "preview": query(request, "preview") == "true"},
        )

    async def read_artifact(self, request: ApiRequest) -> CoreCall:
        path = request.path_params
        await self._require_shared(path["scope_id"])
        return CoreCall(
            operation="artifact_revision",
            family=record_family(path["family"]),
            identifier=path["artifact_id"],
            revision=positive_revision(path["revision"]),
        )

    async def write_artifact(self, request: ApiRequest) -> CoreCall:
        path = request.path_params
        await self._require_shared(path["scope_id"])
        edit: Replace = request.body
        return CoreCall(
            operation="artifact_replace",
            family=record_family(path["family"]),
            identifier=path["artifact_id"],
            revision=positive_revision(str(edit.revision)),
            arguments=edit.content,
        )

    async def can_write(self, request: ApiRequest) -> CoreCall:
        path = request.path_params
        await self._require_shared(path["scope_id"])
        return CoreCall(
            operation="artifact_can_write",
            family=record_family(path["family"]),
            identifier=path["artifact_id"],
        )

    async def read_prompt(self, request: ApiRequest) -> CoreCall:
        await self._require_shared_admin(request)
        return CoreCall(operation="prompt_get", identifier=prompt_key(request.path_params["prompt_key"]))

    async def write_prompt(self, request: ApiRequest) -> CoreCall:
        await self._require_shared_admin(request)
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
        await self._require_shared(request.path_params["scope_id"])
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
        await self._require_shared(request.path_params["scope_id"])
        return CoreCall(operation="candidate_get", identifier=request.path_params["candidate_id"])

    async def decide(self, request: ApiRequest) -> CoreCall:
        await self._require_shared(request.path_params["scope_id"])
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


async def upgrade(ctx: PluginContext) -> None:
    await TeamMemoryStore(ctx.storage.engine()).initialize()


async def setup(ctx: PluginContext) -> TeamMemory:
    return TeamMemory(ctx, TeamMemoryStore(ctx.storage.engine()))


async def automate(client: PowerContextClient, ctx: PluginContext) -> None:
    report = await run_cycle(
        client, TeamMemoryStore(ctx.storage.engine()), ctx.user_can_read_scope, ctx.user_can_share_artifact
    )
    if report.failures:
        raise RuntimeError("; ".join(sorted(set(report.failures))))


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
    upgrade=upgrade,
    schedule=Interval(seconds=60),
    run_with_context=automate,
    api=PluginApi(
        routes=(
            Route(method="GET", path="/spaces", handler="spaces", access="authenticated"),
            Route(
                method="POST",
                path="/spaces",
                handler="create_space",
                access="authenticated",
                body="json",
                request_model=CreateSpace,
            ),
            Route(method="GET", path="/organization", handler="organization", access="authenticated"),
            Route(method="GET", path="/personal-subjects", handler="personal_subjects", access="authenticated"),
            Route(
                method="POST",
                path="/personal-spaces",
                handler="create_personal_space",
                access="authenticated",
                body="json",
                request_model=CreatePersonalSpace,
            ),
            Route(method="GET", path="/delivery-sources", handler="delivery_sources", access="authenticated"),
            Route(method="GET", path="/deliveries", handler="my_deliveries", access="authenticated"),
            Route(
                method="POST",
                path="/deliveries",
                handler="create_delivery",
                access="authenticated",
                body="json",
                request_model=DeliveryDraft,
            ),
            Route(
                method="PATCH",
                path="/deliveries/{route_id}",
                handler="toggle_delivery",
                access="authenticated",
                body="json",
                request_model=DeliveryToggle,
            ),
            Route(method="DELETE", path="/deliveries/{route_id}", handler="delete_delivery", access="authenticated"),
            scoped("GET", SCOPE, "space"),
            scoped("PUT", SCOPE, "update_space", UpdateSpace),
            scoped("PUT", SCOPE + "/shared-space", "register_space", SharedSpace),
            scoped("PUT", SCOPE + "/scope-grants", "grant_existing_scope", ScopeBeneficiary),
            scoped("GET", SCOPE + "/member-roles", "member_roles"),
            scoped("GET", SCOPE + "/member-subjects", "member_subjects"),
            scoped("GET", SCOPE + "/members", "members"),
            scoped("POST", SCOPE + "/members", "add_member", MemberGrant),
            scoped("POST", SCOPE + "/members/revoke", "remove_member_binding", RevokeAccessBindingRequest),
            scoped("GET", SCOPE + "/settings", "settings"),
            scoped("PATCH", SCOPE + "/settings", "toggle", Toggle),
            scoped("POST", SCOPE + "/dreams", "submit_dream", CreateDreamRunRequest),
            scoped(
                "GET",
                SCOPE + "/artifacts/experience/{artifact_id}/revisions/{revision}/dreams",
                "experience_dream_progress",
            ),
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
