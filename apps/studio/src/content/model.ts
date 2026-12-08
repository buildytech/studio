import type { ContentDraft, ContentEntry, ContentKindField, ContentManifest, ContentRevision } from "../host/types"

/**
 * The content editor's logic without the DOM (ADR 0011): image URLs between the site and the Studio, the block
 * diff behind the agent's suggestions, Catch up, and the built-in agent's prompt.
 */

const SITE_MEDIA = "/media/"

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

/** The site's `/media/<file>` URLs in Markdown (images and links) as the Studio shows them (through the host). */
export function toEditorMarkdown(md: string, base: string): string {
  return md.replace(/(\]\(|src=["']|^cover:\s*)\/media\//gm, (_, lead: string) => lead + base)
}

/** Back to the site's own URLs before a save. */
export function fromEditorMarkdown(md: string, base: string): string {
  return md.replace(new RegExp(escapeRe(base), "g"), SITE_MEDIA)
}

/** The cover's site URL as the Studio shows it ("" stays ""). */
export function editorURL(url: string, base: string): string {
  return url.startsWith(SITE_MEDIA) ? base + url.slice(SITE_MEDIA.length) : url
}

export function coverOf(e: Pick<ContentEntry, "metadata"> | undefined): string {
  const v = e?.metadata?.cover_image?.value
  return typeof v === "string" ? v : ""
}

/** Markdown blocks: runs of lines between blank lines; a fenced code block is one block, blank lines and all. */
export function blocksOf(md: string): string[] {
  const out: string[] = []
  let cur: string[] = []
  let fence = ""
  const flush = () => {
    if (cur.length) out.push(cur.join("\n"))
    cur = []
  }
  for (const line of md.replace(/\r\n/g, "\n").split("\n")) {
    const f = /^\s*(```+|~~~+)/.exec(line)
    if (fence) {
      cur.push(line)
      if (f && f[1]!.startsWith(fence)) {
        fence = ""
        flush()
      }
      continue
    }
    if (f) {
      flush()
      fence = f[1]!
      cur.push(line)
      continue
    }
    if (line.trim() === "") flush()
    else cur.push(line)
  }
  flush()
  return out
}

export function joinBlocks(blocks: readonly string[]): string {
  return blocks.join("\n\n") + (blocks.length ? "\n" : "")
}

/** One run of the diff: unchanged blocks, or a change (blocks removed and blocks added in their place). */
export type Hunk = { kind: "same"; blocks: string[] } | { kind: "change"; id: string; before: string[]; after: string[] }

const norm = (s: string) => s.replace(/\s+/g, " ").trim()

/** Block-level diff (longest common subsequence; whitespace inside a block does not count as a change). */
export function diffBlocks(a: readonly string[], b: readonly string[]): Hunk[] {
  const n = a.length
  const m = b.length
  const na = a.map(norm)
  const nb = b.map(norm)
  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i]![j] = na[i] === nb[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!)
    }
  }
  const out: Hunk[] = []
  let before: string[] = []
  let after: string[] = []
  const pushChange = () => {
    if (before.length || after.length) {
      out.push({ kind: "change", id: hunkId(before, after), before, after })
      before = []
      after = []
    }
  }
  const pushSame = (s: string) => {
    pushChange()
    const last = out[out.length - 1]
    if (last?.kind === "same") last.blocks.push(s)
    else out.push({ kind: "same", blocks: [s] })
  }
  let i = 0
  let j = 0
  while (i < n || j < m) {
    if (i < n && j < m && na[i] === nb[j]) {
      pushSame(a[i]!)
      i++
      j++
    } else if (j < m && (i === n || lcs[i]![j + 1]! >= lcs[i + 1]![j]!)) {
      after.push(b[j]!)
      j++
    } else {
      before.push(a[i]!)
      i++
    }
  }
  pushChange()
  return out
}

/** A stable id for a change (its text), so a rejected suggestion stays rejected while the diff is recomputed. */
export function hunkId(before: readonly string[], after: readonly string[]): string {
  let h = 2166136261
  for (const ch of before.join("\u0001") + "\u0002" + after.join("\u0001")) {
    h ^= ch.codePointAt(0)!
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0).toString(36)
}

/** The document with the accepted changes applied (the others keep the old blocks). */
export function applyHunks(hunks: readonly Hunk[], accepted: ReadonlySet<string>): string {
  const blocks: string[] = []
  for (const h of hunks) {
    if (h.kind === "same") blocks.push(...h.blocks)
    else blocks.push(...(accepted.has(h.id) ? h.after : h.before))
  }
  return joinBlocks(blocks)
}

/** A suggestion of the agent: a body change, or a new title, excerpt or cover. */
export type Suggestion =
  | { kind: "body"; id: string; before: string[]; after: string[] }
  | { kind: "title" | "excerpt" | "cover"; id: string; before: string; after: string }

export type Doc = { title: string; excerpt: string; cover: string; content: string }

/** What the agent's draft changes in the document, minus what the author already rejected. */
export function suggestionsOf(doc: Doc, draft: ContentDraft, rejected: ReadonlySet<string> = new Set()): Suggestion[] {
  const out: Suggestion[] = []
  for (const k of ["title", "excerpt", "cover"] as const) {
    const before = doc[k].trim()
    const after = (draft[k] ?? "").trim()
    if (after !== before && !(k === "cover" && after === "")) {
      const id = k + ":" + hunkId([before], [after])
      if (!rejected.has(id)) out.push({ kind: k, id, before, after })
    }
  }
  for (const h of diffBlocks(blocksOf(doc.content), blocksOf(draft.content ?? ""))) {
    if (h.kind === "change" && !rejected.has(h.id)) out.push({ kind: "body", id: h.id, before: h.before, after: h.after })
  }
  return out
}

/** The document with one suggestion (or all of them) accepted. */
export function acceptSuggestions(doc: Doc, draft: ContentDraft, ids: ReadonlySet<string>): Doc {
  const next = { ...doc }
  for (const k of ["title", "excerpt", "cover"] as const) {
    const after = (draft[k] ?? "").trim()
    if (ids.has(k + ":" + hunkId([doc[k].trim()], [after]))) next[k] = after
  }
  const hunks = diffBlocks(blocksOf(doc.content), blocksOf(draft.content ?? ""))
  if (hunks.some((h) => h.kind === "change" && ids.has(h.id))) next.content = applyHunks(hunks, ids)
  return next
}

/** Where a revision came from: api, mcp, studio, agent, admin (from its reason, "updated via mcp"). */
export function sourceOf(r: Pick<ContentRevision, "reason" | "author_id">): string {
  const m = /\bvia (\w+)/.exec(r.reason ?? "")
  if (m) return m[1]!
  return r.author_id === "admin" ? "admin" : "api"
}

/** Catch up: the revisions after `since` (ISO time; "" = none yet), newest first, and how many per source. */
export function catchUp(revs: readonly ContentRevision[], since: string): { revs: ContentRevision[]; bySource: Record<string, number> } {
  const after = since ? revs.filter((r) => Date.parse(r.created_at) > Date.parse(since)) : []
  const bySource: Record<string, number> = {}
  for (const r of after) bySource[sourceOf(r)] = (bySource[sourceOf(r)] ?? 0) + 1
  return { revs: after, bySource }
}

/** The file the built-in agent edits (relative to its chat's work folder). */
export function draftPath(entryId: string): string {
  return `.vibechat/content/${entryId}.md`
}

/** The built-in agent's prompt: edit one file, nothing else. */
export function agentPrompt(title: string, instruction: string, entryId: string): string {
  const path = draftPath(entryId)
  return [
    `Article "${title.trim() || "Untitled"}": ${instruction.trim()}`,
    "",
    `The article is the file ${path} (front matter: title, excerpt, cover; then the Markdown body).`,
    `Edit only that file, in place: change what the request asks and keep the rest as it is. Keep the front matter keys.`,
    `Images: use only the URLs listed in .vibechat/content/media.md, as ![alt](url) in the body or as the cover. Do not invent image URLs.`,
    "Do not change the project's code, do not run builds, and do not create other files.",
    "When you are done, answer in one or two sentences: what you changed and why.",
  ].join("\n")
}

/** A kind of the site's manifest (post, page, service, case, ...) with its fields. */
export type Kind = { id: string; label: string; fields: ContentKindField[] }

/** The kinds the site declares, in the manifest's order (a site without a manifest edits posts). */
export function kindsOf(m: ContentManifest | undefined | null): Kind[] {
  const out: Kind[] = []
  for (const r of m?.resources ?? []) {
    const rec = r?.record
    if (rec?.id && !out.some((k) => k.id === rec.id)) out.push({ id: rec.id, label: rec.label || rec.id, fields: rec.fields ?? [] })
  }
  return out.length ? out : [{ id: "post", label: "Posts", fields: [] }]
}

/** The kind the list opens with: the last one chosen in this project, else the first kind with entries, else the first. */
export function pickKind(kinds: readonly Kind[], counts: readonly number[], saved: string): string {
  if (saved && kinds.some((k) => k.id === saved)) return saved
  const i = counts.findIndex((n) => n > 0)
  return kinds[i >= 0 ? i : 0]?.id ?? "post"
}

/** Where the last chosen kind is kept (per project, in this browser). */
export function kindKey(projectId: string): string {
  return `buildy.content.kind.${projectId}`
}

/** Whether the kind takes a metadata key (an unknown kind takes the cover, as posts always did). */
export function takesMeta(kind: Kind | undefined, key: string): boolean {
  if (!kind || !kind.fields.length) return key === "cover_image"
  return kind.fields.some((f) => f.namespace === "metadata" && f.id === key)
}

/** The metadata fields the editor shows as inputs (the cover has its own control). */
export function metaFieldsOf(kind: Kind | undefined): ContentKindField[] {
  return (kind?.fields ?? []).filter((f) => f.namespace === "metadata" && f.id !== "cover_image" && f.id !== "url")
}

/** The metadata values of an entry as the inputs hold them. */
export function metaOf(e: Pick<ContentEntry, "metadata"> | undefined, fields: readonly ContentKindField[]): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const f of fields) {
    const v = e?.metadata?.[f.id]?.value
    out[f.id] = f.type === "boolean" ? v === true || v === 1 || v === "1" : v ?? ""
  }
  return out
}

/** An input's value as the site stores it: integer or null, boolean, or a trimmed string. */
export function metaValue(type: string, v: unknown): unknown {
  if (type === "boolean") return v === true
  if (type === "integer") {
    const s = String(v ?? "").trim()
    if (s === "") return null
    const n = Number(s)
    return Number.isInteger(n) ? n : s
  }
  return String(v ?? "").trim()
}

/** A link field accepts a path on the site (/...) or an http(s) URL; "" clears it. */
export function hrefOK(s: string): boolean {
  const v = s.trim()
  if (v === "") return true
  if (/\s|\\/.test(v)) return false
  if (v.startsWith("/")) return !v.startsWith("//")
  try {
    const u = new URL(v)
    return (u.protocol === "http:" || u.protocol === "https:") && u.host !== ""
  } catch {
    return false
  }
}
