import type { DesktopConnection } from "@buildy/agent-contract"
import { needsUpdate } from "../desktop-connection"

/** What the start screen shows for a connection state. */
export type ShellView = "loading" | "update" | "connecting" | "connected" | "choose"

export function shellView(conn: DesktopConnection | null | undefined): ShellView {
  if (!conn) return "loading"
  if (needsUpdate(conn)) return "update"
  if (conn.connecting) return "connecting"
  // Remote: the app has already moved the window to the server's Studio; this page shows only for a moment.
  if (conn.mode === "remote") return "connected"
  return "choose"
}

/** The start screen opens on the setup wizard when no server was saved yet, else on Connect. */
export function firstTab(conn: DesktopConnection | null | undefined, saved = 0): "connect" | "setup" {
  return conn?.target || saved > 0 ? "connect" : "setup"
}

/** File > Add server and Switch server open the start screen with ?servers=add or ?servers=list (ADR 0023 in vibechat-desktop). */
export function serversParam(search: string): "add" | "list" | null {
  const v = new URLSearchParams(search).get("servers")
  return v === "add" || v === "list" ? v : null
}
