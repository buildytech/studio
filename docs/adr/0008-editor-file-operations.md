# ADR 0008 — Editor file operations on the host seam

Status: accepted (2026-12-05, BUI-22)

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

- No `..`, no absolute path, no empty or `.` segment, nothing under `.git` or `.vibechat` at any depth, nothing that
  resolves outside the project through a symlink, never the project root itself.
- A target that exists is never overwritten (409). A folder cannot move or copy into itself (400). A non-empty folder
  needs `recursive: true` (409).
- While an agent run is active in the project the structural operations answer 409: a rename or delete under a running
  worktree would only turn into a merge conflict afterwards.
- Every operation is recorded as a "Studio edits" commit, so a delete or a move can be undone from the project history.

The Studio side: a toolbar and a context menu (right click, the context-menu key, F2 rename, Delete) in the file tree,
one modal (`FileOpDialog`) for the path field or the confirmation, a Save button with Ctrl/Cmd+S from anywhere in the
Editor, a dirty mark, a styled "discard changes?" dialog when switching files and a `beforeunload` guard while the
file is dirty. The open file follows a rename or move of itself or of a folder above it; a delete of it closes it.

## Consequences

- `host-seam.json` has four more routes; a host pins the Studio commit that has them (a route the host lacks answers
  501 with `{ error }`, shown in the dialog).
- Entry JS budget headroom is small (SLO 1): the new glyphs and words are in the entry chunk, the editor code and CSS
  are in the lazy Editor chunk.
- Not covered: binary files are listed but cannot be opened (unchanged); uploads; drag and drop in the tree; multi-select.
