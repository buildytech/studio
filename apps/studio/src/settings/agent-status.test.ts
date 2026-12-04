import { describe, expect, test } from "bun:test"
import { AgentStatusSchema } from "@buildy/agent-contract"
import en from "../i18n/settings.en.json"
import ru from "../i18n/settings.ru.json"
import { AGENT_STATUS_HINT, AGENT_STATUS_LABEL, filterModels, nextEnabled, nextHidden, setAllHidden } from "./agent-status"

describe("agent status words", () => {
  test("every status the host can send has a label, and every hint exists in EN and RU", () => {
    for (const status of AgentStatusSchema.options) {
      expect(AGENT_STATUS_LABEL[status], status).toBeTruthy()
      for (const dict of [en.messages, ru.messages] as Record<string, string>[]) {
        expect(dict[AGENT_STATUS_LABEL[status]], status).toBeTruthy()
        const hint = AGENT_STATUS_HINT[status]
        if (hint) expect(dict[hint], status).toBeTruthy()
      }
    }
    expect(AGENT_STATUS_HINT.missing_bridge).toBeTruthy()
  })
})

describe("agent choices stay valid", () => {
  test("turning an agent off keeps one on and moves the default", () => {
    expect(nextEnabled(["pi", "cursor-sdk"], "pi", false, "pi")).toEqual({ enabled: ["cursor-sdk"], default: "cursor-sdk" })
    expect(nextEnabled(["pi", "cursor-sdk"], "cursor-sdk", false, "pi")).toEqual({ enabled: ["pi"], default: "pi" })
    expect(nextEnabled(["pi"], "pi", false, "pi")).toBeNull()
    expect(nextEnabled(["pi"], "cursor-sdk", true, "pi")).toEqual({ enabled: ["pi", "cursor-sdk"], default: "pi" })
  })

  test("hiding and showing a model", () => {
    expect(nextHidden([], "cursor/auto", false)).toEqual(["cursor/auto"])
    expect(nextHidden(["cursor/auto", "pi/x"], "cursor/auto", true)).toEqual(["pi/x"])
  })

  test("turning all models off or on, also only the ones a search found", () => {
    const ids = ["cursor/auto", "cursor/gpt-5", "cursor/claude-4"]
    expect(setAllHidden([], ids, false)).toEqual(ids)
    expect(setAllHidden(ids, ids, true)).toEqual([])
    expect(setAllHidden(["pi/x"], ["cursor/auto"], false)).toEqual(["pi/x", "cursor/auto"])
    expect(setAllHidden(["pi/x", "cursor/auto"], ["cursor/auto", "cursor/gpt-5"], true)).toEqual(["pi/x"])
  })

  test("searching models by label or id", () => {
    const models = [
      { id: "cursor/auto", label: "Auto" },
      { id: "cursor/gpt-5", label: "GPT-5" },
      { id: "cursor/claude-4-sonnet", label: "Claude 4 Sonnet" },
    ]
    expect(filterModels(models, "")).toHaveLength(3)
    expect(filterModels(models, "  claude ").map((m) => m.id)).toEqual(["cursor/claude-4-sonnet"])
    expect(filterModels(models, "SONNET 4").map((m) => m.id)).toEqual(["cursor/claude-4-sonnet"])
    expect(filterModels(models, "gpt-5").map((m) => m.id)).toEqual(["cursor/gpt-5"])
    expect(filterModels(models, "cursor")).toHaveLength(3)
    expect(filterModels(models, "zzz")).toHaveLength(0)
  })
})
