# Keys and tokens in the Studio

The full picture of where secrets live on the server is in vibechat-desktop:
[security and keys](https://github.com/buildytech/vibechat-desktop/blob/main/docs/concepts/security-and-keys.md). This
page covers the browser side only. Each point was checked against `apps/studio/src`.

## What the Studio sends

- **The Cursor API key**, once, when you save it in Settings → Models and keys:
  `PUT /runtime/v1/me/credentials/<runtime>/<provider>` with `{ "key": … }`. It travels over the SSH tunnel (desktop) or
  your HTTPS proxy (web). The server stores it; the Studio does not keep a copy. `DELETE` on the same path forgets it.
- **Provider keys of the Pi contour are never entered in the Studio.** They live in credential files on the server,
  read into its memory at start; Settings → Agents only shows whether each one is set (`provider_key_missing`).
- **The host token** is typed into the web login form only (`/auth/login`, served by the host, not by this app). In the
  desktop app the token stays in the OS keychain on the Go side and never reaches the webview.
- **A one-time code** (two-factor sign-in, web only) when you turn the factor on or off in Settings → Security:
  `POST /auth/totp/enable|disable` with `{ "code": … }`.

## What the Studio receives

- For the Cursor key: a mask (the last four characters), the account and the status. Never the key itself.
- For a managed site's API / MCP token: the secret **once**, right after you issue it in Project settings → Managed
  mode → Connect agent, with copy buttons and a ready client snippet. The list afterwards shows names, scopes and
  expiry only. Copy the token into your client's environment; it cannot be shown again.
- When you turn on two-factor sign-in (Settings → Security, web only): the authenticator secret and its QR code, and
  then ten recovery codes, each **once**. The QR code is shown as an image (`data:` URL), never inserted as markup. Nothing
  of it is stored in the browser; the server keeps the secret and only hashes of the recovery codes.
- The server admin key (desktop only) is created, checked and exported by the app over `/runtime/v1/desktop/*`.

## What the Studio stores in the browser

`localStorage` holds only interface state: theme and skin, panel layout, the chat export preference, graph positions,
the content editor's last visit and its "allow" toggle. No key, token or password is written there.

## Session

The Studio uses the host's `HttpOnly`, `SameSite=Strict` session cookie (also `Secure` over HTTPS), which script cannot
read. Requests go to the same origin. On the web profile the host also refuses cross-site API requests, so a preview
page (code the agent wrote, on a sibling subdomain) cannot drive the Studio's API with your session; a preview domain
separate from the Studio's makes those requests cross-site, so the cookie is not even sent.

Settings → Security (web only; `src/auth-session.ts`, outside the host seam): **Sign out** ends this session on the
server (`POST /auth/logout`), **Sign out everywhere** ends every session (`POST /auth/sessions/revoke-all`), and
two-factor sign-in can be turned on or off. The section is hidden in the desktop app, which signs in through its SSH
tunnel.

## Content-Security-Policy

`vibechat-server` serves the Studio with a CSP: scripts only from the bundle plus the hash of the inline theme snippet
in `index.html` (computed by the server from the built file, so editing that snippet needs no other change),
`connect-src 'self'`, frames only to the preview origins (`*.localhost`, `127.0.0.1` ports and the public preview
suffix), `object-src 'none'`, `base-uri 'none'`, `frame-ancestors 'self'`. Styles keep `'unsafe-inline'` (style
attributes and user skins) and images may come from `https:`. New code must not add inline scripts, `eval`, or calls to
other origins.
