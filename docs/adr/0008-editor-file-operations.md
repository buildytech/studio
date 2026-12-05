# ADR 0008 — Editor file operations on the host seam

Status: accepted (2026-12-05, BUI-22); amended 2026-12-06 (protected paths, bundle budget)

## Context

The Editor could open, edit and save a file (`GET`/`PUT /projects/:id/file`, up to 1 MiB) and nothing else: no new
file or folder, no delete, rename, move or copy. Changing the project's structure meant asking the agent, which is slow
and costs a run for a one-line chore.

## Decision

Four additive routes on the host seam, all `POST` with a JSON body, all paths workspace-relative:

| Route | Body | Does |
| --- | --- | --- |
| `/projects/:id/fs/create` | `{ path, type: "file" \| "dir", content? }` | a new file (empty, or `content` up to 1 MiB) or folder; parents are made |
| `/projects/:id/fs/rename` | `{ from, to }` | rename or move a file or folder; parents of `to` are made |
| `/projects/:id/fs/copy` | `{ from, to }` | copy a file or folder |
| `/projects/:id/fs/delete` | `{ path, recursive? }` | delete a file, an empty folder, or with `recursive: true` a folder and its content |

Rules the host enforces (the Studio mirrors them in `editor/file-ops.ts` only to explain a refusal early):

- No `..`, no absolute path, no empty or `.` segment, never the project root itself, nothing that resolves outside the
  project through a symlink (400).
- Protected folders: `.git`, `.cursor` and `.vibechat` (one list in the host, compared by name without case, at any
  depth, and again on the resolved real path, so a symlink into one is refused too). Create, rename, move, copy and
  delete answer **403** with a readable message when the source or the destination is such a folder or lies inside one.
  See "Amendment" below for the exceptions.
- A target that exists is never overwritten (409). A folder cannot move or copy into itself (400). A non-empty folder
  needs `recursive: true` (409).
- While an agent run is active in the project the structural operations answer 409: a rename or delete under a running
  worktree would only turn into a merge conflict afterwards.
- Every operation is recorded as a "Studio edits" commit, so a delete or a move can be undone from the project history.

The Studio side: a toolbar and a context menu (right click, the context-menu key, F2 rename, Delete) in the file tree,
one modal (`FileOpDialog`) for the path field or the confirmation, a Save button with Ctrl/Cmd+S from anywhere in the
Editor, a dirty mark, a styled "discard changes?" dialog when switching files and a `beforeunload` guard while the
file is dirty. The open file follows a rename or move of itself or of a folder above it; a delete of it closes it.

## Amendment (2026-12-06): protected paths and the bundle budget

The first version protected only `.git` and `.vibechat` and answered 400, and a test allowed the Studio to write and
delete inside `.cursor`. That contradicted the owner's decision, so it is corrected:

- **403, not 400**, for a protected path; 400 stays for a malformed path.
- **`.cursor` is protected for the structural operations** (create, rename, move, copy, delete inside it or of it).
  It stays visible in the tree, can be opened, and a file inside it can still be edited and saved with
  `PUT /projects/:id/file` (the owner refines rules there). The agent's sandbox mounts `.cursor` read-only on its own;
  that did not change.
- **A parent folder that contains a nested protected folder.** Deleting or moving it is allowed when the nested
  folder is `.cursor` (the owner's rules travel or go with their parent; only the contents of `.cursor` itself are
  protected). A nested `.git` or `.vibechat` is host internals (a clone's repository, the host's runtime files): the
  host walks the folder (symlinks are not followed) and keeps refusing the delete or move with 403, naming the
  nested folder. A copy leaves every nested protected folder out and counts them (`skipped`).
- **The Studio explains early, the host decides.** `PROTECTED_SEGMENTS` in `editor/file-ops.ts` mirrors the list. For a
  picked path in or equal to a protected folder the toolbar buttons and the menu items (new, rename, move, copy,
  delete) are disabled with a note (`editor.protectedAction`), F2 and Delete show the same note, and the dialog refuses
  a typed protected path (`editor.pathProtected`). A parent that only contains a nested `.cursor` is an ordinary
  folder. Strings are in `ui.en.json` and `ui.ru.json`.
- **Entry bundle budget raised from 125 000 B to 140 000 B gzip** (`scripts/check-budgets.ts`, SLO 1 in
  `docs/slo.md`): the entry chunk measured 124 714 B after this work, 286 B under the old ceiling, because the file
  operation words in both dictionaries live in the entry. The new ceiling leaves about 15 kB. Moving the dictionaries
  to lazy catalogs is a later option, not needed now.

## Consequences

- `host-seam.json` has four more routes; a host pins the Studio commit that has them (a route the host lacks answers
  501 with `{ error }`, shown in the dialog).
- Entry JS budget: the new glyphs and words are in the entry chunk, the editor code and CSS are in the lazy Editor
  chunk. The budget is 140 000 B after the amendment above.
- Not covered: binary files are listed but cannot be opened (unchanged); uploads; drag and drop in the tree; multi-select.
