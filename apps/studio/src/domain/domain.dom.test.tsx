import { describe, expect, test } from "bun:test"
import type { DesktopDomainApply, DesktopDomainInput } from "@buildy/agent-contract"
import type { HostClient } from "../host/host-client"
import { domainInput, domainReady, domainRecords } from "./DomainFields"

const tick = async (n = 5) => {
  for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0))
}
const steps = (state: "pending" | "done" | "failed"): DesktopDomainApply["steps"] => [
  { id: "connect", state: state === "pending" ? "pending" : "done" },
  { id: "domain", state, subs: [{ id: "dns", state }, { id: "caddy", state: state === "failed" ? "pending" : state }] },
  { id: "verify", state: state === "done" ? "done" : "pending" },
]

async function mount(client: Partial<HostClient>) {
  const { render } = await import("solid-js/web")
  const { HostProvider } = await import("../host/context")
  const { DomainCard } = await import("./DomainCard")
  const host = document.createElement("div")
  document.body.append(host)
  render(() => <HostProvider client={client as HostClient}><DomainCard /></HostProvider>, host)
  await tick()
  return host
}

const type = (el: HTMLInputElement, v: string) => {
  el.value = v
  el.dispatchEvent(new Event("input", { bubbles: true }))
}

describe("Domain and HTTPS (Settings > Server)", () => {
  test("names: cleaned, optional, both required once one is typed, the records", () => {
    expect(domainInput({ previewSuffix: "", sitesTarget: "", studioHost: "" })).toBeUndefined()
    expect(domainInput({ previewSuffix: " *.Preview.Example.net. ", sitesTarget: "https://sites.example.net/", studioHost: "" })).toEqual({ previewSuffix: "preview.example.net", sitesTarget: "sites.example.net" })
    expect(domainReady({ previewSuffix: "preview.example.net", sitesTarget: "", studioHost: "" })).toBe(false)
    expect(domainRecords({ previewSuffix: "p.example.net", sitesTarget: "s.example.net", studioHost: "a.example.net" }, "203.0.113.5:22")).toEqual([
      "s.example.net A 203.0.113.5", "*.p.example.net A 203.0.113.5", "a.example.net A 203.0.113.5",
    ])
  })

  test("apply after a confirmation; a DNS problem shows; the last names fill the form", async () => {
    let sent = null as DesktopDomainInput | null
    let st: DesktopDomainApply = { state: "idle", steps: steps("pending"), now: 1, log: [], address: "203.0.113.5" }
    const host = await mount({
      desktopDomain: async () => st,
      desktopDomainStart: async (input) => {
        sent = input
        st = { ...st, state: "failed", steps: steps("failed"), domain: input, problem: { code: "dns", message: "DNS is not ready yet: sites.example.net has no A record yet." } }
        return st
      },
    })
    expect(host.querySelector("[data-domain-card]")?.getAttribute("data-domain-card")).toBe("idle")
    const apply = host.querySelector<HTMLButtonElement>("[data-domain-apply]")!
    expect(apply.disabled).toBe(true)
    type(host.querySelector<HTMLInputElement>('[data-domain-field="previewSuffix"]')!, "preview.example.net")
    type(host.querySelector<HTMLInputElement>('[data-domain-field="sitesTarget"]')!, "sites.example.net")
    await tick()
    expect(host.querySelector("[data-domain-records]")?.textContent).toContain("sites.example.net A 203.0.113.5")
    expect(apply.disabled).toBe(false)
    apply.click()
    await tick()
    host.querySelector<HTMLButtonElement>("[data-domain-yes]")!.click()
    await tick()
    expect(sent).toEqual({ previewSuffix: "preview.example.net", sitesTarget: "sites.example.net" })
    expect(host.querySelector("[data-domain-problem]")?.getAttribute("data-domain-problem")).toBe("dns")
    expect(host.querySelector('[data-domain-steps] [data-sub="dns"]')?.getAttribute("data-state")).toBe("failed")
    host.remove()

    st = { state: "done", steps: steps("done"), now: 1, log: [], domain: { previewSuffix: "preview.example.net", sitesTarget: "sites.example.net" } }
    const again = await mount({ desktopDomain: async () => st })
    expect(again.querySelector<HTMLInputElement>('[data-domain-field="sitesTarget"]')?.value).toBe("sites.example.net")
    expect(again.querySelector("[data-domain-done]")?.textContent).toContain("preview.example.net")
    again.remove()
  })

  test("outside the desktop app the card stays hidden", async () => {
    const { ApiError } = await import("../chat/banner")
    const host = await mount({ desktopDomain: async () => { throw new ApiError(404, "not found") } })
    expect(host.querySelector("[data-domain-card]")).toBeNull()
    host.remove()
  })
})
