# Contributing

- `bun install`, then `bun run verify` before every push: kit lock check, `rules:check` (baseline only shrinks),
  typecheck, unit + DOM tests, desktop and shell builds, bundle budgets (`docs/slo.md`).
- TDD: a behaviour change starts with a failing test. Stream logic is tested on JSON fixtures of real runs
  (`src/chat/tools/fixtures`); views get a `*.dom.test.tsx` (happy-dom, `bun run test:dom`).
- UI: primitives from `src/primitives.ts`, strings in `src/i18n/*.en.json` and `*.ru.json`, colours from tokens, icons
  from `src/app-icons`. Markdown and CodeMirror live in `src/vendor-ui` (the exceptions zone).
- English only in code, comments, docs and tests. Translations live in the i18n JSON files; test data in another
  script uses `\u` escapes.
- Host access only through `HostClient` (`src/host`); the `/runtime/v1` seam is generated (`bun run gen:host-seam`).
  A seam change also needs the host's contract test in vibechat-desktop.
- Never put a key or token in `localStorage`, a log or a URL ([docs/security.md](docs/security.md)).
- A decision that changes a contract or a budget is an ADR in `docs/adr` ([index](docs/adr/README.md)).
- Push to `main` (no force-push, no `--no-verify`); CI runs the same `verify` plus coverage. vibechat-desktop then
  moves its submodule pin.
