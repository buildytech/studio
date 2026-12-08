/**
 * The browser sign-in of a private-browser server (vibechat-server with VIBECHAT_BROWSER_LOGIN=1): its own routes
 * next to the sign-in form, outside the host seam (`/auth/status`, `/auth/logout`, `/auth/sessions/revoke-all`,
 * `/auth/totp/*`). Same-origin JSON calls only; the session cookie rides along (HttpOnly, never read here). A server
 * without these routes (the desktop app's own host, an older server) answers 404: the Studio then hides them.
 */
export type TotpStatus = { available: boolean; enabled: boolean; recoveryLeft?: number }
export type AuthStatus = { method: string; browserLogin: boolean; sessions: number; totp: TotpStatus }
export type TotpSetup = { secret: string; otpauthUri: string; qrSvg: string; expiresInSeconds: number }

async function call<T>(path: string, method: "GET" | "POST", body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    credentials: "same-origin",
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = (await res.json().catch(() => ({}))) as T & { error?: string }
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
  return data
}

/** null when this server has no browser sign-in routes. */
export async function authStatus(): Promise<AuthStatus | null> {
  try {
    return await call<AuthStatus>("/auth/status", "GET")
  } catch {
    return null
  }
}

/** Where the window goes after its session ended (the sign-in form). */
export const logout = () => call<{ next: string }>("/auth/logout", "POST", {})
export const revokeAllSessions = () => call<{ next: string; revoked: number }>("/auth/sessions/revoke-all", "POST", {})
export const totpSetup = () => call<TotpSetup>("/auth/totp/setup", "POST", {})
export const totpEnable = (code: string) => call<{ recoveryCodes: string[] }>("/auth/totp/enable", "POST", { code })
export const totpDisable = (code: string) => call<{ enabled: false }>("/auth/totp/disable", "POST", { code })

/** The QR code as an <img> source (the server's SVG is never put into the DOM as markup). */
export function qrDataUrl(svg: string): string {
  return "data:image/svg+xml;base64," + btoa(svg)
}

/** A same-origin path to go to, else "/". */
export function safeNext(next: string | undefined): string {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/"
}
