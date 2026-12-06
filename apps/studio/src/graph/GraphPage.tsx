import { For, Show, createMemo, createResource, createSignal, onCleanup, type JSX } from "solid-js"
import { A, useParams } from "@solidjs/router"
import { api } from "../api"
import { ContentIcon } from "../app-icons/content-icons"
import { ApiError } from "../chat/banner"
import type { ContentGraph, ContentGraphNode } from "../host/types"
import { t } from "../i18n"
import { tg, type GraphKey } from "../i18n/graph"
import { ProjectMenu } from "../project-menu/ProjectMenu"
import { Box, Button, Checkbox, Label, Text } from "../primitives"
import { GraphCanvas, type CanvasEdge, type CanvasNode } from "../vendor-ui/graph/GraphCanvas"
import { runLayout, type LayoutRun } from "./layout"
import {
  EDGE_KINDS,
  GROUPS,
  GROUP_COLOR,
  bounds,
  degrees,
  editorHref,
  groupOf,
  initialPositions,
  linksOf,
  needsLayout,
  normalise,
  neighbourhood,
  parsePositions,
  positionsKey,
  radiusOf,
  unlinked,
  visible,
  type Group,
  type Positions,
} from "./model"
import "./graph.css"

/**
 * The site graph of a managed project (ADR 0012): what GET /api/v1/graph answers, laid out by ForceAtlas2 in a worker
 * and drawn as SVG. Legend toggles, hover neighbourhood, a side panel with "Open editor"; positions and pins are
 * kept per project in this browser.
 */

const LABELS_ALL_BELOW = 40

function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

const groupLabel = (g: Group) => tg(`group.${g}` as GraphKey)
const edgeLabel = (k: string) => ((EDGE_KINDS as readonly string[]).includes(k) ? tg(`edge.${k}` as GraphKey) : k)

const saved = {
  get: (k: string): string => {
    try {
      return localStorage.getItem(k) ?? ""
    } catch {
      return ""
    }
  },
  set: (k: string, v: string) => {
    try {
      localStorage.setItem(k, v)
    } catch {
      /* private mode */
    }
  },
}

export default function GraphPage(): JSX.Element {
  const params = useParams<{ id: string }>()
  const [projects] = createResource(() => api.listProjects().catch(() => ({ projects: [] })))
  const project = () => projects()?.projects.find((p) => p.id === params.id)
  const base = () => `/p/${encodeURIComponent(params.id)}`

  const [graph, setGraph] = createSignal<ContentGraph | null>(null)
  const [site, setSite] = createSignal<"starting" | "ready" | "failed">("starting")
  const [siteError, setSiteError] = createSignal("")
  const [positions, setPositions] = createSignal<Positions>({})
  const [fitKey, setFitKey] = createSignal(0)
  const [hover, setHover] = createSignal("")
  const [selected, setSelected] = createSignal("")
  const [hiddenGroups, setHiddenGroups] = createSignal<Set<string>>(new Set(["type"]))
  const [hiddenEdges, setHiddenEdges] = createSignal<Set<string>>(new Set(["type"]))
  let layout: LayoutRun | null = null
  let alive = true
  onCleanup(() => {
    alive = false
    layout?.stop()
  })

  const store = () => saved.set(positionsKey(params.id), JSON.stringify(positions()))
  const lay = (g: ContentGraph, start: Positions) => {
    layout?.stop()
    setPositions(start)
    layout = runLayout(g, start, (ps) => alive && setPositions(normalise(ps, g.nodes.length)), (ps) => {
      if (!alive) return
      setPositions(normalise(ps, g.nodes.length))
      store()
      setFitKey((n) => n + 1)
    })
  }

  // The site must run: the graph comes from its API.
  const load = async () => {
    setSite("starting")
    setSiteError("")
    await api.ensure(params.id).catch(() => undefined)
    for (let i = 0; i < 90 && alive; i++) {
      try {
        const g = await api.contentGraph(params.id)
        setGraph(g)
        setSite("ready")
        const kept = parsePositions(saved.get(positionsKey(params.id)))
        const start = initialPositions(g, kept)
        if (needsLayout(g, kept)) lay(g, start)
        else {
          setPositions(start)
          setFitKey((n) => n + 1)
        }
        return
      } catch (e) {
        if (!(e instanceof ApiError) || e.status !== 409 || !/not running/i.test(e.message)) {
          setSiteError(errText(e))
          setSite("failed")
          return
        }
      }
      await new Promise((r) => setTimeout(r, 2000))
    }
    setSiteError(tg("site.starting"))
    setSite("failed")
  }
  void load()

  const shown = createMemo(() => (graph() ? visible(graph()!, hiddenGroups(), hiddenEdges()) : { nodes: [], edges: [] }))
  const deg = createMemo(() => degrees(graph()?.edges ?? []))
  const focus = createMemo(() => {
    const id = hover() || selected()
    return id ? neighbourhood(shown().edges, id) : null
  })
  const canvasNodes = createMemo<CanvasNode[]>(() => {
    const ps = positions()
    const f = focus()
    const few = shown().nodes.length < LABELS_ALL_BELOW
    return shown().nodes.map((n) => {
      const p = ps[n.id] ?? { x: 0, y: 0 }
      const group = groupOf(n)
      const near = f?.has(n.id) ?? false
      return {
        id: n.id, x: p.x, y: p.y, r: radiusOf(n, deg().get(n.id) ?? 0), color: GROUP_COLOR[group], label: n.label || n.id, group,
        dim: f !== null && !near, selected: n.id === selected(), pinned: p.pinned === true,
        showLabel: few || near || n.type === "route" || n.type === "type",
      }
    })
  })
  const canvasEdges = createMemo<CanvasEdge[]>(() => {
    const ps = positions()
    const f = focus()
    const id = hover() || selected()
    return shown().edges.map((e, i) => {
      const a = ps[e.source] ?? { x: 0, y: 0 }
      const b = ps[e.target] ?? { x: 0, y: 0 }
      return { id: `${i}`, x1: a.x, y1: a.y, x2: b.x, y2: b.y, kind: e.kind, dim: f !== null && e.source !== id && e.target !== id }
    })
  })
  const fit = createMemo(() => bounds(Object.values(positions())))
  const node = createMemo(() => graph()?.nodes.find((n) => n.id === selected()))
  const orphans = createMemo(() => (graph() ? unlinked(graph()!) : []))

  const toggle = (set: () => Set<string>, put: (s: Set<string>) => void, key: string) => {
    const next = new Set(set())
    if (next.has(key)) next.delete(key)
    else next.add(key)
    put(next)
  }
  const pin = (id: string, on: boolean) => {
    setPositions((ps) => {
      const p = ps[id]
      if (!p) return ps
      const q = { x: p.x, y: p.y, ...(on ? { pinned: true } : {}) }
      return { ...ps, [id]: q }
    })
    store()
  }
  const unpinAll = () => {
    setPositions((ps) => Object.fromEntries(Object.entries(ps).map(([id, p]) => [id, { x: p.x, y: p.y }])))
    store()
  }
  const relayout = () => {
    const g = graph()
    if (!g) return
    const ps = positions()
    const start = Object.fromEntries(Object.entries(ps).filter(([, p]) => p.pinned))
    lay(g, initialPositions(g, start))
  }

  return (
    <Box class="graph-screen" data-graph-page>
      <Box tag="header" class="settings-top">
        <Box class="brand-lockup">
          <A href="/" class="brand">{t("brand.name")}</A>
          <Text tag="span" class="brand-tag">{tg("page.title")}{project() ? ` · ${project()!.name}` : ""}</Text>
        </Box>
        <Box class="settings-top-right">
          <ProjectMenu project={project() ? { id: project()!.id, name: project()!.name } : undefined} />
          <A class="btn ghost settings-back" href={base()}>
            <ContentIcon name="arrow-left" size={14} />
            <Text tag="span">{tg("page.back")}</Text>
          </A>
        </Box>
      </Box>

      <Show
        when={site() === "ready" && graph()}
        fallback={
          <Box class="graph-empty" role="status" data-graph-site={site()}>
            <Show when={site() === "failed"} fallback={<><ContentIcon name="loader" class="spin" /><Text>{tg("site.starting")}</Text></>}>
              <Text class="form-error">{tg("site.failed", { error: siteError() })}</Text>
              <Button class="btn" type="button" onClick={() => void load()}>{tg("site.retry")}</Button>
            </Show>
          </Box>
        }
      >
        <Box class="graph-layout">
          <Box class="graph-stage">
            <Box class="graph-tools">
              <Text tag="span" class="graph-muted" data-graph-stats>
                {tg("stats", { nodes: shown().nodes.length, edges: shown().edges.length })}
              </Text>
              <Button class="btn ghost" type="button" onClick={() => setFitKey((n) => n + 1)} data-graph-fit>
                <ContentIcon name="fit" size={14} /><Text tag="span">{tg("tool.fit")}</Text>
              </Button>
              <Button class="btn ghost" type="button" onClick={relayout} data-graph-relayout>
                <ContentIcon name="graph" size={14} /><Text tag="span">{tg("tool.relayout")}</Text>
              </Button>
              <Button class="btn ghost" type="button" onClick={unpinAll}>
                <ContentIcon name="pin-off" size={14} /><Text tag="span">{tg("tool.unpinAll")}</Text>
              </Button>
              <Button class="btn ghost" type="button" onClick={() => void load()}>
                <ContentIcon name="restore" size={14} /><Text tag="span">{tg("tool.reload")}</Text>
              </Button>
            </Box>
            <Show when={graph()!.nodes.length > 1} fallback={<Box class="graph-empty"><Text class="graph-muted">{tg("empty")}</Text></Box>}>
              <GraphCanvas nodes={canvasNodes()} edges={canvasEdges()} fit={fit()} fitKey={fitKey()}
                label={tg("canvas.label", { nodes: shown().nodes.length, edges: shown().edges.length })}
                nodeLabel={(n) => tg("node.aria", { label: n.label, group: groupLabel(n.group as Group) })}
                onHover={setHover} onSelect={setSelected}
                onMove={(id, x, y) => setPositions((ps) => ({ ...ps, [id]: { x, y, pinned: true } }))}
                onMoveEnd={() => store()} />
            </Show>
          </Box>

          <Box tag="aside" class="graph-side">
            <Show when={node()} keyed fallback={
              <>
                <Text class="graph-muted">{tg("panel.empty")}</Text>
                <Text class="graph-muted" data-graph-unlinked={orphans().length}>
                  {orphans().length ? tg("unlinked", { count: orphans().length }) : tg("unlinked.none")}
                </Text>
                <Show when={orphans().length > 0}>
                  <Box tag="ul" class="graph-links">
                    <For each={orphans()}>
                      {(n) => (
                        <Box tag="li">
                          <Button class="graph-link" type="button" onClick={() => setSelected(n.id)}>{n.label}</Button>
                        </Box>
                      )}
                    </For>
                  </Box>
                </Show>
              </>
            }>
              {(n) => <NodePanel projectId={params.id} graph={graph()!} node={n} pinned={positions()[n.id]?.pinned === true}
                onPin={(on) => pin(n.id, on)} onSelect={setSelected} onClose={() => setSelected("")} />}
            </Show>

            <Box class="graph-legend" role="group" aria-label={tg("legend.title")}>
              <Text tag="h2" class="graph-title">{tg("legend.nodes")}</Text>
              <For each={GROUPS.filter((g) => graph()!.nodes.some((n) => groupOf(n) === g))}>
                {(g) => (
                  <Label class="graph-toggle" data-graph-group={g}>
                    <Checkbox checked={!hiddenGroups().has(g)} onChange={() => toggle(hiddenGroups, setHiddenGroups, g)} />
                    <Text tag="span" class="graph-swatch" data-group={g} aria-hidden="true" />
                    <Text tag="span">{groupLabel(g)}</Text>
                  </Label>
                )}
              </For>
              <Text tag="h2" class="graph-title">{tg("legend.edges")}</Text>
              <For each={EDGE_KINDS.filter((k) => graph()!.edges.some((e) => e.kind === k))}>
                {(k) => (
                  <Label class="graph-toggle" data-graph-edge={k}>
                    <Checkbox checked={!hiddenEdges().has(k)} onChange={() => toggle(hiddenEdges, setHiddenEdges, k)} />
                    <Text tag="span" class="graph-stroke" data-kind={k} aria-hidden="true" />
                    <Text tag="span">{edgeLabel(k)}</Text>
                  </Label>
                )}
              </For>
            </Box>
          </Box>
        </Box>
      </Show>
    </Box>
  )
}

function NodePanel(props: {
  projectId: string
  graph: ContentGraph
  node: ContentGraphNode
  pinned: boolean
  onPin: (on: boolean) => void
  onSelect: (id: string) => void
  onClose: () => void
}): JSX.Element {
  const n = props.node
  const href = editorHref(props.projectId, n)
  const links = linksOf(props.graph, n.id)
  const when = n.updated_at ? new Date(n.updated_at).toLocaleString() : ""
  return (
    <Box class="graph-panel" data-graph-panel={n.id}>
      <Box class="graph-panel-head">
        <Text tag="span" class="graph-swatch" data-group={groupOf(n)} aria-hidden="true" />
        <Text tag="h2" class="graph-title">{n.label}</Text>
        <Button class="btn ghost" type="button" aria-label={tg("panel.close")} onClick={() => props.onClose()}><ContentIcon name="x" size={14} /></Button>
      </Box>
      <Text class="graph-muted">{groupLabel(groupOf(n))}{n.status ? ` · ${n.status}` : ""}</Text>
      <Show when={n.url}><Text class="graph-url">{n.url}</Text></Show>
      <Show when={n.excerpt}><Text class="graph-excerpt">{n.excerpt}</Text></Show>
      <Show when={when}><Text class="graph-muted">{tg("panel.updated", { when })}</Text></Show>
      <Box class="graph-actions">
        <Show when={href}>
          <A class="btn primary" href={href} data-graph-open>
            <ContentIcon name="file-text" size={14} /><Text tag="span">{tg("panel.open")}</Text>
          </A>
        </Show>
        <Button class="btn ghost" type="button" onClick={() => props.onPin(!props.pinned)}>
          <ContentIcon name={props.pinned ? "pin-off" : "pin"} size={14} />
          <Text tag="span">{props.pinned ? tg("panel.unpin") : tg("panel.pin")}</Text>
        </Button>
      </Box>
      <Text tag="h2" class="graph-title">{tg("panel.links")}</Text>
      <Show when={links.length > 0} fallback={<Text class="graph-muted">{tg("panel.noLinks")}</Text>}>
        <Box tag="ul" class="graph-links">
          <For each={links}>
            {(l) => (
              <Box tag="li">
                <Button class="graph-link" type="button" onClick={() => props.onSelect(l.node.id)}>
                  <Text tag="span" class="graph-muted">{edgeLabel(l.kind)} · {l.out ? tg("panel.out") : tg("panel.in")}</Text>
                  <Text tag="span">{l.node.label}</Text>
                </Button>
              </Box>
            )}
          </For>
        </Box>
      </Show>
    </Box>
  )
}
