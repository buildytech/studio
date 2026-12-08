# Architecture — BuildY Studio

The Studio is a SolidJS single-page app. Hosts serve its built files and answer the host seam under `/runtime/v1`
(ADR 0002). It never talks to anything else.

```mermaid
flowchart LR
  subgraph studio["buildytech/studio (this repo)"]
    direction TB
    UI["Screens and components\n(UI8Kit primitives, tag retag)"]
    VM["Stores and services\n(chat reducer, tool-call model, panels, preview lifecycle)"]
    HC["HostClient interface\n(src/host)"]
    CT["packages/agent-contract\nhost.ts → host-seam.json"]
    I18N["src/i18n/ui.{en,ru}.json\n(dictionary)"]
    TOK["src/styles/tokens.css\n(colors, type scale)"]
    UI --> VM --> HC
    UI --> I18N
    UI --> TOK
    HC -.->|"routes + capabilities"| CT
  end
  subgraph server["vibechat-server (Go, in vibechat-desktop)"]
    GH["Seam handlers /runtime/v1"]
    AG["Coding agents\n(Cursor SDK bridge or Pi, sandboxed)"]
    WT["git worktrees"]
    PX["preview gateway\n(127.0.0.1:18121, grant or cookie)"]
    GH --> AG
    GH --> WT
    GH --> PX
  end
  APP["Desktop app (Wails 3)\nwindow + SSH tunnel"]
  WEB["Browser\n(private-browser, login)"]
  APP -->|"same origin over the tunnel"| GH
  WEB -->|"same origin over HTTPS"| GH
  HC -->|"HttpHostClient (same origin)"| GH
  CT -.->|"pinned JSON, Go contract test"| GH
  T["buildytech/templates"] -.->|"submodule of vibechat-server"| server
```

## Layers and their rules

| Layer | Path | May import | Rules |
| --- | --- | --- | --- |
| Screens / components | `apps/studio/src/{Projects,Studio,Settings}.tsx`, `chat/*.tsx`, `studio/**`, `editor/*.tsx` | stores, services, kit, i18n | UI8Kit app layer (ADR 0003): primitives only, ARIA via props, tokens, Lucide, `t()` for words |
| Stores and services | `chat/*.ts`, `chat/tools/*`, `studio/panels/*.ts`, `preview-lifecycle.ts` | `HostClient` (interface), contracts | pure where possible, unit-tested; no DOM |
| Host access | `src/host/` | `@buildy/agent-contract` | the only code that knows URLs; `HttpHostClient` over a `HostTransport` |
| Contracts | `packages/agent-contract`, `packages/studio-panel-contract` | zod | additive only; generated JSON committed |
| Kit | `src/kit` (ui8kit@3, generated) | — | never edited by hand; `ui8kit check` |
| Vendor wrappers | `src/vendor-ui` (markdown, CodeMirror) | third-party | outside the rules zone, ADR 0004 |

## Dependency injection

`createHostClient(config)` returns a `HostClient`. `index.tsx` makes one for the build (same origin) and
provides it with `HostProvider`; components take it from `useHost()`. Tests pass a fake transport. The legacy
module-level `api` object is that same default client and is removed once every caller uses `useHost()`.

## Data flow of a prompt

1. The composer calls `host.promptAgent(...)`; the host answers 200 (outcome) or 202 (`runId`).
2. The chat opens `host.openAgentEvents(...)`; `readAgentEventStream` parses SSE frames (1 MiB cap) into
   `AgentEvent`s validated by zod.
3. The chat reducer folds messages; `reduceToolEvent` folds tool calls (ADR 0005); the view renders through the tool
   renderer registry.
4. `files.changed` tells the preview panel to reload (HMR covers most edits).

## Where to change what

- New seam route: `packages/agent-contract/src/host.ts` → `bun run gen:host-seam` → a `HostClient` method → the
  host's contract test.
- New tool kind: a renderer in `chat/tools/renderers/` and one `register()` line.
- New project menu item (ADR 0010): `registerProjectMenuItem` in the feature module, import that module from `src/contributions.ts`, add keys to `ui.en.json` / `ui.ru.json`. Do not edit `ProjectMenu.tsx` or `Studio.tsx`.
- New words: `src/i18n/ui.en.json` and `ui.ru.json`, then `t("key")`. Long help texts of a lazy card: their own DictionaryV04 files
  (`src/i18n/help.en.json` / `help.ru.json`, `th("key")`), so the entry bundle stays in budget. Locale: `navigator.language`, default English.
- New color or type size: `src/styles/tokens.css` only.
