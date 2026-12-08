import { describe, expect, test } from "bun:test"
import type { ContentRevision } from "../host/types"
import {
  acceptSuggestions,
  agentPrompt,
  applyHunks,
  blocksOf,
  catchUp,
  diffBlocks,
  fromEditorMarkdown,
  sourceOf,
  suggestionsOf,
  toEditorMarkdown,
} from "./model"

const base = "/runtime/v1/projects/p1/managed/media/"

describe("content model", () => {
  test("image URLs go to the host and back", () => {
    const md = "Intro\n\n![A cat](/media/01abc.png)\n\n[file](/media/x.webp) and /media/not-a-link"
    const shown = toEditorMarkdown(md, base)
    expect(shown).toContain(`![A cat](${base}01abc.png)`)
    expect(shown).toContain(`[file](${base}x.webp)`)
    expect(shown).toContain(" /media/not-a-link")
    expect(fromEditorMarkdown(shown, base)).toBe(md)
  })

  test("blocks keep fenced code together", () => {
    expect(blocksOf("# T\n\nOne\ntwo\n\n```js\na\n\nb\n```\n\nEnd")).toEqual(["# T", "One\ntwo", "```js\na\n\nb\n```", "End"])
  })

  test("the diff finds changed runs and applies only accepted ones", () => {
    const a = ["# T", "One", "Two", "Three"]
    const b = ["# T", "One!", "Two", "Three", "Four"]
    const hunks = diffBlocks(a, b)
    const changes = hunks.filter((h) => h.kind === "change")
    expect(changes).toHaveLength(2)
    const first = changes[0]!
    if (first.kind !== "change") throw new Error()
    expect(first.before).toEqual(["One"])
    expect(first.after).toEqual(["One!"])
    expect(applyHunks(hunks, new Set([first.id]))).toBe("# T\n\nOne!\n\nTwo\n\nThree\n")
    expect(applyHunks(hunks, new Set())).toBe("# T\n\nOne\n\nTwo\n\nThree\n")
  })

  test("suggestions cover title, excerpt and body; rejected ones stay away; accepting one keeps the rest", () => {
    const doc = { title: "Old", excerpt: "", cover: "", content: "A\n\nB\n" }
    const draft = { title: "New", excerpt: "Short", cover: "", content: "A\n\nB2\n\nC\n" }
    const all = suggestionsOf(doc, draft)
    expect(all.map((s) => s.kind)).toEqual(["title", "excerpt", "body"])
    const body = all[2]!
    const next = acceptSuggestions(doc, draft, new Set([body.id]))
    expect(next).toEqual({ title: "Old", excerpt: "", cover: "", content: "A\n\nB2\n\nC\n" })
    const left = suggestionsOf(next, draft, new Set([all[1]!.id]))
    expect(left.map((s) => s.kind)).toEqual(["title"])
    expect(acceptSuggestions(next, draft, new Set([left[0]!.id])).title).toBe("New")
  })

  test("catch up counts revisions after the last visit by source", () => {
    const rev = (at: string, reason: string, author = "token:x") =>
      ({ id: at, entry_id: "e", version: 1, created_at: at, reason, author_id: author, snapshot: {} }) as unknown as ContentRevision
    const revs = [rev("2026-12-06T10:00:03Z", "updated via admin", "admin"), rev("2026-12-06T10:00:02Z", "updated via mcp"), rev("2026-12-06T09:00:00Z", "created via api")]
    const c = catchUp(revs, "2026-12-06T10:00:00Z")
    expect(c.revs).toHaveLength(2)
    expect(c.bySource).toEqual({ admin: 1, mcp: 1 })
    expect(catchUp(revs, "").revs).toHaveLength(0)
    expect(sourceOf({ reason: "", author_id: "admin" })).toBe("admin")
  })

  test("the agent prompt names the file and forbids code changes", () => {
    const p = agentPrompt("Hello", "make it friendlier", "01E")
    expect(p).toContain(".vibechat/content/01E.md")
    expect(p).toContain("make it friendlier")
    expect(p).toContain("Do not change the project's code")
  })
})

describe("kinds from the manifest", () => {
  const manifest = {
    resources: [
      { record: { id: "page", label: "Pages", fields: [{ id: "title", type: "string" }, { id: "show_in_nav", type: "boolean", namespace: "metadata" }] } },
      { record: { id: "post", label: "Posts", fields: [{ id: "cover_image", type: "media", namespace: "metadata" }, { id: "author", type: "string", namespace: "metadata" }] } },
      { record: { id: "case", label: "Cases", fields: [{ id: "client", type: "string", namespace: "metadata" }] } },
    ],
  }

  test("kindsOf keeps the manifest's order; no manifest edits posts", async () => {
    const { kindsOf } = await import("./model")
    expect(kindsOf(manifest).map((k) => k.id)).toEqual(["page", "post", "case"])
    expect(kindsOf(undefined).map((k) => k.id)).toEqual(["post"])
  })

  test("pickKind: the saved choice, else the first kind with entries, else the first", async () => {
    const { kindsOf, pickKind, kindKey } = await import("./model")
    const kinds = kindsOf(manifest)
    expect(pickKind(kinds, [0, 0, 3], "")).toBe("case")
    expect(pickKind(kinds, [0, 2, 3], "case")).toBe("case")
    expect(pickKind(kinds, [0, 2, 3], "gone")).toBe("post")
    expect(pickKind(kinds, [0, 0, 0], "")).toBe("page")
    expect(kindKey("p1")).toBe("buildy.content.kind.p1")
  })

  test("metadata fields, values and links", async () => {
    const { hrefOK, kindsOf, metaFieldsOf, metaOf, metaValue, takesMeta } = await import("./model")
    const [page, post] = kindsOf(manifest)
    expect(takesMeta(post, "cover_image")).toBe(true)
    expect(takesMeta(page, "cover_image")).toBe(false)
    expect(takesMeta(undefined, "cover_image")).toBe(true)
    expect(metaFieldsOf(post).map((f) => f.id)).toEqual(["author"])
    expect(metaOf({ metadata: { show_in_nav: { value: 1 } } }, metaFieldsOf(page))).toEqual({ show_in_nav: true })
    expect(metaValue("integer", " 1200 ")).toBe(1200)
    expect(metaValue("integer", "")).toBeNull()
    expect(metaValue("boolean", true)).toBe(true)
    expect(metaValue("href", " /contact ")).toBe("/contact")
    for (const ok of ["", "/contact", "https://example.com/x"]) expect(hrefOK(ok)).toBe(true)
    for (const bad of ["javascript:alert(1)", "//evil.example", "ftp://example.com", "/a b"]) expect(hrefOK(bad)).toBe(false)
  })
})
