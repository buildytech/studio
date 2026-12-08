import { describe, expect, mock, test } from "bun:test"
import type { SiteVariableInput, SiteVariablesInfo } from "../host/types"

const base: SiteVariablesInfo = {
  file: "macros.json",
  exists: false,
  managed: true,
  siteRunning: true,
  types: ["text", "multiline", "email", "phone", "url", "date"],
  groups: ["contacts", "legal", "requisites", "seo", "other"],
  remaining: 3,
  entries: { "01PAGE": { kind: "page", slug: "requisites", title: "Requisites" } },
  variables: [
    { name: "PUBLIC_EMAIL", type: "email", group: "contacts", status: "empty", value: "", count: 2, places: ["content/terms.md:3", "db:01PAGE/content:4"] },
    { name: "BANK", type: "text", group: "requisites", status: "empty", value: "", count: 1, places: ["content/requisites.md:2"], needs: "bank name" },
  ],
}
let info: SiteVariablesInfo = structuredClone(base)
const calls: string[] = []

mock.module("../api", () => ({
  api: {
    siteVariables: async () => structuredClone(info),
    saveSiteVariables: async (_id: string, values: Record<string, SiteVariableInput>) => {
      calls.push("save " + JSON.stringify(values))
      if (values.PUBLIC_EMAIL?.value === "nope") throw new Error("PUBLIC_EMAIL: not an email address")
      info = {
        ...info,
        exists: true,
        variables: info.variables.map((v) => (values[v.name]?.value ? { ...v, value: values[v.name]!.value!, status: "filled" as const } : v)),
      }
      return structuredClone(info)
    },
    applySiteVariables: async () => {
      calls.push("apply")
      info = {
        ...info,
        remaining: 1,
        variables: info.variables.map((v) => (v.status === "filled" ? { ...v, status: "applied" as const, count: 0, places: [], appliedCount: 2 } : v)),
        apply: { commit: "abcdef1234567", files: ["content/terms.md"], records: ["01PAGE"], filled: 2, reapplied: 0, conflicts: [] },
      }
      return structuredClone(info)
    },
  },
}))

const tick = () => new Promise((r) => setTimeout(r, 0))
const settle = async () => {
  for (let i = 0; i < 8; i++) await tick()
}
const type = (el: HTMLInputElement, v: string) => {
  el.value = v
  el.dispatchEvent(new Event("input", { bubbles: true }))
}

describe("Project settings > Site variables", () => {
  test("groups, places, a refused value, save and apply", async () => {
    const { render } = await import("solid-js/web")
    const SiteVariables = (await import("./project/SiteVariables")).default
    const host = document.createElement("div")
    document.body.append(host)
    render(() => <SiteVariables projectId="p1" />, host)
    await settle()
    expect(host.querySelector("[data-vars-group=contacts] [data-vars-key=PUBLIC_EMAIL]")).not.toBeNull()
    expect(host.querySelector("[data-vars-group=requisites] [data-vars-key=BANK]")).not.toBeNull()
    expect(host.querySelector("[data-vars-remaining]")!.textContent).toContain("3")
    const places = [...host.querySelectorAll("[data-vars-place]")].map((p) => p.textContent)
    expect(places).toContain('page "Requisites" (/requisites) content:4')
    const email = host.querySelector<HTMLInputElement>("[data-vars-value=PUBLIC_EMAIL]")!
    expect(email.type).toBe("email")
    expect(host.querySelector<HTMLButtonElement>("[data-vars-save]")!.disabled).toBe(true)
    type(email, "nope")
    await settle()
    expect(host.querySelector<HTMLButtonElement>("[data-vars-apply]")!.disabled).toBe(true)
    host.querySelector<HTMLButtonElement>("[data-vars-save]")!.click()
    await settle()
    expect(host.querySelector("[data-vars-error]")!.textContent).toContain("not an email address")
    type(email, "office@example.org")
    await settle()
    host.querySelector<HTMLButtonElement>("[data-vars-save]")!.click()
    await settle()
    expect(calls).toContain('save {"PUBLIC_EMAIL":{"value":"office@example.org"}}')
    expect(host.querySelector("[data-vars-key=PUBLIC_EMAIL] [data-vars-status]")!.getAttribute("data-vars-status")).toBe("filled")
    host.querySelector<HTMLButtonElement>("[data-vars-apply]")!.click()
    await settle()
    expect(calls).toContain("apply")
    expect(host.querySelector("[data-vars-notice]")!.textContent).toContain("abcdef1234")
    expect(host.querySelector("[data-vars-key=PUBLIC_EMAIL] [data-vars-status]")!.getAttribute("data-vars-status")).toBe("applied")
    host.remove()
  })

  test("place labels and the changed fields", async () => {
    const { placeLabel, changedValues } = await import("./project/SiteVariables")
    expect(placeLabel("content/a.md:3", {})).toBe("content/a.md:3")
    expect(placeLabel("db:X1/metadata.action_href:1", { X1: { kind: "service", slug: "s", title: "S" } })).toBe('service "S" (/s) metadata.action_href:1')
    expect(changedValues(base.variables, { BANK: { value: "" }, PUBLIC_EMAIL: { value: "a@b.example", source: "" } })).toEqual({ PUBLIC_EMAIL: { value: "a@b.example" } })
  })
})
