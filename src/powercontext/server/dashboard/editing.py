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

"""Edit existing scoped records through the same API used by other clients."""

from typing import Any

from fastapi import Request

from powercontext.builtin.dream.models import DREAM_PROMPT_KEYS
from powercontext.server.dashboard.api import DashboardAPI, ReadError, segment
from powercontext.server.dashboard.navigation import positive_revision
from powercontext.server.dashboard.session import same_origin

EXPERIENCE_FIELDS = ("situation", "action", "outcome", "lesson")
SKILL_FIELDS = ("name", "description", "instructions", "validation")


def can_edit_skill(content: dict[str, Any]) -> bool:
    package = content.get("package")
    return package is None or package.get("file_count") == 1


def skill_edit_fields(content: dict[str, Any]) -> dict[str, Any]:
    """Separate the validation section added by the instruction package writer."""
    if content.get("package") is None:
        return content
    instructions, heading, checks = content["instructions"].rpartition("\n\n## Validation\n\n")
    lines = checks.splitlines()
    if heading and lines and all(line.startswith("- ") and line[2:].strip() for line in lines):
        return {**content, "instructions": instructions, "validation": [line[2:] for line in lines]}
    return content


async def submit_edit(api: DashboardAPI, request: Request) -> tuple[str, str, str, int]:
    if not same_origin(request):
        raise ReadError(403, "forbidden")
    form = await request.form()
    scope, family, artifact = (form.get(key) for key in ("scope", "family", "artifact_id"))
    if (
        not isinstance(scope, str)
        or not scope
        or not isinstance(family, str)
        or not isinstance(artifact, str)
        or not artifact
    ):
        raise ReadError(422, "invalid_request")
    if family not in {"experience", "skill"} and (family != "prompt" or artifact not in DREAM_PROMPT_KEYS.values()):
        raise ReadError(422, "invalid_request")
    revision = form.get("expected_revision", "")
    create = family == "prompt" and revision == "0"
    expected = 0 if create else positive_revision(str(revision))
    stored = {} if create else (await api.artifact_revision(scope, family, artifact, expected))["content"]
    content = edited_content(family, stored, form)
    base = f"/v1/scopes/{segment(scope)}/artifacts"
    if create:
        reply = await api.send("POST", base, {"family": family, "prompt_key": artifact, "content": content})
    else:
        reply = await api.send(
            "PUT",
            f"{base}/{family}/{segment(artifact)}",
            {"content": content},
            headers={"If-Match": f'"revision:{expected}"'},
        )
    if reply.status_code != (201 if create else 200):
        raise ReadError(reply.status_code, "artifact_edit_failed", reply.headers.get("X-PowerContext-Request-ID"))
    return scope, family, artifact, reply.json()["revision"]


def edited_content(family, stored, form):
    if family == "prompt":
        mode = form.get("mode")
        if mode not in {"auto", "custom"}:
            raise ReadError(422, "invalid_request")
        return {
            "schema_version": "powercontext.prompt.v1",
            "mode": mode,
            "instructions": str(form.get("instructions", "")) if mode == "custom" else "",
            "demonstrations": stored.get("demonstrations", []) if mode == "custom" else [],
        }
    fields = EXPERIENCE_FIELDS if family == "experience" else SKILL_FIELDS
    if any(not isinstance(form.get(key), str) for key in fields):
        raise ReadError(422, "invalid_request")
    content = {**stored, **{key: form[key] for key in fields}}
    if family == "skill":
        if not can_edit_skill(stored):
            raise ReadError(422, "unsupported_content")
        content["instructions"] = content["instructions"].rstrip()
        content["validation"] = [line.strip() for line in content["validation"].splitlines() if line.strip()]
        # Rebuild the instruction-only package through the existing Skill writer.
        content.pop("package", None)
    return content
