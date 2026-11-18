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

"""Operator-managed automation settings kept outside Core storage."""

from __future__ import annotations

from datetime import UTC, datetime
from pathlib import Path
from typing import Annotated, Literal, Self

from filelock import FileLock
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, StringConstraints, model_validator

from powercontext.cli.installation import write_bytes
from powercontext.http import ArtifactReference, DreamSourceReference, SourceReference

ScopeId = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=256)]
ArtifactId = Annotated[str, StringConstraints(pattern=r"^[!-~]+$", min_length=1, max_length=128)]
DreamAutomationOperation = Literal["derive_skill", "refine_experience", "revise_skill"]


class _ConfigurationModel(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, hide_input_in_errors=True)


class ExperiencePublication(_ConfigurationModel):
    source_scope_id: ScopeId
    target_scope_id: ScopeId
    enabled: bool = False
    enabled_at: AwareDatetime | None = None
    derive_from_experience_ids: tuple[ArtifactId, ...] = Field(default=(), max_length=100)

    @model_validator(mode="after")
    def validate_publication(self) -> Self:
        if self.source_scope_id == self.target_scope_id:
            raise ValueError("publication requires distinct Scopes")  # noqa: TRY003
        if self.enabled and self.enabled_at is None:
            raise ValueError("an enabled publication requires enabled_at")  # noqa: TRY003
        return self


class RevisionSelection(_ConfigurationModel):
    target: ArtifactReference
    sources: tuple[DreamSourceReference | SourceReference, ...] = Field(min_length=1, max_length=31)

    def dream_sources(self) -> list[DreamSourceReference]:
        return [
            source
            if isinstance(source, DreamSourceReference)
            else DreamSourceReference(source_type=source.name, source_id=source.source_id, locator=source.locator)
            for source in self.sources
        ]


class DreamAutomation(_ConfigurationModel):
    scope_id: ScopeId
    derive_skill: bool = False
    refine_experience: bool = False
    revise_skill: bool = False
    derive_experience_ids: tuple[ArtifactId, ...] = Field(default=(), max_length=20)
    refinements: tuple[RevisionSelection, ...] = ()
    skill_revisions: tuple[RevisionSelection, ...] = ()

    @model_validator(mode="after")
    def validate_targets(self) -> Self:
        if len(set(self.derive_experience_ids)) != len(self.derive_experience_ids):
            raise ValueError("derive_experience_ids must be unique")  # noqa: TRY003
        if any(item.target.family != "experience" for item in self.refinements):
            raise ValueError("refinements require exact Experience targets")  # noqa: TRY003
        if any(
            item.target.family != "skill" or any(source.source_type != "skill-usage" for source in item.dream_sources())
            for item in self.skill_revisions
        ):
            raise ValueError("skill_revisions require exact Skill targets and skill-usage receipts")  # noqa: TRY003
        return self


class TeamMemoryConfig(_ConfigurationModel):
    publications: tuple[ExperiencePublication, ...] = ()
    dreams: tuple[DreamAutomation, ...] = ()

    @model_validator(mode="after")
    def validate_unique_rules(self) -> Self:
        pairs = {(rule.source_scope_id, rule.target_scope_id) for rule in self.publications}
        scopes = {rule.scope_id for rule in self.dreams}
        if len(pairs) != len(self.publications) or len(scopes) != len(self.dreams):
            raise ValueError("duplicate team memory rule")  # noqa: TRY003
        return self


class AutomationConfigurationError(ValueError):
    def __init__(self, code: Literal["rule_not_found", "conflict"]) -> None:
        self.code = code
        super().__init__(code)


def load_config(path: Path) -> TeamMemoryConfig:
    return TeamMemoryConfig.model_validate_json(path.read_bytes())


def _save(path: Path, config: TeamMemoryConfig) -> TeamMemoryConfig:
    write_bytes(path, (config.model_dump_json(indent=2) + "\n").encode("utf-8"), preserve_permissions=True)
    return config


def _lock(path: Path) -> FileLock:
    return FileLock(path.with_name(f"{path.name}.lock"), timeout=10)


def set_publication_enabled(
    path: Path, *, source_scope_id: str, target_scope_id: str, enabled: bool, expected_enabled: bool
) -> TeamMemoryConfig:
    """Update a configured route and stamp the start of a new opt-in period."""
    path = path.resolve()
    with _lock(path):
        config = load_config(path)
        rules = list(config.publications)
        for index, rule in enumerate(rules):
            if (rule.source_scope_id, rule.target_scope_id) != (source_scope_id, target_scope_id):
                continue
            if rule.enabled != expected_enabled:
                raise AutomationConfigurationError("conflict")
            if rule.enabled == enabled:
                return config
            rules[index] = rule.model_copy(
                update={"enabled": enabled, "enabled_at": datetime.now(UTC) if enabled else None}
            )
            return _save(path, config.model_copy(update={"publications": tuple(rules)}))
        raise AutomationConfigurationError("rule_not_found")


def set_dream_enabled(
    path: Path, *, scope_id: str, operation: DreamAutomationOperation, enabled: bool, expected_enabled: bool
) -> TeamMemoryConfig:
    """Toggle one operation on a configured Scope."""
    path = path.resolve()
    with _lock(path):
        config = load_config(path)
        rules = list(config.dreams)
        for index, rule in enumerate(rules):
            if rule.scope_id != scope_id:
                continue
            current = getattr(rule, operation)
            if current != expected_enabled:
                raise AutomationConfigurationError("conflict")
            if current == enabled:
                return config
            rules[index] = rule.model_copy(update={operation: enabled})
            return _save(path, config.model_copy(update={"dreams": tuple(rules)}))
        raise AutomationConfigurationError("rule_not_found")
