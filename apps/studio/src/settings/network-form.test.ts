import { describe, expect, test } from "bun:test"
import en from "../i18n/settings.en.json"
import ru from "../i18n/settings.ru.json"
import type { NetworkPolicy } from "../host/types"
import { MODE_HINT, MODE_LABEL, NETWORK_MODES, checkDraft, closedInAllowlist, parseList, sameDraft, toDraft, toPolicy } from "./network-form"

const limits = { hosts: 64, packages: 200, fonts: 100 }
const base: NetworkPolicy = { mode: "closed", hosts: [], packages: [], fonts: ["*"], tools: { ui8kit: true, bunAdd: true, fonts: true } }

describe("network form", () => {
  test("lists split on lines, commas and spaces, without blanks or repeats", () => {
    expect(parseList(" zod\n\n@fontsource/*, zod  lucide-svelte ")).toEqual(["zod", "@fontsource/*", "lucide-svelte"])
    expect(parseList("")).toEqual([])
  })

  test("a policy survives the draft", () => {
    const p: NetworkPolicy = { mode: "allowlist", hosts: ["registry.npmjs.org"], packages: ["zod"], fonts: ["inter"], tools: { ui8kit: true, bunAdd: false, fonts: true } }
    expect(toPolicy(toDraft(p))).toEqual(p)
    expect(sameDraft(toDraft(p), { ...toDraft(p), packages: "zod\n" })).toBe(true)
    expect(sameDraft(toDraft(p), { ...toDraft(p), bunAdd: true })).toBe(false)
  })

  test("local checks: allowlist needs a host, hosts are names, limits hold", () => {
    expect(checkDraft(toDraft(base), limits)).toBeNull()
    expect(checkDraft({ ...toDraft(base), mode: "allowlist" }, limits)?.key).toBe("network.error.noHosts")
    expect(checkDraft({ ...toDraft(base), mode: "allowlist", hosts: "https://x.com" }, limits)).toEqual({ key: "network.error.badHost", vars: { host: "https://x.com" } })
    expect(checkDraft({ ...toDraft(base), mode: "allowlist", hosts: "*.buildy.tw registry.npmjs.org" }, limits)).toBeNull()
    expect(checkDraft({ ...toDraft(base), hosts: "a.com b.com" }, { ...limits, hosts: 1 })?.key).toBe("network.error.tooMany")
  })

  test("runtimes without a per-host filter", () => {
    expect(closedInAllowlist([{ runtime: "cursor-sdk", label: "Cursor", perHostFilter: true }, { runtime: "pi", label: "Pi", perHostFilter: true }]).map((r) => r.runtime)).toEqual([])
    expect(closedInAllowlist([{ runtime: "cursor-sdk", label: "Cursor", perHostFilter: true }, { runtime: "other", label: "Other", perHostFilter: false }]).map((r) => r.runtime)).toEqual(["other"])
  })

  test("every mode and every network key has its words in EN and RU", () => {
    const keys = Object.keys(en.messages).filter((k) => k.startsWith("network.") || k.startsWith("project."))
    expect(keys.length).toBeGreaterThan(10)
    for (const k of keys) expect((ru.messages as Record<string, string>)[k], k).toBeTruthy()
    for (const m of NETWORK_MODES) {
      for (const dict of [en.messages, ru.messages] as Record<string, string>[]) {
        expect(dict[MODE_LABEL[m]], m).toBeTruthy()
        expect(dict[MODE_HINT[m]], m).toBeTruthy()
      }
    }
  })
})
