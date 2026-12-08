# Desktop and web: one Studio, two ways in

The Studio is the same bundle (`bun run build:desktop`) in both cases. `vibechat-server` serves it on
`127.0.0.1:18120` together with the host seam (`/runtime/v1`), on the same origin. What differs is how the browser
engine reaches that address and how it signs in. The server side is documented in vibechat-desktop:
[desktop and web](https://github.com/buildytech/vibechat-desktop/blob/main/docs/concepts/desktop-and-web.md).

| | Desktop app | Web (private-browser) |
| --- | --- | --- |
| Engine | the app's webview (Wails 3) | any browser |
| Address | `http://127.0.0.1:<local port>` (the app's proxy over SSH) | `https://<your domain>` through your TLS proxy |
| Sign-in | the app holds the host token and opens the window with a one-time ticket | a login form where you paste the host token (`serve --browser-login`) |
| Start screen | `dist-shell` (connect a server, set up a new one) | none |
| Desktop routes `/runtime/v1/desktop/*` | answered by the app itself (connection, admin key, Save As, Update now) | 404: the Studio hides or replaces those features |
| Preview | `http://<id>.preview.localhost:<port>` (macOS: one local port per preview) | `https://<id>.<preview suffix>` when the server has one |

## How the Studio adapts

- `src/host/index.ts`: the seam root is `VITE_API_URL`, `/runtime/v1` in the desktop build, so the same origin in both
  cases.
- Desktop-only calls (`desktopConnection`, `desktopAdminKey*`, `desktopSaveReport`, the update request) answer 404
  outside the app. Settings → Server then shows the browser path: the diagnostics report as a download instead of Save As, and
  the `sudo vibechat-server update` command instead of Update now (the same as in the app with a server too old
  for the route).
- `src/desktop-connection.ts`: the tunnel's ports (18120, 18121), the `authorized_keys` line for the tunnel user, and the
  protocol check that switches the window to the update screen.
- Preview URLs come from the host (`/projects/:id/preview/grant`); the Studio does not build them.

## When to use which

- The **desktop app** when you are the owner on your own machine: the server exposes only SSH.
- The **browser** when you want to work from any device, or several people share one owner login. It needs a domain,
  TLS and the token; see the server docs for the caveats (a login limit for the whole server, in-memory sessions).
