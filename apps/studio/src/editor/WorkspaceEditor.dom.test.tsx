import { describe, expect, test } from "bun:test"
import { EditorView } from "@codemirror/view"
import { render } from "solid-js/web"
import type { HostClient } from "../host/host-client"
import type { WorkspaceTreeNode } from "../host/types"
import { HostProvider } from "../host/context"
import { WorkspaceEditor } from "./WorkspaceEditor"
import { menuPosition } from "./TreeMenu"

const tick = async (n = 8) => {
  for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0))
}

/** An in-memory project: files by path, the tree built from them, every host call recorded. */
function fakeHost(initial: Record<string, string>) {
  const files = new Map(Object.entries(initial))
  const calls: string[] = []
  const tree = (): WorkspaceTreeNode[] => {
    const root: WorkspaceTreeNode[] = []
    for (const path of [...files.keys()].sort()) {
      let level = root
      const parts = path.split("/")
      parts.forEach((name, i) => {
        const p = parts.slice(0, i + 1).join("/")
        const leaf = i === parts.length - 1
        let node = level.find((n) => n.path === p)
        if (!node) {
          node = leaf ? { name, path: p, type: "file" } : { name, path: p, type: "dir", children: [] }
          level.push(node)
        }
        level = node.children ?? []
      })
    }
    return root
  }
  const client = {
    listProjectFiles: async () => ({ tree: tree() }),
    readProjectFile: async (_id: string, path: string) => ({ path, content: files.get(path) ?? "", bytes: 0, encoding: "utf8" as const }),
    writeProjectFile: async (_id: string, path: string, content: string) => {
      calls.push(`write ${path}`)
      files.set(path, content)
      return { ok: true, path, bytes: content.length }
    },
    createProjectEntry: async (_id: string, path: string, type: "file" | "dir") => {
      calls.push(`create ${type} ${path}`)
      if (type === "file") files.set(path, "")
      return { ok: true, path, type }
    },
    renameProjectEntry: async (_id: string, from: string, to: string) => {
      calls.push(`rename ${from} ${to}`)
      for (const [k, v] of [...files]) {
        if (k === from || k.startsWith(`${from}/`)) {
          files.delete(k)
          files.set(to + k.slice(from.length), v)
        }
      }
      return { ok: true, path: to, type: "file" as const, from }
    },
    copyProjectEntry: async (_id: string, from: string, to: string) => {
      calls.push(`copy ${from} ${to}`)
      files.set(to, files.get(from) ?? "")
      return { ok: true, path: to, type: "file" as const, from }
    },
    deleteProjectEntry: async (_id: string, path: string, recursive: boolean) => {
      calls.push(`delete ${path} ${recursive}`)
      for (const k of [...files.keys()]) if (k === path || k.startsWith(`${path}/`)) files.delete(k)
      return { ok: true, path, type: "file" as const }
    },
    status: async () => ({}),
  } as unknown as HostClient
  return { client, files, calls }
}

async function mount(initial: Record<string, string>) {
  const fake = fakeHost(initial)
  const el = document.createElement("div")
  document.body.append(el)
  const dispose = render(() => <HostProvider client={fake.client}><WorkspaceEditor projectId="p1" /></HostProvider>, el)
  await tick()
  return { ...fake, el, dispose }
}

const byLabel = (el: HTMLElement, label: string) => el.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!
const row = (el: HTMLElement, name: string) =>
  [...el.querySelectorAll<HTMLButtonElement>(".ws-tree-row")].find((r) => r.textContent?.trim() === name)!
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')
const type = (input: HTMLInputElement, value: string) => {
  input.value = value
  input.dispatchEvent(new Event("input", { bubbles: true }))
}
const submit = async () => {
  document.querySelector<HTMLFormElement>(".modal-form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))
  await tick()
}

describe("WorkspaceEditor file operations", () => {
  test("New file next to the selected file: the dialog starts in its folder, creates and opens it", async () => {
    const m = await mount({ "src/a.ts": "a", "README.md": "r" })
    row(m.el, "src").click()
    await tick()
    byLabel(m.el, "New file").click()
    await tick()
    const input = dialog()!.querySelector<HTMLInputElement>("input")!
    expect(input.value).toBe("src/")
    type(input, "src/b.ts")
    await submit()
    expect(m.calls).toEqual(["create file src/b.ts"])
    expect(dialog()).toBeNull()
    expect(m.el.querySelector(".ws-code-path")?.textContent).toContain("src/b.ts")
    m.dispose()
    m.el.remove()
  })

  test("a protected or escaping path is refused in the dialog, nothing is sent", async () => {
    const m = await mount({ "a.txt": "a" })
    byLabel(m.el, "New folder").click()
    await tick()
    const input = dialog()!.querySelector<HTMLInputElement>("input")!
    for (const bad of [".git/hooks", "../x", "/etc", ".vibechat/x", ".cursor/rules/new.mdc"]) {
      type(input, bad)
      await tick(2)
      expect(dialog()!.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true)
      expect(input.getAttribute("aria-invalid")).toBe("true")
    }
    await submit()
    expect(m.calls).toEqual([])
    dialog()!.querySelector<HTMLButtonElement>(".btn.ghost")!.click()
    await tick()
    expect(dialog()).toBeNull()
    m.dispose()
    m.el.remove()
  })

  test("rename from the context menu: the open file follows the new path", async () => {
    const m = await mount({ "src/a.ts": "a" })
    row(m.el, "a.ts").click()
    await tick()
    expect(m.el.querySelector(".ws-code-path")?.textContent).toContain("src/a.ts")
    row(m.el, "src").dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 40, clientY: 40 }))
    await tick()
    const items = [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].map((b) => b.textContent?.trim())
    expect(items).toEqual(["New file", "New folder", "Rename or move", "Copy", "Delete"])
    document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')[2]!.click()
    await tick()
    const input = dialog()!.querySelector<HTMLInputElement>("input")!
    expect(input.value).toBe("src")
    type(input, "lib")
    await submit()
    expect(m.calls).toEqual(["rename src lib"])
    expect(m.el.querySelector(".ws-code-path")?.textContent).toContain("lib/a.ts")
    expect(document.querySelector('[role="menu"]')).toBeNull()
    m.dispose()
    m.el.remove()
  })

  test("copy proposes a free name and sends from and to", async () => {
    const m = await mount({ "a.txt": "a" })
    row(m.el, "a.txt").click()
    await tick()
    byLabel(m.el, "Copy").click()
    await tick()
    const input = dialog()!.querySelector<HTMLInputElement>("input")!
    expect(input.value).toBe("a copy.txt")
    await submit()
    expect(m.calls).toEqual(["copy a.txt a copy.txt"])
    expect(m.files.has("a copy.txt")).toBe(true)
    m.dispose()
    m.el.remove()
  })

  test("delete asks first; a folder goes recursively; the open file inside is closed", async () => {
    const m = await mount({ "src/a.ts": "a", "keep.txt": "k" })
    row(m.el, "a.ts").click()
    await tick()
    row(m.el, "src").click() // collapses the folder and picks it
    await tick()
    byLabel(m.el, "Delete").click()
    await tick()
    expect(dialog()!.textContent).toContain("src")
    expect(m.calls).toEqual([])
    await submit()
    expect(m.calls).toEqual(["delete src true"])
    expect(m.el.querySelector(".ws-code-path")?.textContent).toContain("Select a file")
    expect(row(m.el, "keep.txt")).toBeTruthy()
    m.dispose()
    m.el.remove()
  })

  test("unsaved changes: switching files asks; keep editing stays, discard moves on", async () => {
    const m = await mount({ "a.txt": "one", "b.txt": "two" })
    row(m.el, "a.txt").click()
    await tick()
    const view = EditorView.findFromDOM(m.el.querySelector<HTMLElement>(".cm-editor")!)!
    view.dispatch({ changes: { from: 3, insert: "!" } })
    await tick()
    expect(m.el.querySelector(".ws-dirty")).not.toBeNull()
    row(m.el, "b.txt").click()
    await tick()
    expect(dialog()!.textContent).toContain("a.txt")
    dialog()!.querySelector<HTMLButtonElement>(".btn.ghost")!.click()
    await tick()
    expect(m.el.querySelector(".ws-code-path")?.textContent).toContain("a.txt")
    row(m.el, "b.txt").click()
    await tick()
    await submit()
    expect(m.el.querySelector(".ws-code-path")?.textContent).toContain("b.txt")
    m.dispose()
    m.el.remove()
  })

  test("Ctrl+S saves once from the tree and from the editor, and the page's own save is prevented", async () => {
    const m = await mount({ "a.txt": "one" })
    row(m.el, "a.txt").click()
    await tick()
    const view = EditorView.findFromDOM(m.el.querySelector<HTMLElement>(".cm-editor")!)!
    view.dispatch({ changes: { from: 3, insert: "!" } })
    await tick()
    const save = () => [...m.el.querySelectorAll<HTMLButtonElement>("button.btn.primary")].find((b) => b.textContent === "Save")!
    expect(save().disabled).toBe(false)
    const ev = new KeyboardEvent("keydown", { key: "s", ctrlKey: true, bubbles: true, cancelable: true })
    row(m.el, "a.txt").dispatchEvent(ev)
    await tick()
    expect(ev.defaultPrevented).toBe(true)
    expect(m.calls).toEqual(["write a.txt"])
    expect(m.files.get("a.txt")).toBe("one!")
    expect(save().disabled).toBe(true)
    expect(m.el.querySelector(".ws-dirty")).toBeNull()
    // Nothing changed since: Ctrl+S sends nothing.
    row(m.el, "a.txt").dispatchEvent(new KeyboardEvent("keydown", { key: "s", metaKey: true, bubbles: true, cancelable: true }))
    await tick()
    expect(m.calls).toEqual(["write a.txt"])
    m.dispose()
    m.el.remove()
  })
})

describe("protected paths in the tree", () => {
  const files = { ".cursor/rules/r.mdc": "rule", "apps/web/.cursor/x.mdc": "n", "apps/web/src/a.ts": "a", "a.txt": "A" }
  const contextMenu = async (el: HTMLElement, name: string) => {
    row(el, name).dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 40, clientY: 40 }))
    await tick()
    return [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')]
  }

  test(".cursor stays visible; its structural actions are disabled and explained, a parent of a nested .cursor is not", async () => {
    const m = await mount(files)
    expect(row(m.el, ".cursor")).toBeTruthy()
    row(m.el, ".cursor").click()
    await tick()
    for (const label of ["New file", "New folder", "Rename or move", "Copy", "Delete"]) {
      expect(byLabel(m.el, label).disabled).toBe(true)
    }
    expect(m.el.querySelector(".ws-tree-note")?.textContent).toContain("protected")
    // Right click: every item is disabled and the menu says why.
    const items = await contextMenu(m.el, ".cursor")
    expect(items.length).toBe(5)
    expect(items.every((b) => b.disabled)).toBe(true)
    expect(document.querySelector('[role="note"]')?.textContent).toContain("protected")
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
    await tick()
    // F2 and Delete on it open no dialog and send nothing.
    for (const key of ["F2", "Delete"]) {
      row(m.el, ".cursor").dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }))
      await tick()
      expect(dialog()).toBeNull()
    }
    expect(m.el.querySelector(".ws-editor-banner")?.textContent).toContain("protected")
    expect(m.calls).toEqual([])
    // A parent folder that contains a nested .cursor is an ordinary folder: delete is open.
    row(m.el, "apps").click()
    await tick()
    expect(byLabel(m.el, "Delete").disabled).toBe(false)
    expect(m.el.querySelector(".ws-tree-note")).toBeNull()
    const parentItems = await contextMenu(m.el, "apps")
    expect(parentItems.every((b) => !b.disabled)).toBe(true)
    m.dispose()
    m.el.remove()
  })

  test("a file inside .cursor still opens and saves", async () => {
    const m = await mount(files)
    row(m.el, "r.mdc").click()
    await tick()
    expect(m.el.querySelector(".ws-code-path")?.textContent).toContain(".cursor/rules/r.mdc")
    const view = EditorView.findFromDOM(m.el.querySelector<HTMLElement>(".cm-editor")!)!
    view.dispatch({ changes: { from: 4, insert: "!" } })
    await tick()
    const save = [...m.el.querySelectorAll<HTMLButtonElement>("button.btn.primary")].find((b) => b.textContent === "Save")!
    expect(save.disabled).toBe(false)
    save.click()
    await tick()
    expect(m.calls).toEqual(["write .cursor/rules/r.mdc"])
    expect(m.files.get(".cursor/rules/r.mdc")).toBe("rule!")
    m.dispose()
    m.el.remove()
  })
})

describe("menuPosition", () => {
  test("opens at the pointer and is pulled back inside the viewport", () => {
    const vp = { width: 800, height: 600 }
    expect(menuPosition(100, 120, vp)).toEqual({ x: 100, y: 120 })
    expect(menuPosition(790, 590, vp)).toEqual({ x: 800 - 200 - 4, y: 600 - 190 - 4 })
    expect(menuPosition(-5, -5, vp)).toEqual({ x: 4, y: 4 })
  })
})
