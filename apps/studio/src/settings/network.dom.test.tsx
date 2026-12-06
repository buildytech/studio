import { describe, expect, mock, test } from "bun:test"
import type { NetworkPolicy, NetworkSettings } from "../host/types"

const defaults: NetworkPolicy = { mode: "closed", hosts: [], packages: [], fonts: ["*"], tools: { ui8kit: true, bunAdd: true, fonts: true } }
let policy: NetworkPolicy = structuredClone(defaults)
const puts: NetworkPolicy[] = []
const answer = (): NetworkSettings => ({
  policy: structuredClone(policy),
  defaults,
  runtimes: [
    { runtime: "cursor-sdk", label: "Cursor", perHostFilter: true },
    { runtime: "pi", label: "Pi", perHostFilter: false },
  ],
  ui8kitCli: "ui8kit@3.7.3",
  limits: { hosts: 64, packages: 200, fonts: 100 },
})

// The section talks to the build's HostClient (src/api.ts): a fake with the two Network & tools routes.
mock.module("../api", () => ({
  api: {
    network: async () => answer(),
    putNetwork: async (_id: string, p: NetworkPolicy) => {
      puts.push(p)
      policy = p
      return answer()
    },
  },
}))

const tick = () => new Promise((r) => setTimeout(r, 0))
const settle = async () => {
  for (let i = 0; i < 5; i++) await tick()
}

describe("Project settings > Network & tools", () => {
  test("allowlist needs a host; saving sends the lists; Pi is named as closed", async () => {
    const { render } = await import("solid-js/web")
    const Network = (await import("./project/Network")).default
    const host = document.createElement("div")
    document.body.append(host)
    render(() => <Network projectId="p1" />, host)
    for (let i = 0; i < 5 && !host.querySelector("[data-network-save]"); i++) await tick()
    const save = () => host.querySelector<HTMLButtonElement>("[data-network-save]")!
    expect(host.querySelector<HTMLInputElement>('[data-network-mode="closed"]')!.checked).toBe(true)
    expect(save().disabled).toBe(true)

    host.querySelector<HTMLInputElement>('[data-network-mode="allowlist"]')!.click()
    await settle()
    expect(host.querySelector("[data-network-problem]")).not.toBeNull()
    expect(save().disabled).toBe(true)
    expect(host.querySelector('[data-network-closed="pi"]')).not.toBeNull()
    expect(host.querySelector('[data-network-closed="cursor-sdk"]')).toBeNull()

    const hosts = host.querySelector<HTMLTextAreaElement>('[data-network-list="hosts"]')!
    hosts.value = "registry.npmjs.org\n"
    hosts.dispatchEvent(new Event("input", { bubbles: true }))
    const pkgs = host.querySelector<HTMLTextAreaElement>('[data-network-list="packages"]')!
    pkgs.value = "zod, @tanstack/*"
    pkgs.dispatchEvent(new Event("input", { bubbles: true }))
    await settle()
    expect(host.querySelector("[data-network-problem]")).toBeNull()
    save().click()
    await settle()
    expect(puts.at(-1)).toEqual({ mode: "allowlist", hosts: ["registry.npmjs.org"], packages: ["zod", "@tanstack/*"], fonts: ["*"], tools: defaults.tools })
    expect(save().disabled).toBe(true)

    host.querySelector<HTMLInputElement>('[data-network-tool="bunAdd"]')!.click()
    await settle()
    expect(host.querySelector('[data-network-list="packages"]')).toBeNull()
    save().click()
    await settle()
    expect(puts.at(-1)?.tools.bunAdd).toBe(false)
    host.remove()
  })
})
