# ADR 0009 — Harness: the agent's instruction files, by level, in their own section

Status: superseded (2026-12-06) by vibechat-desktop ADR 0016 (the Harness section was removed; host notes live in the project tree, the Pi mapping stays in the host).

## Context

What a coding agent is told in a project was spread over the project tree (AGENTS.md, `.cursor/rules`, `.cursor/skills`,
the brief) and over the host's Go code (the notes it put in front of every message). The owner could not see or change
the host's part, could not keep a rule out of the repository, and Pi got none of the rules (vibechat-desktop ran it
with `--no-skills` and nothing appended).

## Decision

- A Studio panel **Harness** next to Editor and Preview (`studio/panels/HarnessPanel.tsx`, `harness/HarnessView.tsx`):
  the files on the left grouped by level, the document in the middle, and on the right what the file is, its level, the
  form of an `.mdc` rule's frontmatter (description, globs, alwaysApply) and how each runtime gets it ("becomes the
  skill rule-x", "in its system prompt"), plus "What the agent gets" per runtime.
- **Levels** (`HarnessLevel`): `repo` (committed), `private` (in the project, gitignored by a host-managed block),
  `system` (kept by the host, never in the project, given to the agent at run time). The host lists the levels with
  their properties (`inWorktree`, `inGit`, `inAgent`, `inArchive`, `available`), so a later `manual` level
  (cursorignore-like: in the ZIP, hidden from git and the agent) is one more row and needs no new shape.
- **Seam** (additive): `GET/PUT harness`, `harness/file`, `POST harness/level`, `harness/delete`, `GET harness/plan`
  (see `HOST_SEAM_ROUTES`). The host decides paths, levels, commits and the runtime mapping; the Studio mirrors only the
  `.mdc` frontmatter parse (`harness/harness-model.ts`) to drive the form.
- **One Markdown editor** (`editor/markdown/MarkdownDocEditor.tsx`): path, dirty mark, Edit / Preview, Save with
  Ctrl/Cmd+S, CodeMirror. Harness uses it; the Pages section is meant to reuse it.
- Words in their own lazy catalog (`i18n/harness.{en,ru}.json`), so the entry bundle grows only by the panel schema.
- The right column shows how each runtime gets the file. AGENTS.md has priority over CLAUDE.md for Pi: when both exist,
  CLAUDE.md is skipped (`skipped: AGENTS.md present`). Cursor has no system prompt from the harness (host notes stay in
  front of the message). If the host notes lack the `{{network}}` placeholder, a warning is shown; the host does not
  inject it (vibechat-desktop ADR 0014 and 0015).


## Consequences

- A host without the routes answers 501 `{ error }`; the panel then shows the error.
- Not covered yet: the `manual` level, supporting files of a skill (only `SKILL.md`), a diff or history view of a
  harness file (repo-level saves are commits and can be rolled back from git).
