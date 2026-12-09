import { describe, expect, test } from "bun:test"
import type { PiProvidersState } from "@buildy/agent-contract"
import { editForm, newForm, newProviderId, picksAfterTest, presetOptions, saveInput, testEgressNeed, togglePick } from "./pi-providers"

const ru: PiProvidersState = {
  editable: true,
  policy: { contour: "ru", allowed: ["ru"], reason: "The ru contour takes providers in the ru jurisdiction only." },
  pending: false,
  providers: [
    { id: "cloudru", label: "Cloud.ru", kind: "openai", baseUrl: "https://foundation-models.api.cloud.ru/v1", jurisdiction: "ru", keyEnv: "VIBECHAT_CLOUDRU_KEY",
      keySet: true, default: true, hosts: ["foundation-models.api.cloud.ru"], models: [{ id: "gigachat-4", label: "GigaChat-4", upstream: "GigaChat/GigaChat-4" }] },
  ],
  default: { provider: "cloudru", model: "gigachat-4" },
  presets: [
    { id: "gigachat", label: "Sber GigaChat", kind: "gigachat", baseUrl: "https://gigachat.devices.sberbank.ru/api/v1", jurisdiction: "ru", keyEnv: "VIBECHAT_GIGACHAT_AUTH_KEY", allowed: true },
    { id: "cloudru", label: "Cloud.ru", kind: "openai", baseUrl: "https://foundation-models.api.cloud.ru/v1", jurisdiction: "ru", keyEnv: "VIBECHAT_CLOUDRU_KEY", allowed: true },
    { id: "openrouter", label: "OpenRouter", kind: "openai", baseUrl: "https://openrouter.ai/api/v1", jurisdiction: "us", keyEnv: "VIBECHAT_OPENROUTER_KEY", allowed: false, reason: "jurisdiction us is not allowed in the ru contour" },
    { id: "custom", label: "Custom", kind: "openai", baseUrl: "", jurisdiction: "", keyEnv: "", allowed: true },
  ],
  scopes: ["GIGACHAT_API_PERS", "GIGACHAT_API_B2B", "GIGACHAT_API_CORP"],
}

describe("Pi providers editor", () => {
  test("a refused preset stays visible, disabled, with its reason", () => {
    const o = presetOptions(ru).find((x) => x.value === "openrouter")!
    expect(o.disabled).toBe(true)
    expect(o.label).toContain("not allowed in the ru contour")
  })

  test("the key is sent only when typed, and a custom provider carries its URL and zone", () => {
    const f = { ...newForm(ru, "custom"), label: "My LLM", baseUrl: " https://llm.ru.example/v1 ", jurisdiction: "ru", picks: [{ upstream: "m" }] }
    expect(saveInput(f)).toEqual({ preset: "custom", label: "My LLM", baseUrl: "https://llm.ru.example/v1", jurisdiction: "ru", models: [{ upstream: "m" }], makeDefault: false })
    expect(saveInput({ ...f, key: " sk-1 " }).key).toBe("sk-1")
    expect(newProviderId(ru, f)).toBe("my-llm")
    expect(newProviderId(ru, { ...newForm(ru, "cloudru") })).toBe("cloudru-2")
    expect(newProviderId(ru, { ...newForm(ru, "custom"), label: "GigaChat" })).toBe("custom-gigachat")
    expect(newProviderId(ru, { ...newForm(ru, "custom"), label: "1st" })).toBe("p-1st")
    const g = newForm(ru, "gigachat")
    expect(g.scope).toBe("GIGACHAT_API_PERS")
    expect(saveInput({ ...g, picks: [{ upstream: "GigaChat-2-Max" }] }).scope).toBe("GIGACHAT_API_PERS")
    expect(newProviderId(ru, g)).toBe("gigachat")
  })

  test("editing keeps the saved models and never the key", () => {
    const f = editForm(ru, ru.providers[0]!)
    expect(f.key).toBe("")
    expect(f.preset).toBe("cloudru")
    expect(f.picks.map((p) => p.upstream)).toEqual(["GigaChat/GigaChat-4"])
    expect(saveInput(f).key).toBeUndefined()
  })

  test("models after a test, and the egress offer of a refused host", () => {
    const r = { ok: true, hosts: ["x.ru"], models: [{ id: "a" }, { id: "b", contextWindow: 8000 }] }
    expect(picksAfterTest([], r).map((p) => p.upstream)).toEqual(["a", "b"])
    expect(picksAfterTest([{ upstream: "b" }, { upstream: "gone" }], r).map((p) => p.upstream)).toEqual(["b"])
    expect(togglePick([], { id: "b", contextWindow: 8000 }, true)).toEqual([{ upstream: "b", label: "b", contextWindow: 8000 }])
    expect(togglePick([{ upstream: "b" }], { id: "b" }, false)).toEqual([])
    expect(testEgressNeed(r)).toBeNull()
    expect(testEgressNeed({ ok: false, code: "egress_blocked", hosts: ["ngw.devices.sberbank.ru:9443"], models: [],
      egress: { hosts: ["ngw.devices.sberbank.ru:9443"], reason: "provider:gigachat" } })).toEqual({ hosts: ["ngw.devices.sberbank.ru:9443"], reason: "provider:gigachat" })
  })
})
