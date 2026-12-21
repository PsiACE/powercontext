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

"""Team memory settings and delivery identity."""

from __future__ import annotations

import json
from hashlib import sha256
from typing import Annotated, Literal, Self

from pydantic import AwareDatetime, BaseModel, ConfigDict, StringConstraints, model_validator

ScopeId = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=256)]
SharedSpaceKind = Literal["team", "project"]
SpaceKind = Literal["team", "project", "personal"]


class _ConfigurationModel(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, hide_input_in_errors=True)


class ExperienceDelivery(_ConfigurationModel):
    principal: str
    source_scope_id: ScopeId
    target_scope_id: ScopeId
    enabled: bool = False
    enabled_at: AwareDatetime | None = None

    @model_validator(mode="after")
    def validate_delivery(self) -> Self:
        if self.source_scope_id == self.target_scope_id:
            raise ValueError("publication requires distinct Scopes")  # noqa: TRY003
        if self.enabled and self.enabled_at is None:
            raise ValueError("an enabled publication requires enabled_at")  # noqa: TRY003
        return self

    @property
    def route_id(self) -> str:
        return operation_key("route", self.source_scope_id, self.target_scope_id).rsplit(":", 1)[1]

    @property
    def stream(self) -> str:
        return operation_key("delivery", self.principal, self.source_scope_id, self.target_scope_id)

    @property
    def publication_stream(self) -> str:
        return operation_key("publication", self.source_scope_id, self.target_scope_id)


def operation_key(kind: str, *values: object) -> str:
    payload = json.dumps(values, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return f"team-memory:{kind}:{sha256(payload).hexdigest()}"


class SpaceRegistration(_ConfigurationModel):
    kind: SpaceKind
    request_digest: str
    scope_id: ScopeId | None = None


class AutomationConfigurationError(ValueError):
    def __init__(self, code: Literal["rule_not_found", "conflict"]) -> None:
        self.code = code
        super().__init__(code)
