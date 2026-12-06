import { Index, Show, createEffect, createSignal, on, onCleanup, onMount, type JSX } from "solid-js"

/**
 * Vendor-wrapper zone (ADR 0004, ADR 0012): the SVG drawing of the site graph. It knows nothing about the site:
 * the graph page hands it placed nodes and edges and gets back hover, select, drag and pan/zoom. Straight edges,
 * circles, token colours given by the caller; labels for big nodes, the hovered neighbourhood and the selection.
 */

export type CanvasNode = {
  id: string
  x: number
  y: number
  r: number
  color: string
  label: string
  group: string
  dim: boolean
  selected: boolean
  pinned: boolean
  showLabel: boolean
}
export type CanvasEdge = { id: string; x1: number; y1: number; x2: number; y2: number; kind: string; dim: boolean }
export type View = { x: number; y: number; w: number; h: number }

export function GraphCanvas(props: {
  nodes: CanvasNode[]
  edges: CanvasEdge[]
  /** The box to show when fitKey changes (the first layout, the Fit button). */
  fit: View
  fitKey: number
  label: string
  nodeLabel: (n: CanvasNode) => string
  onHover: (id: string) => void
  onSelect: (id: string) => void
  onMove: (id: string, x: number, y: number) => void
  onMoveEnd: (id: string) => void
}): JSX.Element {
  let svg: SVGSVGElement | undefined
  const [view, setView] = createSignal<View>(props.fit)
  // Circles and labels keep their size on screen at any zoom: graph units per CSS pixel.
  const [width, setWidth] = createSignal(1)
  const k = () => view().w / width()
  onMount(() => {
    if (!svg) return
    const ro = new ResizeObserver(() => setWidth(svg?.clientWidth || 1))
    ro.observe(svg)
    setWidth(svg.clientWidth || 1)
    onCleanup(() => ro.disconnect())
  })
  createEffect(on(() => props.fitKey, () => setView(fitTo(props.fit, svg))))

  const toGraph = (cx: number, cy: number) => {
    const m = svg?.getScreenCTM()
    if (!svg || !m) return { x: cx, y: cy }
    const p = svg.createSVGPoint()
    p.x = cx
    p.y = cy
    const q = p.matrixTransform(m.inverse())
    return { x: q.x, y: q.y }
  }

  // Nodes and edges render by position (Index), so a frame of the layout or a hover updates attributes in place and
  // keeps focus and pointer capture on the same element.
  // Dragging a node moves (and pins) it; dragging the background pans; the wheel zooms around the pointer.
  let drag: { id: string; moved: boolean } | null = null
  let pan: { x: number; y: number; v: View } | null = null
  const down = (e: PointerEvent, id = "") => {
    e.stopPropagation()
    ;(e.currentTarget as Element).setPointerCapture?.(e.pointerId)
    if (id) drag = { id, moved: false }
    else pan = { x: e.clientX, y: e.clientY, v: view() }
  }
  const move = (e: PointerEvent) => {
    if (drag) {
      const p = toGraph(e.clientX, e.clientY)
      drag.moved = true
      props.onMove(drag.id, p.x, p.y)
    } else if (pan && svg) {
      const k = pan.v.w / (svg.clientWidth || 1)
      setView({ ...pan.v, x: pan.v.x - (e.clientX - pan.x) * k, y: pan.v.y - (e.clientY - pan.y) * k })
    }
  }
  const up = (id = "") => {
    if (drag) {
      if (drag.moved) props.onMoveEnd(drag.id)
      else props.onSelect(drag.id)
    } else if (pan && !id) {
      const v = view()
      if (v.x === pan.v.x && v.y === pan.v.y) props.onSelect("")
    }
    drag = null
    pan = null
  }
  const wheel = (e: WheelEvent) => {
    e.preventDefault()
    const p = toGraph(e.clientX, e.clientY)
    const k = Math.min(Math.max(e.deltaY > 0 ? 1.15 : 1 / 1.15, 0.2), 5)
    const v = view()
    const w = Math.min(Math.max(v.w * k, 40), 40000)
    const f = w / v.w
    setView({ x: p.x - (p.x - v.x) * f, y: p.y - (p.y - v.y) * f, w, h: v.h * f })
  }

  return (
    <svg ref={svg} class="graph-svg" role="group" aria-label={props.label} viewBox={`${view().x} ${view().y} ${view().w} ${view().h}`}
      preserveAspectRatio="xMidYMid meet" onPointerDown={(e) => down(e)} onPointerMove={move} onPointerUp={() => up()} onWheel={wheel}
      data-graph-canvas>
      <g class="graph-edges">
        <Index each={props.edges}>
          {(e) => <line class="graph-edge" data-kind={e().kind} data-dim={e().dim ? "" : undefined} x1={e().x1} y1={e().y1} x2={e().x2} y2={e().y2} />}
        </Index>
      </g>
      <g class="graph-nodes">
        <Index each={props.nodes}>
          {(n) => (
            <g class="graph-node" data-graph-node={n().id} data-group={n().group} data-dim={n().dim ? "" : undefined}
              data-selected={n().selected ? "" : undefined} transform={`translate(${n().x} ${n().y})`} role="button" tabindex={0}
              aria-label={props.nodeLabel(n())} aria-pressed={n().selected}
              onPointerDown={(e) => down(e, n().id)} onPointerUp={(e) => { e.stopPropagation(); up(n().id) }}
              onPointerEnter={() => props.onHover(n().id)} onPointerLeave={() => props.onHover("")}
              onFocus={() => props.onHover(n().id)} onBlur={() => props.onHover("")}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); props.onSelect(n().id) } }}>
              <circle r={n().r * k()} fill={n().color} class="graph-dot" />
              <Show when={n().pinned}><circle r={(n().r + 3) * k()} class="graph-pin" /></Show>
              <Show when={n().showLabel}>
                <text class="graph-label" x={(n().r + 4) * k()} y={4 * k()} font-size={`${11 * k()}`} stroke-width={`${3 * k()}`}>{n().label}</text>
              </Show>
            </g>
          )}
        </Index>
      </g>
    </svg>
  )
}

/** The view box for a graph box at the SVG's aspect ratio (the whole graph fits). */
function fitTo(b: View, svg: SVGSVGElement | undefined): View {
  const ar = svg && svg.clientHeight > 0 ? svg.clientWidth / svg.clientHeight : 16 / 9
  if (b.w / b.h > ar) {
    const h = b.w / ar
    return { x: b.x, y: b.y - (h - b.h) / 2, w: b.w, h }
  }
  const w = b.h * ar
  return { x: b.x - (w - b.w) / 2, y: b.y, w, h: b.h }
}
