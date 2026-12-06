import { describe, expect, test } from "bun:test"
import type { ContentGraph } from "../host/types"
import { bounds, normalise, editorHref, groupOf, initialPositions, linksOf, needsLayout, neighbourhood, parsePositions, unlinked, visible } from "./model"

const g: ContentGraph = {
  nodes: [
    { id: "route:/", type: "route", label: "/", url: "/" },
    { id: "type:post", type: "type", label: "post", kind: "post" },
    { id: "P1", type: "entry", label: "One", kind: "post", url: "/posts/one", status: "published", entry_id: "P1" },
    { id: "P2", type: "entry", label: "Two", kind: "post", url: "/posts/two", status: "published", entry_id: "P2" },
    { id: "D1", type: "entry", label: "Draft", kind: "post", status: "draft", entry_id: "D1" },
    { id: "C1", type: "term", label: "News", kind: "category", url: "/categories/news" },
    { id: "A", type: "entry", label: "About", kind: "page", url: "/p/about", status: "published", entry_id: "A" },
  ],
  edges: [
    { source: "route:/", target: "P1", kind: "parent" },
    { source: "route:/", target: "P2", kind: "parent" },
    { source: "type:post", target: "P1", kind: "type" },
    { source: "P1", target: "C1", kind: "category" },
    { source: "P2", target: "P1", kind: "link" },
    { source: "route:/", target: "A", kind: "menu" },
  ],
}

describe("graph model", () => {
  test("groups", () => {
    expect(g.nodes.map(groupOf)).toEqual(["route", "type", "post", "post", "post", "category", "page"])
  })
  test("legend toggles hide nodes and their edges", () => {
    const v = visible(g, new Set(["category"]), new Set(["type"]))
    expect(v.nodes.some((n) => n.id === "C1")).toBe(false)
    expect(v.edges.map((e) => e.kind).sort()).toEqual(["link", "menu", "parent", "parent"])
  })
  test("neighbourhood and links", () => {
    expect([...neighbourhood(g.edges, "P1")].sort()).toEqual(["C1", "P1", "P2", "route:/", "type:post"])
    const l = linksOf(g, "P1").find((x) => x.kind === "link")
    expect(l?.out).toBe(false)
    expect(l?.node.id).toBe("P2")
  })
  test("unlinked entries skip drafts", () => {
    expect(unlinked(g).map((n) => n.id)).toEqual(["P2"])
  })
  test("positions: saved kept, bad dropped, new ones placed", () => {
    const saved = parsePositions(JSON.stringify({ P1: { x: 5, y: 6, pinned: true }, bad: { x: "1" }, P2: { x: Infinity, y: 0 } }))
    expect(saved).toEqual({ P1: { x: 5, y: 6, pinned: true } })
    expect(parsePositions("{oops")).toEqual({})
    const ps = initialPositions(g, saved)
    expect(ps.P1).toEqual({ x: 5, y: 6, pinned: true })
    expect(Object.keys(ps).length).toBe(g.nodes.length)
    expect(Math.hypot(ps.C1!.x - 5, ps.C1!.y - 6)).toBeCloseTo(20)
    expect(needsLayout(g, saved)).toBe(true)
    expect(needsLayout(g, ps)).toBe(false)
  })
  test("normalise scales a layout to a steady size about its centre", () => {
    const n = normalise({ a: { x: 1, y: 1 }, b: { x: 3, y: 1, pinned: true } }, 2)
    expect(n.a).toEqual({ x: -200, y: 0 })
    expect(n.b).toEqual({ x: 200, y: 0, pinned: true })
  })
  test("bounds and editor link", () => {
    expect(bounds([{ x: 0, y: 0 }, { x: 10, y: 20 }], 5)).toEqual({ x: -5, y: -5, w: 20, h: 30 })
    expect(editorHref("p 1", g.nodes[2]!)).toBe("/p/p%201/content/P1")
    expect(editorHref("p", g.nodes[0]!)).toBe("")
  })
})
