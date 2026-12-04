import { describe, expect, test } from "bun:test"
import type { DesktopAdminKey, DesktopConnection, DesktopUpdate } from "@buildy/agent-contract"
import { ApiError } from "./chat/banner"
import type { HostClient } from "./host/host-client"

const tick = async (n = 5) => {
  for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0))
}
const remote: DesktopConnection = {
  mode: "remote",
  appVersion: "0.2.17",
  appProtocol: 1,
  sshPublicKey: "",
  target: { address: "203.0.113.5", user: "vibechat-tunnel", hostKeyFingerprint: "SHA256:x", tokenSaved: true },
}

async function mount(client: Partial<HostClient>, conn: DesktopConnection | null) {
  const { render } = await import("solid-js/web")
  const { HostProvider } = await import("./host/context")
  const ServerTools = (await import("./ServerTools")).default
  const host = document.createElement("div")
  document.body.append(host)
  render(() => <HostProvider client={client as HostClient}><ServerTools conn={conn} /></HostProvider>, host)
  await tick()
  return host
}

describe("ServerTools (Settings > Server)", () => {
  test("an older server: make the admin key, see the console line, check it, export it", async () => {
    let key: DesktopAdminKey = { state: "none", address: "203.0.113.5" }
    const host = await mount(
      {
        desktopAdminKey: async () => key,
        desktopAdminKeyCreate: async () => (key = { state: "added", source: "added", address: "203.0.113.5", fingerprint: "SHA256:adm", consoleCommand: "incus exec vibechat-owner -- cat /var/lib/vibechat/admin-key.pub" }),
        desktopAdminKeyCheck: async () => (key = { ...key, state: "ready", checkedAt: 1 }),
        desktopAdminKeyExport: async () => ({ saved: true, file: "/home/me/vibechat-admin-203.0.113.5", sshCommand: 'ssh -i "/home/me/vibechat-admin-203.0.113.5" root@203.0.113.5' }),
        hostDiagnosticsLogs: async () => ({ kind: "logs", text: "a\nb", source: "journal", at: "x" }),
      },
      remote,
    )
    expect(host.querySelector("[data-admin-key]")?.getAttribute("data-admin-key")).toBe("none")
    expect(host.querySelector("[data-admin-export]")).toBeNull()
    host.querySelector<HTMLButtonElement>("[data-admin-create]")!.click()
    await tick()
    expect(host.querySelector("[data-admin-console]")?.textContent).toContain("incus exec vibechat-owner")
    host.querySelector<HTMLButtonElement>("[data-admin-check]")!.click()
    await tick()
    expect(host.querySelector("[data-admin-key]")?.getAttribute("data-admin-key")).toBe("ready")
    expect(host.querySelector("[data-admin-console]")).toBeNull()
    host.querySelector<HTMLButtonElement>("[data-admin-export]")!.click()
    await tick()
    expect(host.querySelector("[data-admin-ssh]")?.textContent).toBe('ssh -i "/home/me/vibechat-admin-203.0.113.5" root@203.0.113.5')

    host.querySelector<HTMLButtonElement>('[data-diag="logs"]')!.click()
    await tick()
    expect(host.querySelector('[data-diag-out="logs"]')?.textContent).toBe("a\nb")
    host.remove()
  })

  test("a browser tab: no admin key card, diagnostics with a doctor", async () => {
    const host = await mount(
      {
        desktopAdminKey: async () => {
          throw new ApiError(404, "nope")
        },
        hostDiagnosticsDoctor: async () => ({ kind: "doctor", text: "FAIL sandbox x", ok: false, at: "x" }),
      },
      null,
    )
    expect(host.querySelector("[data-admin-key]")).toBeNull()
    host.querySelector<HTMLButtonElement>('[data-diag="doctor"]')!.click()
    await tick()
    expect(host.querySelector('[data-diag-out="doctor"]')?.textContent).toContain("FAIL")
    expect(host.textContent).toContain("Doctor found a FAIL line.")
    host.remove()
  })

  test("not connected (the start screen): the admin key without diagnostics", async () => {
    const host = await mount({ desktopAdminKey: async () => ({ state: "ready", source: "wizard", fingerprint: "SHA256:a" }) }, { ...remote, mode: "local" })
    expect(host.querySelector("[data-admin-key]")?.getAttribute("data-admin-key")).toBe("ready")
    expect(host.querySelector("[data-admin-create]")).toBeNull()
    expect(host.querySelector("[data-diagnostics]")).toBeNull()
    expect(host.querySelector("[data-update]")).toBeNull()
    host.remove()
  })

  test("update now: confirm, then the status; a server too old shows the command", async () => {
    let started = 0
    let status: DesktopUpdate = { supported: true, command: "sudo vibechat-server update", state: "up_to_date", current: "0.2.18", at: "x" }
    const host = await mount(
      {
        desktopAdminKey: async () => ({ state: "none" }),
        desktopUpdateStatus: async () => status,
        desktopUpdateNow: async () => {
          started++
          status = { supported: true, command: "sudo vibechat-server update", state: "installed", installed: "v0.2.19", serverVersion: "0.2.19", at: "x" }
          return { supported: true, command: "sudo vibechat-server update", state: "requested", current: "0.2.18", at: "x" }
        },
      },
      { ...remote, serverOutdated: true, appVersion: "0.2.19", server: { version: "0.2.18", protocol: 1, minClientProtocol: 1, instanceId: "0123456789abcdef0123" } },
    )
    expect(host.querySelector("[data-update-outdated]")?.textContent).toContain("older than this app")
    expect(host.querySelector("[data-update-now]")).not.toBeNull()
    host.querySelector<HTMLButtonElement>("[data-update-now]")!.click()
    await tick()
    expect(started).toBe(0)
    expect(host.querySelector("[data-update-ask]")).not.toBeNull()
    host.querySelector<HTMLButtonElement>("[data-update-no]")!.click()
    await tick()
    expect(started).toBe(0)
    host.querySelector<HTMLButtonElement>("[data-update-now]")!.click()
    await tick()
    host.querySelector<HTMLButtonElement>("[data-update-yes]")!.click()
    await tick(12)
    expect(started).toBe(1)
    expect(host.querySelector('[data-update-status="installed"]')?.textContent).toContain("0.2.19")
    host.remove()

    const old = await mount(
      {
        desktopAdminKey: async () => ({ state: "none" }),
        desktopUpdateStatus: async () => ({ supported: false, command: "sudo vibechat-server update" }),
      },
      remote,
    )
    expect(old.querySelector("[data-update]")?.getAttribute("data-update")).toBe("unavailable")
    expect(old.querySelector("[data-update-now]")).toBeNull()
    expect(old.querySelector("[data-update-command]")?.textContent).toBe("sudo vibechat-server update")
    old.remove()
  })

  test("a browser tab: the update command, no Update now button", async () => {
    const host = await mount({ hostDiagnosticsDoctor: async () => ({ kind: "doctor", text: "ok", ok: true, at: "x" }) }, null)
    expect(host.querySelector("[data-update-command]")?.textContent).toBe("sudo vibechat-server update")
    expect(host.querySelector("[data-update-now]")).toBeNull()
    host.remove()
  })
})
