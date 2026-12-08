# ADR 0010: Project toolbar menu as feature contributions

Status: accepted (2026-12-06, owner t428u, t429u, t430u)

## Context

Project settings lived in the account menu (top right, under the user name), together with global Settings and
Theme. New project sections (Network & tools, managed mode, later the graph and the article editor) would have
meant editing that menu each time, and mixing project actions with the user's account.

The owner asked for a project dropdown of its own, in the project toolbar, whose items can be extended without
editing the menu, with the label "Project", translated in `ui.ru.json` (not the project name).

## Decision

- The app shell owns only a toolbar slot and a generic menu (`src/project-menu/`). It must not import any feature.
- Feature modules register entries on a shared registry (VS Code-style contributions): `id`, `order`, `label`,
  optional `icon`, `visible(ctx)` and `href(ctx)`. The shell fills `ctx.project` only. A feature that needs more
  (managed mode: whether the cluster is available) calls `registerProjectMenuContext` and reads its own keys.
- The composition root `src/contributions.ts` imports the feature modules so they can register. Adding an item
  is: register it in the feature, import that module from the composition root, add any UI dictionary keys. Do not
  edit `ProjectMenu.tsx` or `Studio.tsx`.
- The "Project" button renders only when a project is open (`/p/:id` and `/p/:id/settings/...`). It is hidden on
  the projects list and on global Settings.
- The account menu keeps global Settings and Theme; Project settings is no longer there.
- Initial contributions: Project settings (general), Network & tools, and Managed mode (visible only when the
  host says the cluster is available). Connect agent is not registered until it has a real route: the menu never
  shows a broken link.

## Consequences

- Later sections (graph, EditorY, a custom domain, Connect agent) land in the same dropdown by registering
  themselves.
- A small amount of label text is duplicated between the UI dictionary (the menu) and the Settings dictionary
  (the settings page) so the settings catalog stays out of the entry bundle.
