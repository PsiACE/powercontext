---
title: Automate team and project memory
description: Deliver Experience into a shared Scope and submit Dream proposals for review.
---

# Automate team and project memory

Use an ordinary Scope for each team or project. Run the automation alongside the Server using its public Client API. Configure the runner's own identity with the permissions for each action. For publication, the identity needs source read access for discovery, `artifact.share` on the Experience, and `scope.admin` on the destination. Dream admission uses the same permissions as a regular Dream request, including write permission on any revision target. Keep the API token in the runner environment.

## Install the workspace

Deploy the repository's `plugins/team-memory` directory under the Server's plugin directory. Set
`POWERCONTEXT_SERVER_PLUGINS_DIR` to that parent directory and `POWERCONTEXT_SERVER_DASHBOARD_ENABLED=true` to
show the workspace. Set `POWERCONTEXT_TEAM_MEMORY_CONFIG` to the absolute path of the same JSON file passed to
the runner. The default is `team-memory.json` in the PowerContext data directory.

Open **Plugins → Team and project memory** at `/dashboard/plugins/team-memory`. Artifact revisions, Dream Prompts,
and Review are accessed with the caller's current permissions. The plugin declares its API below
`/v1/plugins/team-memory/api/` and publishes its route schema at `/v1/plugins/team-memory/openapi.json`.

## Configure publication and Dream

Create a JSON file that the operator and runner can access. Replace the example Scope and Artifact IDs with actual IDs. Omit an operation to leave it disabled.

```json
{
  "publications": [
    {
      "source_scope_id": "personal-scope",
      "target_scope_id": "project-scope",
      "enabled": false,
      "derive_from_experience_ids": ["reviewed-source-experience"]
    }
  ],
  "dreams": [
    {
      "scope_id": "project-scope",
      "derive_skill": true,
      "derive_experience_ids": [],
      "refine_experience": true,
      "refinements": [
        {
          "target": {"family": "experience", "artifact_id": "project-experience", "revision": 2},
          "sources": [{"source_type": "content", "source_id": "follow-up-outcome"}]
        }
      ],
      "revise_skill": true,
      "skill_revisions": [
        {
          "target": {"family": "skill", "artifact_id": "project-skill", "revision": 3},
          "sources": [{"source_type": "skill-usage", "source_id": "observed-skill-usage"}]
        }
      ]
    }
  ]
}
```

- Enable a preconfigured publication route in the team memory Dashboard, or set `enabled` and `enabled_at` together in the file. Use an ISO 8601 timestamp with an explicit timezone. A route delivers the exact Experience revisions with local provenance committed after it was enabled. An unedited copy has no local provenance and will not be forwarded automatically. Experience revision discovery uses the public pages of currently visible heads and their revision history in the source Scope. Use synchronized clocks on the Server and runner. Re-enabling starts a new delivery window. Turning off a route stops new attempts. A request already sent to the Server can still finish.
- `derive_from_experience_ids` selects which source Experiences can initiate Skill derivation from their exact copies. The runner records those references when publication succeeds. Turn on `derive_skill` in the destination Scope to submit them for processing. Use `derive_experience_ids` for an independent set of existing Experiences in that Scope. The runner submits their current exact versions together.
- `refinements` supplies exact targets and supporting Sources in the same Scope. `skill_revisions` takes the exact Skill target and the `skill-usage` Source references returned by the existing usage API. Append those references when the collecting integration has evidence worth reviewing. The config accepts the Source receipt reference with `name` or a Dream Source reference with `source_type`. Public Source listing does not expose Skill usage, so the runner does not discover usage on its own.
- Reuse the Server's existing Experience incubation for regular Task Outcome Sources. Each submitted Dream uses the operation's Scope-owned Prompt and produces, at most, a pending candidate for the existing Review workflow.

## Run the automation

Use an environment containing `powercontext[builtin,client]`. Set `POWERCONTEXT_CLIENT_SERVER_URL` and `POWERCONTEXT_CLIENT_API_TOKEN` for the automation identity. Keep the progress database on persistent storage and use the same path on restart.

To edit the configuration from Dashboard, give the Server process ownership of the configuration file and write access to its directory. On POSIX, the runner can read it through a shared group. Dashboard preserves the file owner, group and mode when saving.

When an integration updates the JSON while Dashboard is enabled, resolve the configuration path and hold a `filelock.FileLock` on the adjacent `<filename>.lock` for the whole read, edit and atomic replacement. This keeps new receipts and changes to settings from overwriting each other.

```sh
python -m powercontext.team_memory --config /path/to/team-memory.json --state /path/to/progress.sqlite
```

Use `--once` with an external scheduler. The runner reloads settings before each new publication or Dream submission. A stable request key allows the Server to replay an acknowledged operation after a lost response. The progress database stores references and checkpoints. Keep the configuration path and progress path distinct and use a separate progress database for each Server.
