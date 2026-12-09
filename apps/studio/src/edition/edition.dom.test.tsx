import { describe, expect, test } from "bun:test"
import type { DesktopAdminKey, DesktopEditionApply, DesktopEditionInfo, DesktopEditionInput } from "@buildy/agent-contract"
import type { HostClient } from "../host/host-client"

const tick = async (n = 8) => {
  for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0))
}
const info: DesktopEditionInfo = {
  edition: "ru-garage",
  profile: "private-server",
  contour: "ru",
  pi: true,
  keyNames: ["VIBECHAT_CLOUDRU_KEY", "VIBECHAT_RUCOMPAT_KEY", "VIBECHAT_YANDEX_KEY"],
}
const idle: DesktopEditionApply = { state: "idle", steps: [], now: 1, log: [] }

async function mount(admin: DesktopAdminKey, started: DesktopEditionInput[]) {
  const { render } = await import("solid-js/web")
  const { HostProvider } = await import("../host/context")
  const { EditionCard } = await import("./EditionCard")
  const client: Partial<HostClient> = {
    desktopEdition: async () => idle,
    desktopAdminKey: async () => admin,
    desktopEditionParse: async () => info,
    desktopEditionStart: async (i: DesktopEditionInput) => {
      started.push(i)
      return { ...idle, state: "running" }
    },
  }
  const host = document.createElement("div")
  document.body.append(host)
  render(() => <HostProvider client={client as HostClient}><EditionCard /></HostProvider>, host)
  await tick()
  return host
}

async function choose(host: HTMLElement) {
  const input = host.querySelector<HTMLInputElement>("[data-edition-file]")!
  const file = new File(["{}"], "edition.json", { type: "application/json" })
  Object.defineProperty(input, "files", { value: [file], configurable: true })
  input.dispatchEvent(new Event("change", { bubbles: true }))
  await tick()
}

describe("Settings > Server > Edition", () => {
  test("a visible file button, a masked input per key, keys optional, a reason while Apply is off", async () => {
    const started: DesktopEditionInput[] = []
    const host = await mount({ state: "ready", address: "203.0.113.5" }, started)
    const apply = () => host.querySelector<HTMLButtonElement>("[data-edition-apply]")!
    // Before a file: the file button is a styled label, Apply is off with its reason.
    expect(host.querySelector("label.btn [data-edition-file]")).not.toBeNull()
    expect(host.querySelector("[data-edition-file-name]")?.textContent).toBe("No file chosen")
    expect(apply().disabled).toBe(true)
    expect(host.querySelector("[data-edition-reason]")?.textContent).toContain("choose an edition.json")

    await choose(host)
    expect(host.querySelector("[data-edition-file-name]")?.textContent).toBe("edition.json")
    const inputs = [...host.querySelectorAll<HTMLInputElement>("input[data-edition-key]")]
    expect(inputs.map((i) => i.getAttribute("data-edition-key"))).toEqual(info.keyNames)
    expect(inputs.every((i) => i.type === "password" && i.closest("label") !== null)).toBe(true)
    expect(host.querySelector("[data-edition-key-count]")?.textContent).toBe("0 of 3 keys entered.")
    // Keys are optional: Apply is on with none filled, and says so.
    expect(apply().disabled).toBe(false)
    expect(host.querySelector('[data-edition-reason="nokeys"]')).not.toBeNull()

    inputs[0]!.value = "k-cloudru"
    inputs[0]!.dispatchEvent(new Event("input", { bubbles: true }))
    await tick()
    expect(host.querySelector("[data-edition-key-count]")?.textContent).toBe("1 of 3 keys entered.")
    apply().click()
    await tick()
    host.querySelector<HTMLButtonElement>("[data-edition-yes]")!.click()
    await tick()
    expect(started).toHaveLength(1)
    expect(started[0]!.keys).toEqual({ VIBECHAT_CLOUDRU_KEY: "k-cloudru" })
    host.remove()
  })

  test("no admin key: Apply is off and the reason names Settings, Server, Admin key", async () => {
    const host = await mount({ state: "none", address: "203.0.113.5" }, [])
    await choose(host)
    expect(host.querySelector<HTMLButtonElement>("[data-edition-apply]")!.disabled).toBe(true)
    expect(host.querySelector("[data-edition-reason]")?.textContent).toContain("Admin key")
    host.remove()
  })
})
