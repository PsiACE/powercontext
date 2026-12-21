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

"""Run scheduled application plugins with the Server's existing background identity."""

from __future__ import annotations

import asyncio
import logging
import multiprocessing
import re
from contextlib import AsyncExitStack, suppress
from functools import partial
from multiprocessing.connection import Connection
from pathlib import Path
from threading import Lock
from typing import Annotated

import httpx
from fastapi import FastAPI
from pydantic import BaseModel, StringConstraints, ValidationError
from typing_extensions import override

from powercontext.artifacts import ArtifactRef
from powercontext.builtin.authz import (
    AccessAction,
    AccessAuditContext,
    PrincipalRef,
    ResourceRef,
    access_control_for_mode,
)
from powercontext.builtin.authz.errors import AccessControlError
from powercontext.builtin.persistence.database import AsyncDatabase
from powercontext.builtin.persistence.seekdb.profile import SeekDBConfig
from powercontext.builtin.plugins.executor import PluginWorkerSpec, open_plugin_profile
from powercontext.builtin.plugins.host_protocol import PipeChannel
from powercontext.builtin.plugins.manifest import PluginManifest, load_plugin
from powercontext.builtin.plugins.storage import open_plugin_storage
from powercontext.builtin.runtime.artifact_processing import SpawnArtifactProcessingWorkerLauncher
from powercontext.builtin.runtime.processing_contracts import (
    ArtifactProcessingWorkAssignment,
    ArtifactProcessingWorkerCompletion,
    ArtifactProcessingWorkerHandle,
)
from powercontext.builtin.runtime.processing_execution import InvocationAlreadyHandled, ScopeInvocation
from powercontext.client import PowerContextClient
from powercontext.client.errors import ServerResponseError
from powercontext.http._generated.operations import (
    CREATE_DREAM_RUN,
    GET_ARTIFACT,
    LIST_ARTIFACT_REVISIONS,
    LIST_ARTIFACTS,
    PUBLISH_ARTIFACT,
)
from powercontext.plugins import ApplicationPlugin, PluginContext
from powercontext.server.context import bind_internal_bridge, bind_principal, reset_internal_bridge, reset_principal

# This key addresses a plugin-wide scheduling intent, never a domain Scope.
APPLICATION_JOB_SCOPE = "@application"
_BASE_URL = "http://localhost"
_ROUTES = tuple(
    (operation.method, re.compile(re.sub(r"\\\{\w+\\\}", r"[^/]+", re.escape(operation.path))))
    for operation in (LIST_ARTIFACTS, LIST_ARTIFACT_REVISIONS, GET_ARTIFACT, PUBLISH_ARTIFACT, CREATE_DREAM_RUN)
)
_MAX_REQUEST_BYTES = 1024 * 1024
_CHECK_USER_SCOPE_READ = "check-user-scope-read"
_CHECK_USER_ARTIFACT_SHARE = "check-user-artifact-share"


class _UserAccessCheck(BaseModel):
    user_id: Annotated[str, StringConstraints(min_length=1, max_length=255)]
    artifact: ArtifactRef | None = None


async def start_application_worker(
    app: FastAPI,
    database: AsyncDatabase,
    principal: PrincipalRef | None,
    spec: PluginWorkerSpec,
    assignment: ArtifactProcessingWorkAssignment,
) -> ArtifactProcessingWorkerHandle:
    invocation = ScopeInvocation(assignment)
    async with database.transaction() as connection:
        await invocation.start(connection)
    parent, child = multiprocessing.get_context("spawn").Pipe()
    try:
        launcher = SpawnArtifactProcessingWorkerLauncher(partial(_run_application, spec, child))
        worker = await launcher.start(assignment)
    except BaseException:
        parent.close()
        raise
    finally:
        child.close()
    channel = PipeChannel(parent, name="application-core")
    bridge = asyncio.create_task(
        _serve_core(app, channel, principal, database, invocation), name=f"application-core-{assignment.worker_id}"
    )
    return _ApplicationWorker(worker, bridge, channel, database, invocation)


class _ApplicationWorker:
    def __init__(
        self,
        worker: ArtifactProcessingWorkerHandle,
        bridge: asyncio.Task[None],
        channel: PipeChannel,
        database: AsyncDatabase,
        invocation: ScopeInvocation,
    ) -> None:
        self.worker = worker
        self.bridge = bridge
        self.channel = channel
        self.database = database
        self.invocation = invocation

    async def wait(self) -> ArtifactProcessingWorkerCompletion:
        child_wait = asyncio.create_task(self.worker.wait())
        try:
            await asyncio.wait((child_wait, self.bridge), return_when=asyncio.FIRST_COMPLETED)
            if self.bridge.done():
                self.bridge.result()
            result = await child_wait
            await self.bridge
        finally:
            if not child_wait.done():
                child_wait.cancel()
            await asyncio.gather(child_wait, return_exceptions=True)
        await self.channel.close()
        with suppress(InvocationAlreadyHandled):
            async with self.database.transaction() as connection:
                await self.invocation.complete(connection, remaining_work=False)
        return result

    async def terminate(self) -> None:
        self.bridge.cancel()
        try:
            await self.worker.terminate()
        finally:
            await asyncio.gather(self.bridge, return_exceptions=True)
            await self.channel.close()


async def _serve_core(
    app: FastAPI,
    channel: PipeChannel,
    principal: PrincipalRef | None,
    database: AsyncDatabase,
    invocation: ScopeInvocation,
) -> None:
    identity_token = bind_principal(principal)
    bridge_token = bind_internal_bridge("background")
    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app, raise_app_exceptions=False), base_url=_BASE_URL
        ) as client:
            while True:
                method, target, body = await channel.recv()
                async with database.transaction() as connection:
                    await invocation.guard(connection)
                if method in {_CHECK_USER_SCOPE_READ, _CHECK_USER_ARTIFACT_SHARE}:
                    reply = await _check_user_access(app, principal, method, target, body)
                else:
                    reply = await _call_core(client, method, target, body)
                await channel.send((reply.status_code, reply.content))
    except (EOFError, BrokenPipeError, ConnectionResetError):
        pass
    finally:
        reset_internal_bridge(bridge_token)
        reset_principal(identity_token)


async def _check_user_access(
    app: FastAPI, actor: PrincipalRef | None, method: str, scope_id: str, body: bytes
) -> httpx.Response:
    if actor is None or len(scope_id) > 256 or len(body) > 4096:
        return httpx.Response(403)
    try:
        check = _UserAccessCheck.model_validate_json(body)
        access = access_control_for_mode(app.state.access_control, mode=app.state.access_mode)
        if access is None:
            return httpx.Response(403)
        if method == _CHECK_USER_ARTIFACT_SHARE and check.artifact is not None:
            resource = ResourceRef.artifact(
                scope_id, family=check.artifact.family, artifact_id=check.artifact.artifact_id
            )
            worker_action = action = AccessAction.ARTIFACT_SHARE
        elif method == _CHECK_USER_SCOPE_READ and check.artifact is None:
            resource = ResourceRef.scope(scope_id)
            worker_action, action = AccessAction.SCOPE_ADMIN, AccessAction.SCOPE_READ
        else:
            return httpx.Response(422)
        context = AccessAuditContext(transport="background", operation=f"plugin.{action.value}", actor=actor)
        if not (await access.check(actor, worker_action, resource, context=context)).allowed:
            return httpx.Response(404)
        decision = await access.check(
            PrincipalRef("user", check.user_id),
            action,
            resource,
            context=context,
        )
    except (AccessControlError, ValidationError):
        return httpx.Response(503)
    return httpx.Response(204 if decision.allowed else 403)


async def _call_core(client: httpx.AsyncClient, method: str, target: str, body: bytes) -> httpx.Response:
    if len(body) > _MAX_REQUEST_BYTES or len(target) > _MAX_REQUEST_BYTES:
        return httpx.Response(413)
    url = httpx.URL(target)
    if (
        not target.startswith("/")
        or url.host
        or url.fragment
        or any(segment in {".", ".."} or "\\" in segment for segment in url.path.split("/"))
        or not any(method == verb and route.fullmatch(url.path) for verb, route in _ROUTES)
    ):
        return httpx.Response(404)
    return await client.request(
        method, url, content=body, headers={"Content-Type": "application/json", "X-PowerContext-Dream-Contract": "2"}
    )


class _CoreTransport(httpx.AsyncBaseTransport):
    def __init__(self, connection: Connection) -> None:
        self.connection = connection
        self.lock = Lock()

    @override
    async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
        body = await request.aread()
        path = request.url.raw_path.decode("ascii")
        status, payload = await asyncio.to_thread(self._exchange, request.method, path, body)
        return httpx.Response(status, content=payload)

    async def user_can_read_scope(self, user_id: str, scope_id: str) -> bool:
        return await self._user_check(_CHECK_USER_SCOPE_READ, scope_id, _UserAccessCheck(user_id=user_id))

    async def user_can_share_artifact(self, user_id: str, scope_id: str, artifact: ArtifactRef) -> bool:
        return await self._user_check(
            _CHECK_USER_ARTIFACT_SHARE, scope_id, _UserAccessCheck(user_id=user_id, artifact=artifact)
        )

    async def _user_check(self, method: str, scope_id: str, check: _UserAccessCheck) -> bool:
        status, _ = await asyncio.to_thread(self._exchange, method, scope_id, check.model_dump_json().encode())
        if status not in {204, 403}:
            raise ServerResponseError(status_code=403 if status == 404 else status, request_id=None)
        return status == 204

    def _exchange(self, method: str, target: str, body: bytes) -> tuple[int, bytes]:
        with self.lock:
            self.connection.send((method, target, body))
            return self.connection.recv()


def _run_application(
    spec: PluginWorkerSpec, connection: Connection, _assignment: ArtifactProcessingWorkAssignment
) -> None:
    async def run() -> None:
        directory = Path(spec.directory)
        manifest = PluginManifest.model_validate(spec.manifest)
        active, declaration = load_plugin(directory, manifest.name)
        if active != manifest or not isinstance(declaration, ApplicationPlugin):
            raise ValueError("scheduled application declaration changed")  # noqa: TRY003
        async with AsyncExitStack() as resources:
            transport = _CoreTransport(connection)
            http = await resources.enter_async_context(httpx.AsyncClient(transport=transport))
            client = PowerContextClient(_BASE_URL, http_client=http)
            if declaration.run is not None:
                await declaration.run(client)
                return
            callback = declaration.run_with_context
            if callback is None:
                raise ValueError("scheduled application callback is unavailable")  # noqa: TRY003
            options = None
            if isinstance(spec.database, SeekDBConfig):
                profile = await resources.enter_async_context(open_plugin_profile(spec.database))
                options = profile.connection_options
            storage = await open_plugin_storage(
                spec.database, spec.storage_root, manifest.name, resources, connection_options=options
            )
            context = PluginContext(
                name=manifest.name,
                scope_id=None,
                plugin_dir=directory,
                logger=logging.getLogger(f"powercontext.plugin.{manifest.name}"),
                resources=resources,
                storage=storage,
                user_scope_read=transport.user_can_read_scope,
                user_artifact_share=transport.user_can_share_artifact,
            )
            await callback(client, context)

    with connection:
        asyncio.run(run())
