import { describe, expect, test } from "bun:test"
import type { DesktopAdminKey, DesktopConnection } from "@buildy/agent-contract"
import { ApiError } from "./chat/banner"
import { adminKeyActions, diagnosticsShown, saveReport, UPDATE_COMMAND, updateCanRun, updateCommand, updateShown } from "./server-tools"

const conn = (mode: "local" | "remote"): DesktopConnection => ({ mode, appVersion: "0.2.17", appProtocol: 1, sshPublicKey: "" })

describe("server tools (Settings > Server)", () => {
  test("the report: the app saves it, else the browser downloads the server's route", async () => {
    const urls: string[] = []
    const saved = await saveReport(
      { desktopSaveReport: async () => ({ saved: true, file: "/home/me/report.zip" }), hostDiagnosticsReportUrl: () => "/r" },
      (u) => urls.push(u),
    )
    expect(saved).toEqual({ kind: "saved", file: "/home/me/report.zip" })
    const canceled = await saveReport({ desktopSaveReport: async () => ({ saved: false }), hostDiagnosticsReportUrl: () => "/r" }, (u) => urls.push(u))
    expect(canceled.kind).toBe("canceled")
    const browser = await saveReport(
      {
        desktopSaveReport: async () => {
          throw new ApiError(404, "not connected")
        },
        hostDiagnosticsReportUrl: () => "/runtime/v1/host/diagnostics/report",
      },
      (u) => urls.push(u),
    )
    expect(browser.kind).toBe("browser")
    expect(urls).toEqual(["/runtime/v1/host/diagnostics/report"])
    await expect(
      saveReport(
        {
          desktopSaveReport: async () => {
            throw new ApiError(502, "tunnel down")
          },
          hostDiagnosticsReportUrl: () => "/r",
        },
        () => undefined,
      ),
    ).rejects.toThrow("tunnel down")
  })

  test("admin key actions", () => {
    const none: DesktopAdminKey = { state: "none", address: "203.0.113.5" }
    expect(adminKeyActions(none, conn("remote"))).toEqual({ create: true, check: false, exportKey: false, console: false })
    expect(adminKeyActions(none, conn("local")).create).toBe(false)
    const added: DesktopAdminKey = { state: "added", source: "added", consoleCommand: "incus exec …" }
    expect(adminKeyActions(added, conn("local"))).toEqual({ create: false, check: true, exportKey: true, console: true })
    const ready: DesktopAdminKey = { state: "ready", source: "wizard" }
    expect(adminKeyActions(ready, conn("remote"))).toEqual({ create: false, check: true, exportKey: true, console: false })
    expect(adminKeyActions(null, conn("remote")).create).toBe(false)
  })

  test("diagnostics need the server", () => {
    expect(diagnosticsShown(null)).toBe(true)
    expect(diagnosticsShown(conn("remote"))).toBe(true)
    expect(diagnosticsShown(conn("local"))).toBe(false)
  })

  test("update now: the live connection, or the command in a browser", () => {
    expect(UPDATE_COMMAND).toBe("sudo vibechat-server update")
    expect(updateShown(null)).toBe(true)
    expect(updateShown(conn("remote"))).toBe(true)
    expect(updateShown(conn("local"))).toBe(false)
    expect(updateCanRun({ supported: true, command: UPDATE_COMMAND }, conn("remote"))).toBe(true)
    expect(updateCanRun({ supported: false, command: UPDATE_COMMAND }, conn("remote"))).toBe(false)
    expect(updateCanRun({ supported: true, command: UPDATE_COMMAND }, null)).toBe(false)
    expect(updateCommand(null)).toBe(UPDATE_COMMAND)
    expect(updateCommand({ supported: false, command: "sudo vibechat-server update" })).toBe(UPDATE_COMMAND)
  })
})
