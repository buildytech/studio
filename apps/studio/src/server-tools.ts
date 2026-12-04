import type { DesktopAdminKey, DesktopConnection, DesktopUpdate } from "@buildy/agent-contract"
import { ApiError } from "./chat/banner"
import type { HostClient } from "./host/host-client"

export type ReportResult = { kind: "saved"; file?: string } | { kind: "canceled" } | { kind: "browser" }

/**
 * The server's diagnostics report. In the desktop app the app saves it (its Save dialog: the webviews do not all
 * save downloads); anywhere else (404 for the desktop route) the browser downloads the server's route.
 */
export async function saveReport(
  host: Pick<HostClient, "desktopSaveReport" | "hostDiagnosticsReportUrl">,
  navigate: (url: string) => void,
): Promise<ReportResult> {
  try {
    const r = await host.desktopSaveReport()
    return r.saved ? { kind: "saved", file: r.file } : { kind: "canceled" }
  } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 404) throw e
  }
  navigate(host.hostDiagnosticsReportUrl())
  return { kind: "browser" }
}

/** What the admin key card offers: make one (only through a live connection), check it, export it. */
export function adminKeyActions(key: DesktopAdminKey | null, conn: DesktopConnection | null) {
  const has = !!key && key.state !== "none"
  return {
    create: !!key && key.state === "none" && conn?.mode === "remote",
    check: has,
    exportKey: has,
    console: !!key && key.state === "added" && !!key.consoleCommand,
  }
}

/** Diagnostics need the server: connected in the desktop app, or the Studio opened in a browser (no desktop app). */
export function diagnosticsShown(conn: DesktopConnection | null): boolean {
  return conn === null || conn.mode === "remote"
}

/** The official-update command shown when the server is too old for Update now, or in a browser tab. */
export const UPDATE_COMMAND = "sudo vibechat-server update"

/** Update now: a live server connection in the app, or the command in a browser tab. Not on the start screen. */
export function updateShown(conn: DesktopConnection | null): boolean {
  return conn === null || conn.mode === "remote"
}

/** The console command the card should show (the app's answer, or the usual one). */
export function updateCommand(u: DesktopUpdate | null | undefined): string {
  return u?.command?.trim() || UPDATE_COMMAND
}

/** Whether the card offers the Update now button (the desktop route exists and the server is new enough). */
export function updateCanRun(u: DesktopUpdate | null | undefined, conn: DesktopConnection | null): boolean {
  return conn?.mode === "remote" && !!u?.supported
}
