import type { DesktopAdminKey, DesktopConnection } from "@buildy/agent-contract"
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
