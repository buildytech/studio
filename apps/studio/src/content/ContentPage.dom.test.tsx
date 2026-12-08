import { afterEach, describe, expect, mock, test } from "bun:test"
import type { ContentEntry, ContentEntryPatch } from "../host/types"

const manifest = {
  resources: [
    { record: { id: "page", label: "Pages", fields: [{ id: "title", type: "string" }, { id: "show_in_nav", type: "boolean", namespace: "metadata" }] } },
    { record: { id: "post", label: "Posts", fields: [{ id: "title", type: "string" }, { id: "cover_image", type: "media", namespace: "metadata" }] } },
    { record: { id: "service", label: "Services", fields: [{ id: "title", type: "string" }, { id: "action_href", label: "Action link", type: "href", namespace: "metadata" }] } },
    { record: { id: "case", label: "Cases", fields: [{ id: "title", type: "string" }, { id: "client", label: "Client", type: "string", namespace: "metadata" }] } },
  ],
}
const entry = (id: string, kind: string, title: string): ContentEntry => ({ id, kind, title, slug: id, status: "published", version: 1, content: "", metadata: {} })
let entries: ContentEntry[] = []
const listed: Record<string, string>[] = []
const createdEntries: ContentEntryPatch[] = []
const saves: { id: string; patch: ContentEntryPatch }[] = []

mock.module("../api", () => ({
  api: {
    listProjects: async () => ({ projects: [{ id: "p1", name: "Demo" }] }),
    ensure: async () => ({}),
    contentManifest: async () => structuredClone(manifest),
    contentEntries: async (_id: string, q: Record<string, string>) => {
      listed.push(q)
      const data = entries.filter((e) => !q.kind || e.kind === q.kind)
      return { data: q.per_page === "1" ? data.slice(0, 1) : data, page: 1, per_page: Number(q.per_page ?? 20), total: data.length }
    },
    createContentEntry: async (_id: string, patch: ContentEntryPatch) => {
      createdEntries.push(patch)
      const e = entry("NEW" + createdEntries.length, patch.kind ?? "post", patch.title ?? "")
      entries.push(e)
      return e
    },
    contentEntry: async (_id: string, id: string) => structuredClone(entries.find((e) => e.id === id)!),
    saveContentEntry: async (_id: string, id: string, patch: ContentEntryPatch) => {
      saves.push({ id, patch })
      const e = entries.find((x) => x.id === id)!
      return { ...e, version: e.version + 1 }
    },
    contentRevisions: async () => ({ data: [], page: 1, per_page: 100, total: 0 }),
    contentMediaBase: () => "/media-base/",
    contentMedia: async () => ({ data: [], page: 1, per_page: 100, total: 0 }),
  },
}))
mock.module("@ui8kit/editory-solid", () => ({
  EditorY: () => <div data-fake-editor />,
  bodyOfMarkdown: (md: string) => md,
}))
mock.module("../project-menu/ProjectMenu", () => ({ ProjectMenu: () => null }))

const tick = () => new Promise((r) => setTimeout(r, 0))
const settle = async (n = 20) => {
  for (let i = 0; i < n; i++) await tick()
}

async function mount(path = "/p/p1/content"): Promise<HTMLElement> {
  const { render } = await import("solid-js/web")
  const { MemoryRouter, Route, createMemoryHistory } = await import("@solidjs/router")
  const ContentPage = (await import("./ContentPage")).default
  const history = createMemoryHistory()
  history.set({ value: path })
  const host = document.createElement("div")
  document.body.append(host)
  render(() => (
    <MemoryRouter history={history}>
      <Route path="/p/:id/content/:entry?" component={ContentPage} />
    </MemoryRouter>
  ), host)
  for (let i = 0; i < 40 && !host.querySelector("[data-content-item]"); i++) await settle(2)
  return host
}

const kindSelect = (host: HTMLElement) => host.querySelector<HTMLSelectElement>("select[data-content-kind]")!
const items = (host: HTMLElement) => [...host.querySelectorAll("[data-content-item]")].map((a) => a.getAttribute("data-content-item"))

afterEach(() => {
  document.body.replaceChildren()
  localStorage.clear()
  listed.length = 0
  createdEntries.length = 0
  saves.length = 0
})

describe("Content: the kind picker", () => {
  test("a native select of the manifest's kinds opens on the first kind with entries and lists only that kind", async () => {
    entries = [entry("C1", "case", "Case one"), entry("S1", "service", "Service one")]
    const host = await mount()
    const sel = kindSelect(host)
    expect(sel.tagName).toBe("SELECT")
    expect([...sel.options].map((o) => o.value)).toEqual(["page", "post", "service", "case"])
    expect(sel.value).toBe("service")
    expect(items(host)).toEqual(["S1"])

    sel.value = "case"
    sel.dispatchEvent(new Event("change", { bubbles: true }))
    await settle()
    expect(items(host)).toEqual(["C1"])
    expect(listed.at(-1)!.kind).toBe("case")
    expect(localStorage.getItem("buildy.content.kind.p1")).toBe("case")
  })

  test("the last choice is remembered per project, and New creates an entry of the chosen kind", async () => {
    entries = [entry("C1", "case", "Case one"), entry("S1", "service", "Service one")]
    localStorage.setItem("buildy.content.kind.p1", "case")
    const host = await mount()
    expect(kindSelect(host).value).toBe("case")
    host.querySelector<HTMLButtonElement>("[data-content-new]")!.click()
    await settle()
    expect(createdEntries.map((c) => c.kind)).toEqual(["case"])
  })

  test("the editor shows the entry's kind fields and saves only the keys it takes", async () => {
    entries = [entry("S1", "service", "Service one")]
    const host = await mount("/p/p1/content/S1")
    for (let i = 0; i < 40 && !host.querySelector("[data-content-fields]"); i++) await settle(2)
    expect(host.querySelector("[data-content-fields]")!.getAttribute("data-content-fields")).toBe("service")
    expect(host.querySelector("[data-content-cover-add]")).toBeNull()
    const link = host.querySelector<HTMLInputElement>('[data-content-field="action_href"]')!
    link.value = "javascript:alert(1)"
    link.dispatchEvent(new Event("input", { bubbles: true }))
    await settle()
    expect(link.getAttribute("aria-invalid")).toBe("true")
    link.value = "/contact"
    link.dispatchEvent(new Event("input", { bubbles: true }))
    await settle()
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "s", ctrlKey: true }))
    await settle()
    expect(saves.at(-1)!.patch.metadata).toEqual({ action_href: { value: "/contact" } })
  })
})
