import { describe, expect, test } from "bun:test"
import type { DesktopServer, DesktopServers } from "@buildy/agent-contract"
import { ApiError } from "./chat/banner"

const tick = async (n = 5) => {
  for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0))
}
const eu: DesktopServer = { id: "a1b2c3d4e5f60718", label: "EU stand", address: "203.0.113.5", user: "vibechat-tunnel", hostKeyFingerprint: "SHA256:x", tokenSaved: true, current: true, connected: false }
const ru: DesktopServer = { id: "0f1e2d3c4b5a6978", label: "", address: "198.51.100.7", user: "vibechat-tunnel", hostKeyFingerprint: "", tokenSaved: false, current: false, connected: false }

async function mount(servers: DesktopServers, calls: string[], onMode: (on: boolean) => Promise<void> = async () => undefined) {
  const { render } = await import("solid-js/web")
  const { ServerList } = await import("./ServerList")
  const host = document.createElement("div")
  document.body.append(host)
  render(() => (
    <ServerList servers={servers} busy={false} onConnect={(s) => calls.push(`connect ${s.id}`)} onEdit={(s) => calls.push(`edit ${s.id}`)}
      onForget={(s) => calls.push(`forget ${s.id}`)} onAdd={() => calls.push("add")} onMode={onMode} />
  ), host)
  await tick()
  return host
}

describe("ServerList (start screen, ADR 0023 in vibechat-desktop)", () => {
  test("rows with Connect (only with a saved token), Forget and Add server", async () => {
    const calls: string[] = []
    const host = await mount({ multiServer: true, servers: [eu, ru] }, calls)
    const rows = host.querySelectorAll("[data-server]")
    expect(rows.length).toBe(2)
    expect(rows[0].textContent).toContain("EU stand")
    expect(rows[1].textContent).toContain("198.51.100.7") // no label: the address
    const connects = host.querySelectorAll<HTMLButtonElement>("[data-server-connect]")
    expect(connects[1].disabled).toBe(true)
    connects[0].click()
    host.querySelectorAll<HTMLButtonElement>("[data-server-forget]")[1].click()
    host.querySelector<HTMLButtonElement>("[data-server-add]")!.click()
    expect(calls).toEqual([`connect ${eu.id}`, `forget ${ru.id}`, "add"])
  })

  test("single-server mode shows only the toggle; turning it off with two servers explains the refusal", async () => {
    const single = await mount({ multiServer: false, servers: [eu] }, [])
    expect(single.querySelectorAll("[data-server]").length).toBe(0)
    expect(single.querySelector<HTMLInputElement>("[data-server-mode]")!.checked).toBe(false)

    const host = await mount({ multiServer: true, servers: [eu, ru] }, [], async () => {
      throw new ApiError(409, "forget all servers but one first")
    })
    const toggle = host.querySelector<HTMLInputElement>("[data-server-mode]")!
    toggle.checked = false
    toggle.dispatchEvent(new Event("change", { bubbles: true }))
    await tick()
    expect(host.querySelector("[role=alert]")?.textContent).toBeTruthy()
  })
})
