import { describe, expect, test } from "bun:test"
import type { WorkspaceTreeNode } from "../host/types"
import {
  baseName,
  checkEntryPath,
  collectPaths,
  defaultCopyPath,
  findNode,
  isProtectedPath,
  isSameOrInside,
  isSaveShortcut,
  joinPath,
  newEntryDir,
  parentOf,
  remapPath,
  targetInsideSource,
  treeKeyAction,
  validateOpPath,
} from "./file-ops"

const tree: WorkspaceTreeNode[] = [
  { name: "src", path: "src", type: "dir", children: [{ name: "a.ts", path: "src/a.ts", type: "file" }] },
  { name: "README.md", path: "README.md", type: "file" },
]

describe("checkEntryPath", () => {
  test("accepts relative slash paths and trims", () => {
    expect(checkEntryPath(" src/new/file.ts ")).toEqual({ ok: true, path: "src/new/file.ts" })
    expect(checkEntryPath("docs/")).toEqual({ ok: true, path: "docs" })
  })
  test("rejects empty, absolute, .. and empty or dot segments", () => {
    expect(checkEntryPath("  ")).toEqual({ ok: false, problem: "empty" })
    expect(checkEntryPath("/etc/passwd")).toEqual({ ok: false, problem: "absolute" })
    expect(checkEntryPath("C:/x")).toEqual({ ok: false, problem: "absolute" })
    expect(checkEntryPath("..\\x")).toEqual({ ok: false, problem: "segment" })
    expect(checkEntryPath("a/../../b")).toEqual({ ok: false, problem: "dotdot" })
    expect(checkEntryPath("a//b")).toEqual({ ok: false, problem: "segment" })
    expect(checkEntryPath("a/./b")).toEqual({ ok: false, problem: "segment" })
    expect(checkEntryPath("a".repeat(300))).toEqual({ ok: false, problem: "segment" })
    expect(checkEntryPath("a/".repeat(600))).toEqual({ ok: false, problem: "long" })
  })
  test("protects .git, .cursor and .vibechat at any depth, any case", () => {
    for (const p of [".git", ".git/config", "src/.git/x", ".VibeChat/preview.log", ".vibechat", ".cursor", ".cursor/rules/r.mdc", "apps/web/.CURSOR/x"]) {
      expect(checkEntryPath(p)).toEqual({ ok: false, problem: "protected" })
    }
    expect(checkEntryPath(".github/workflows/ci.yml").ok).toBe(true)
    expect(checkEntryPath(".gitignore").ok).toBe(true)
    expect(checkEntryPath(".cursorrules").ok).toBe(true)
  })
  test("isProtectedPath: inside or equal, not a parent that merely contains one", () => {
    for (const p of [".cursor", ".cursor/rules", ".cursor/rules/r.mdc", "a/.git", "a/.Vibechat/x"]) expect(isProtectedPath(p)).toBe(true)
    for (const p of ["apps", "apps/web", "apps/web/src/a.ts", ".github/x", ".cursorrules", "", null, undefined]) expect(isProtectedPath(p)).toBe(false)
  })
})

describe("path helpers", () => {
  test("parent, base, join", () => {
    expect(parentOf("a/b/c.ts")).toBe("a/b")
    expect(parentOf("c.ts")).toBe("")
    expect(baseName("a/b/c.ts")).toBe("c.ts")
    expect(joinPath("", "x")).toBe("x")
    expect(joinPath("a", "x")).toBe("a/x")
  })
  test("isSameOrInside is by segment, not by prefix", () => {
    expect(isSameOrInside("src/a.ts", "src")).toBe(true)
    expect(isSameOrInside("src", "src")).toBe(true)
    expect(isSameOrInside("src2/a.ts", "src")).toBe(false)
  })
  test("remapPath follows a renamed file or folder", () => {
    expect(remapPath("src/a.ts", "src/a.ts", "lib/b.ts")).toBe("lib/b.ts")
    expect(remapPath("src/a.ts", "src", "lib")).toBe("lib/a.ts")
    expect(remapPath("src2/a.ts", "src", "lib")).toBe("src2/a.ts")
  })
  test("targetInsideSource", () => {
    expect(targetInsideSource("src", "src/sub")).toBe(true)
    expect(targetInsideSource("src", "src")).toBe(false)
    expect(targetInsideSource("src", "src2")).toBe(false)
  })
})

describe("tree helpers", () => {
  test("findNode and collectPaths", () => {
    expect(findNode(tree, "src/a.ts")?.type).toBe("file")
    expect(findNode(tree, "src")?.type).toBe("dir")
    expect(findNode(tree, "nope")).toBeUndefined()
    expect([...collectPaths(tree)].sort()).toEqual(["README.md", "src", "src/a.ts"])
  })
  test("newEntryDir: the folder itself, or the folder of a file, or the root", () => {
    expect(newEntryDir({ path: "src", type: "dir" })).toBe("src")
    expect(newEntryDir({ path: "src/a.ts", type: "file" })).toBe("src")
    expect(newEntryDir({ path: "README.md", type: "file" })).toBe("")
    expect(newEntryDir(null)).toBe("")
  })
  test("defaultCopyPath picks a free name", () => {
    const taken = new Set(["src/a.ts"])
    expect(defaultCopyPath("src/a.ts", taken)).toBe("src/a copy.ts")
    taken.add("src/a copy.ts")
    expect(defaultCopyPath("src/a.ts", taken)).toBe("src/a copy 2.ts")
    expect(defaultCopyPath("src", new Set(["src"]))).toBe("src copy")
    expect(defaultCopyPath(".env.example", new Set())).toBe(".env copy.example")
    expect(defaultCopyPath(".gitignore", new Set())).toBe(".gitignore copy")
  })
})

describe("shortcuts", () => {
  const key = (k: string, o: Partial<Record<"ctrlKey" | "metaKey" | "altKey" | "shiftKey", boolean>> = {}) => ({
    key: k,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    ...o,
  })
  test("Ctrl+S and Cmd+S save, others do not", () => {
    expect(isSaveShortcut(key("s", { ctrlKey: true }))).toBe(true)
    expect(isSaveShortcut(key("S", { metaKey: true }))).toBe(true)
    expect(isSaveShortcut(key("s"))).toBe(false)
    expect(isSaveShortcut(key("s", { ctrlKey: true, shiftKey: true }))).toBe(false)
    expect(isSaveShortcut(key("a", { ctrlKey: true }))).toBe(false)
  })
  test("tree keys", () => {
    expect(treeKeyAction("F2")).toBe("rename")
    expect(treeKeyAction("Delete")).toBe("delete")
    expect(treeKeyAction("Enter")).toBeNull()
  })
})

describe("validateOpPath", () => {
  const taken = new Set(["src", "src/a.ts", "README.md"])
  test("create: a free path passes, an existing one is named", () => {
    const req = { kind: "create", type: "file", initial: "src/" } as const
    expect(validateOpPath(req, "src/b.ts", taken)).toEqual({ path: "src/b.ts" })
    expect(validateOpPath(req, "src/a.ts", taken)).toEqual({ error: "editor.pathExists" })
    expect(validateOpPath(req, "../x", taken)).toEqual({ error: "editor.pathDotdot" })
    expect(validateOpPath(req, ".git/hooks/pre-commit", taken)).toEqual({ error: "editor.pathProtected" })
  })
  test("rename: unchanged, into itself, onto another entry", () => {
    const dir = { kind: "rename", path: "src", isDir: true } as const
    expect(validateOpPath(dir, "src", taken)).toEqual({ error: "editor.pathUnchanged" })
    expect(validateOpPath(dir, "src/inner", taken)).toEqual({ error: "editor.pathInsideItself" })
    expect(validateOpPath(dir, "README.md", taken)).toEqual({ error: "editor.pathExists" })
    expect(validateOpPath(dir, "lib", taken)).toEqual({ path: "lib" })
    const file = { kind: "rename", path: "src/a.ts", isDir: false } as const
    expect(validateOpPath(file, "src/a.ts/", taken)).toEqual({ error: "editor.pathUnchanged" })
    expect(validateOpPath(file, "lib/a.ts", taken)).toEqual({ path: "lib/a.ts" })
  })
  test("copy: the same path is a collision, not 'unchanged'", () => {
    const file = { kind: "copy", path: "src/a.ts", isDir: false, initial: "src/a copy.ts" } as const
    expect(validateOpPath(file, "src/a.ts", taken)).toEqual({ error: "editor.pathExists" })
    expect(validateOpPath(file, "src/a copy.ts", taken)).toEqual({ path: "src/a copy.ts" })
    const dir = { kind: "copy", path: "src", isDir: true, initial: "src copy" } as const
    expect(validateOpPath(dir, "src/deeper", taken)).toEqual({ error: "editor.pathInsideItself" })
  })
})
