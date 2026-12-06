import Graph from "graphology"
import forceAtlas2 from "graphology-layout-forceatlas2"
import FA2Layout from "graphology-layout-forceatlas2/worker"
import type { ContentGraph } from "../host/types"
import type { Positions } from "./model"

/**
 * ForceAtlas2 in a web worker (ADR 0012): the graph is laid out off the main thread for a few seconds, the page reads
 * the positions every frame; pinned nodes stay fixed. Where a worker cannot start, a short synchronous run instead.
 */

export const LAYOUT_MS = 2500

export type LayoutRun = { stop: () => void }

export function runLayout(g: ContentGraph, start: Positions, onFrame: (ps: Positions) => void, onDone: (ps: Positions) => void): LayoutRun {
  const graph = new Graph({ type: "undirected", multi: false, allowSelfLoops: false })
  for (const n of g.nodes) {
    const p = start[n.id] ?? { x: 0, y: 0 }
    graph.addNode(n.id, { x: p.x, y: p.y, fixed: p.pinned === true, size: n.type === "route" ? 3 : 1 })
  }
  for (const e of g.edges) {
    if (graph.hasNode(e.source) && graph.hasNode(e.target) && e.source !== e.target && !graph.hasEdge(e.source, e.target)) {
      graph.addEdge(e.source, e.target, { weight: e.kind === "type" ? 0.3 : 1 })
    }
  }
  const read = (): Positions => {
    const out: Positions = {}
    graph.forEachNode((id, a) => {
      out[id] = { x: a.x as number, y: a.y as number, ...(a.fixed ? { pinned: true } : {}) }
    })
    return out
  }
  const settings = { ...forceAtlas2.inferSettings(graph), barnesHutOptimize: graph.order > 300, gravity: 1, scalingRatio: 10 }
  let done = false
  const finish = () => {
    if (done) return
    done = true
    onDone(read())
  }
  try {
    const fa2 = new FA2Layout(graph, { settings })
    fa2.start()
    let frame = 0
    const tick = () => {
      if (done) return
      onFrame(read())
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    const timer = setTimeout(() => stop(), LAYOUT_MS)
    const stop = () => {
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      fa2.kill()
      finish()
    }
    return { stop }
  } catch {
    forceAtlas2.assign(graph, { iterations: 300, settings })
    finish()
    return { stop: () => undefined }
  }
}
