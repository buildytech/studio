# ADR 0011: Content editor for managed sites (EditorY, agent panel, suggestions)

Status: accepted (2026-12-06, owner t423u, t424u, t432u). Host side: vibechat-desktop ADR 0017 (managed mode),
phase 6. The site side: fastygo/laravel-starter `docs/managed.md` (phases 3 and 4).

## Context

A managed project (its own PostgreSQL database, the Codex contract API under `/api/v1`, an MCP server at `/mcp`) has
three ways to change an article:

1. an outside agent (Claude, Cursor, ...) with a site token, through MCP or REST;
2. the BuildY Studio: the author edits in EditorY and asks the built-in agent to draft, rewrite or illustrate;
3. the site's own admin.

The owner's reference is Microsoft Word with Copilot, much simpler: the document on the left, the agent on the right;
the agent's edits arrive as suggestions to accept or reject, never applied silently unless the author allows it.

Licensing decides the conflict policy and the roles:

- **Regular**: one author plus agents. **Last write wins** across all three sources; no 409. Every save from any
  source bumps the record's `version` and writes a revision with its source (`api`, `mcp`, `studio`, `agent`,
  `admin`), so nothing is lost and the history says who changed what.
- **Extended**: agents plus a team (editor-in-chief, author, copywriter, illustrator), a status workflow draft →
  review → published, assignments, and the optimistic check (`If-Match` / `version`, 409 with a diff) turned on by the
  site setting `BUILDY_STRICT_VERSIONS=1`. Only the data model and this document exist for it now.

## Decision

### Where it lives

- A Project menu contribution "Content" (ADR 0010), visible when the project is managed (state `on`), opens
  `/p/:id/content[/:entry]`: a lazy chunk with its own dictionary (`content.en.json`, `content.ru.json`), icons
  (`app-icons/content-icons.tsx`) and styles; EditorY (`@ui8kit/editory-solid`, ProseMirror) loads only there, so the
  entry bundle and the entry CSS budget do not grow (SLO 1, `docs/slo.md`).
- The Studio never holds a site token. It calls the host seam (`/projects/:id/managed/entries`, `.../media`,
  `.../entries/:entry/revisions`, `.../drafts/:sid/:entry`); the host calls the site's API with a token of its own
  (0600 file on the server, reissued when the site refuses it). Images are shown through
  `GET /projects/:id/managed/media/:file`: the editor maps `/media/<file>` to that route on load and back on save,
  so the stored Markdown keeps the site's own URLs.
- The site must run (the preview): the page starts it and says so while it starts.

### Layout (8 + 4 px grid, UI8Kit primitives)

```
┌ top bar ─────────────────────────────────────────────────────────────────────────────────────┐
│ ← Articles   Title (inline input)        saved · v12   [Catch up] [History] [Editing ▾] [Publish] │
├ articles ─────┬ document ─────────────────────────────────────────┬ agent ─────────────────────┤
│ search        │ cover image (change / remove)                       │ Let's edit your document  │
│ + New article │ excerpt                                             │ [Allow editing ○]         │
│ list (status, │ EditorY body (inline images, / blocks, toolbar)     │ suggestion cards           │
│  updated)     │                                                     │  − old / + new  ✓ ✗        │
│               │ "changed elsewhere" banner (reload / keep mine)     │ chips: adjust tone, ...   │
│               │                                                     │ [+] prompt box   [send]    │
└───────────────┴─────────────────────────────────────────────────────┴───────────────────────────┘
```

- **Top bar**: back to the list, the title, the save state and version, **Catch up** (what changed since the
  author's last visit to this article: the revisions after it, by source, with times), **History** (every revision,
  newest first, with its source; *Restore* saves that snapshot as a new revision), the mode dropdown, **Publish**
  (draft ↔ published; this is the site's own status, not a share dialog). *Comments* is shown in the plan below,
  not in the bar until it works.
- **Modes**: *Editing* (autosave 2 s after the last keystroke, and Ctrl+S) and *Viewing* (read-only). *Suggesting*
  for human edits (track changes) is an Extended feature: with one author it only matters for agents, whose edits
  are always suggestions.
- **Agent panel**: "Let's edit your document"; the **Allow editing** switch (off by default: suggest only); the
  answer of the agent; quick-action chips *Adjust tone*, *Suggest improvements*, *Clean up formatting*, *Add
  illustration*, *See more* (*Shorten*, *Expand*, *Fix grammar*, *Write the excerpt*); the prompt box with **+**
  (upload an image into the article at the cursor, or pick one of the site's images) and send. The microphone is
  later.
- **Cover and images**: the cover (`metadata.cover_image`) sits above the body with *Change* / *Remove* (pick from
  the site's images or upload: PNG, JPEG, WebP up to 5 MB); inline images are EditorY figures.

### The built-in agent

The built-in agent is the project's coding agent (Cursor, Claude Code or Pi, whatever the server runs), in a chat of
its own per article. It edits the article as a file: the Studio writes the draft into that chat's work folder
(`.vibechat/content/<entry>.md`, front matter `title`, `excerpt`, `cover` and the Markdown body; the site's image
list in `.vibechat/content/media.md`), sends the instruction, and when the run ends reads the file back. The folder
is excluded from git and never merged into the project, so the agent cannot change the site's code by editing an
article. The chat stays in the project's chat list, so the conversation can go on there.

### Suggestions

The difference between the document and the agent's draft is shown as cards, one per changed run of blocks
(paragraphs, headings, lists, figures), plus one for the title, the excerpt and the cover: the old text struck out,
the new text, **Accept** and **Reject**, and **Accept all** / **Reject all**. Accepting writes the result through the
API with source `agent` (a revision the History shows as the agent's). With **Allow editing** on, everything is
applied at once and saved the same way. The author's unsaved typing is saved first, so a suggestion is computed
against what is stored.

### Changes from elsewhere

When the window gets focus, and every 30 s, the page reads the article's version. A newer version with no local
edits is loaded quietly ("updated by admin / agent"); with local edits a banner offers *Load theirs* or *Keep mine*
(last write wins: saving overwrites, and both stay in History).

### Kinds

The list has a native `<select>` of the site's kinds (`GET managed/manifest`: post, page, service, case, and any
content type the site declares). It opens on the kind last chosen in this project (kept in the browser), else the first
kind with entries, else the first one, and lists only that kind. **New** creates an entry of the chosen kind. The editor
shows the entry's own kind: its metadata fields from the manifest (`namespace: "metadata"`; a link must be a site path
or an http(s) URL), the cover only when the kind takes `cover_image`, and a save sends only the metadata keys the kind
takes (the cover and the fields changed since the last save).

## Later (not built now)

- **Comments** anchored to text ranges: a `comments` resource on the entry (`anchor: {block_id, from, to, quote}`),
  shown in the margin; the agent may answer a comment with a suggestion.
- **Extended**: roles on the site's users (`editor_in_chief`, `author`, `copywriter`, `illustrator`), entry fields
  `workflow_status` (draft, review, published), `assignee_id`, `due_at`; Suggesting mode for people; the strict
  version check with a merge view of the 409 diff.
- Voice input in the prompt box.

## Consequences

- One code path for all three sources: the site's API and its revisions. Admin saves become revisions through the
  starter's admin hook; the editor shows them after a reload or on focus.
- The agent's work costs a coding-agent run per request (tens of seconds); the panel shows progress and can be
  cancelled through the chat.
