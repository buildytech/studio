# BuildY Studio

The web interface of [BuildY](https://github.com/buildytech/vibechat-desktop), an AI website builder that runs on your
own server: projects, chat with the coding agent, code editor, live preview, settings and the managed-site tools.
It is a SolidJS single-page app built with UI8Kit. It talks only to the host seam under `/runtime/v1`.

The same build is used in two ways:

- **in the desktop app**, as the window onto your `vibechat-server` (over the app's SSH tunnel);
- **in a browser**, at your own domain behind a login (the private-browser profile, for example `app.example`).

The host, `vibechat-server` from [vibechat-desktop](https://github.com/buildytech/vibechat-desktop), serves the built
files and answers the seam. This repository is a git submodule of it.

## Quick start

Requirements: [Bun](https://bun.sh) 1.4.

```bash
bun install --frozen-lockfile
bun run verify          # kit lock, rules, typecheck, tests, desktop and shell builds, bundle budgets
bun run build:desktop   # apps/studio/dist, VITE_API_URL=/runtime/v1 (what vibechat-server serves)
bun run build:shell     # apps/studio/dist-shell (the desktop app's start screen)
```

To see your change in the real app, build it from vibechat-desktop (`bash scripts/build-frontend.sh` and
`scripts/build-shell.sh` there use this submodule).

## Layout

| Path | What |
| --- | --- |
| `apps/studio` | the Studio app: screens, stores, the `/runtime/v1` client, styles, i18n, tests |
| `packages/agent-contract` | Agent Contract v1 and the host seam: `src/host.ts` → generated `host-seam.json` (one source of truth) |
| `packages/studio-panel-contract` | the Studio side-panel registry contract |
| `scripts/gen-host-seam.ts` | regenerates `host-seam.json`; `scripts/lib/host-seam.test.ts` fails on drift |

## Documentation

- [Architecture](docs/ARCHITECTURE.md): layers, dependency injection, the data flow of a prompt.
- [Desktop and web](docs/desktop-and-web.md): one build, two ways in, what differs.
- [Keys and tokens in the Studio](docs/security.md): what the browser sends, sees and stores.
- [Decision records](docs/adr/README.md), [performance budgets](docs/slo.md), [UX review](docs/ux-review.md).
- [Contributing](CONTRIBUTING.md), [security policy](SECURITY.md).

Project templates live in [buildytech/templates](https://github.com/buildytech/templates).
