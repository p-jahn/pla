# PLA

**PLA** is a generalized, deterministic, semantic-aware layered schematic layout algorithm with **octilinear (`0° / 45° / 90°`) corridor edge routing** and **MRV label placement**.

It addresses a common weakness in AI-generated and programmatic diagrams: raw node placements and classical topology-only auto-layouts frequently invert the intended reading flow, tangle bidirectional returns and feedback loops across the canvas, pierce unrelated boxes, and clip or collide edge labels.

This repository serves as the **pure JavaScript reference implementation**.

**[Try the live interactive demo →](https://p-jahn.github.io/pla/)**

---

## Quick Start

1. Open the **[live demo](https://p-jahn.github.io/pla/)** or open `index.html` directly in any modern browser (works over `file://` as well as HTTP).
2. Switch between the four structurally distinct examples in the top bar:
   - **Software Architecture** — *Real-Time Payment & Fraud Clearing Platform* (`examples/software-architecture.js`) — single-entry multi-tier fan-out/fan-in diamond
   - **Machine Production Flow** — *Multi-Feeder EV Battery Pack Assembly Line* (`examples/machine-production.js`) — 3-entry asymmetric convergent funnel into a central bottleneck
   - **Healthcare Operations** — *Dual-Entry Emergency Triage & Shared Diagnostics Network* (`examples/hospital-er-workflow.js`) — 2-entry branching clinical network with early exit and shared bidirectional diagnostic loops
   - **PLA Algorithm** — *PLA Internal Pipeline — Stages, Heuristics & Routers* (`examples/pla-pipeline.js`) — sequential pipeline backbone with side-channel metadata/sizing feeds and axis transposition
3. Use **PLA vs Raw** (default: stacked top/bottom for Left → Right, side-by-side for Top → Bottom), **PLA vs ELK** (live side-by-side baseline against [ELK Layered (`elkjs`)](https://github.com/kieler/elkjs), loaded optionally from CDN while PLA itself runs offline with zero dependencies), or **PLA Only**; switch between **Left → Right** (`LR`) and **Top → Bottom** (`TB`); toggle **Semantics: ON / OFF**; and enable **Grid Guides** to inspect ranks and lanes.

### Programmatic Usage

Install directly from GitHub (`npm install github:p-jahn/pla` / `bun add github:p-jahn/pla`) or load `pla.js` directly. The package provides ESM (`pla.mjs`), [UMD](https://github.com/umdjs/umd) / CommonJS (`pla.js`, attaching `window.PLA` in browsers or `module.exports` in JavaScript runtimes like Node.js or Bun), and TypeScript declarations (`pla.d.ts`):

```js
import { layout } from 'pla';
// or CommonJS: const { layout } = require('./pla.js');
// or Browser <script src="./pla.js">: const { layout } = window.PLA;

const result = layout({
  nodes: [
    { id: 'in', text: 'Intake', role: 'entry' },
    { id: 'hub', text: '**Dispatcher**\nRoute · Validate', role: 'hub' },
    { id: 'step', text: '**Primary Stage**\nProcess · Verify', group: 'main' },
    { id: 'store', text: '**State Store**\nPersist · Log', group: 'main' },
    { id: 'esc', text: '**Escalation**\nRetry · Quarantine', role: 'sink', lanePreference: 'bottom' },
  ],
  edges: [
    { id: 'e1', source: 'in', target: 'hub', text: 'Submit item', kind: 'primary' },
    { id: 'e2', source: 'hub', target: 'step', text: 'Forward work', kind: 'primary' },
    { id: 'e3', source: 'step', target: 'hub', text: 'Accepted receipt', kind: 'response' },
    { id: 'e4', source: 'step', target: 'store', text: 'Commit record', kind: 'primary' },
    { id: 'e5', source: 'step', target: 'esc', text: 'Validation fault', kind: 'error' },
  ],
}, {
  direction: 'LR',   // 'LR' (Left -> Right, default) or 'TB' (Top -> Bottom)
  useSemantics: true,
  // Optional: supply exact rendered box/label dimensions from a custom renderer
  // measureNode: (node) => ({ width: ..., height: ... }),
  // measureLabel: (edge, plainText) => ({ width: ..., height: ... }),
});

// result.nodes   -> [{ id, text, x, y, width, height, col, row, ... }]
// result.edges   -> [{ id, text, points: [{x, y}, ...], labelPos: {x, y, width, height}, routeType }]
// result.metrics -> { edgeCrossings, boxPiercings, labelCollisions, octilinearPct, ... }
// result.hash    -> FNV-1a fingerprint of the layout geometry
```

---

## Why Classical Auto-Layout Falls Short

When someone draws a flow diagram on a whiteboard—or carefully reorganizes one—the result relies on structural conventions that pure graph topology ignores:

1. **Topology-blind cycle breaking inverts the flow.**
   Classical layered engines (Graphviz `dot`, Dagre, ELK Layered) break cycles purely by in/out-degree heuristics. On real-world graphs with bidirectional request/response pairs and feedback or rework loops, topology-only cycle removal often reverses the *primary* forward edges—placing downstream stages to the *left* of the initiator, or pushing a mid-pipeline step or shared resource into the rightmost terminal column.
2. **All edges are treated equally.**
   A primary forward backbone, an immediate return or acknowledgement, a rework/feedback loop, a long-range shortcut, and an error/escalation path serve distinct visual roles. Mixing them indiscriminately twists the interior ordering and bisects the main flow with exception lines.
3. **Inter-column gaps ignore label geometry.**
   Edge labels carry essential context (conditions, tolerances, timings, triggers). Because actual label dimensions depend on how a host renderer draws fonts, pills, or formatted text, a renderer-agnostic layout algorithm cannot guess exact pixels on its own—yet compressing columns without accounting for label extents causes clipping and overlaps. PLA handles this by accepting renderer-measured label sizes (`labelWidth`/`labelHeight` or a `measureLabel` callback) when available, and falling back to a character-width estimate when running headless.
4. **Rigid 90° staircases or arbitrary diagonal spiderwebs.**
   Straight lines pierce boxes and stack bidirectional edges on top of each other; pure 90° orthogonal routers often create dense staircase bundles and inflate whitespace. PLA adopts **octilinear (`0° / 45° / 90°`) schematic routing** as a deliberate aesthetic and readability choice: straight horizontal spines, paired parallel rails for bidirectional edges, 45° diagonal transitions between adjacent rows, and perimeter express highways for long-span shortcuts and exception paths.

---

## Research & Prior Art: Does Something Already Do Exactly This?

Before designing PLA, established graph-drawing algorithms and production layout libraries were surveyed. **No single existing open-source library combines all of PLA's goals out of the box**, though several proven algorithms solve individual subproblems:

| Existing System / Research | Primary Strengths | Why It Is Not an Exact Match |
| :--- | :--- | :--- |
| **Sugiyama Framework** (Sugiyama et al., 1981), **Graphviz `dot`** (Gansner et al., 1993), **Dagre** | Battle-tested 4-phase layered DAG layout, Network Simplex ranking, barycenter crossing reduction. | Topology-blind cycle breaking; no semantic edge kinds (`response` / `feedback` / `bypass` / `error`); no octilinear (`90°/45°`) schematic corridor router; tight inter-column spacing under dense bidirectional labels. |
| **ELK Layered (`elkjs`)** (Schulze, Spönemann & von Hanxleden, 2014) | Rich port constraints, compound graphs, Brandes–Köpf alignment, orthogonal/spline routing in JS. | Breaks real-world return and feedback cycles unintuitively without manual partitioning; routes orthogonally (`90°`) or via splines rather than octilinear `90°/45°` corridors with paired bidirectional rails. |
| **Terrastruct TALA** (for [D2](https://d2lang.com/tour/tala/)) | Closest spiritual match for whiteboard-style diagram aesthetics, symmetry, and cluster grouping. | Strictly **orthogonal (`90°`)** rather than octilinear `90°/45°`; tightly coupled to D2's Go binary ecosystem rather than a lightweight, zero-dependency JS algorithm. |
| **Metro Map Octilinear Layout** — Nöllenburg & Wolff (2011); Bast, Brosi & Storandt [`octi` / `loom`](https://github.com/ad-freiburg/loom) (2020) | Foundational formalization of `0°/45°/90°` octilinear aesthetics, bend penalties, and grid-graph routing. | Designed for **geographically embedded planar transit maps** preserving existing compass topology, not directed multi-tier process graphs with variable-size boxes and dense edge labels. |
| **`libavoid` / Adaptagrams** (Wybrow, Marriott & Stuckey, 2010) | High-quality obstacle-avoiding connector routing and parallel-segment nudging ("channel separation"). | C++ connector router for *fixed* node positions (orthogonal/polyline only); does not perform node layering/ordering or `45°` schematic corridor routing. |

**Conclusion:** PLA synthesizes techniques from layered graph drawing, VLSI channel routing, and octilinear schematic cartography into a single cohesive pipeline, crediting each source in [References & Citations](#references--citations).

---

## Generalized Semantic Input Model

PLA aims to be **domain-agnostic**—it makes no assumptions about specific domains or host diagram formats. It operates on any plain `{ nodes, edges }` graph and improves layout clarity when optional **semantic hints** are supplied.

### Node Properties

| Field | Type | Required | Effect in PLA |
| :--- | :--- | :---: | :--- |
| `id` | `string` | Yes | Unique identifier (also used for tie-breaking). |
| `text` | `string` | No | Node content—plain text, multiline text, or pre-processed lightweight markdown (e.g., `**Title**\nDetail`). Used for box-size estimation only when `width`/`height` are not provided by the host renderer. |
| `width`, `height` | `number` | No | Explicit rendered box dimensions supplied by the host renderer (or computed via `options.measureNode`). When omitted, PLA estimates dimensions from `text`. |
| `role` | `'entry' \| 'process' \| 'hub' \| 'auxiliary' \| 'sink'` | No | `entry` anchors to column 0; `hub` centers vertically on the spine; `sink` aligns to the right boundary; `auxiliary` biases toward bottom/outer lanes. |
| `group` | `string` | No | Subsystem, swimlane, or workcell identifier. Keeps related nodes in contiguous rows and enables coordinated multi-column group ordering. |
| `tier` | `number` | No | Optional explicit stage/column override when domain stages are fixed. Mutually exclusive with `role: 'entry'` and `role: 'sink'`. |
| `priority` | `number` | No | Weight (default `1.0`) pulling key backbone nodes toward the central horizontal spine. |
| `lanePreference` | `'top' \| 'middle' \| 'bottom' \| 'auto'` | No | Soft vertical lane bias (e.g., cross-cutting references `'top'`, exception/escalation sinks `'bottom'`). `'top'`/`'bottom'` are mutually exclusive with `role: 'hub'`, and explicit preferences are mutually exclusive with `role: 'auxiliary'`. |

> Styling, badges, and other host-editor data stay outside PLA's input/output model—join PLA's returned positions and polylines back to your own editor objects by `id` (as demonstrated in `index.html` and `examples/`).

### Edge Properties

| Field | Type | Required | Effect in PLA |
| :--- | :--- | :---: | :--- |
| `id` | `string` | No | Unique edge identifier. |
| `source`, `target` | `string` | Yes | Endpoint node IDs. |
| `text` | `string` | No | Edge label text (plain text or pre-processed markdown). Drives inter-column gap sizing and collision-free placement. |
| `labelWidth`, `labelHeight` | `number` | No | Explicit rendered label extents from the host renderer (or computed via `options.measureLabel`). When omitted, PLA estimates pill extents from `text` and `options.charWidth`. |
| `kind` | `'primary' \| 'secondary' \| 'response' \| 'feedback' \| 'error' \| 'bypass'` | No | **Primary semantic lever in PLA:**<br>• `primary` (weight 10): forward backbone; highest cycle-reversal resistance & straight-row alignment.<br>• `secondary` (weight 6): supporting forward branch.<br>• `response` (weight 1): immediate upstream return; treated as a back-edge in layering & routed on a paired parallel rail.<br>• `feedback` (weight 1): downstream-to-upstream rework/write-back loop; never pushes upstream nodes rightward.<br>• `error` (weight 2): fault/escalation path; prefers bottom/outer corridors.<br>• `bypass` (weight 2): long-range shortcut; excluded from forcing column distortion; shoots straight through an unobstructed same-row path when `corridor: 'auto'`, otherwise prefers outer perimeter highways. |
| `weight` | `number` | No | Custom override for cycle-breaking cost, barycenter pull, and straight-chain alignment. |
| `corridor` | `'auto' \| 'top' \| 'bottom' \| 'inner'` | No | Express highway preference for multi-rank (`Δrank ≥ 2`) edges (`'top'`/`'bottom'` map to left/right outer highways in `TB` mode). |

---

## The PLA Algorithm (7 Phases)

### Phase 1: Normalization & Semantic Priority Cycle Breaking
- Validates unique node and edge IDs (throwing on duplicates and auto-generating collision-free IDs when `edge.id` is omitted) and resolves node/label extents using explicit host-measured dimensions (`width`/`height`, `labelWidth`/`labelHeight`, or `measureNode`/`measureLabel` callbacks), falling back to fixed-metric text estimation when omitted.
- Indexes bidirectional and parallel multi-edge pairs (`A ↔ B`) once for reuse across cycle breaking, gap sizing, and parallel rail routing.
- Marks explicit `response` and `feedback` edges as back-edges *before* cycle detection so they never invert initiator/target order or push intermediate nodes rightward.
- Resolves remaining cycles via **iterative DFS minimum-priority cycle cutting**: seeds multi-component BFS depth from `entry`/root nodes (and lowest in-degree nodes in disconnected cycle components), then cuts the lowest-priority edge (`weight` + semantic `kind` bonus + BFS direction) per detected cycle.

### Phase 2: Semantic Column (Layer) Assignment
- Runs longest-path relaxation over the acyclic forward edges (excluding back-edges and non-essential `bypass` edges), inspired by Gansner et al. (1993).
- Seeds `entry` nodes and roots at column `0` and honors explicit `tier` hints as starting ranks; forward-edge monotonicity takes precedence if an incoming forward edge requires a later column.
- Pulls terminal `sink` nodes within 2 columns of the rightmost column cleanly onto the right boundary, compacts empty columns, and syncs `isBackEdge` to the assigned columns.

### Phase 3: Row Ordering & Crossing Minimization
- Separates long-span perimeter candidates (`bypass` and long `error` edges spanning `≥ 2` columns) from interior edges so outer highways do not distort the core grid; instead, their endpoints exert a **perimeter-ramp clearance cost** proportional to how many nodes sit between the endpoint and its target perimeter highway.
- Inserts virtual pass-through nodes for multi-column interior edges so crossing counts reflect true geometry.
- **Coordinated Multi-Column Group Ordering:** To escape coupled-column local minima (where swapping two parallel subsystems requires moving columns `c` and `c+1` simultaneously), PLA evaluates coordinated permutations of multi-column `group` blocks (`≤ 5` groups → fast coarse pass over `G!` orders) or `O(G²)` pairwise group-block swaps (`> 5` groups) under a unified global objective before fine-grained refinement.
- **Per-Column Optimization:** Precomputes an integer `O(k²)` pairwise crossing matrix per column sweep, then runs bidirectional sweeps combining **exact permutation search** (Heap's algorithm for columns with `≤ 6` items) and **weighted barycenter** (Eades & Wormald, 1994) + **sifting** (Matuszewski, Schönfeld & Molitor, 1999) for larger columns, optimizing:
  1. Weighted edge crossings (`× 1000`),
  2. Perimeter-highway ramp clearance & `lanePreference` (`× 360–420`),
  3. Same-`group` row contiguity (`× 160`),
  4. Hub centering (`× 75`) & vertical alignment displacement (`weight × 6`).

### Phase 4: Discrete Row-Grid Snapping & Straight-Spine Alignment
- Inspired by Brandes & Köpf (2002), PLA snaps nodes to shared discrete integer row indices `0 .. R-1` while strictly preserving Phase 3's vertical order in every column.
- Starting from the densest anchor column, propagates row targets outward prioritizing **same-group `primary` edges**, solving an **exact primary-weighted dynamic program** per column that minimizes weighted vertical deviation subject to strict monotonic order (`row[i] < row[i+1]`).
- Result: primary end-to-end chains lock onto **straight, 0-bend horizontal spines**.

### Phase 5: Label-Width-Aware Column X-Coordinates
- Rather than using a fixed inter-column gap, PLA inspects every direct edge crossing gap `c ↔ c+1`, reads its measured (or estimated) label width, adds diagonal elbow and bidirectional-rail clearance, and sizes each gap within `[minColGap, maxColGap]`.
- Keeps diagrams horizontally compact while reserving enough room for rendered labels without truncation.

### Phase 6: Octilinear (`0° / 45° / 90°`) Corridor Routing
Because boxes occupy discrete grid cells `(col c, row r)`, every vertical column gutter `V[c] = (colRight[c], colLeft[c+1])` and horizontal corridor `H[r]` (top, inter-row, and bottom) is box-free. Anchoring diagonal bends and vertical turns strictly inside those gutters keeps segments octilinear and avoids box piercings even when narrow nodes sit alongside wider siblings:

- **Sorted Side Port Spreading:** Edges attaching to the same box face are sorted by their neighbor's Y coordinate and distributed across the inner 64% of the box border, eliminating border crossings.
- **Paired Bidirectional Rails:** Same-row and adjacent-vertical bidirectional pairs (`A ↔ B`) receive symmetric parallel rail offsets (`±0.5 × parallelRailOffset` for a 2-edge pair, clamped safely to box dimensions), inspired by Wybrow et al. (2010), keeping forward and return paths separated.
- **Monotonic Same-Direction 45° Diagonal Nesting:** Within any column gutter, angled edges with the same slope direction (`down` or `up`) are sorted top-to-bottom and assigned monotonic bend positions across the horizontal slack. Because parallel 45° lines never intersect, non-crossing fan-in and fan-out bundles do not produce false double-crossings.
- **Express Highway Corridors + Nested-Arch Track Packing:** Multi-column edges (`Δcol ≥ 2`) that cannot shoot straight through an unobstructed row evaluate all horizontal corridors (`H[0]` top, `H[1..R-1]` inter-row, `H[R]` bottom) against previously routed direct *and* highway paths by crossing count, length, box clearance, and semantic preference (`bypass` → top/outer, `error` → bottom). Multiple highways exiting the same top/bottom node face are spread in nested-arch port order, and tracks are packed via a **Nested-Arch Left-Edge Algorithm** (adapting Hashimoto & Stevens, 1971): shorter spans occupy inner tracks closer to boxes while longer spans arch over outer tracks.

### Phase 7: TB Axis Un-Swap & MRV Edge Label Placement
- **Left → Right (`LR`) and Top → Bottom (`TB`) Support:** Rather than duplicating Phases 2–6 for vertical layouts, `direction: 'TB'` uses a pre-swap / un-swap sandwich: before Phase 2, box dimensions are swapped (`width ↔ height`) and vertical-rank gaps are applied so Phases 2–6 run unmodified in canonical `LR` space. Right after Phase 6, all box rectangles and octilinear polylines are flipped back to screen coordinates (`(x, y) ↔ (y, x)` and `width ↔ height`, mapping top/bottom express highways to left/right). Because reflection across `x = y` maps `0° ↔ 90°` and preserves exact `45°` slopes (`|Δx| === |Δy|`), octilinearity and box clearance carry over automatically.
- **Screen-Space MRV Label Placement:** Un-swapping happens *before* Phase 7 because text is never rotated sideways—horizontally rendered label pills must be placed against the final upright boxes and corridors in both directions.
- Processes labeled edges in **Minimum Remaining Values (MRV)** order (shortest total path length first) with per-edge AABB prefiltering and branch-and-bound pruning.
- Evaluates candidate positions along main-axis segments first (horizontal in `LR`, vertical/horizontal in `TB`), then 45° diagonals, penalizing node overlap (`+20,000`), label-label overlap (`+14,000`), visible detachment from the parent edge (`+6,000`), and crossing other edges (`+450`).

---

## Reference Examples & Measured Results

> **Note:** The three domain examples (`software-architecture.js`, `machine-production.js`, `hospital-er-workflow.js`) are **synthetic, simplified showcases** created to exercise distinct graph topologies using general domain terminology; they are not based on specific external specifications and do not represent real-world engineering, manufacturing, or clinical procedures. Only `pla-pipeline.js` documents an actual implementation (PLA itself).

Measured directly via `PLA.analyzeLayout()` across all four examples in `examples/` (`Crossings / Box Piercings / Label Collisions / 90°–45° Angles`):

| Example & Topology | Before (Raw) | After — Left → Right (`LR`) | After — Top → Bottom (`TB`) |
| :--- | :---: | :---: | :---: |
| **Software Architecture** *(16n, 29e — Multi-tier event diamond)* | `13 / 8 / 47 / 0%` | **`4 / 0 / 0 / 100%`** | **`4 / 0 / 0 / 100%`** |
| **Machine Production Flow** *(14n, 22e — 3-entry convergent funnel)* | `12 / 4 / 20 / 5%` | **`2 / 0 / 0 / 100%`** | **`3 / 0 / 0 / 100%`** |
| **Healthcare Operations** *(14n, 24e — Dual-entry branching + shared hub)* | `17 / 4 / 34 / 13%` | **`3 / 0 / 0 / 100%`** | **`6 / 0 / 0 / 100%`** |
| **PLA Algorithm** *(18n, 26e — Detailed internal stages & routers)* | `9 / 7 / 28 / 8%` | **`0 / 0 / 0 / 100%`** | **`0 / 0 / 0 / 100%`** |

---

## Authorship & AI Disclosure

| Version | Concept, Direction & Refinements | Algorithm Formalization & Implementation |
| :--- | :--- | :--- |
| `v0.1.0` | [@p-jahn](https://github.com/p-jahn) | **Gemini 4 Neon** (under human direction and review) |

---

## References & Citations

PLA builds upon and adapts ideas from the following publications and open-source tools:

1. **Sugiyama, K., Tagawa, S., & Toda, M. (1981).** *Methods for Visual Understanding of Hierarchical System Structures.* IEEE Transactions on Systems, Man, and Cybernetics, 11(2), 109–125. (4-phase layered graph drawing framework.)
2. **Eades, P., Lin, X., & Smyth, W. F. (1993).** *A Fast and Effective Heuristic for the Feedback Arc Set Problem.* Information Processing Letters, 47(6), 319–323. (Classical topology-only feedback arc set baseline that PLA replaces with semantic-priority DFS cycle cutting.)
3. **Gansner, E. R., Koutsofios, E., North, S. C., & Vo, K.-P. (1993).** *A Technique for Drawing Directed Graphs.* IEEE Transactions on Software Engineering, 19(3), 214–230. (Layering, Graphviz `dot` foundations, and compact rank assignment.)
4. **Eades, P., & Wormald, N. C. (1994).** *Edge Crossings in Drawings of Bipartite Graphs.* Algorithmica, 11(4), 379–403. (Barycenter and median crossing-minimization heuristics.)
5. **Matuszewski, C., Schönfeld, R., & Molitor, P. (1999).** *Using Sifting for k-Layer Straightline Crossing Minimization.* In *Graph Drawing (GD 1999)*, LNCS 1731, pp. 217–224. Springer. (Sifting heuristic for layered crossing minimization.)
6. **Brandes, U., & Köpf, B. (2002).** *Fast and Simple Horizontal Coordinate Assignment.* In *Graph Drawing (GD 2001)*, LNCS 2265, pp. 31–44. Springer. (Inspiration for straight-chain alignment blocks across adjacent layers.)
7. **Hashimoto, A., & Stevens, J. (1971).** *Wire Routing by Optimizing Channel Assignment within Large Apertures.* Proceedings of the 8th Design Automation Workshop (DAC), pp. 155–169. (Left-edge channel track packing, adapted in PLA into nested-arch highway track assignment.)
8. **Wybrow, M., Marriott, K., & Stuckey, P. J. (2010).** *Orthogonal Connector Routing.* In *Graph Drawing (GD 2009)*, LNCS 5849, pp. 219–231. Springer. (`libavoid` / Adaptagrams — inspiration for parallel segment separation and port ordering.)
9. **Nöllenburg, M., & Wolff, A. (2011).** *Drawing and Labeling High-Quality Metro Maps by Mixed-Integer Programming.* IEEE Transactions on Visualization and Computer Graphics (TVCG), 17(5), 626–641. (Formalization of octilinear `0°/45°/90°` schematic map aesthetics and bend minimization.)
10. **Schulze, C. D., Spönemann, M., & von Hanxleden, R. (2014).** *Drawing Layered Graphs with Port Constraints.* Journal of Visual Languages & Computing, 25(2), 89–106. (Eclipse Layout Kernel — ELK Layered.)
11. **Bast, H., Brosi, P., & Storandt, S. (2020).** *Metro Maps on Octilinear Grid Graphs.* Computer Graphics Forum (EuroVis 2020), 39(3), 357–367. ([github.com/ad-freiburg/loom](https://github.com/ad-freiburg/loom) — practical octilinear routing aesthetics.)
12. **Terrastruct (D2 / TALA).** *Terrastruct's AutoLayout Algorithm.* [d2lang.com/tour/tala](https://d2lang.com/tour/tala/) (Inspiration for whiteboard-style diagram clarity and semantic grouping.)
