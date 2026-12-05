import type { MessageKey } from "../i18n"
import type { WorkspaceTreeNode } from "../host/types"

/**
 * Pure logic of the editor's file operations (create, rename or move, copy, delete): what the Studio asks the host
 * and how the open file follows. The host checks the same rules again; these only save a round trip and say why.
 */

export type EntryPathProblem = "empty" | "absolute" | "dotdot" | "protected" | "segment" | "long"

export type EntryPathCheck = { ok: true; path: string } | { ok: false; problem: EntryPathProblem }

/**
 * Folders the host refuses create, rename, move, copy and delete in (403): the repository, the owner's .cursor rules
 * and the host's own files. Saving a file inside .cursor (PUT /file) is still allowed. The host is the authority;
 * this list only explains the refusal early.
 */
export const PROTECTED_SEGMENTS: readonly string[] = [".git", ".cursor", ".vibechat"]

/** `path` is a protected folder or lies inside one (by name, at any depth, any case). A parent that merely contains one is not. */
export function isProtectedPath(path: string | null | undefined): boolean {
  if (!path) return false
  return path.split("/").some((part) => PROTECTED_SEGMENTS.includes(part.toLowerCase()))
}

const MAX_PATH = 1024
const MAX_SEGMENT = 255

/** A workspace-relative path as typed by the user: slash form, no `..`, nothing under a protected folder. */
export function checkEntryPath(input: string): EntryPathCheck {
  let raw = input.trim()
  if (raw === "") return { ok: false, problem: "empty" }
  if (raw.startsWith("/") || raw.startsWith("\\") || /^[a-zA-Z]:/.test(raw)) return { ok: false, problem: "absolute" }
  if (raw.length > MAX_PATH) return { ok: false, problem: "long" }
  if (raw.endsWith("/")) raw = raw.slice(0, -1)
  const parts = raw.split("/")
  for (const part of parts) {
    if (part === "..") return { ok: false, problem: "dotdot" }
    if (part === "" || part === "." || part.includes("\\") || /[\u0000-\u001f]/.test(part) || part.length > MAX_SEGMENT) {
      return { ok: false, problem: "segment" }
    }
    if (PROTECTED_SEGMENTS.includes(part.toLowerCase())) return { ok: false, problem: "protected" }
  }
  return { ok: true, path: parts.join("/") }
}

export function parentOf(path: string): string {
  const i = path.lastIndexOf("/")
  return i < 0 ? "" : path.slice(0, i)
}

export function baseName(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1)
}

export function joinPath(dir: string, name: string): string {
  return dir === "" ? name : `${dir}/${name}`
}

/** `path` is `dir` itself or lies under it. */
export function isSameOrInside(path: string, dir: string): boolean {
  return path === dir || path.startsWith(`${dir}/`)
}

/** Where the open file is after `from` moved to `to` (the file itself, or a folder above it). */
export function remapPath(open: string, from: string, to: string): string {
  if (open === from) return to
  if (open.startsWith(`${from}/`)) return to + open.slice(from.length)
  return open
}

export function findNode(tree: readonly WorkspaceTreeNode[], path: string): WorkspaceTreeNode | undefined {
  for (const node of tree) {
    if (node.path === path) return node
    if (node.children && isSameOrInside(path, node.path)) {
      const hit = findNode(node.children, path)
      if (hit) return hit
    }
  }
  return undefined
}

export function collectPaths(tree: readonly WorkspaceTreeNode[], into = new Set<string>()): Set<string> {
  for (const node of tree) {
    into.add(node.path)
    if (node.children) collectPaths(node.children, into)
  }
  return into
}

/** The folder a "New file" or "New folder" lands in: the selected folder, or the folder of the selected file. */
export function newEntryDir(selected: Pick<WorkspaceTreeNode, "path" | "type"> | null): string {
  if (!selected) return ""
  return selected.type === "dir" ? selected.path : parentOf(selected.path)
}

/** `a.txt` → `a copy.txt`, then `a copy 2.txt`; a folder or a dotfile keeps its whole name as the stem. */
export function defaultCopyPath(path: string, taken: ReadonlySet<string>): string {
  const dir = parentOf(path)
  const name = baseName(path)
  const dot = name.lastIndexOf(".")
  const stem = dot > 0 ? name.slice(0, dot) : name
  const ext = dot > 0 ? name.slice(dot) : ""
  for (let n = 1; ; n++) {
    const candidate = joinPath(dir, `${stem} copy${n === 1 ? "" : ` ${n}`}${ext}`)
    if (!taken.has(candidate)) return candidate
  }
}

/** A folder cannot move or copy into itself. */
export function targetInsideSource(from: string, to: string): boolean {
  return to.startsWith(`${from}/`)
}

/** Ctrl+S or Cmd+S, with no other modifier. */
export function isSaveShortcut(e: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">): boolean {
  return (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "s"
}

export type TreeAction = "new-file" | "new-dir" | "rename" | "copy" | "delete"

/** The tree key that starts an action: F2 renames, Delete deletes. */
export function treeKeyAction(key: string): TreeAction | null {
  if (key === "F2") return "rename"
  if (key === "Delete") return "delete"
  return null
}

/** What the dialog asks for. */
export type FileOpRequest =
  | { kind: "create"; type: "file" | "dir"; initial: string }
  | { kind: "rename"; path: string; isDir: boolean }
  | { kind: "copy"; path: string; isDir: boolean; initial: string }
  | { kind: "delete"; path: string; isDir: boolean; unsavedInside: boolean }
  | { kind: "discard"; path: string }

const PROBLEM_KEY: Record<EntryPathProblem, MessageKey> = {
  empty: "editor.pathEmpty",
  absolute: "editor.pathAbsolute",
  dotdot: "editor.pathDotdot",
  protected: "editor.pathProtected",
  segment: "editor.pathSegment",
  long: "editor.pathLong",
}

/**
 * Why the typed path cannot be used for `req`, as a message key, or null when it can. `taken` is every path in the
 * loaded tree: a hint only, the host decides (an entry hidden from the tree, like node_modules, still answers 409).
 */
export function validateOpPath(req: FileOpRequest, value: string, taken: ReadonlySet<string>): { path: string } | { error: MessageKey } {
  const checked = checkEntryPath(value)
  if (!checked.ok) return { error: PROBLEM_KEY[checked.problem] }
  const path = checked.path
  if (req.kind === "rename" || req.kind === "copy") {
    if (req.kind === "rename" && path === req.path) return { error: "editor.pathUnchanged" }
    if (req.isDir && targetInsideSource(req.path, path)) return { error: "editor.pathInsideItself" }
    if (taken.has(path)) return { error: "editor.pathExists" }
  }
  if (req.kind === "create" && taken.has(path)) return { error: "editor.pathExists" }
  return { path }
}
