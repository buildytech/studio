import type { ContentGraph, ContentGraphEdge, ContentGraphNode } from "../host/types"

/**
 * The site graph view (ADR 0012): pure helpers over GET managed/graph. Groups pick a node's colour and legend row,
 * positions are kept per project in localStorage, pinned nodes stay where the owner left them.
 */

export const GROUPS = ["route", "page", "post", "service", "case", "category", "tag", "type"] as const
export type Group = (typeof GROUPS)[number] | "other"

export const EDGE_KINDS = ["parent", "menu", "link", "category", "tag", "type"] as const

export function groupOf(n: ContentGraphNode): Group {
  if (n.type === "route" || n.type === "type") return n.type
  const k = n.kind ?? ""
  return (GROUPS as readonly string[]).includes(k) ? (k as Group) : "other"
}

/** The token a group is painted with (theme.css: --chart-1..5 and the neutral tokens). */
export const GROUP_COLOR: Record<Group, string> = {
  route: "var(--text-strong)",
  page: "var(--chart-2)",
  post: "var(--chart-1)",
  service: "var(--chart-4)",
  case: "var(--chart-5)",
  category: "var(--chart-3)",
  tag: "var(--text-muted)",
  type: "var(--border-strong, var(--border))",
  other: "var(--text-muted)",
}

/** Node radius: routes and record types bigger, then by how many edges touch the node. */
export function radiusOf(n: ContentGraphNode, degree: number): number {
  const base = n.type === "route" ? 9 : n.type === "type" ? 7 : n.type === "term" ? 4 : 5
  return Math.min(base + Math.sqrt(degree) * 1.5, 18)
}

export function degrees(edges: ContentGraphEdge[]): Map<string, number> {
  const d = new Map<string, number>()
  for (const e of edges) {
    d.set(e.source, (d.get(e.source) ?? 0) + 1)
    d.set(e.target, (d.get(e.target) ?? 0) + 1)
  }
  return d
}

/** What the legend leaves on: nodes of shown groups, and edges of shown kinds between two shown nodes. */
export function visible(g: ContentGraph, hiddenGroups: ReadonlySet<string>, hiddenEdges: ReadonlySet<string>): ContentGraph {
  const nodes = g.nodes.filter((n) => !hiddenGroups.has(groupOf(n)))
  const ids = new Set(nodes.map((n) => n.id))
  const edges = g.edges.filter((e) => !hiddenEdges.has(e.kind) && ids.has(e.source) && ids.has(e.target))
  return { nodes, edges, stats: g.stats }
}

/** The node and every node one edge away. */
export function neighbourhood(edges: ContentGraphEdge[], id: string): Set<string> {
  const out = new Set([id])
  for (const e of edges) {
    if (e.source === id) out.add(e.target)
    if (e.target === id) out.add(e.source)
  }
  return out
}

/** Entries nothing links to: no menu item and no internal link points at them (the first metric, ADR 0012). */
export function unlinked(g: ContentGraph): ContentGraphNode[] {
  const reached = new Set(g.edges.filter((e) => e.kind === "link" || e.kind === "menu").map((e) => e.target))
  return g.nodes.filter((n) => n.type === "entry" && n.status !== "draft" && !reached.has(n.id))
}

/** Edges of a node, both ways, with the node on the other end. */
export function linksOf(g: ContentGraph, id: string): { kind: string; out: boolean; node: ContentGraphNode }[] {
  const byId = new Map(g.nodes.map((n) => [n.id, n]))
  const out: { kind: string; out: boolean; node: ContentGraphNode }[] = []
  for (const e of g.edges) {
    const other = e.source === id ? e.target : e.target === id ? e.source : ""
    const node = other ? byId.get(other) : undefined
    if (node) out.push({ kind: e.kind, out: e.source === id, node })
  }
  return out
}

export type Position = { x: number; y: number; pinned?: boolean }
export type Positions = Record<string, Position>

export const positionsKey = (projectId: string) => `buildy.graph.positions.${projectId}`

export function parsePositions(raw: string): Positions {
  try {
    const v = JSON.parse(raw) as unknown
    if (!v || typeof v !== "object") return {}
    const out: Positions = {}
    for (const [id, p] of Object.entries(v as Record<string, unknown>)) {
      const q = p as Partial<Position>
      if (typeof q?.x === "number" && typeof q?.y === "number" && Number.isFinite(q.x) && Number.isFinite(q.y)) {
        out[id] = { x: q.x, y: q.y, ...(q.pinned ? { pinned: true } : {}) }
      }
    }
    return out
  } catch {
    return {}
  }
}

/**
 * Where each node starts: its saved place, else next to a placed neighbour, else on a circle (a deterministic
 * spread so the first layout is the same on every open).
 */
export function initialPositions(g: ContentGraph, saved: Positions): Positions {
  const out: Positions = {}
  const n = g.nodes.length || 1
  g.nodes.forEach((node, i) => {
    if (saved[node.id]) out[node.id] = saved[node.id]!
  })
  g.nodes.forEach((node, i) => {
    if (out[node.id]) return
    const near = g.edges.find((e) => (e.source === node.id && out[e.target]) || (e.target === node.id && out[e.source]))
    const anchor = near ? out[near.source === node.id ? near.target : near.source] : undefined
    const a = (2 * Math.PI * i) / n
    out[node.id] = anchor
      ? { x: anchor.x + Math.cos(a) * 20, y: anchor.y + Math.sin(a) * 20 }
      : { x: Math.cos(a) * 100 * Math.sqrt(n / 10 + 1), y: Math.sin(a) * 100 * Math.sqrt(n / 10 + 1) }
  })
  return out
}

/**
 * ForceAtlas2 answers coordinates of any scale; the drawing wants a steady one (about 120 units per node across), so
 * every layout frame is scaled about its centre to that size. Shape and pins stay; only the unit changes.
 */
export function normalise(ps: Positions, count: number): Positions {
  const list = Object.values(ps)
  if (list.length < 2) return ps
  const xs = list.map((p) => p.x)
  const ys = list.map((p) => p.y)
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const target = Math.max(400, Math.sqrt(count) * 120)
  const k = target / Math.max(x1 - x0, y1 - y0, 1e-6)
  const cx = (x0 + x1) / 2
  const cy = (y0 + y1) / 2
  const out: Positions = {}
  for (const [id, p] of Object.entries(ps)) out[id] = { ...p, x: (p.x - cx) * k, y: (p.y - cy) * k }
  return out
}

/** Whether a layout run is needed: some node has no saved place. */
export function needsLayout(g: ContentGraph, saved: Positions): boolean {
  return g.nodes.some((n) => !saved[n.id])
}

/** The box that holds every position, with a margin (for the SVG viewBox). */
export function bounds(ps: Position[], margin = 40): { x: number; y: number; w: number; h: number } {
  if (ps.length === 0) return { x: -100, y: -100, w: 200, h: 200 }
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (const p of ps) {
    minX = Math.min(minX, p.x)
    minY = Math.min(minY, p.y)
    maxX = Math.max(maxX, p.x)
    maxY = Math.max(maxY, p.y)
  }
  return { x: minX - margin, y: minY - margin, w: Math.max(maxX - minX, 1) + 2 * margin, h: Math.max(maxY - minY, 1) + 2 * margin }
}

/** Where "Open editor" goes: the content editor for an entry, nothing for routes, types and terms. */
export function editorHref(projectId: string, n: ContentGraphNode): string {
  return n.type === "entry" && n.entry_id ? `/p/${encodeURIComponent(projectId)}/content/${encodeURIComponent(n.entry_id)}` : ""
}
