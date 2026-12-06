import type { NetworkMode, NetworkPolicy, NetworkRuntime } from "../host/types"
import type { SettingsKey } from "../i18n/settings"

/**
 * Project settings, Network & tools (the host's ADR 0014): the form's draft and its checks. The host normalizes and
 * validates again (PUT /projects/:id/network answers 400 with the reason); this only keeps the obvious mistakes local.
 */
export const NETWORK_MODES: readonly NetworkMode[] = ["closed", "allowlist", "open"]

export const MODE_LABEL: Record<NetworkMode, SettingsKey> = {
  closed: "network.mode.closed",
  allowlist: "network.mode.allowlist",
  open: "network.mode.open",
}

export const MODE_HINT: Record<NetworkMode, SettingsKey> = {
  closed: "network.mode.closed.hint",
  allowlist: "network.mode.allowlist.hint",
  open: "network.mode.open.hint",
}

/** The editable form: lists as text, one entry per line (or separated by commas and spaces). */
export type NetworkDraft = {
  mode: NetworkMode
  hosts: string
  packages: string
  fonts: string
  ui8kit: boolean
  bunAdd: boolean
  fontsTool: boolean
}

export function toDraft(p: NetworkPolicy): NetworkDraft {
  return {
    mode: p.mode,
    hosts: (p.hosts ?? []).join("\n"),
    packages: (p.packages ?? []).join("\n"),
    fonts: (p.fonts ?? []).join("\n"),
    ui8kit: p.tools.ui8kit,
    bunAdd: p.tools.bunAdd,
    fontsTool: p.tools.fonts,
  }
}

/** Entries of a list field: split on new lines, commas and spaces, trimmed, empty ones and repeats left out. */
export function parseList(text: string): string[] {
  const out: string[] = []
  for (const raw of text.split(/[\s,]+/)) {
    const v = raw.trim()
    if (v && !out.includes(v)) out.push(v)
  }
  return out
}

export function toPolicy(d: NetworkDraft): NetworkPolicy {
  return {
    mode: d.mode,
    hosts: parseList(d.hosts),
    packages: parseList(d.packages),
    fonts: parseList(d.fonts),
    tools: { ui8kit: d.ui8kit, bunAdd: d.bunAdd, fonts: d.fontsTool },
  }
}

const HOST = /^(\*\.)?([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/i

/** The first local problem of a draft (a dictionary key with its values), or null. */
export function checkDraft(
  d: NetworkDraft,
  limits: { hosts: number; packages: number; fonts: number },
): { key: SettingsKey; vars?: Record<string, string | number> } | null {
  const p = toPolicy(d)
  if (p.mode === "allowlist" && p.hosts.length === 0) return { key: "network.error.noHosts" }
  const badHost = p.hosts.find((h) => !HOST.test(h))
  if (badHost) return { key: "network.error.badHost", vars: { host: badHost } }
  if (p.hosts.length > limits.hosts) return { key: "network.error.tooMany", vars: { max: limits.hosts } }
  if (p.packages.length > limits.packages) return { key: "network.error.tooMany", vars: { max: limits.packages } }
  if (p.fonts.length > limits.fonts) return { key: "network.error.tooMany", vars: { max: limits.fonts } }
  return null
}

/** The agent runtimes for which allowlist mode stays closed (no per-host filter: Pi). */
export function closedInAllowlist(runtimes: readonly NetworkRuntime[]): NetworkRuntime[] {
  return runtimes.filter((r) => !r.perHostFilter)
}

export function sameDraft(a: NetworkDraft, b: NetworkDraft): boolean {
  return JSON.stringify(toPolicy(a)) === JSON.stringify(toPolicy(b))
}
