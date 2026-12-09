import type {
  PiProvider,
  PiProviderModelPick,
  PiProviderPreset,
  PiProviderSave,
  PiProvidersState,
  PiProviderTestResult,
} from "@buildy/agent-contract"
import { egressNeedOf, type EgressNeed } from "./git-accounts"

/**
 * Settings > Agents > Pi > Providers (vibechat-desktop ADR 0027): the pure parts of the editor. A key the owner types
 * goes into one save request and is cleared from the form after it; the server only ever answers `keySet`.
 */

export type ProviderForm = {
  /** The provider id (`""` until it is saved: a new one gets newProviderId). */
  id: string
  preset: string
  label: string
  baseUrl: string
  jurisdiction: string
  scope: string
  key: string
  /** The models the owner keeps (from the test, or the saved ones when editing). */
  picks: PiProviderModelPick[]
  makeDefault: boolean
}

export function presetOf(s: PiProvidersState, id: string): PiProviderPreset | undefined {
  return s.presets.find((p) => p.id === id)
}

/** The preset options: a preset the contour refuses stays visible, disabled, with its reason. */
export function presetOptions(s: PiProvidersState): { value: string; label: string; disabled: boolean }[] {
  return s.presets.map((p) => ({ value: p.id, label: p.allowed ? p.label : `${p.label} (${p.reason ?? "not allowed"})`, disabled: !p.allowed }))
}

/** A new form for a preset (the first allowed one when none is given). */
export function newForm(s: PiProvidersState, preset?: string): ProviderForm {
  const p = presetOf(s, preset ?? "") ?? s.presets.find((x) => x.allowed) ?? s.presets[0]
  return {
    id: "",
    preset: p?.id ?? "custom",
    label: p?.label ?? "",
    baseUrl: p?.baseUrl ?? "",
    jurisdiction: p?.jurisdiction ?? "",
    scope: p?.kind === "gigachat" ? (s.scopes[0] ?? "") : "",
    key: "",
    picks: [],
    makeDefault: s.providers.length === 0,
  }
}

/** The preset of a saved provider: its id when it is a preset, gigachat by kind, custom otherwise. */
export function presetOfProvider(s: PiProvidersState, p: PiProvider): string {
  if (p.kind === "gigachat") return "gigachat"
  return presetOf(s, p.id) && presetOf(s, p.id)!.id !== "custom" ? p.id : "custom"
}

export function editForm(s: PiProvidersState, p: PiProvider): ProviderForm {
  return {
    id: p.id,
    preset: presetOfProvider(s, p),
    label: p.label,
    baseUrl: p.baseUrl,
    jurisdiction: p.jurisdiction ?? "",
    scope: p.scope ?? "",
    key: "",
    picks: p.models.map((m) => ({ upstream: m.upstream, label: m.label, contextWindow: m.contextWindow, maxTokens: m.maxTokens })),
    makeDefault: p.default,
  }
}

/** The id a new provider is saved under: the preset's id, then -2, -3 (GigaChat is one at most). */
export function newProviderId(s: PiProvidersState, f: ProviderForm): string {
  if (f.id) return f.id
  let base = f.preset === "custom" ? slug(f.label) || "custom" : f.preset
  if (!/^[a-z]/.test(base)) base = `p-${base}`.slice(0, 32)
  if (base === "gigachat" && f.preset !== "gigachat") base = "custom-gigachat"
  const taken = new Set(s.providers.map((p) => p.id))
  if (!taken.has(base) || f.preset === "gigachat") return base
  for (let i = 2; ; i++) if (!taken.has(`${base}-${i}`)) return `${base}-${i}`
}

function slug(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32)
}

export function isCustom(f: ProviderForm): boolean {
  return f.preset === "custom"
}

/** The save request: the key only when the owner typed one (an empty key keeps the stored key). */
export function saveInput(f: ProviderForm): PiProviderSave {
  const out: PiProviderSave = { preset: f.preset, models: f.picks, makeDefault: f.makeDefault }
  if (f.label.trim()) out.label = f.label.trim()
  if (isCustom(f)) {
    out.baseUrl = f.baseUrl.trim()
    out.jurisdiction = f.jurisdiction.trim()
  }
  if (f.preset === "gigachat" && f.scope) out.scope = f.scope
  if (f.key.trim()) out.key = f.key.trim()
  return out
}

/** Toggles a tested model in the picks. */
export function togglePick(picks: PiProviderModelPick[], m: { id: string; contextWindow?: number }, on: boolean): PiProviderModelPick[] {
  const rest = picks.filter((p) => p.upstream !== m.id)
  return on ? [...rest, { upstream: m.id, label: m.id, ...(m.contextWindow ? { contextWindow: m.contextWindow } : {}) }] : rest
}

/** The picks after a test: the kept ones that the provider still lists; all of a short list when none were kept. */
export function picksAfterTest(picks: PiProviderModelPick[], r: PiProviderTestResult): PiProviderModelPick[] {
  const ids = new Set(r.models.map((m) => m.id))
  const kept = picks.filter((p) => ids.has(p.upstream))
  if (kept.length > 0 || r.models.length > 5) return kept
  return r.models.map((m) => ({ upstream: m.id, label: m.id, ...(m.contextWindow ? { contextWindow: m.contextWindow } : {}) }))
}

/** A test refused by the container's egress ACL: the generic offer of ADR 0026 (reason provider:<id>). */
export function testEgressNeed(r: PiProviderTestResult | null): EgressNeed | null {
  return r ? egressNeedOf(r) : null
}
