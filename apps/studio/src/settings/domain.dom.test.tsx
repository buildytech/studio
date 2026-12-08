import { describe, expect, mock, test } from "bun:test"
import type { DomainsInfo } from "../host/types"

let info: DomainsInfo = {
  available: true,
  target: "sites.example.net",
  addresses: ["192.0.2.10"],
  tier: "regular",
  domain: null,
  site: { state: "off" },
  canPublish: false,
  publishBlocked: "Add and verify a domain first.",
}
const calls: string[] = []

// The section talks to the build's HostClient (src/api.ts): a fake with the domain and publish routes.
mock.module("../api", () => ({
  api: {
    domains: async () => structuredClone(info),
    setDomain: async (_id: string, host: string) => {
      calls.push(`set ${host}`)
      info = {
        ...info,
        domain: {
          host,
          apex: false,
          status: "pending",
          records: [
            { type: "CNAME", name: host, value: "sites.example.net", purpose: "route" },
            { type: "TXT", name: `_buildy-verify.${host}`, value: "buildy-verify=abc", purpose: "verify" },
          ],
        },
      }
      return structuredClone(info)
    },
    verifyDomain: async () => {
      calls.push("verify")
      info = { ...info, domain: { ...info.domain!, status: "verified" }, canPublish: true, publishBlocked: undefined }
      return structuredClone(info)
    },
    publish: async () => {
      calls.push("publish")
      info = { ...info, site: { state: "live", url: "https://blog.example.org/" } }
      return structuredClone(info)
    },
    unpublish: async () => {
      calls.push("unpublish")
      info = { ...info, site: { state: "off" } }
      return structuredClone(info)
    },
    removeDomain: async () => structuredClone(info),
  },
}))

const tick = () => new Promise((r) => setTimeout(r, 0))
const settle = async () => {
  for (let i = 0; i < 6; i++) await tick()
}

describe("Project settings > Domain", () => {
  test("input helpers: a pasted URL becomes its host; junk is refused", async () => {
    const { domainInput, plausibleDomain } = await import("./project/Domain")
    expect(domainInput(" https://Blog.Example.org/path?q=1 ")).toBe("blog.example.org")
    expect(domainInput("example.com.")).toBe("example.com")
    expect(plausibleDomain("blog.example.org")).toBe(true)
    expect(plausibleDomain("xn--e1afmkfd.xn--p1ai")).toBe(true)
    expect(plausibleDomain("localhost")).toBe(false)
    expect(plausibleDomain("bad_name.example.org")).toBe(false)
    expect(plausibleDomain("-x.example.org")).toBe(false)
  })

  test("add a domain, see the records, verify, publish and unpublish", async () => {
    const { render } = await import("solid-js/web")
    const Domain = (await import("./project/Domain")).default
    const host = document.createElement("div")
    document.body.append(host)
    render(() => <Domain projectId="p1" />, host)
    for (let i = 0; i < 6 && !host.querySelector("[data-domain-host]"); i++) await tick()
    const publish = () => host.querySelector<HTMLButtonElement>("[data-site-publish]")!
    expect(publish().disabled).toBe(true)
    expect(host.querySelector("[data-publish-blocked]")).not.toBeNull()

    const input = host.querySelector<HTMLInputElement>("[data-domain-host]")!
    input.value = "https://blog.example.org/"
    input.dispatchEvent(new Event("input", { bubbles: true }))
    await settle()
    host.querySelector<HTMLButtonElement>("[data-domain-add]")!.click()
    await settle()
    expect(calls).toContain("set blog.example.org")
    expect(host.querySelector("[data-domain-name]")!.textContent).toBe("blog.example.org")
    expect(host.querySelectorAll("[data-domain-record]").length).toBe(2)
    expect(host.querySelector('[data-domain-state="pending"]')).not.toBeNull()

    host.querySelector<HTMLButtonElement>("[data-domain-verify]")!.click()
    await settle()
    expect(host.querySelector('[data-domain-state="verified"]')).not.toBeNull()
    expect(publish().disabled).toBe(false)

    publish().click()
    await settle()
    expect(host.querySelector('[data-site-state="live"]')).not.toBeNull()
    expect(host.querySelector("[data-site-url]")!.getAttribute("href")).toBe("https://blog.example.org/")

    host.querySelector<HTMLButtonElement>("[data-site-unpublish]")!.click()
    await settle()
    expect(calls).toEqual(["set blog.example.org", "verify", "publish", "unpublish"])
    expect(host.querySelector('[data-site-state="off"]')).not.toBeNull()
    expect(host.querySelector("[data-site-unpublish]")).toBeNull()
    host.remove()
  })

  test("a host without custom domains says so", async () => {
    info = { ...info, available: false, reason: "" }
    const { render } = await import("solid-js/web")
    const Domain = (await import("./project/Domain")).default
    const host = document.createElement("div")
    document.body.append(host)
    render(() => <Domain projectId="p1" />, host)
    await settle()
    expect(host.querySelector("[data-domain-unavailable]")).not.toBeNull()
    host.remove()
  })

  test("the section is listed only when the host serves custom domains", async () => {
    const { visibleSections } = await import("./ProjectSettingsPage")
    expect(visibleSections(false, false).map((s) => s.id)).toEqual(["network", "variables"])
    expect(visibleSections(true, true).map((s) => s.id)).toEqual(["network", "managed", "domain", "variables"])
  })
})
