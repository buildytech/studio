import { describe, expect, mock, test } from "bun:test"
import type { ManagedStatus } from "../host/types"

let status: ManagedStatus = {
  available: true,
  state: "off",
  apiPath: "/api/v1",
  canSwitch: true,
  checks: [
    { id: "cluster", ok: true, message: "PostgreSQL 17.6" },
    { id: "starter", ok: true },
    { id: "data", ok: true },
    { id: "idle", ok: true },
  ],
}
const switches: (string | undefined)[] = []
let rollbacks = 0

// The section talks to the build's HostClient (src/api.ts): a fake with the three managed-mode routes.
mock.module("../api", () => ({
  api: {
    managed: async () => structuredClone(status),
    switchManaged: async (_id: string, locale?: string) => {
      switches.push(locale)
      status = {
        ...status,
        state: "on",
        step: "done",
        locale,
        database: "p_x",
        rows: 6,
        tables: [{ name: "posts", rows: 5 }, { name: "categories", rows: 1 }],
        backupId: "managed-20261206-120000-000",
        canSwitch: false,
        canRollback: true,
        origin: "https://preview.test/",
        cluster: { version: "17.6" },
      }
      return { state: "switching", locale: locale ?? "en" }
    },
    rollbackManaged: async () => {
      rollbacks++
      status = { ...status, state: "off", canSwitch: true, canRollback: false, database: undefined, origin: undefined }
      return { state: "off", restoredFrom: "managed-20261206-120000-000" }
    },
  },
}))

const tick = () => new Promise((r) => setTimeout(r, 0))
const settle = async () => {
  for (let i = 0; i < 8; i++) await tick()
}

describe("Project settings > Managed mode", () => {
  test("the wizard checks the locale, needs consent, switches and rolls back", async () => {
    const { render } = await import("solid-js/web")
    const Managed = (await import("./project/Managed")).default
    const host = document.createElement("div")
    document.body.append(host)
    render(() => <Managed projectId="p1" />, host)
    for (let i = 0; i < 8 && !host.querySelector("[data-managed-switch]"); i++) await tick()
    const btn = () => host.querySelector<HTMLButtonElement>("[data-managed-switch]")!
    expect(host.querySelectorAll("[data-managed-check][data-ok]").length).toBe(4)
    expect(btn().disabled).toBe(true)

    host.querySelector<HTMLInputElement>("[data-managed-agree]")!.click()
    await settle()
    expect(btn().disabled).toBe(false)

    const loc = host.querySelector<HTMLInputElement>("[data-managed-locale]")!
    loc.value = "not a tag"
    loc.dispatchEvent(new Event("input", { bubbles: true }))
    await settle()
    expect(host.querySelector("[data-managed-problem]")).not.toBeNull()
    expect(btn().disabled).toBe(true)

    loc.value = "ru"
    loc.dispatchEvent(new Event("input", { bubbles: true }))
    await settle()
    btn().click()
    await settle()
    expect(switches).toEqual(["ru"])
    expect(host.querySelector('[data-managed-state="on"]')).not.toBeNull()
    expect(host.querySelector<HTMLAnchorElement>("[data-managed-api]")!.textContent).toBe("https://preview.test/api/v1")

    const rb = () => host.querySelector<HTMLButtonElement>("[data-managed-rollback]")!
    expect(rb().disabled).toBe(true)
    host.querySelector<HTMLInputElement>("[data-managed-agree-rollback]")!.click()
    await settle()
    rb().click()
    await settle()
    expect(rollbacks).toBe(1)
    expect(host.querySelector('[data-managed-state="off"]')).not.toBeNull()
    host.remove()
  })

  test("a failed check keeps the switch off; the section is hidden without a cluster", async () => {
    status = { available: true, state: "failed", error: "boom. The project stayed on SQLite", apiPath: "/api/v1", canSwitch: false, checks: [{ id: "data", ok: false, message: "start the preview once" }] }
    const { render } = await import("solid-js/web")
    const Managed = (await import("./project/Managed")).default
    const host = document.createElement("div")
    document.body.append(host)
    render(() => <Managed projectId="p1" />, host)
    for (let i = 0; i < 8 && !host.querySelector("[data-managed-switch]"); i++) await tick()
    host.querySelector<HTMLInputElement>("[data-managed-agree]")!.click()
    await settle()
    expect(host.querySelector<HTMLButtonElement>("[data-managed-switch]")!.disabled).toBe(true)
    expect(host.querySelector("[data-managed-error]")!.textContent).toContain("stayed on SQLite")
    host.remove()

    const { visibleSections } = await import("./ProjectSettingsPage")
    expect(visibleSections(false).map((s) => s.id)).toEqual(["network"])
    expect(visibleSections(true).map((s) => s.id)).toEqual(["network", "managed"])
  })
})
