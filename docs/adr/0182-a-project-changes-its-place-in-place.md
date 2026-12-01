# ADR 0182: A project's place changes in place, keeping the project

Status: accepted, 2026-12-01. Follows 0099 (the splash), 0107 (tabs and the project menu) and
PLAN-desktop D2 and D12 (the app's list of projects, folders on other machines). Story UP-298.

## Context

The desktop app keeps each project in `projects.json` (`ProjectStore`): a folder here, or a host,
a folder there and the command that runs the server there. Nothing changed those once a project
was added. A failed open over SSH offered only Try again with the same details, so a mistyped
host failed the same way; to fix it the person removed the project and added it again, losing its
session. A project whose host was renamed or whose folder moved was in the same place.

## Decision

- **A project's place changes in place.** `ProjectStore.edit` keeps the id, the name, the icon
  and when it was last opened, so its tab, its place among the tabs and its session (kept by id)
  stay. A session is kept by id where the project's server runs: a project here keeps it, one over
  SSH keeps it on its host, so one moved to another machine starts there without it. It forgets
  the times of the last open when the folder, the host or the port changed (the next estimate is
  for the new place), not when only the command did. It refuses another
  project's place (one folder here; one host, port and path there), naming that project, and a
  place of the other kind: a project here stays here, one over SSH stays there. Both are refused
  before the person is asked anything about agents at work.
- **One dialog, two modes.** A project over SSH is edited in the dialog it was added with
  (`remote-project-dialog.tsx`), filled with its host (with its port), folder and command, titled
  Edit connection; its fields are checked as adding checks them, and what the shell refuses stays
  in the dialog. A project here has its folder chosen again with the system's folder picker. The
  shell bridge has one call for both, `projects.edit(id, place)`, answering `{ problem?, saved }`,
  and `projects.list` gives each project's `place` to fill the dialog with.
- **Saving opens an open project again from its new place.** A project open in a tab stops its
  server and starts again on its splash as Try again does (`OpenProjects.edit`, `openAgain`), the
  call answering once the place is kept so the dialog closes onto the splash. It asks first when an
  agent is at work there, as closing a tab does ("Open … again?"); declined, nothing changes and
  the dialog stays. A failed open opens again even at the same place; one open and well at the same
  place, a tab not started since the app started, and a project in Recent are only kept.
- **Where it is offered.** In the desktop app only, where the shell keeps the projects: the failed
  splash, beside Try again, when the shell says what can change (`Opening.change`: `connection`
  for a project over SSH, offered as Edit connection…; `folder` for a project here whose folder is
  not there, offered as Choose folder…); each project in Recent (the start page's row menu, a
  pencil in the tabs' + menu); and the project menu, after Project settings (Change folder… for a
  project here). A server asked to start in a folder that is not there says so, and to choose where
  it is now, rather than failing to start.

## Consequences

- A rename and an icon stay Project settings' (0107); turning a project here into one over SSH, or
  back, is adding another project.
- The app keeps no history of a project's places: the old one is gone once saved.
