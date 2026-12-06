/**
 * Pure helpers of the Harness section (vibechat-desktop ADR 0014): grouping the files by level, reading and rewriting
 * the frontmatter of a Cursor `.mdc` rule from the form in the right column, and the defaults of a new file. The host
 * decides everything (paths, levels, the runtime mapping); this only shapes what the Studio shows and sends.
 */
import type { HarnessEntry, HarnessKind, HarnessLevelInfo, HarnessRule } from "@buildy/agent-contract"

export const HARNESS_LEVEL_ORDER = ["system", "repo", "private"] as const

export function entryKey(e: Pick<HarnessEntry, "level" | "path">): string {
  return `${e.level}:${e.path}`
}

export type LevelGroup = { level: HarnessLevelInfo; files: HarnessEntry[] }

/** Files grouped by level in the order the host lists the levels (system first: the host notes lead), unavailable levels kept so the UI can show them as coming. */
export function groupByLevel(levels: readonly HarnessLevelInfo[], files: readonly HarnessEntry[]): LevelGroup[] {
  const rank = (id: string) => {
    const i = (HARNESS_LEVEL_ORDER as readonly string[]).indexOf(id)
    return i < 0 ? HARNESS_LEVEL_ORDER.length : i
  }
  const kindRank: Record<HarnessKind, number> = { notes: 0, agents: 1, doc: 2, rule: 3, skill: 4, brief: 5 }
  return [...levels]
    .sort((a, b) => rank(a.id) - rank(b.id))
    .map((level) => ({
      level,
      files: files
        .filter((f) => f.level === level.id)
        .sort((a, b) => kindRank[a.kind] - kindRank[b.kind] || a.path.localeCompare(b.path)),
    }))
}

/** The file name shown in the list: the skill folder for a SKILL.md, the rule's name for a rule. */
export function displayName(e: Pick<HarnessEntry, "path" | "kind">): string {
  const parts = e.path.split("/")
  if (e.kind === "skill" && parts.length >= 2) return parts[parts.length - 2]!
  if (e.kind === "rule") return parts.slice(2).join("/")
  return e.path
}

export function isMarkdownPath(p: string): boolean {
  return /\.(md|mdx|mdc|markdown)$/i.test(p)
}

type Front = { lines: string[]; body: string; had: boolean }

function splitFront(src: string): Front {
  const s = src.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n")
  if (!s.startsWith("---\n")) return { lines: [], body: src, had: false }
  const rest = s.slice(4)
  let end = -1
  if (rest.startsWith("---\n") || rest === "---") end = 0
  else {
    const i = rest.indexOf("\n---\n")
    if (i >= 0) end = i + 1
    else if (rest.endsWith("\n---")) end = rest.length - 3
  }
  if (end < 0) return { lines: [], body: src, had: false }
  const block = rest.slice(0, end).replace(/\n$/, "")
  const body = rest.slice(end).replace(/^---/, "").replace(/^\n/, "")
  return { lines: block === "" ? [] : block.split("\n"), body, had: true }
}

function unquote(v: string): string {
  const t = v.trim()
  if (t.length >= 2 && t.startsWith('"') && t.endsWith('"')) {
    try {
      return JSON.parse(t) as string
    } catch {
      return t.slice(1, -1)
    }
  }
  if (t.length >= 2 && t.startsWith("'") && t.endsWith("'")) return t.slice(1, -1).replace(/''/g, "'")
  return t
}

function splitGlobs(values: string[]): string[] {
  const out: string[] = []
  for (let v of values) {
    v = v.trim()
    if (v.startsWith("[") && v.endsWith("]")) v = v.slice(1, -1)
    else v = unquote(v)
    for (const g of v.split(",")) {
      const s = unquote(g.trim()).trim()
      if (s) out.push(s)
    }
  }
  return out
}

/** The frontmatter of an `.mdc` rule (the host parses it the same way, harness/mdc.go). */
export function parseRule(src: string): HarnessRule & { body: string } {
  const { lines, body } = splitFront(src)
  const fields = new Map<string, string[]>()
  let key = ""
  for (const line of lines) {
    const t = line.trim()
    if (!t || t.startsWith("#")) continue
    if (t.startsWith("- ") && key && /^[\s-]/.test(line)) {
      fields.get(key)!.push(unquote(t.slice(2)))
      continue
    }
    const at = t.indexOf(":")
    if (at < 0) continue
    key = t.slice(0, at).trim()
    const v = t.slice(at + 1).trim()
    fields.set(key, v ? [v] : [])
  }
  return {
    description: unquote(fields.get("description")?.[0] ?? ""),
    globs: splitGlobs(fields.get("globs") ?? []),
    alwaysApply: unquote(fields.get("alwaysApply")?.[0] ?? "").toLowerCase() === "true",
    body,
  }
}

/** How Cursor applies a rule; Pi follows: always -> system prompt, globs and description -> a skill, manual -> nothing. */
export function ruleMode(r: HarnessRule): "always" | "globs" | "description" | "manual" {
  if (r.alwaysApply) return "always"
  if (r.globs.length > 0) return "globs"
  if (r.description.trim()) return "description"
  return "manual"
}

function yamlValue(v: string): string {
  return /^[\w ./*,{}()@-]*$/.test(v) && !/^\s|\s$/.test(v) && !v.includes(": ") ? v : JSON.stringify(v)
}

/** Rewrite the frontmatter of a rule from the form; other keys and the body are kept as they are. */
export function withRule(src: string, rule: HarnessRule): string {
  const { lines, body, had } = splitFront(src)
  const managed = new Set(["description", "globs", "alwaysApply"])
  const kept: string[] = []
  let skipping = false
  for (const line of lines) {
    const t = line.trim()
    if (skipping && (t.startsWith("- ") || t === "") && /^[\s-]/.test(line)) continue
    skipping = false
    const at = t.indexOf(":")
    const key = at > 0 ? t.slice(0, at).trim() : ""
    if (managed.has(key)) {
      skipping = true
      continue
    }
    kept.push(line)
  }
  const head = [
    `description: ${yamlValue(rule.description.trim())}`,
    `globs: ${rule.globs.map((g) => g.trim()).filter(Boolean).join(", ")}`,
    `alwaysApply: ${rule.alwaysApply ? "true" : "false"}`,
    ...kept,
  ]
  const rest = had ? body : src
  return `---\n${head.join("\n")}\n---\n${rest}`
}

/** Globs typed in one field: commas or new lines. */
export function parseGlobsInput(v: string): string[] {
  return v.split(/[,\n]/).map((s) => s.trim()).filter(Boolean)
}

/** The starting text of a new harness file by its path. */
export function newFileContent(path: string): string {
  if (/^\.cursor\/rules\/.+\.mdc$/.test(path)) {
    return "---\ndescription: \nglobs: \nalwaysApply: false\n---\n\n"
  }
  const skill = /^\.cursor\/skills\/([^/]+)\/SKILL\.md$/.exec(path)
  if (skill) return `---\nname: ${skill[1]}\ndescription: \n---\n\n`
  if (path.endsWith(".json")) return "{}\n"
  return ""
}

/** Whether the host notes lack the {{network}} placeholder (ADR 0015). The host does not inject it. */
export function missingNetworkPlaceholder(src: string): boolean {
  return !src.includes("{{network}}")
}

/** A known use.note from the host, translated when the catalog has it. */
export function useNoteKey(note: string): "note.claudeSkipped" | null {
  return note === "skipped: AGENTS.md present" ? "note.claudeSkipped" : null
}
