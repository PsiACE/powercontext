---
title: Automate team and project memory
description: Deliver Experience into a shared Scope and submit Dream proposals for review.
---

# Automate team and project memory

Use an ordinary Scope for each team or project. Installing the team memory plugin schedules its automation on
the Server's global Supervisor. In enforced mode the job uses the existing
`POWERCONTEXT_SERVER_ACCESS_BACKGROUND_PRINCIPAL_ID`. Give that identity read access to the source Scope,
`artifact.share` on the Experience, and `scope.admin` on the destination. Ordinary Dream access checks also apply,
including write access to a revision target.

## Install the workspace

Deploy the repository's `plugins/team-memory` directory under the Server's plugin directory. Set
`POWERCONTEXT_SERVER_PLUGINS_DIR` to that parent directory and `POWERCONTEXT_SERVER_DASHBOARD_ENABLED=true` to
show the workspace.

Open **Plugins → Team and project memory** at `/dashboard/plugins/team-memory`. Artifact revisions, Dream Prompts,
and Review are accessed with the caller's current permissions. The plugin declares its API below
`/v1/plugins/team-memory/api/` and publishes its route schema at `/v1/plugins/team-memory/openapi.json`.

## Create workspaces and manage membership

Use **New team or project** to create a shared Scope. Both kinds are independent. Creation requires
`server.admin`. With enforced Access, a read grant makes the new Scope available to its creator in the selector.
To register an existing Scope, select it in the Dashboard header and open **My deliveries**. Choose
**Register this workspace as a team or project**. Registration requires `server.admin` and administration of that Scope.

Open **Settings → Workspace details** to change the name and summary of a team or project you can read and administer.

On a shared workspace, open **Members**, search for an existing user, select them, and choose a role.
Core Access stores memberships and roles. The Dashboard's built-in identity map supports user search.
Groups require a searchable group directory from the authentication provider and support for group grants from the
Access provider. The member page requires enforced Access and administration rights on the selected workspace.

A server administrator can select **New personal workspace**, search for and select a user from the identity directory,
then enter a name and summary to create an ordinary Scope and grant access. For an existing Scope, select it in the
Dashboard header, open **My deliveries → Grant access to the current Dashboard workspace**, and search for the user.
Each Scope has its own permissions.
Members can use a team or project as soon as they have access to it.

## Configure delivery and Dream

1. Open **My deliveries**, or select **Deliver to this workspace** in a team or project. Choose a source you can
   administer and a destination you can read, then enable the route in one action. Each route records the user,
   source, and destination and can be disabled or removed separately. Select **View my Experiences and Skills** to open
   a personal source in the main Dashboard. Choose a workspace first if the project has multiple personal sources, or if
   no route is configured and you can administer multiple personal sources. The plugin copies eligible Experience
   revisions saved after you enable the route. Before each copy, the Worker uses Core Access to check that the user may
   share the source Artifact and read the destination.
   Group claims supplied only on login are unavailable to the Worker. If a required permission is lost, the route
   pauses and copies already delivered stay in the destination. Before the first copy, **Last delivery** asks you to save
   an eligible new revision and explains that delivery runs on a schedule. After delivery, it shows the latest delivery time.
   An enabled route resumes from its checkpoint when permission returns. Turning a route off and back on starts a new
   delivery window. An unedited copy is not forwarded again.
2. If you administer the destination, select it and enable **Derive Skills** under **Automatic Dream proposals**.
   Administrators can also configure its Dream prompts. A new Experience
   copied into this Scope while the option is enabled can now produce a pending Skill proposal. Previously
   delivered Experience is available for manual Dream.
3. Open **Experiences** or **Skills** to work with saved records. An Experience can seed a Skill proposal. To refine
   an Experience or revise a Skill, open the record and choose a supporting Experience from the same Scope. The
   workspace submits the selected revisions through Core Dream. Find resulting proposals in **Review**, using
   the Experience or Skill filter.
   **Dream progress** on an Experience shows the latest derivation and refinement for that revision. Queued and
   running states update automatically, and you can refresh manually. Open the resulting proposal from the task,
   or go directly to review if you have review permission.

The plugin workspace selector lists teams and projects the current identity can read. Each user manages the
routes they enabled. Task Outcome evidence still enters the Server's Experience
incubation process. A Dream uses the destination Scope's prompt for its operation.

## Storage

Dashboard and the Worker share the Plugin Storage supplied by the host. SQLite uses a database file dedicated to
the plugin. OceanBase and seekdb use a plugin database. The plugin stores settings and progress in these tables.

| Table | Primary key or identifier | Data |
| --- | --- | --- |
| `shared_spaces` | `scope_id` | Team or project classification |
| `space_registrations` | `request_key` | Idempotent workspace creation request and result |
| `delivery_routes` | `principal, route_id` | Source, destination, opt-in, start time, latest delivery, and source-permission pause marker |
| `dream_settings` | `scope_id` | Whether to derive skills automatically |
| `checkpoints` | `stream, subject` | Experience revision processed per route and completed Dream requests |
| `pending_derivations` | `sequence` | Destination Scope, Experience ID, and revision for pending Dream requests |

The deployment's authentication provider supplies users and groups. Core Access keeps member grants in
`pc_access_relationships`.

## Run the automation

The plugin requests a pass once a minute while it is loaded. In split deployments install it on the Server with
the `background` role to run automation, and on the `api` role to serve the workspace. Configure both roles
to use the same Plugin Storage. The global Supervisor schedules the Worker.
Removing the plugin stops future passes once the Server detects the removal. A publication or Dream already accepted
by Core can still finish.
