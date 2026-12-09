import { describe, expect, mock, test } from "bun:test"
import type { AdminPanelInfo, ManagedStatus, ManagedToken } from "../host/types"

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
const connect = { origin: "https://preview.test", mcp: "https://preview.test/mcp", api: "https://preview.test/api/v1", openapi: "https://preview.test/api/v1/openapi.json", apiPath: "/api/v1", openapiPath: "/api/v1/openapi.json", mcpPath: "/mcp" }
let tokens: ManagedToken[] = [
  { id: "T1", name: "old", prefix: "bty_aaaaaaaaaa", scopes: ["entries:read"], expires_at: "2001-01-01T00:00:00Z", created_at: "2000-12-01T00:00:00Z" },
]
const created: { name: string; scopes: string[]; days: number }[] = []
const revoked: string[] = []
let backups: { id: string; reason: string; createdAt: string; bytes: number; rows: number; tables: number; media: number; migrations: number }[] = []
const dataActions: string[] = []
let panel: AdminPanelInfo = { mode: "full", adminEnabled: true, canToggle: true }
const panelPuts: boolean[] = []
const SECRET = "bty_bbbbbbbbbb_0123456789012345678901234567890123456789"

// The section talks to the build's HostClient (src/api.ts): a fake with the three managed-mode routes.
mock.module("../api", () => ({
  api: {
    managed: async () => structuredClone(status),
    adminPanel: async () => structuredClone(panel),
    setAdminPanel: async (_id: string, enabled: boolean) => {
      panelPuts.push(enabled)
      panel = { ...panel, adminEnabled: enabled }
      return { ...structuredClone(panel), restarted: { preview: true } }
    },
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
    managedTokens: async () => ({ data: structuredClone(tokens), scopes: ["entries:read", "entries:write", "tokens:write"], connect }),
    createManagedToken: async (_id: string, body: { name: string; scopes: string[]; days: number }) => {
      created.push(body)
      const record: ManagedToken = { id: "T2", name: body.name, prefix: "bty_bbbbbbbbbb", scopes: body.scopes, expires_at: "2099-01-01T00:00:00Z", created_at: "2026-12-06T00:00:00Z" }
      tokens = [record, ...tokens]
      return { token: SECRET, record, connect }
    },
    revokeManagedToken: async (_id: string, tokenId: string) => {
      revoked.push(tokenId)
      tokens = tokens.map((t) => (t.id === tokenId ? { ...t, revoked_at: "2026-12-06T01:00:00Z" } : t))
    },
    managedBackups: async () => ({ keep: 5, backups: structuredClone(backups) }),
    createManagedBackup: async () => {
      const b = { id: `pg-20261207-0100${backups.length}0-manual`, reason: "manual", createdAt: "2026-12-07T01:00:00Z", bytes: 2048, rows: 12, tables: 9, media: 1, migrations: 30 }
      backups = [b, ...backups]
      return b
    },
    importManagedBackup: async () => backups[0],
    managedBackupUrl: (_id: string, b: string) => `/runtime/v1/projects/p/managed/backups/${b}/file`,
    restoreManagedBackup: async (_id: string, b: string) => {
      dataActions.push("restore " + b)
      return { ok: true, action: "restore", backup: { ...backups[0]!, id: "pg-20261207-020000-before-restore" }, restoredFrom: b, rows: 12, restarted: true }
    },
    resetManagedData: async () => {
      dataActions.push("reset")
      return { ok: true, action: "reset", backup: { ...backups[0]!, id: "pg-20261207-030000-reset" }, removed: 40, restarted: true }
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

    // Data (phase 7): dump now, restore after a confirm, reset only with consent.
    for (let i = 0; i < 8 && !host.querySelector("[data-managed-data]"); i++) await tick()
    host.querySelector<HTMLButtonElement>("[data-managed-backup]")!.click()
    await settle()
    const id = backups[0]!.id
    expect(host.querySelector(`[data-managed-backup-id="${id}"]`)).not.toBeNull()
    host.querySelector<HTMLButtonElement>(`[data-managed-restore="${id}"]`)!.click()
    await settle()
    host.querySelector<HTMLButtonElement>("[data-managed-restore-confirm]")!.click()
    await settle()
    expect(dataActions).toEqual(["restore " + id])
    expect(host.querySelector("[data-managed-data-notice]")!.textContent).toContain("pg-20261207-020000-before-restore")
    const reset = () => host.querySelector<HTMLButtonElement>("[data-managed-reset]")!
    expect(reset().disabled).toBe(true)
    host.querySelector<HTMLInputElement>("[data-managed-agree-reset]")!.click()
    await settle()
    reset().click()
    await settle()
    expect(dataActions).toEqual(["restore " + id, "reset"])
    expect(host.querySelector("[data-managed-data-notice]")!.textContent).toContain("pg-20261207-030000-reset")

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
    expect(visibleSections(false).map((s) => s.id)).toEqual(["network", "variables"])
    expect(visibleSections(true).map((s) => s.id)).toEqual(["network", "managed", "variables"])
  })

  test("the admin panel switch of a full build; a headless site is read only", async () => {
    const { render } = await import("solid-js/web")
    const AdminPanel = (await import("./project/AdminPanel")).default
    const host = document.createElement("div")
    document.body.append(host)
    render(() => <AdminPanel projectId="p1" />, host)
    for (let i = 0; i < 8 && !host.querySelector("[data-admin-toggle]"); i++) await tick()
    const toggle = host.querySelector<HTMLInputElement>("[data-admin-toggle]")!
    expect(toggle.checked).toBe(true)
    toggle.click()
    await settle()
    expect(panelPuts).toEqual([false])
    expect(host.querySelector("[data-admin-notice]")!.textContent).toContain("404")
    host.remove()

    panel = { mode: "headless", preset: "blog", adminEnabled: false, canToggle: false }
    const host2 = document.createElement("div")
    document.body.append(host2)
    render(() => <AdminPanel projectId="p1" />, host2)
    for (let i = 0; i < 8 && !host2.querySelector("[data-admin-headless]"); i++) await tick()
    expect(host2.querySelector("[data-admin-headless]")!.textContent).toContain("headless (remote admin)")
    expect(host2.querySelector("[data-admin-toggle]")).toBeNull()
    host2.remove()
    panel = { mode: "full", adminEnabled: true, canToggle: true }
  })

  test("Connect agent issues a token once, lists and revokes tokens", async () => {
    const { render } = await import("solid-js/web")
    const ConnectAgent = (await import("./project/ConnectAgent")).default
    const host = document.createElement("div")
    document.body.append(host)
    render(() => <ConnectAgent projectId="p1" />, host)
    for (let i = 0; i < 8 && !host.querySelector("[data-connect-tokens]"); i++) await tick()
    expect(host.querySelector('[data-connect-token="T1"]')!.getAttribute("data-state")).toBe("expired")
    expect(host.querySelector('[data-connect-revoke="T1"]')).toBeNull()
    expect(host.querySelector("[data-connect-endpoints]")!.textContent).toContain("https://preview.test/mcp")

    const create = () => host.querySelector<HTMLButtonElement>("[data-connect-create]")!
    expect(create().disabled).toBe(true)
    const name = host.querySelector<HTMLInputElement>("[data-connect-name]")!
    name.value = "Claude"
    name.dispatchEvent(new Event("input", { bubbles: true }))
    await settle()
    // The recommended preset is preselected; custom with no scope cannot create; the editor preset never includes tokens:write.
    expect(host.querySelector<HTMLInputElement>('[data-connect-preset="recommended"]')!.checked).toBe(true)
    expect(host.querySelector("[data-connect-scope-list]")!.textContent).toBe((await import("./project/ConnectAgent")).RECOMMENDED_SCOPES.join(", "))
    host.querySelector<HTMLInputElement>('[data-connect-preset="custom"]')!.click()
    await settle()
    expect(create().disabled).toBe(true)
    host.querySelector<HTMLInputElement>('[data-connect-preset="editor"]')!.click()
    await settle()
    expect(host.querySelector("[data-connect-scope-list]")!.textContent).not.toContain("tokens:write")
    const days = host.querySelector<HTMLInputElement>("[data-connect-days]")!
    days.value = "400"
    days.dispatchEvent(new Event("input", { bubbles: true }))
    await settle()
    expect(create().disabled).toBe(true)
    days.value = "30"
    days.dispatchEvent(new Event("input", { bubbles: true }))
    await settle()
    create().click()
    await settle()
    expect(created).toEqual([{ name: "Claude", scopes: (await import("./project/ConnectAgent")).EDITOR_SCOPES, days: 30 }])
    expect(host.querySelector<HTMLInputElement>("[data-connect-secret]")!.value).toBe(SECRET)
    const snippet = host.querySelector<HTMLTextAreaElement>("[data-connect-snippet]")!.value
    expect(snippet).toContain('"url": "https://preview.test/mcp"')
    expect(snippet).toContain("Bearer " + SECRET)
    host.querySelector<HTMLButtonElement>("[data-connect-dismiss]")!.click()
    await settle()
    expect(host.querySelector("[data-connect-secret]")).toBeNull()
    expect(host.textContent).not.toContain(SECRET)

    // Revoke asks once more, then revokes.
    host.querySelector<HTMLButtonElement>('[data-connect-revoke="T2"]')!.click()
    await settle()
    expect(revoked).toEqual([])
    host.querySelector<HTMLButtonElement>('[data-connect-revoke="T2"]')!.click()
    await settle()
    expect(revoked).toEqual(["T2"])
    expect(host.querySelector('[data-connect-token="T2"]')!.getAttribute("data-state")).toBe("revoked")
    host.remove()
  })

  test("preset scopes come from the host's contract when it sends them", async () => {
    const { scopesFor, RECOMMENDED_SCOPES, EDITOR_SCOPES } = await import("./project/ConnectAgent")
    const hosted = [{ id: "recommended", title: "Recommended", description: "", scopes: ["entries:write", "media:write"], default: true, tools: ["get_entry"] }]
    expect(scopesFor("recommended", [], hosted)).toEqual(["entries:write", "media:write"])
    expect(scopesFor("recommended", [])).toEqual(RECOMMENDED_SCOPES)
    expect(scopesFor("editor", [], hosted)).toEqual(EDITOR_SCOPES)
    expect(scopesFor("custom", ["entries:read"], hosted)).toEqual(["entries:read"])
    for (const s of [RECOMMENDED_SCOPES, EDITOR_SCOPES]) expect(s).not.toContain("tokens:write")
  })
})
