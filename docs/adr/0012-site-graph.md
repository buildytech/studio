# ADR 0012: Site graph for managed sites (graphology, ForceAtlas2 in a worker, Solid SVG)

Status: accepted (2026-12-07; managed-mode plan, "Graph and editory", decided t370u-t377u). Host side:
vibechat-desktop ADR 0017 (managed mode), phase 5. The site side: fastygo/laravel-starter `docs/managed.md`
(`GET /api/v1/graph`, MCP `get_graph`).

## Context

A managed site answers its own graph: routes (`route:/`, `route:/services`, ...), record types, entries and terms as
nodes; `parent`, `type`, `menu`, `category`, `tag` and internal `link` edges (a link in an entry's Markdown to
another node's URL). The owner wants a read-only map first: where a page sits, what links to it, which pages nothing
links to; metrics (click depth, PageRank) can follow.

## Decision

- **Route and menu.** `/p/:id/graph`, a lazy route with its own chunk (graphology, ForceAtlas2, the page, its CSS and
  `graph.en.json` / `graph.ru.json`). The Project menu item "Graph" is a contribution (ADR 0010) shown under the same
  condition as Content: the project is managed and on.
- **Data.** `GET /projects/:id/managed/graph` on the host, which calls the site with its Studio token (now with
  `graph:read`; a token issued before is reissued once on a 403 from the graph).
- **Model.** graphology. **Layout:** graphology-layout-forceatlas2's worker supervisor runs for 2.5 s, the page reads
  positions every frame; where a worker cannot start, 300 synchronous iterations. Positions and pins are kept per
  project in localStorage (`buildy.graph.positions.<id>`); with every node placed the graph opens without a layout.
  New nodes start next to a placed neighbour. "Lay out again" keeps pinned nodes.
- **Render.** Our own Solid SVG in the vendor-wrapper zone (`src/vendor-ui/graph/GraphCanvas.tsx`, ADR 0004: SVG
  outside the icon zone is allowed there only): circles by group, straight edges, colours from tokens (`--chart-1..5`,
  `--brand`, neutrals), dashed internal links. Hover (or focus) dims all but the node's neighbourhood. Drag a node to
  move and pin it; drag the background to pan; the wheel zooms around the pointer. Nodes are focusable buttons
  (Enter selects).
- **Side panel.** Without a selection: how to use it, and the published entries nothing links to (no menu item, no
  internal link). With one: group, status, address, excerpt, updated time, "Open editor" for entries
  (`/p/:id/content/:entry`), pin/unpin, and its connections (click to move along). Legend toggles hide node groups and
  edge kinds; record types and their edges start hidden (they connect every post to one node and drown the rest).

## Consequences

- No graph code in the entry bundle (SLO 3 holds); the entry CSS grows only by shared utility classes.
- Positions live in the browser, not on the host: another browser lays out again. Moving them to the host is a later
  step if the owner wants a shared layout.
- SVG is fine for the sizes these starters reach (hundreds of nodes). A site with thousands would need canvas/WebGL
  (sigma.js reads the same graphology model), behind the same page.
