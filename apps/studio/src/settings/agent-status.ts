import type { AgentStatus } from "@buildy/agent-contract"
import type { SettingsKey } from "../i18n/settings"

/** The words of an agent status (Settings > Agents and Models and keys); the host sends only the status code. */
export const AGENT_STATUS_LABEL: Record<AgentStatus, SettingsKey> = {
  ready: "agents.statusReady",
  no_key: "agents.statusNoKey",
  missing_bridge: "agents.statusMissingBridge",
  sandbox_unavailable: "agents.statusSandbox",
  provider_key_missing: "agents.statusProviderKey",
  unavailable: "agents.statusUnavailable",
}

/** What to do about a status that keeps the agent off (none for ready and the generic unavailable). */
export const AGENT_STATUS_HINT: Partial<Record<AgentStatus, SettingsKey>> = {
  no_key: "agents.hintNoKey",
  missing_bridge: "agents.hintMissingBridge",
  sandbox_unavailable: "agents.hintSandbox",
  provider_key_missing: "agents.hintProviderKey",
}

/** Settings that stay valid after a change: at least one agent on, the default among them. */
export function nextEnabled(
  enabled: readonly string[],
  runtime: string,
  on: boolean,
  def: string,
): { enabled: string[]; default: string } | null {
  const set = new Set(enabled)
  if (on) set.add(runtime)
  else set.delete(runtime)
  if (set.size === 0) return null
  const list = [...set]
  return { enabled: list, default: set.has(def) ? def : list[0]! }
}

/** The hidden-model list after one model is shown or hidden. */
export function nextHidden(hidden: readonly string[], modelId: string, visible: boolean): string[] {
  const set = new Set(hidden)
  if (visible) set.delete(modelId)
  else set.add(modelId)
  return [...set]
}

/** Models whose label or id contains every word of the query (case-insensitive; the Cyrillic yo, U+0451, matches U+0435); all of them for an empty one. */
export function filterModels<M extends { id: string; label: string }>(models: readonly M[], query: string): M[] {
  const norm = (s: string) => s.toLowerCase().replaceAll("\u0451", "\u0435")
  const words = norm(query).split(/\s+/).filter(Boolean)
  if (!words.length) return [...models]
  return models.filter((m) => {
    const hay = norm(`${m.label} ${m.id}`)
    return words.every((w) => hay.includes(w))
  })
}

/** The hidden-model list after every one of ids is shown (visible) or hidden; other models keep their state. */
export function setAllHidden(hidden: readonly string[], ids: readonly string[], visible: boolean): string[] {
  const set = new Set(hidden)
  for (const id of ids) {
    if (visible) set.delete(id)
    else set.add(id)
  }
  return [...set]
}
