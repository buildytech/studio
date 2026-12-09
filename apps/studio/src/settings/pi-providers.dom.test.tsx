import { describe, expect, mock, test } from "bun:test"
import type { PiProviderSave, PiProvidersState, PiProviderTestInput } from "@buildy/agent-contract"

let state: PiProvidersState = {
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
    { id: "xai", label: "xAI", kind: "openai", baseUrl: "https://api.x.ai/v1", jurisdiction: "us", keyEnv: "VIBECHAT_XAI_KEY", allowed: false, reason: "jurisdiction us is not allowed in the ru contour" },
  ],
  scopes: ["GIGACHAT_API_PERS", "GIGACHAT_API_B2B"],
}
const tests: PiProviderTestInput[] = []
const saves: { id: string; input: PiProviderSave }[] = []
const egress: unknown[] = []
let blocked = true
let applied = 0

mock.module("../api", () => ({
  api: {
    piProviders: async () => structuredClone(state),
    testPiProvider: async (input: PiProviderTestInput) => {
      tests.push(input)
      if (blocked) {
        return { ok: false, code: "egress_blocked", error: "the server cannot reach the provider", hosts: ["ngw.devices.sberbank.ru:9443"], models: [],
          egress: { hosts: ["ngw.devices.sberbank.ru:9443", "gigachat.devices.sberbank.ru"], reason: "provider:gigachat" } }
      }
      return { ok: true, hosts: [], models: [{ id: "GigaChat-2-Max" }, { id: "GigaChat-2-Pro" }] }
    },
    savePiProvider: async (id: string, input: PiProviderSave) => {
      saves.push({ id, input })
      state = { ...state, pending: true, providers: [...state.providers, { id, label: "Sber GigaChat", kind: "gigachat", baseUrl: "", keyEnv: "VIBECHAT_GIGACHAT_AUTH_KEY",
        keySet: true, default: false, hosts: [], models: input.models.map((m) => ({ id: m.upstream.toLowerCase(), label: m.upstream, upstream: m.upstream })) }] }
      return structuredClone(state)
    },
    removePiProvider: async () => structuredClone(state),
    setPiDefault: async () => structuredClone(state),
    applyPiProviders: async () => {
      applied++
      state = { ...state, pending: false }
      return { restarting: false }
    },
    desktopEgressAllow: async (input: unknown) => {
      egress.push(input)
      blocked = false
      return { available: true, added: ["ngw.devices.sberbank.ru:9443"] }
    },
  },
}))

const settle = async () => {
  for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0))
}
const input = (el: HTMLInputElement | HTMLSelectElement, v: string, ev = "input") => {
  el.value = v
  el.dispatchEvent(new Event(ev, { bubbles: true }))
}

describe("Settings > Agents > Pi > Providers", () => {
  test("add GigaChat: policy reason, egress offer, models, write-only key, apply", async () => {
    const { render } = await import("solid-js/web")
    const { PiProviders } = await import("./PiProviders")
    const host = document.createElement("div")
    document.body.append(host)
    const dispose = render(() => <PiProviders />, host)
    await settle()
    expect(host.querySelector("[data-pi-provider=cloudru] [data-pi-key]")?.getAttribute("data-pi-key")).toBe("set")
    expect(host.querySelector("[data-pi-policy]")?.textContent).toContain("ru jurisdiction only")

    host.querySelector<HTMLButtonElement>("[data-pi-add]")!.click()
    await settle()
    const xai = host.querySelector<HTMLOptionElement>('[data-pi-preset] option[value="xai"]')!
    expect(xai.disabled).toBe(true)
    expect(host.querySelector("[data-pi-refused=xai]")?.textContent).toContain("not allowed in the ru contour")
    expect(host.querySelector("[data-pi-scope]")).not.toBeNull()

    input(host.querySelector<HTMLInputElement>("[data-pi-key-input]")!, "auth-key-secret")
    host.querySelector<HTMLButtonElement>("[data-pi-test]")!.click()
    await settle()
    expect(tests[0]).toMatchObject({ preset: "gigachat", scope: "GIGACHAT_API_PERS", key: "auth-key-secret" })
    expect(host.querySelector("[data-egress-offer]")?.getAttribute("data-egress-offer")).toBe("provider:gigachat")
    expect(host.querySelector<HTMLButtonElement>("[data-pi-save]")!.disabled).toBe(true)

    host.querySelector<HTMLButtonElement>("[data-egress-allow]")!.click()
    await settle()
    expect(egress[0]).toEqual({ hosts: ["ngw.devices.sberbank.ru:9443", "gigachat.devices.sberbank.ru"], reason: "provider:gigachat" })
    // The offer tests again once the hosts are allowed.
    expect(tests).toHaveLength(2)
    expect(host.querySelector("[data-pi-test-ok]")).not.toBeNull()
    const boxes = [...host.querySelectorAll<HTMLInputElement>("[data-pi-model]")]
    expect(boxes.map((b) => b.checked)).toEqual([true, true])
    boxes[1]!.click()
    await settle()

    host.querySelector<HTMLButtonElement>("[data-pi-save]")!.click()
    await settle()
    expect(saves[0]).toEqual({ id: "gigachat", input: { preset: "gigachat", label: "Sber GigaChat", scope: "GIGACHAT_API_PERS", key: "auth-key-secret",
      models: [{ upstream: "GigaChat-2-Max", label: "GigaChat-2-Max" }], makeDefault: false } })
    expect(host.querySelector("[data-pi-form]")).toBeNull()
    expect(host.innerHTML).not.toContain("auth-key-secret")
    expect(host.querySelector("[data-pi-provider=gigachat]")).not.toBeNull()

    host.querySelector<HTMLButtonElement>("[data-pi-apply]")!.click()
    await settle()
    expect(applied).toBe(1)
    expect(host.querySelector("[data-pi-pending]")).toBeNull()
    dispose()
    host.remove()
  })
})
