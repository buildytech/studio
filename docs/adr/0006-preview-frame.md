# ADR 0006 — The preview frame is an exception

Status: accepted (2026-11-24)

## Context

The Preview panel shows the user's app in an `<iframe>` served from the preview origin. UI8Kit has no frame primitive,
and the frame needs `allow="clipboard-read *; clipboard-write *"` (Permissions-Policy delegation) or paste and copy
inside the app fail.

## Decision

The frame lives in the exceptions zone of ADR 0004 as `src/vendor-ui/PreviewFrame.tsx`, the only `<iframe>` of the
Studio. Its props are the title, the class, the ref (the panel arms the grant URL on it once) and the load event.

## Consequences

`rules:check` reports no raw tag for the preview; a second frame would need this ADR amended.

## Addendum: an app that keeps its own frame policy is not framed (host 0.2.20)

A Cargo app (Laravel Rust, host ADR 0005, profile flag `PublicOrigin`) keeps its own `X-Frame-Options` / CSP and its
`SameSite=Lax` cookies: the host does not rewrite them. In the Studio frame such an app is blocked
("refused to connect") and its sign-in and CSRF cookies cannot work, so the Studio no longer mounts the iframe for it:

- The host says so: `public_origin` on a project, `publicOrigin` on `GET /projects/:id/status`, with `build`
  (`state` building | ready | failed, `step`, `compiled`, the end of the log after a failure) and, while a ZIP import is
  open, `setup` (`phase` toolchain | fetch | build, `line`, `compiled`). All additive; a host before 0.2.20 sends none
  of them and its projects keep the frame.
- The Preview panel shows a card (`PreviewExternalCard`): why the preview is not in the frame, the build state, and one
  button, "Open in new window". The window is named per project (`buildy-preview-<id>`): the first click opens it
  (blank, in the click itself, opener cut, then sent to the one-time grant URL); later clicks bring it to the front,
  and send it to the grant again only when the route changed (`preview-window.ts`).
- "Ready" for such an app is the site, not the port: its build status page answers HTTP from the first second, so the
  host reports `build.state` and the card follows that, not `status`.
- Its words live in `preview.en.json` / `preview.ru.json`, loaded with the lazy Preview and Editor chunks (SLO 1).
  Vite and Go previews are unchanged: framed, with the frame headers removed by the gateway.
