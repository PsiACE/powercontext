# Native team and project memory

This proposal is for evaluation and discussion. The organization service would manage identities, members and spaces. Core would handle Experience contributions, Dream and review. Teams and projects share the existing Scope and Artifact models. No new memory family, plugin host, plugin scheduling interface or separate runner is required.

## 1. Implementation scope and reference workflow

This branch preserves the [team memory plugin](../../../plugins/team-memory/plugin.py) and its supporting Core changes alongside the [workflow guide](../docs/workflows/team-memory-automation.md). The capability assessment below refers to `f1ee819f5` from [#3455](https://github.com/oceanbase/powercontext/pull/3455), which builds on the [organization service in #2974](https://github.com/oceanbase/powercontext/pull/2974) and follows [account authentication RFC #3437](https://github.com/oceanbase/powercontext/pull/3437). The [organization Dashboard in #2976](https://github.com/oceanbase/powercontext/pull/2976) is separate UI work. The native contribution workflow described here remains to be implemented.

The plugin lets members choose a source and enable delivery independently for each destination. A runner discovers new Experience revisions, copies them to each destination and requests Skill derivation according to destination settings. Members can inspect deliveries and Dream progress, choose evidence to refine Experiences or revise Skills, and submit proposals for approval or rejection by reviewers.

Evaluate the native design with separate identities. A member shares a committed Experience from their personal Scope. Another contributor with project access alone finds the copy and derives a Skill. Once a reviewer approves it, other project members can use the Skill. Nobody in the project needs access to the personal Scope or original conversation.

## 2. Spaces and authorization

| Space | Ownership and access | Typical content |
| --- | --- | --- |
| Personal | Allocated on membership activation and tied to the member | Personal lessons, preferences and work habits |
| Team | A member currently belongs to at most one team and needs separate content grants | Shared methods, conventions and practices |
| Project | A member can receive independent grants in multiple projects | Decisions, troubleshooting and delivery experience |

Reuse [organization Scope allocation](https://github.com/oceanbase/powercontext/blob/f1ee819f538a7e5f1b105431b54431e7195ad556/src/powercontext/server/organization/application.py#L230) and [managed Scope eligibility](https://github.com/oceanbase/powercontext/blob/f1ee819f538a7e5f1b105431b54431e7195ad556/src/powercontext/builtin/authz/scope_eligibility.py#L273). The plugin allowed multiple teams. The organization model uses one `team_id`. Switching teams revokes grants in the former team while preserving independent project grants. Each team and project has its own root Scope without requiring a parent relationship.

Leave space registration, personal Scope allocation and the member directory to the organization service. Organization administrators manage grants. Content reads, contributions, reviews and Artifact writes each require the corresponding permission. Background services also need explicit grants.

## 3. Reusable capabilities and gaps

| Area | Available in #3455 | Needed |
| --- | --- | --- |
| Identity and directory | Passwords, sessions, scoped PATs with permission ceilings, invitations, member and Scope APIs | Integrate readable space selection and management with #2976 |
| Memory creation | Task Outcome incubation, Experience and Skill editing and history | One-time contributions, ongoing contributions and destination acceptance policy |
| Cross-Scope copying | Exact revision publication, digest, idempotency, provenance and destination search indexing | Authorization for ordinary contributors, maintenance rights and delivery receipts |
| Background processing | Processing intents, database queue, claims and recovery | Per-revision discovery, delivery status, permission pauses and recovery |
| Dream and review | Operations, evidence resolution framework, durable Runs, capacity limits, candidate reuse and review | Published copies as evidence, automatic triggers, operation-specific prompts and progress by Artifact revision |
| Retrieval and use | Current Scope search, Skill library, Context Prepare and some context references | Explicit multi-Scope search and per-member read selection |

## 4. Experience contributions

Initially allow members to contribute only committed Experience revisions from their own personal Scope to a team or project in the same organization. Leave raw Sources, conversations, Profiles, Prompts, Atomic Memories, Topic Memories and Skills in the personal Scope. Teams and projects can still capture Task Outcomes directly and incubate their own Experiences.

[Generic publication](https://github.com/oceanbase/powercontext/blob/f1ee819f538a7e5f1b105431b54431e7195ad556/src/powercontext/server/app.py#L7346) requires source `artifact.share` and destination `scope.admin`. The plugin required only destination read access from the authorizing member and published through a background identity. Managed teams and projects prohibit granting `scope.admin` to the background service. Existing [PAT profiles](https://github.com/oceanbase/powercontext/blob/f1ee819f538a7e5f1b105431b54431e7195ad556/src/powercontext/builtin/authz/_pat.py#L25) include neither permission.

| Option | Benefit | Cost |
| --- | --- | --- |
| Relax generic Publication | Small change | Broadens permissions for other publication scenarios |
| Add a narrowly scoped Experience contribution operation | Preserves the publication contract and shares copying logic between manual and automatic flows | Requires explicit contribution authorization, destination policy and ownership |
| Review each incoming request | Destination controls individual admissions | Adds requests, pending work and review states |

Prefer the second option. Check active membership, ownership of the personal Scope, permission to share the revision, destination acceptance and current destination `scope.contribute`. Read-only members cannot write. A browser session records explicit consent to ongoing contributions. Background work rechecks the member and rule without storing passwords, sessions or PATs. Tool access would also require explicit PAT operation and Scope limits.

Each destination gets an independent copy. Later revisions are separate contributions and cannot overwrite destination edits. Copies survive source deletion or departure of the contributor. Generic publication [records an owner for the destination Artifact](https://github.com/oceanbase/powercontext/blob/f1ee819f538a7e5f1b105431b54431e7195ad556/src/powercontext/server/app.py#L3042), and revisions require write access. Decide how Access grants or ownership transfer can sustain maintenance in the destination while keeping contributor attribution separate.

## 5. Ongoing contributions and recovery

Members can share an Experience once from its detail page or opt into ongoing contributions per destination. Default to off. Only newly committed revisions with local lineage qualify after activation. Members select historical Experiences manually. Unedited copies do not propagate automatically.

The [plugin runner](../../../plugins/team-memory/pc_team_memory/automation.py) scans Experiences and revision histories. Cost grows with routes and history. Synchronous copying would expose personal commits to destination failures. Record recoverable pending revisions in the Experience commit transaction and deliver asynchronously through native background processing. A [Processing Intent](https://github.com/oceanbase/powercontext/blob/f1ee819f538a7e5f1b105431b54431e7195ad556/src/powercontext/builtin/persistence/processing_intents.py#L208) can wake a worker. Track each destination and exact revision separately so coalesced wakeups cannot lose intermediate revisions.

| Logical state | Responsibility |
| --- | --- |
| `ContributionRule` | Bind the consenting member, original personal Scope, destination, activation boundary, switch and pause reason |
| `ContributionDelivery` | Track the exact revision, idempotency identity, delivery result and linked Dream request |
| `ScopeContributionPolicy` | Record whether the destination accepts Experiences and automatically derives Skills |

These responsibilities leave the physical schema open. Existing services retain content, publication records, Runs and review history.

- **Retries and concurrency.** Reuse the result for the same source revision and destination. Lost responses, duplicate claims and overlapping manual and automatic requests must not duplicate copies. Delivery failure leaves the personal commit intact.
- **Permission changes.** Recheck source share permission, destination contribution permission and acceptance before sending. Pause with a visible reason on loss of permission. Decide whether to backfill revisions created during a pause. Manual reactivation opens a new window. Switching teams never subscribes the member to the new team automatically.
- **Departure and rejoining.** End the former membership's consent. A newly allocated personal Scope cannot inherit earlier rules.
- **Derivation failure.** Track delivery and derivation separately. Retry derivation with the exact destination copy and a stable request key to avoid copying again.

## 6. Developing memory in the destination

The [evidence resolver](https://github.com/oceanbase/powercontext/blob/f1ee819f538a7e5f1b105431b54431e7195ad556/src/powercontext/builtin/evidence/resolver.py#L390) marks Experiences with `publication_source` as `unresolved`. The destination can find a copy, but Dream cannot use it normally to derive a Skill. For eligible operations, treat the exact copy as a leaf in the destination evidence graph. Read only that revision without traversing personal evidence. The Skill cites the copy. See the [copy derivation test](../../../tests/e2e/test_dream_published_experience.py).

| Operation | Input and output | Trigger |
| --- | --- | --- |
| `derive_skill` | One or more Experiences produce a Skill candidate | Manual or automatic on new delivery when the destination opts in |
| `refine_experience` | A target Experience and independent supporting evidence produce a revision candidate | Initially manual |
| `revise_skill` | A target Skill and supporting Experience or eligible feedback produce a revision candidate | Initially manual, subject to defining eligible feedback |

Reuse [Dream execution and candidate submission](https://github.com/oceanbase/powercontext/blob/f1ee819f538a7e5f1b105431b54431e7195ad556/src/powercontext/builtin/dream/service.py#L185). Recheck write access and target revision on updates. Automatic derivation submits proposals for review only. Add per-Scope Prompt selection and revision pinning for these operations. Evaluate automatic selection, similarity, conflicts and model budgets separately.

## 7. Dashboard and retrieval

- Group readable spaces by personal, team and project. Keep member, team, project and grant management in organization settings.
- Offer one-time sharing and receipts on personal Experience details. Under the account, show switches, latest delivery and pause reasons per destination in My contributions.
- Show recent contributions, Experience and Skill counts and pending proposals in shared space overviews. Manage acceptance, automatic derivation and prompts in space settings.
- Show visible provenance, Skill derivation, Experience refinement and Dream progress on Experience details. Link Skills to supporting Experiences and revision actions. Reuse the native review page.
- The [Run list](https://github.com/oceanbase/powercontext/blob/f1ee819f538a7e5f1b105431b54431e7195ad556/src/powercontext/server/app.py#L5556) filters by status and operation. Query related Runs by exact Artifact revision to distinguish queued, running, failed, unchanged, insufficient evidence, pending review and review outcomes without scanning the entire Scope history.

Reuse Artifact search and the Skill library in the current Scope. Agents may use scoped PATs, subject to both token ceilings and current Access grants. [Context Prepare](https://github.com/oceanbase/powercontext/blob/f1ee819f538a7e5f1b105431b54431e7195ad556/src/powercontext/builtin/runtime/application.py#L1262) checks configured context references. A member's private read selection must not become a fixed reference shared by the whole project.

Future work can align with [RFC 2611](https://github.com/oceanbase/powercontext/pull/2611) by allowing members to select multiple readable Scopes explicitly and specify one write target. Authorize each Scope, label results with their Scope and recheck access when opening them. Define copy deduplication, ranking, pagination and query budgets separately.

## 8. Delivery sequence and evaluation

1. **One-time contribution and review.** Verify that contributors can share, viewers cannot write, and project members can derive a Skill without personal Scope access. Check maintenance rights after the contributor leaves.
2. **Ongoing contributions.** Cover activation boundaries, revocation, team changes, rejoining, successive revisions, replica contention, restarts and retries. Observe backlog, delivery latency and duplicate copies.
3. **Shared content maintenance.** Verify revision conflicts, feedback evidence, Prompt revisions, review history and transfer of maintenance rights.
4. **Multi-Scope use.** Verify per-Scope authorization, token ceilings, separate read and write selections, duplicate results and query budgets.

Three decisions shape authorization and initial acceptance. Can destination contribution permission plus an acceptance policy replace per-item admission review? Who maintains a copy after its contributor leaves? Which Dream operations may use a copy as independent evidence?
