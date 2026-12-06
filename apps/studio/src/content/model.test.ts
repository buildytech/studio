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
