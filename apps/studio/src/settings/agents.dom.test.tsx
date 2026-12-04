import { describe, expect, mock, test } from "bun:test"
import type { AgentSettings, AgentSettingsPatch } from "@buildy/agent-contract"

const models = ["auto", "gpt-5", "claude-4-sonnet", "claude-4-opus", "gemini-3"].map((m) => ({
  id: `cursor/${m}`,
  label: m,
  provider: "cursor",
  hidden: false,
}))

let state: AgentSettings = {
  default: "cursor-sdk",
  hiddenModels: [],
  agents: [{ runtime: "cursor-sdk", label: "Cursor", enabled: true, status: "ready", detail: "", modelSource: "runtime", models }],
}
const puts: AgentSettingsPatch[] = []

function answer(patch?: AgentSettingsPatch): AgentSettings {
  if (patch) {
    puts.push(patch)
    const hidden = patch.hiddenModels ?? state.hiddenModels
    state = {
      ...state,
      hiddenModels: hidden,
      agents: state.agents.map((a) => ({ ...a, models: a.models.map((m) => ({ ...m, hidden: hidden.includes(m.id) })) })),
    }
  }
  return structuredClone(state)
}

// The section talks to the build's HostClient (src/api.ts): a fake with the two Settings > Agents routes.
mock.module("../api", () => ({
  api: {
    agentSettings: async () => answer(),
    putAgentSettings: async (patch: AgentSettingsPatch) => answer(patch),
  },
}))

const tick = () => new Promise((r) => setTimeout(r, 0))

describe("Settings > Agents: the model list", () => {
  test("turn all off, search, then turn the found ones on", async () => {
    const { render } = await import("solid-js/web")
    const Agents = (await import("./sections/Agents")).default
    const host = document.createElement("div")
    document.body.append(host)
    render(() => <Agents />, host)
    for (let i = 0; i < 5 && !host.querySelector("[data-models-all]"); i++) await tick()
    const boxes = () => [...host.querySelectorAll<HTMLInputElement>("fieldset input[type=checkbox]")]
    expect(boxes()).toHaveLength(5)
    expect(host.querySelector("[data-models-count]")?.textContent).toContain("5 of 5")

    host.querySelector<HTMLButtonElement>('[data-models-all="off"]')!.click()
    for (let i = 0; i < 5; i++) await tick()
    expect(puts.at(-1)?.hiddenModels?.sort()).toEqual(models.map((m) => m.id).sort())
    expect(boxes().every((b) => !b.checked)).toBe(true)

    const search = host.querySelector<HTMLInputElement>('fieldset input[type="search"]')!
    search.value = "claude"
    search.dispatchEvent(new Event("input", { bubbles: true }))
    await tick()
    expect(boxes()).toHaveLength(2)
    const on = host.querySelector<HTMLButtonElement>('[data-models-all="on"]')!
    expect(on.textContent).toBe("Turn found on")
    on.click()
    for (let i = 0; i < 5; i++) await tick()
    expect(puts.at(-1)?.hiddenModels?.sort()).toEqual(["cursor/auto", "cursor/gemini-3", "cursor/gpt-5"])
    expect(host.querySelector("[data-models-count]")?.textContent).toContain("2 of 5")
    host.remove()
  })
})
