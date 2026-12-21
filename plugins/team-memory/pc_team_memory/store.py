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

"""The settings and processing progress shared by Dashboard and the application Worker."""

from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
    Column,
    DateTime,
    Integer,
    MetaData,
    String,
    Table,
    UniqueConstraint,
    delete,
    insert,
    select,
    update,
)
from sqlalchemy.dialects.mysql import DATETIME
from sqlalchemy.dialects.mysql import insert as mysql_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.engine import RowMapping
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncEngine
from sqlalchemy.schema import CreateTable

from powercontext.http import ArtifactAddress, ArtifactReference

from .config import (
    AutomationConfigurationError,
    ExperienceDelivery,
    SharedSpaceKind,
    SpaceKind,
    SpaceRegistration,
)

_METADATA = MetaData()


def _id(length: int):
    return String(length).with_variant(String(length, collation="utf8mb4_bin"), "mysql", "oceanbase")


def _date():
    return DateTime().with_variant(DATETIME(fsp=6), "mysql", "oceanbase")


_SHARED = Table(
    "shared_spaces",
    _METADATA,
    Column("scope_id", _id(256), primary_key=True),
    Column("kind", String(16), nullable=False),
)
_REGISTRATIONS = Table(
    "space_registrations",
    _METADATA,
    Column("request_key", _id(64), primary_key=True),
    Column("kind", String(16), nullable=False),
    Column("request_digest", _id(64), nullable=False),
    Column("scope_id", _id(256)),
)
_DELIVERIES = Table(
    "delivery_routes",
    _METADATA,
    Column("principal", _id(260), primary_key=True),
    Column("route_id", _id(64), primary_key=True),
    Column("source_scope_id", _id(256), nullable=False),
    Column("target_scope_id", _id(256), nullable=False),
    Column("enabled", Boolean, nullable=False),
    Column("enabled_at", _date()),
    Column("delivered_at", _date()),
    Column("blocked_for", _date()),
    Column("version", Integer, nullable=False),
)
_DREAM = Table(
    "dream_settings",
    _METADATA,
    Column("scope_id", _id(256), primary_key=True),
    Column("derive_skill", Boolean, nullable=False),
)
_CHECKPOINTS = Table(
    "checkpoints",
    _METADATA,
    Column("stream", _id(128), primary_key=True),
    Column("subject", _id(256), primary_key=True),
    Column("position", BigInteger, nullable=False),
)
_PENDING = Table(
    "pending_derivations",
    _METADATA,
    Column("sequence", BigInteger().with_variant(Integer(), "sqlite"), primary_key=True, autoincrement=True),
    Column("scope_id", _id(256), nullable=False),
    Column("artifact_id", _id(128), nullable=False),
    Column("revision", BigInteger, nullable=False),
    UniqueConstraint("scope_id", "artifact_id", "revision"),
)
_PENDING_KEY = ("scope_id", "artifact_id", "revision")
_ROUTE_FIELDS = (
    _DELIVERIES.c.principal,
    _DELIVERIES.c.source_scope_id,
    _DELIVERIES.c.target_scope_id,
    _DELIVERIES.c.enabled,
    _DELIVERIES.c.enabled_at,
)
_REGISTRATION_FIELDS = (_REGISTRATIONS.c.kind, _REGISTRATIONS.c.request_digest, _REGISTRATIONS.c.scope_id)


def _timestamp(value: datetime | None) -> datetime | None:
    """Persist naive UTC on every backend and restore timezone information on read."""
    return None if value is None else value.astimezone(UTC).replace(tzinfo=None)


def _utc(value: datetime | None) -> datetime | None:
    return None if value is None else value.replace(tzinfo=UTC)


def _delivery_model(row: RowMapping) -> ExperienceDelivery:
    return ExperienceDelivery.model_validate({**row, "enabled_at": _utc(row["enabled_at"])})


def _delivery_identity(principal: str, route_id: str):
    return (_DELIVERIES.c.principal == principal, _DELIVERIES.c.route_id == route_id)


def _delivery_values(rule: ExperienceDelivery, version: int):
    return {
        **rule.model_dump(),
        "route_id": rule.route_id,
        "enabled_at": _timestamp(rule.enabled_at),
        "version": version,
    }


async def _insert_if_missing(connection, table, values, keys):
    if connection.dialect.name == "sqlite":
        statement = sqlite_insert(table).values(**values).on_conflict_do_nothing(index_elements=keys)
    else:
        statement = mysql_insert(table).values(**values).on_duplicate_key_update(**{keys[0]: table.c[keys[0]]})
    await connection.execute(statement)


class TeamMemoryStore:
    def __init__(self, engine: AsyncEngine) -> None:
        self.engine = engine

    async def initialize(self) -> None:
        async with self.engine.begin() as connection:
            for table in _METADATA.sorted_tables:
                await connection.execute(CreateTable(table, if_not_exists=True))

    async def deliveries(self, principal: str | None = None) -> tuple[ExperienceDelivery, ...]:
        statement = select(*_ROUTE_FIELDS)
        if principal is not None:
            statement = statement.where(_DELIVERIES.c.principal == principal)
        async with self.engine.connect() as connection:
            rows = await connection.execute(statement.order_by(_DELIVERIES.c.principal, _DELIVERIES.c.route_id))
            return tuple(_delivery_model(row) for row in rows.mappings())

    async def delivery_active(self, rule: ExperienceDelivery) -> bool:
        async with self.engine.connect() as connection:
            row = (
                (
                    await connection.execute(
                        select(*_ROUTE_FIELDS).where(
                            *_delivery_identity(rule.principal, rule.route_id),
                            _DELIVERIES.c.target_scope_id.in_(select(_SHARED.c.scope_id)),
                        )
                    )
                )
                .mappings()
                .one_or_none()
            )
            return row is not None and _delivery_model(row) == rule

    async def delivery(self, principal: str, route_id: str) -> ExperienceDelivery:
        async with self.engine.connect() as connection:
            row = (
                (await connection.execute(select(*_ROUTE_FIELDS).where(*_delivery_identity(principal, route_id))))
                .mappings()
                .one_or_none()
            )
            if row is None:
                raise AutomationConfigurationError("rule_not_found")
            return _delivery_model(row)

    async def add_delivery(self, *, principal: str, source_scope_id: str, target_scope_id: str) -> ExperienceDelivery:
        rule = ExperienceDelivery(
            principal=principal,
            source_scope_id=source_scope_id,
            target_scope_id=target_scope_id,
            enabled=True,
            enabled_at=datetime.now(UTC),
        )
        try:
            async with self.engine.begin() as connection:
                await connection.execute(insert(_DELIVERIES).values(**_delivery_values(rule, 1)))
        except IntegrityError:
            existing = await self.delivery(principal, rule.route_id)
            if not existing.enabled:
                raise AutomationConfigurationError("conflict") from None
            return existing
        return rule

    async def remove_delivery(self, principal: str, route_id: str) -> None:
        async with self.engine.begin() as connection:
            result = await connection.execute(delete(_DELIVERIES).where(*_delivery_identity(principal, route_id)))
            if not result.rowcount:
                raise AutomationConfigurationError("rule_not_found")

    async def set_delivery_enabled(
        self, principal: str, route_id: str, *, enabled: bool, expected_enabled: bool
    ) -> None:
        identity = _delivery_identity(principal, route_id)
        async with self.engine.begin() as connection:
            row = (
                await connection.execute(select(_DELIVERIES.c.enabled, _DELIVERIES.c.version).where(*identity))
            ).one_or_none()
            if row is None:
                raise AutomationConfigurationError("rule_not_found")
            if row.enabled != expected_enabled:
                raise AutomationConfigurationError("conflict")
            if row.enabled == enabled:
                return
            result = await connection.execute(
                update(_DELIVERIES)
                .where(*identity, _DELIVERIES.c.version == row.version)
                .values(
                    version=row.version + 1,
                    enabled=enabled,
                    blocked_for=None,
                    enabled_at=datetime.now(UTC).replace(tzinfo=None) if enabled else None,
                )
            )
            if not result.rowcount:
                raise AutomationConfigurationError("conflict")

    async def delivery_results(self, principal: str) -> dict[str, tuple[datetime | None, datetime | None]]:
        async with self.engine.connect() as connection:
            rows = await connection.execute(
                select(_DELIVERIES.c.route_id, _DELIVERIES.c.delivered_at, _DELIVERIES.c.blocked_for).where(
                    _DELIVERIES.c.principal == principal
                )
            )
            return {key: (_utc(delivered), _utc(blocked)) for key, delivered, blocked in rows}

    async def mark_source_blocked(self, rule: ExperienceDelivery) -> None:
        blocked_for = _timestamp(rule.enabled_at)
        async with self.engine.begin() as connection:
            await connection.execute(
                update(_DELIVERIES)
                .where(
                    *_delivery_identity(rule.principal, rule.route_id),
                    _DELIVERIES.c.enabled_at == blocked_for,
                    (_DELIVERIES.c.blocked_for.is_(None) | (_DELIVERIES.c.blocked_for != blocked_for)),
                )
                .values(blocked_for=blocked_for)
            )

    async def dream_scopes(self) -> tuple[str, ...]:
        async with self.engine.connect() as connection:
            scopes = await connection.scalars(
                select(_DREAM.c.scope_id).where(
                    _DREAM.c.derive_skill.is_(True), _DREAM.c.scope_id.in_(select(_SHARED.c.scope_id))
                )
            )
            return tuple(scopes)

    async def dream_enabled(self, scope_id: str) -> bool:
        async with self.engine.connect() as connection:
            return bool(await connection.scalar(select(_DREAM.c.derive_skill).where(_DREAM.c.scope_id == scope_id)))

    async def set_dream_enabled(self, *, scope_id: str, enabled: bool, expected_enabled: bool) -> None:
        if enabled == expected_enabled:
            if await self.dream_enabled(scope_id) != expected_enabled:
                raise AutomationConfigurationError("conflict")
            return
        async with self.engine.begin() as connection:
            if enabled:
                try:
                    await connection.execute(insert(_DREAM).values(scope_id=scope_id, derive_skill=True))
                except IntegrityError as error:
                    raise AutomationConfigurationError("conflict") from error
            else:
                result = await connection.execute(delete(_DREAM).where(_DREAM.c.scope_id == scope_id))
                if not result.rowcount:
                    raise AutomationConfigurationError("conflict")

    async def shared_spaces(self, scope_ids: tuple[str, ...]) -> dict[str, SharedSpaceKind]:
        if not scope_ids:
            return {}
        async with self.engine.connect() as connection:
            rows = await connection.execute(
                select(_SHARED.c.scope_id, _SHARED.c.kind).where(_SHARED.c.scope_id.in_(scope_ids))
            )
            return dict(rows.tuples().all())

    async def shared_page(self, cursor: str, limit: int) -> list[tuple[str, SharedSpaceKind]]:
        async with self.engine.connect() as connection:
            rows = await connection.execute(
                select(_SHARED.c.scope_id, _SHARED.c.kind)
                .where(_SHARED.c.scope_id > cursor)
                .order_by(_SHARED.c.scope_id)
                .limit(limit)
            )
            return list(rows.tuples().all())

    async def reserve_space(self, *, key: str, kind: SpaceKind, request_digest: str) -> SpaceRegistration:
        pending = SpaceRegistration(kind=kind, request_digest=request_digest)
        identity = _REGISTRATIONS.c.request_key == key
        async with self.engine.begin() as connection:
            await _insert_if_missing(
                connection, _REGISTRATIONS, {"request_key": key, **pending.model_dump()}, ("request_key",)
            )
            row = (await connection.execute(select(*_REGISTRATION_FIELDS).where(identity))).mappings().one()
            registration = SpaceRegistration.model_validate(row)
            if registration.kind != kind or registration.request_digest != request_digest:
                raise AutomationConfigurationError("conflict")
            return registration

    async def register_space(self, *, key: str, scope_id: str) -> None:
        identity = _REGISTRATIONS.c.request_key == key
        async with self.engine.begin() as connection:
            # Lock the registration before reading it, including on SQLite.
            await connection.execute(update(_REGISTRATIONS).where(identity).values(request_key=key))
            row = (await connection.execute(select(*_REGISTRATION_FIELDS).where(identity))).mappings().one()
            registration = SpaceRegistration.model_validate(row)
            if registration.scope_id == scope_id:
                return
            if registration.scope_id is not None:
                raise AutomationConfigurationError("conflict")
            if registration.kind != "personal":
                await self._register_shared(connection, scope_id, registration.kind)
            await connection.execute(update(_REGISTRATIONS).where(identity).values(scope_id=scope_id))

    async def register_existing_space(self, scope_id: str, kind: SharedSpaceKind) -> None:
        async with self.engine.begin() as connection:
            await self._register_shared(connection, scope_id, kind)

    async def _register_shared(self, connection, scope_id: str, kind: SharedSpaceKind) -> None:
        await _insert_if_missing(connection, _SHARED, {"scope_id": scope_id, "kind": kind}, ("scope_id",))
        actual = await connection.scalar(select(_SHARED.c.kind).where(_SHARED.c.scope_id == scope_id))
        if actual != kind:
            raise AutomationConfigurationError("conflict")

    async def checkpoint(self, stream: str, subject: str) -> int:
        async with self.engine.connect() as connection:
            return (
                await connection.scalar(
                    select(_CHECKPOINTS.c.position).where(
                        _CHECKPOINTS.c.stream == stream,
                        _CHECKPOINTS.c.subject == subject,
                    )
                )
            ) or 0

    async def advance(
        self,
        stream: str,
        subject: str,
        position: int,
        *,
        derive: ArtifactAddress | None = None,
        delivered: ExperienceDelivery | None = None,
    ) -> None:
        async with self.engine.begin() as connection:
            await _insert_if_missing(
                connection, _CHECKPOINTS, {"stream": stream, "subject": subject, "position": 0}, ("stream", "subject")
            )
            changed = await connection.execute(
                update(_CHECKPOINTS)
                .where(
                    _CHECKPOINTS.c.stream == stream,
                    _CHECKPOINTS.c.subject == subject,
                    _CHECKPOINTS.c.position < position,
                )
                .values(position=position)
            )
            if changed.rowcount and delivered is not None:
                await connection.execute(
                    update(_DELIVERIES)
                    .where(
                        *_delivery_identity(delivered.principal, delivered.route_id),
                        _DELIVERIES.c.enabled_at == _timestamp(delivered.enabled_at),
                    )
                    .values(delivered_at=datetime.now(UTC).replace(tzinfo=None), blocked_for=None)
                )
            if changed.rowcount and derive is not None:
                await _insert_if_missing(
                    connection, _PENDING, _pending_values(derive.scope_id, derive.artifact), _PENDING_KEY
                )

    async def pending(self, scope_id: str, limit: int) -> tuple[ArtifactReference, ...]:
        async with self.engine.connect() as connection:
            rows = await connection.execute(
                select(_PENDING.c.artifact_id, _PENDING.c.revision)
                .where(_PENDING.c.scope_id == scope_id)
                .order_by(_PENDING.c.sequence)
                .limit(limit)
            )
            return tuple(
                ArtifactReference(family="experience", artifact_id=artifact, revision=revision)
                for artifact, revision in rows
            )

    async def complete_derivation(self, scope_id: str, artifact: ArtifactReference, key: str) -> None:
        async with self.engine.begin() as connection:
            await _insert_if_missing(
                connection, _CHECKPOINTS, {"stream": "dream", "subject": key, "position": 1}, ("stream", "subject")
            )
            values = _pending_values(scope_id, artifact)
            await connection.execute(
                delete(_PENDING).where(*(_PENDING.c[name] == value for name, value in values.items()))
            )


def _pending_values(scope_id: str, artifact: ArtifactReference):
    return {"scope_id": scope_id, "artifact_id": artifact.artifact_id, "revision": artifact.revision}
