/**
 * PLA (v0.1.0)
 *
 * A generalized, deterministic, semantic-aware layered schematic layout engine
 * with octilinear (0° / 45° / 90°) corridor routing and label placement.
 *
 * Zero dependencies. Works natively in browsers via classic <script> (including file://)
 * as well as Node.js / Bun via CommonJS exports (and ESM via pla.mjs).
 *
 * Algorithmic heritage (see README.md for full citations):
 *  - Sugiyama, Tagawa & Toda (1981): 4-phase layered graph drawing framework
 *  - Gansner et al. (1993): Layer assignment & compaction
 *  - Eades & Wormald (1994) & Matuszewski, Schönfeld & Molitor (1999): Barycenter / sifting crossing minimization
 *  - Brandes & Köpf (2002): Horizontal/vertical chain alignment philosophy
 *  - Hashimoto & Stevens (1971): Left-edge channel track packing
 *  - Wybrow, Marriott & Stuckey (2010): Parallel segment separation / nudging
 *  - Nöllenburg & Wolff (2011) & Bast, Brosi & Storandt (2020): Octilinear (0°/45°/90°) aesthetics
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PLA = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const BOUNDS_PAD = 36;
  const EPS = 1e-6;

  const DEFAULT_OPTIONS = {
    direction: 'LR',
    nodeWidth: 186,
    nodeHeight: 74,
    entryWidth: 128,
    entryHeight: 54,
    minColGap: 145,
    maxColGap: 360,
    rowGap: 86,
    corridorSpacing: 28,
    corridorMargin: 28,
    parallelRailOffset: 15,
    labelPaddingX: 24,
    labelHeight: 24,
    charWidth: 6.9,
    minStub: 18,
    maxChamfer: 36,
    gridSnap: 10,
    useSemantics: true,
    measureNode: null,  // optional (node) => { width, height }
    measureLabel: null, // optional (edge, plainText) => { width, height }
  };

  const TB_DEFAULTS = {
    minColGap: 108,
    maxColGap: 176,
    rowGap: 148,
    corridorSpacing: 38,
    corridorMargin: 44,
    parallelRailOffset: 24,
  };

  const KIND_DEFAULT_WEIGHT = {
    primary: 10,
    secondary: 6,
    bypass: 2,
    error: 2,
    feedback: 1,
    response: 1,
  };

  const VALID_ROLES = new Set(['entry', 'process', 'hub', 'auxiliary', 'sink']);
  const VALID_LANES = new Set(['top', 'middle', 'bottom', 'auto']);
  const VALID_KINDS = new Set(Object.keys(KIND_DEFAULT_WEIGHT));
  const VALID_CORRIDORS = new Set(['auto', 'top', 'bottom', 'inner']);

  // ---------------------------------------------------------------------------
  // Utility helpers
  // ---------------------------------------------------------------------------

  function snap(v, step) {
    if (!step) return Math.round(v * 100) / 100;
    return Math.round(v / step) * step;
  }

  function clamp(v, lo, hi) {
    return lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v));
  }

  function cmpStr(a, b) {
    return a < b ? -1 : a > b ? 1 : 0;
  }

  function rectsOverlap(a, b, pad = 0) {
    return !(
      a.x + a.width + pad <= b.x ||
      b.x + b.width + pad <= a.x ||
      a.y + a.height + pad <= b.y ||
      b.y + b.height + pad <= a.y
    );
  }

  function stripMarkdown(s) {
    return String(s || '').replace(/\*\*(.*?)\*\*/g, '$1').replace(/`(.*?)`/g, '$1');
  }

  function resolveNodeText(raw) {
    return raw.text != null ? String(raw.text) : String(raw.id || '');
  }

  function resolveEdgeText(raw) {
    return raw.text != null ? String(raw.text) : '';
  }

  function estimateNodeSize(node, opts) {
    if (typeof node.width === 'number' && typeof node.height === 'number') {
      return { width: node.width, height: node.height };
    }
    if (typeof opts.measureNode === 'function') {
      const measured = opts.measureNode(node);
      if (measured && typeof measured.width === 'number' && typeof measured.height === 'number') {
        return {
          width: typeof node.width === 'number' ? node.width : measured.width,
          height: typeof node.height === 'number' ? node.height : measured.height,
        };
      }
    }
    const isEntry = opts.useSemantics && node.role === 'entry';
    const rawText = resolveNodeText(node);
    const lines = rawText.split('\n').map(l => stripMarkdown(l).trim()).filter((l, i, arr) => l.length > 0 || arr.length === 1);
    const firstLine = lines[0] || String(node.id || '');
    const restLines = lines.slice(1);
    const maxFirstChars = Math.max(firstLine.length, 6);
    const maxRestChars = restLines.length ? Math.max(...restLines.map(l => l.length)) : 0;

    if (isEntry && restLines.length === 0 && maxFirstChars <= 18) {
      return {
        width: typeof node.width === 'number' ? node.width : Math.max(opts.entryWidth, snap(maxFirstChars * 8.2 + 44, opts.gridSnap)),
        height: typeof node.height === 'number' ? node.height : opts.entryHeight,
      };
    }

    const estW = Math.max(
      opts.nodeWidth,
      Math.min(234, snap(Math.max(maxFirstChars * 7.8, maxRestChars * 6.4) + 38, opts.gridSnap))
    );
    const firstWrap = Math.max(1, Math.ceil((firstLine.length * 7.8) / (estW - 28)));
    const restWrap = restLines.reduce((sum, l) => sum + Math.max(1, Math.ceil((l.length * 6.3) / (estW - 28))), 0);
    const estH = Math.max(
      opts.nodeHeight,
      snap(28 + firstWrap * 18 + restWrap * 15 + (restWrap ? 8 : 0), opts.gridSnap)
    );

    return {
      width: typeof node.width === 'number' ? node.width : estW,
      height: typeof node.height === 'number' ? node.height : estH,
    };
  }

  function measureLabel(edgeRaw, text, opts) {
    const hasW = typeof edgeRaw.labelWidth === 'number';
    const hasH = typeof edgeRaw.labelHeight === 'number';
    if (hasW && hasH) {
      return { width: edgeRaw.labelWidth, height: edgeRaw.labelHeight };
    }
    const clean = stripMarkdown(text).trim();
    if (!clean) return { width: 0, height: 0 };
    if (typeof opts.measureLabel === 'function') {
      const measured = opts.measureLabel(edgeRaw, clean);
      if (measured && typeof measured.width === 'number' && typeof measured.height === 'number') {
        return {
          width: hasW ? edgeRaw.labelWidth : measured.width,
          height: hasH ? edgeRaw.labelHeight : measured.height,
        };
      }
    }
    return {
      width: hasW ? edgeRaw.labelWidth : Math.ceil(clean.length * opts.charWidth + opts.labelPaddingX),
      height: hasH ? edgeRaw.labelHeight : opts.labelHeight,
    };
  }

  function computeBounds(nodes, edges) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const n of nodes) {
      if (n.x < minX) minX = n.x;
      if (n.y < minY) minY = n.y;
      if (n.x + n.width > maxX) maxX = n.x + n.width;
      if (n.y + n.height > maxY) maxY = n.y + n.height;
    }
    for (const e of edges) {
      for (const p of (e.points || [])) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
      if (e.labelPos && e.text) {
        const lx1 = e.labelPos.x - e.labelPos.width / 2;
        const ly1 = e.labelPos.y - e.labelPos.height / 2;
        const lx2 = lx1 + e.labelPos.width;
        const ly2 = ly1 + e.labelPos.height;
        if (lx1 < minX) minX = lx1;
        if (ly1 < minY) minY = ly1;
        if (lx2 > maxX) maxX = lx2;
        if (ly2 > maxY) maxY = ly2;
      }
    }
    if (!isFinite(minX)) return { x: 0, y: 0, width: 0, height: 0 };
    return {
      x: Math.floor(minX - BOUNDS_PAD),
      y: Math.floor(minY - BOUNDS_PAD),
      width: Math.ceil((maxX - minX) + BOUNDS_PAD * 2),
      height: Math.ceil((maxY - minY) + BOUNDS_PAD * 2),
    };
  }

  function hashLayout(result) {
    const str = JSON.stringify({
      n: result.nodes.map(n => [n.id, Math.round(n.x), Math.round(n.y), n.width, n.height]),
      e: result.edges.map(e => [e.id, e.points.map(p => [Math.round(p.x), Math.round(p.y)])]),
    });
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h.toString(16).padStart(8, '0');
  }

  // ---------------------------------------------------------------------------
  // Phase 1: Normalize graph & Semantic Priority Cycle Breaking
  // ---------------------------------------------------------------------------

  function edgeCyclePriority(e) {
    return e.weight * 10 + (e.kind === 'primary' ? 50 : e.kind === 'secondary' ? 20 : 0);
  }

  function resolveEdgeIds(rawEdges) {
    const used = new Set();
    for (const raw of rawEdges) {
      if (raw.id != null && String(raw.id) !== '') {
        const id = String(raw.id);
        if (used.has(id)) throw new Error(`PLA: Duplicate edge id "${id}"`);
        used.add(id);
      }
    }
    let autoSeq = 0;
    return rawEdges.map(raw => {
      if (raw.id != null && String(raw.id) !== '') return String(raw.id);
      let candidate = `e-${autoSeq++}`;
      while (used.has(candidate)) candidate = `e-${autoSeq++}`;
      used.add(candidate);
      return candidate;
    });
  }

  function normalizeGraph(input, opts) {
    const useSem = opts.useSemantics !== false;

    const nodes = [];
    const nodeMap = new Map();
    for (const raw of (input.nodes || [])) {
      const id = String(raw.id);
      if (nodeMap.has(id)) throw new Error(`PLA: Duplicate node id "${id}"`);
      const sz = estimateNodeSize(raw, opts);
      const rawRole = useSem && raw.role ? String(raw.role) : 'process';
      const role = VALID_ROLES.has(rawRole) ? rawRole : 'process';
      const tier = useSem && typeof raw.tier === 'number' && role !== 'entry' && role !== 'sink'
        ? raw.tier
        : null;
      const rawLane = useSem && raw.lanePreference ? String(raw.lanePreference) : 'auto';
      let lanePreference = VALID_LANES.has(rawLane) ? rawLane : 'auto';
      if (role === 'hub' && (lanePreference === 'top' || lanePreference === 'bottom')) {
        lanePreference = 'auto';
      } else if (role === 'auxiliary') {
        lanePreference = 'auto';
      }
      const node = {
        id,
        text: resolveNodeText(raw),
        width: sz.width,
        height: sz.height,
        role,
        tier,
        group: useSem && raw.group ? String(raw.group) : null,
        priority: useSem && typeof raw.priority === 'number' ? raw.priority : 1,
        lanePreference,
      };
      nodes.push(node);
      nodeMap.set(id, node);
    }

    const rawEdges = input.edges || [];
    const edgeIds = resolveEdgeIds(rawEdges);
    const edges = [];
    for (let idx = 0; idx < rawEdges.length; idx++) {
      const raw = rawEdges[idx];
      if (!nodeMap.has(String(raw.source)) || !nodeMap.has(String(raw.target))) continue;
      const rawKind = useSem && raw.kind ? String(raw.kind) : 'primary';
      const kind = VALID_KINDS.has(rawKind) ? rawKind : 'primary';
      const weight = useSem && typeof raw.weight === 'number'
        ? raw.weight
        : (KIND_DEFAULT_WEIGHT[kind] ?? 6);
      const rawCorridor = useSem && raw.corridor ? String(raw.corridor) : 'auto';
      const corridor = VALID_CORRIDORS.has(rawCorridor) ? rawCorridor : 'auto';
      const text = resolveEdgeText(raw);
      const labelSize = measureLabel(raw, text, opts);
      edges.push({
        id: edgeIds[idx],
        source: String(raw.source),
        target: String(raw.target),
        text,
        labelSize,
        kind,
        weight,
        corridor,
        isSelfLoop: String(raw.source) === String(raw.target),
        isBackEdge: false,
        pairGroup: null,
        pairSlot: 0,
      });
    }

    // Build unordered pair map once (reused in Phase 1 & Phase 6)
    const pairBuckets = new Map();
    for (const e of edges) {
      if (e.isSelfLoop) continue;
      const a = e.source < e.target ? e.source : e.target;
      const b = e.source < e.target ? e.target : e.source;
      const key = `${a}\0${b}`;
      if (!pairBuckets.has(key)) pairBuckets.set(key, []);
      pairBuckets.get(key).push(e);
    }
    for (const bucket of pairBuckets.values()) {
      if (bucket.length >= 2) {
        const ids = bucket.map(x => x.id);
        for (const e of bucket) e.pairGroup = ids;
      }
    }

    // Build O(V+E) adjacency once for multi-component BFS depth calculation
    const bfsAdj = new Map(nodes.map(n => [n.id, []]));
    const inDeg = new Map(nodes.map(n => [n.id, 0]));
    for (const e of edges) {
      if (!e.isSelfLoop && !(useSem && (e.kind === 'response' || e.kind === 'feedback'))) {
        bfsAdj.get(e.source).push(e);
        inDeg.set(e.target, (inDeg.get(e.target) || 0) + 1);
      }
    }
    for (const list of bfsAdj.values()) {
      list.sort((a, b) => b.weight - a.weight || cmpStr(a.id, b.id));
    }

    // Multi-component BFS: seed from entries/roots first, then any unvisited cycle component
    const bfsDist = new Map();
    function runBfsFrom(seeds) {
      const q = [];
      for (const id of seeds) {
        if (!bfsDist.has(id)) {
          bfsDist.set(id, 0);
          q.push(id);
        }
      }
      let head = 0;
      while (head < q.length) {
        const u = q[head++];
        const d = bfsDist.get(u);
        for (const e of bfsAdj.get(u)) {
          if (!bfsDist.has(e.target)) {
            bfsDist.set(e.target, d + 1);
            q.push(e.target);
          }
        }
      }
    }

    const entrySeeds = nodes.filter(n => n.role === 'entry').sort((a, b) => cmpStr(a.id, b.id)).map(n => n.id);
    const rootSeeds = nodes.filter(n => inDeg.get(n.id) === 0).sort((a, b) => cmpStr(a.id, b.id)).map(n => n.id);
    runBfsFrom(entrySeeds.length ? [...entrySeeds, ...rootSeeds] : rootSeeds);

    // Seed any disconnected pure-cycle components deterministically by lowest in-degree then ID
    const remaining = nodes.filter(n => !bfsDist.has(n.id))
      .sort((a, b) => (inDeg.get(a.id) - inDeg.get(b.id)) || cmpStr(a.id, b.id));
    for (const n of remaining) {
      if (!bfsDist.has(n.id)) runBfsFrom([n.id]);
    }

    // Step 1a: Explicit response & feedback edges are tagged as back-edges before cycle removal
    for (const e of edges) {
      if (e.isSelfLoop) {
        e.isBackEdge = true;
      } else if (useSem && (e.kind === 'response' || e.kind === 'feedback')) {
        e.isBackEdge = true;
      }
    }

    // Step 1b: 2-cycles (bidirectional edges without explicit response/feedback) using unified priority scoring
    for (const bucket of pairBuckets.values()) {
      const active = bucket.filter(e => !e.isBackEdge);
      const dirs = new Set(active.map(e => `${e.source}\0${e.target}`));
      if (dirs.size === 2) {
        const u = active[0].source;
        const v = active[0].target;
        const uv = active.filter(e => e.source === u && e.target === v);
        const vu = active.filter(e => e.source === v && e.target === u);
        const scoreUV = uv.reduce((s, e) => s + edgeCyclePriority(e), 0);
        const scoreVU = vu.reduce((s, e) => s + edgeCyclePriority(e), 0);
        const dU = bfsDist.get(u);
        const dV = bfsDist.get(v);
        let reverseVU = true;
        if (scoreVU > scoreUV) reverseVU = false;
        else if (scoreUV === scoreVU && dV < dU) reverseVU = false;
        else if (scoreUV === scoreVU && dU === dV && cmpStr(v, u) < 0) reverseVU = false;
        for (const e of (reverseVU ? vu : uv)) e.isBackEdge = true;
      }
    }

    // Step 1c: Iterative DFS minimum-priority cycle cut (adjacency built once & updated in place)
    const fwdAdj = new Map(nodes.map(n => [n.id, []]));
    for (const e of edges) {
      if (!e.isBackEdge && !e.isSelfLoop) fwdAdj.get(e.source).push(e);
    }
    for (const list of fwdAdj.values()) {
      list.sort((a, b) => b.weight - a.weight || cmpStr(a.id, b.id));
    }
    const orderedNodes = [...nodes].sort((a, b) =>
      (bfsDist.get(a.id) - bfsDist.get(b.id)) || cmpStr(a.id, b.id)
    );

    function findCycleEdge() {
      const WHITE = 0, GRAY = 1, BLACK = 2;
      const color = new Map(nodes.map(n => [n.id, WHITE]));
      const parentEdge = new Map();

      for (const start of orderedNodes) {
        if (color.get(start.id) !== WHITE) continue;
        const stack = [{ id: start.id, ei: 0 }];
        color.set(start.id, GRAY);

        while (stack.length) {
          const top = stack[stack.length - 1];
          const list = fwdAdj.get(top.id);
          if (top.ei >= list.length) {
            color.set(top.id, BLACK);
            stack.pop();
            continue;
          }
          const e = list[top.ei++];
          if (e.isBackEdge) continue;
          const c = color.get(e.target);
          if (c === GRAY) {
            const cycleEdges = [e];
            let cur = e.source;
            while (cur !== e.target) {
              const pe = parentEdge.get(cur);
              if (!pe) break;
              cycleEdges.push(pe);
              cur = pe.source;
            }
            cycleEdges.sort((a, b) => {
              const sa = edgeCyclePriority(a);
              const sb = edgeCyclePriority(b);
              if (sa !== sb) return sa - sb;
              const backA = (bfsDist.get(a.target) <= bfsDist.get(a.source)) ? 0 : 1;
              const backB = (bfsDist.get(b.target) <= bfsDist.get(b.source)) ? 0 : 1;
              if (backA !== backB) return backA - backB;
              return cmpStr(a.id, b.id);
            });
            return cycleEdges[0];
          } else if (c === WHITE) {
            color.set(e.target, GRAY);
            parentEdge.set(e.target, e);
            stack.push({ id: e.target, ei: 0 });
          }
        }
      }
      return null;
    }

    let guard = 0;
    while (guard++ < edges.length + 1) {
      const cut = findCycleEdge();
      if (!cut) break;
      cut.isBackEdge = true;
    }

    return { nodes, nodeMap, edges, pairBuckets };
  }

  // ---------------------------------------------------------------------------
  // Phase 2: Semantic Column (Layer) Assignment
  // ---------------------------------------------------------------------------

  function assignColumns(graph, opts) {
    const { nodes, edges } = graph;
    const useSem = opts.useSemantics !== false;

    // Forward DAG edges used for layering (exclude back-edges, self-loops, and non-essential bypasses)
    const nonBypassIn = new Map(nodes.map(n => [n.id, 0]));
    for (const e of edges) {
      if (!e.isBackEdge && !e.isSelfLoop && !(useSem && e.kind === 'bypass')) {
        nonBypassIn.set(e.target, (nonBypassIn.get(e.target) || 0) + 1);
      }
    }

    const layerEdges = edges.filter(e => {
      if (e.isBackEdge || e.isSelfLoop) return false;
      if (useSem && e.kind === 'bypass' && nonBypassIn.get(e.target) > 0) return false;
      return true;
    });

    const outCount = new Map(nodes.map(n => [n.id, 0]));
    const inCount = new Map(nodes.map(n => [n.id, 0]));
    for (const e of layerEdges) {
      outCount.set(e.source, (outCount.get(e.source) || 0) + 1);
      inCount.set(e.target, (inCount.get(e.target) || 0) + 1);
    }

    // Seed initial columns (0 for entries/roots, explicit tier if set)
    const col = new Map();
    for (const n of nodes) {
      if (useSem && n.tier !== null) col.set(n.id, Math.max(0, Math.round(n.tier)));
      else col.set(n.id, 0);
    }

    // Single longest-path relaxation pass over acyclic layerEdges (bounded by |V|)
    for (let iter = 0; iter < nodes.length; iter++) {
      let changed = false;
      for (const e of layerEdges) {
        const cu = col.get(e.source);
        const cv = col.get(e.target);
        if (cv <= cu) {
          col.set(e.target, cu + 1);
          changed = true;
        }
      }
      if (!changed) break;
    }

    // Pull terminal sinks within 2 columns of maxCol cleanly to the right boundary
    if (useSem) {
      const maxCol = Math.max(...col.values(), 0);
      for (const n of nodes) {
        if (n.role === 'sink' && outCount.get(n.id) === 0 && n.tier === null) {
          if (maxCol - col.get(n.id) <= 2) col.set(n.id, maxCol);
        }
      }
    }

    // Compact any completely empty columns
    const usedCols = [...new Set(col.values())].sort((a, b) => a - b);
    const remap = new Map(usedCols.map((c, i) => [c, i]));
    for (const n of nodes) n.col = remap.get(col.get(n.id));

    // Synchronize isBackEdge with actual assigned columns
    for (const e of edges) {
      if (e.isSelfLoop) continue;
      const cu = graph.nodeMap.get(e.source).col;
      const cv = graph.nodeMap.get(e.target).col;
      e.isBackEdge = cv < cu;
    }

    const numCols = usedCols.length;
    const columns = Array.from({ length: numCols }, () => []);
    for (const n of nodes) columns[n.col].push(n);
    for (const list of columns) list.sort((a, b) => cmpStr(a.id, b.id));

    return { columns, numCols };
  }

  // ---------------------------------------------------------------------------
  // Phase 3: Row Ordering & Crossing Minimization (O(k^2) crossing matrix)
  // ---------------------------------------------------------------------------

  function orderRows(graph, columns, opts) {
    const { nodes, nodeMap, edges } = graph;
    const useSem = opts.useSemantics !== false;
    const numCols = columns.length;

    const topPullNodes = new Set();
    const bottomPullNodes = new Set();
    const interiorEdges = [];

    for (const e of edges) {
      if (e.isSelfLoop) continue;
      const u = nodeMap.get(e.source);
      const v = nodeMap.get(e.target);
      const span = Math.abs(v.col - u.col);
      const isPerimeter = useSem && span >= 2 && (
        e.corridor === 'top' ||
        e.corridor === 'bottom' ||
        e.kind === 'bypass' ||
        e.kind === 'error'
      );
      if (isPerimeter) {
        if (e.corridor === 'top' || (e.kind === 'bypass' && e.corridor !== 'bottom')) {
          topPullNodes.add(u.id);
          topPullNodes.add(v.id);
        } else {
          bottomPullNodes.add(u.id);
          bottomPullNodes.add(v.id);
        }
      } else {
        interiorEdges.push(e);
      }
    }

    // Build layered items + virtual pass-throughs for multi-column interior edges
    const layerItems = columns.map(colNodes => colNodes.map(n => ({
      id: n.id,
      isVirtual: false,
      node: n,
      col: n.col,
      group: n.group,
      lanePreference: n.lanePreference,
      role: n.role,
      topPull: topPullNodes.has(n.id) && !bottomPullNodes.has(n.id),
      bottomPull: bottomPullNodes.has(n.id) && !topPullNodes.has(n.id),
    })));

    const adjSegments = Array.from({ length: Math.max(0, numCols - 1) }, () => []);
    let vCounter = 0;

    for (const e of interiorEdges) {
      const u = nodeMap.get(e.source);
      const v = nodeMap.get(e.target);
      if (u.col === v.col) continue;
      const left = u.col < v.col ? u : v;
      const right = u.col < v.col ? v : u;
      const w = e.weight;

      if (right.col - left.col === 1) {
        adjSegments[left.col].push({ from: left.id, to: right.id, weight: w });
      } else {
        let prevId = left.id;
        for (let c = left.col + 1; c < right.col; c++) {
          const vid = `__v_${vCounter++}_${e.id}`;
          layerItems[c].push({
            id: vid,
            isVirtual: true,
            node: null,
            col: c,
            group: left.group === right.group ? left.group : null,
            lanePreference: 'auto',
            role: 'virtual',
            topPull: false,
            bottomPull: false,
          });
          adjSegments[c - 1].push({ from: prevId, to: vid, weight: w * 0.85 });
          prevId = vid;
        }
        adjSegments[right.col - 1].push({ from: prevId, to: right.id, weight: w * 0.85 });
      }
    }

    // Assign stable per-column integer item indices for allocation-free crossing matrices
    for (let c = 0; c < numCols; c++) {
      layerItems[c].forEach((it, idx) => { it.cIdx = idx; });
    }
    const idToCIdx = layerItems.map(list => new Map(list.map(it => [it.id, it.cIdx])));
    const adjSegIdx = adjSegments.map((segs, c) =>
      segs.map(s => ({
        from: idToCIdx[c].get(s.from),
        to: idToCIdx[c + 1].get(s.to),
        weight: s.weight,
      }))
    );

    // Precompute pairwise crossing cost matrix for column c against its fixed left/right neighbors:
    // crossMat[a][b] = weighted crossing cost when item a is placed BEFORE item b in column c.
    function buildColumnMetrics(c) {
      const m = layerItems[c].length;
      const crossMat = Array.from({ length: m }, () => new Float64Array(m));
      // Also precompute neighbor normalized Y targets per item for fast alignment scoring
      const alignTargets = Array.from({ length: m }, () => []);

      function accumulateSide(segs, neighborCol, isLeft) {
        if (!segs || !segs.length) return;
        const nList = layerItems[neighborCol];
        const nPos = new Int32Array(nList.length);
        for (let i = 0; i < nList.length; i++) nPos[nList[i].cIdx] = i;
        const nNorm = Math.max(1, nList.length - 1);

        // Group segments by this column's item index
        const mapped = segs.map(s => {
          const mine = isLeft ? s.to : s.from;
          const other = isLeft ? s.from : s.to;
          const oPos = nPos[other];
          alignTargets[mine].push({ y: oPos / nNorm, w: s.weight });
          return { mine, oPos, weight: s.weight };
        });

        for (let i = 0; i < mapped.length; i++) {
          const a = mapped[i];
          for (let j = i + 1; j < mapped.length; j++) {
            const b = mapped[j];
            if (a.mine === b.mine || a.oPos === b.oPos) continue;
            const cost = (a.weight + b.weight) * 500; // * 0.5 * 1000
            if (a.oPos > b.oPos) {
              crossMat[a.mine][b.mine] += cost;
            } else {
              crossMat[b.mine][a.mine] += cost;
            }
          }
        }
      }

      if (c > 0) accumulateSide(adjSegIdx[c - 1], c - 1, true);
      if (c < numCols - 1) accumulateSide(adjSegIdx[c], c + 1, false);
      return { crossMat, alignTargets };
    }

    // Score intrinsic per-column terms (group contiguity, lane bias, hub centering)
    function scoreColumnIntrinsic(perm) {
      if (!useSem) return 0;
      let cost = 0;
      let nReal = 0;
      for (let i = 0; i < perm.length; i++) if (!perm[i].isVirtual) nReal++;
      if (nReal <= 1) return 0;

      const mid = (nReal - 1) / 2;
      const lastGroupPos = new Map();
      let rIdx = 0;
      for (let i = 0; i < perm.length; i++) {
        const it = perm[i];
        if (it.isVirtual) continue;
        const above = rIdx;
        const below = nReal - 1 - rIdx;

        if (it.group) {
          const prev = lastGroupPos.get(it.group);
          if (prev !== undefined && prev !== rIdx - 1) {
            cost += 160 * (rIdx - prev - 1);
          }
          lastGroupPos.set(it.group, rIdx);
        }

        if (it.lanePreference === 'top') cost += above * 420;
        else if (it.lanePreference === 'bottom') cost += below * 420;
        else if (it.lanePreference === 'middle' || it.role === 'hub') cost += Math.abs(rIdx - mid) * 75;

        if (it.topPull) cost += above * 360;
        if (it.bottomPull) cost += below * 360;
        if (it.role === 'auxiliary' && it.lanePreference === 'auto') cost += below * 45;
        rIdx++;
      }
      return cost;
    }

    // Allocation-free column evaluation using precomputed crossing matrix
    function evaluatePermFast(perm, crossMat, alignTargets) {
      let cost = 0;
      const m = perm.length;
      for (let i = 0; i < m; i++) {
        const ci = perm[i].cIdx;
        const row = crossMat[ci];
        for (let j = i + 1; j < m; j++) {
          cost += row[perm[j].cIdx];
        }
      }
      cost += scoreColumnIntrinsic(perm);

      const norm = Math.max(1, m - 1);
      for (let i = 0; i < m; i++) {
        const tList = alignTargets[perm[i].cIdx];
        if (!tList.length) continue;
        const yi = i / norm;
        for (let k = 0; k < tList.length; k++) {
          cost += Math.abs(yi - tList[k].y) * tList[k].w * 6;
        }
      }
      return cost;
    }

    // Unified global objective matching evaluatePermFast (counting each gap once)
    function totalGraphOrderCost() {
      let total = 0;
      // 1. Crossings + alignment once per adjacent column pair
      for (let c = 0; c < numCols - 1; c++) {
        const left = layerItems[c];
        const right = layerItems[c + 1];
        const posL = new Int32Array(left.length);
        const posR = new Int32Array(right.length);
        for (let i = 0; i < left.length; i++) posL[left[i].cIdx] = i;
        for (let i = 0; i < right.length; i++) posR[right[i].cIdx] = i;
        const segs = adjSegIdx[c];
        const normL = Math.max(1, left.length - 1);
        const normR = Math.max(1, right.length - 1);
        for (let i = 0; i < segs.length; i++) {
          const a = segs[i];
          const la = posL[a.from], ra = posR[a.to];
          total += Math.abs(la / normL - ra / normR) * a.weight * 6;
          for (let j = i + 1; j < segs.length; j++) {
            const b = segs[j];
            const lb = posL[b.from], rb = posR[b.to];
            if ((la < lb && ra > rb) || (la > lb && ra < rb)) {
              total += (a.weight + b.weight) * 500;
            }
          }
        }
      }
      // 2. Intrinsic per-column terms (group contiguity, lane bias, ramp clearance, hub centering)
      for (let c = 0; c < numCols; c++) {
        total += scoreColumnIntrinsic(layerItems[c]);
      }
      return total;
    }

    function optimizeColumnExact(c) {
      const arr = [...layerItems[c]];
      if (arr.length <= 1) return;
      const { crossMat, alignTargets } = buildColumnMetrics(c);
      let bestPerm = [...arr];
      let bestCost = evaluatePermFast(bestPerm, crossMat, alignTargets);

      // Heap's algorithm (<= 6 items -> at most 720 permutations, zero allocations)
      const n = arr.length;
      const state = new Int32Array(n);
      let i = 0;
      while (i < n) {
        if (state[i] < i) {
          const swapIdx = (i % 2 === 0) ? 0 : state[i];
          const tmp = arr[swapIdx];
          arr[swapIdx] = arr[i];
          arr[i] = tmp;
          const cost = evaluatePermFast(arr, crossMat, alignTargets);
          if (cost < bestCost - EPS) {
            bestCost = cost;
            bestPerm = [...arr];
          }
          state[i]++;
          i = 0;
        } else {
          state[i] = 0;
          i++;
        }
      }
      layerItems[c] = bestPerm;
    }

    function optimizeColumnHeuristic(c, dir) {
      const arr = layerItems[c];
      if (arr.length <= 1) return;
      const refCol = dir > 0 ? c - 1 : c + 1;
      if (refCol >= 0 && refCol < numCols) {
        const ref = layerItems[refCol];
        const refPos = new Int32Array(ref.length);
        for (let i = 0; i < ref.length; i++) refPos[ref[i].cIdx] = i;
        const segs = dir > 0 ? adjSegIdx[c - 1] : adjSegIdx[c];
        const bary = new Float64Array(arr.length);
        const wSum = new Float64Array(arr.length);
        for (const s of segs) {
          const mine = dir > 0 ? s.to : s.from;
          const other = dir > 0 ? s.from : s.to;
          bary[mine] += refPos[other] * s.weight;
          wSum[mine] += s.weight;
        }
        const curPos = new Int32Array(arr.length);
        for (let i = 0; i < arr.length; i++) curPos[arr[i].cIdx] = i;
        arr.sort((a, b) => {
          const ba = wSum[a.cIdx] > 0 ? bary[a.cIdx] / wSum[a.cIdx] : curPos[a.cIdx];
          const bb = wSum[b.cIdx] > 0 ? bary[b.cIdx] / wSum[b.cIdx] : curPos[b.cIdx];
          return (ba - bb) || cmpStr(a.id, b.id);
        });
      }

      const { crossMat, alignTargets } = buildColumnMetrics(c);
      let improved = true;
      let rounds = 0;
      while (improved && rounds++ < 4) {
        improved = false;
        let curCost = evaluatePermFast(arr, crossMat, alignTargets);
        for (let idx = 0; idx < arr.length; idx++) {
          const item = arr[idx];
          arr.splice(idx, 1);
          let bestPos = idx;
          let bestCost = curCost;
          for (let pos = 0; pos <= arr.length; pos++) {
            arr.splice(pos, 0, item);
            const cost = evaluatePermFast(arr, crossMat, alignTargets);
            if (cost < bestCost - EPS) {
              bestCost = cost;
              bestPos = pos;
            }
            arr.splice(pos, 1);
          }
          arr.splice(bestPos, 0, item);
          if (bestPos !== idx) {
            curCost = bestCost;
            improved = true;
          }
        }
      }
    }

    function runSweeps(passes, useExact = true) {
      for (let sweep = 0; sweep < passes; sweep++) {
        for (let c = 0; c < numCols; c++) {
          if (useExact && layerItems[c].length <= 6) optimizeColumnExact(c);
          else optimizeColumnHeuristic(c, 1);
        }
        for (let c = numCols - 1; c >= 0; c--) {
          if (useExact && layerItems[c].length <= 6) optimizeColumnExact(c);
          else optimizeColumnHeuristic(c, -1);
        }
      }
    }

    // Coordinated multi-column group ordering (escapes coupled-column local minima)
    const multiColGroups = [];
    if (useSem) {
      const groupCols = new Map();
      for (const n of nodes) {
        if (!n.group) continue;
        if (!groupCols.has(n.group)) groupCols.set(n.group, new Set());
        groupCols.get(n.group).add(n.col);
      }
      for (const [g, cSet] of groupCols) {
        if (cSet.size >= 2) multiColGroups.push(g);
      }
      multiColGroups.sort(cmpStr);
    }

    function applyGroupOrderSeed(groupRankMap) {
      for (let c = 0; c < numCols; c++) {
        layerItems[c].sort((a, b) => {
          const rA = (a.group && groupRankMap.has(a.group)) ? groupRankMap.get(a.group) : 999;
          const rB = (b.group && groupRankMap.has(b.group)) ? groupRankMap.get(b.group) : 999;
          if (rA !== rB) return rA - rB;
          const laneRank = it => it.lanePreference === 'top' ? 0 : it.lanePreference === 'bottom' ? 2 : 1;
          const lr = laneRank(a) - laneRank(b);
          if (lr !== 0) return lr;
          return cmpStr(a.id, b.id);
        });
      }
    }

    if (multiColGroups.length >= 2 && multiColGroups.length <= 5) {
      // Fast coarse search across all G! (<= 120) group orders using 1 heuristic sweep,
      // then run full exact refinement only on the winning order.
      const perms = [];
      const arr = [...multiColGroups];
      (function permute(k) {
        if (k === arr.length) { perms.push([...arr]); return; }
        for (let i = k; i < arr.length; i++) {
          [arr[k], arr[i]] = [arr[i], arr[k]];
          permute(k + 1);
          [arr[k], arr[i]] = [arr[i], arr[k]];
        }
      })(0);

      let bestSnapshot = null;
      let bestScore = Infinity;
      for (const perm of perms) {
        applyGroupOrderSeed(new Map(perm.map((g, i) => [g, i])));
        runSweeps(1, false);
        const sc = totalGraphOrderCost();
        if (sc < bestScore - EPS) {
          bestScore = sc;
          bestSnapshot = layerItems.map(col => [...col]);
        }
      }
      if (bestSnapshot) {
        for (let c = 0; c < numCols; c++) layerItems[c] = bestSnapshot[c];
      }
      runSweeps(4, true);
    } else if (multiColGroups.length > 5) {
      // O(G^2) pairwise group-block swap for graphs with > 5 multi-column groups
      const groupOrder = [...multiColGroups];
      applyGroupOrderSeed(new Map(groupOrder.map((g, i) => [g, i])));
      runSweeps(1, false);
      let bestScore = totalGraphOrderCost();
      let bestSnapshot = layerItems.map(col => [...col]);

      for (let i = 0; i < groupOrder.length; i++) {
        for (let j = i + 1; j < groupOrder.length; j++) {
          [groupOrder[i], groupOrder[j]] = [groupOrder[j], groupOrder[i]];
          applyGroupOrderSeed(new Map(groupOrder.map((g, idx) => [g, idx])));
          runSweeps(1, false);
          const sc = totalGraphOrderCost();
          if (sc < bestScore - EPS) {
            bestScore = sc;
            bestSnapshot = layerItems.map(col => [...col]);
          } else {
            [groupOrder[i], groupOrder[j]] = [groupOrder[j], groupOrder[i]];
          }
        }
      }
      for (let c = 0; c < numCols; c++) layerItems[c] = bestSnapshot[c];
      runSweeps(4, true);
    } else {
      applyGroupOrderSeed(new Map());
      runSweeps(6, true);
    }

    const orderedColumns = layerItems.map(list => list.filter(it => !it.isVirtual).map(it => it.node));
    for (let c = 0; c < numCols; c++) {
      orderedColumns[c].forEach((n, idx) => { n.orderInCol = idx; });
    }

    return { orderedColumns };
  }

  // ---------------------------------------------------------------------------
  // Phase 4: Row-Grid Snapping & Primary-Weighted Straight-Spine DP
  // ---------------------------------------------------------------------------

  function solveMonotonicRowDP(targets, weights, numSlots) {
    const k = targets.length;
    const R = Math.max(numSlots, k);
    const dp = Array.from({ length: k }, () => new Float64Array(R).fill(Infinity));
    const prev = Array.from({ length: k }, () => new Int32Array(R).fill(-1));

    for (let r = 0; r < R; r++) dp[0][r] = weights[0] * Math.abs(r - targets[0]);
    for (let i = 1; i < k; i++) {
      let bestVal = Infinity;
      let bestIdx = -1;
      for (let r = 0; r < R; r++) {
        if (r > 0 && dp[i - 1][r - 1] < bestVal) {
          bestVal = dp[i - 1][r - 1];
          bestIdx = r - 1;
        }
        if (bestIdx !== -1) {
          dp[i][r] = bestVal + weights[i] * Math.abs(r - targets[i]);
          prev[i][r] = bestIdx;
        }
      }
    }

    let bestEnd = 0;
    for (let r = 1; r < R; r++) {
      if (dp[k - 1][r] < dp[k - 1][bestEnd]) bestEnd = r;
    }
    const assigned = new Array(k);
    let cur = bestEnd;
    for (let i = k - 1; i >= 0; i--) {
      assigned[i] = cur;
      cur = prev[i][cur];
    }
    return assigned;
  }

  function assignVerticalCoordinates(graph, orderedColumns, opts) {
    const { nodes, nodeMap, edges } = graph;
    const numCols = orderedColumns.length;
    const rowSlot = new Map();

    // Anchor on the densest column
    let anchorCol = 0;
    let maxLen = -1;
    for (let c = 0; c < numCols; c++) {
      if (orderedColumns[c].length > maxLen) {
        maxLen = orderedColumns[c].length;
        anchorCol = c;
      }
    }
    orderedColumns[anchorCol].forEach((n, idx) => rowSlot.set(n.id, idx));

    // Shared target + alignment-weight builder for both outward propagation and refinement
    function computeColumnTargets(colNodes, filterNeighborCol) {
      const targets = [];
      const weights = [];
      colNodes.forEach((n, idx) => {
        const primaryRows = [];
        let sum = 0, wSum = 0;
        for (const e of edges) {
          if (e.isSelfLoop) continue;
          let other = null;
          if (e.source === n.id) other = nodeMap.get(e.target);
          else if (e.target === n.id) other = nodeMap.get(e.source);
          if (!other || !rowSlot.has(other.id)) continue;
          if (filterNeighborCol !== null) {
            if (other.col !== filterNeighborCol) continue;
          } else {
            if (Math.abs(other.col - n.col) !== 1) continue;
          }

          const sameGroup = (n.group && other.group && n.group === other.group) ? 2.5 : 1.0;
          if (e.kind === 'primary' && !e.isBackEdge) {
            primaryRows.push({ r: rowSlot.get(other.id), w: e.weight * sameGroup });
          }
          const kindFactor = e.kind === 'primary' ? 3.0 : e.kind === 'secondary' ? 1.2 : 0.4;
          const w = e.weight * sameGroup * kindFactor;
          sum += rowSlot.get(other.id) * w;
          wSum += w;
        }

        weights.push((primaryRows.length ? 3.0 : 1.0) * (n.priority || 1));
        if (primaryRows.length === 1) {
          targets.push(primaryRows[0].r);
        } else if (primaryRows.length > 1) {
          const pSum = primaryRows.reduce((s, p) => s + p.r * p.w, 0);
          const pW = primaryRows.reduce((s, p) => s + p.w, 0);
          targets.push(pSum / pW);
        } else if (wSum > 0) {
          targets.push(sum / wSum);
        } else {
          targets.push(rowSlot.has(n.id) ? rowSlot.get(n.id) : idx);
        }
      });
      return { targets, weights };
    }

    function fitColumn(dstCol, srcCol, extraSlots) {
      const colNodes = orderedColumns[dstCol];
      if (!colNodes.length) return;
      const { targets, weights } = computeColumnTargets(colNodes, srcCol);
      const maxRow = Math.max(...rowSlot.values(), colNodes.length - 1);
      const assigned = solveMonotonicRowDP(targets, weights, maxRow + 1 + extraSlots);
      colNodes.forEach((n, i) => rowSlot.set(n.id, assigned[i]));
    }

    // Outward propagation from anchor column
    for (let c = anchorCol + 1; c < numCols; c++) fitColumn(c, c - 1, 1);
    for (let c = anchorCol - 1; c >= 0; c--) fitColumn(c, c + 1, 1);

    // 2 refinement passes centering sparser columns against both adjacent neighbors
    for (let pass = 0; pass < 2; pass++) {
      for (let c = 0; c < numCols; c++) {
        if (orderedColumns[c].length > 0 && orderedColumns[c].length < maxLen) {
          fitColumn(c, null, 0);
        }
      }
    }

    // Compact row indices to contiguous 0..numRows-1
    const usedRows = [...new Set(rowSlot.values())].sort((a, b) => a - b);
    const rowRemap = new Map(usedRows.map((r, i) => [r, i]));
    for (const n of nodes) n.row = rowRemap.get(rowSlot.get(n.id));

    const numRows = usedRows.length;
    // Measure actual max node height per row (avoids padding narrow entry lanes in TB mode)
    const rowHeights = new Array(numRows).fill(0);
    for (const n of nodes) {
      if (n.height > rowHeights[n.row]) rowHeights[n.row] = n.height;
    }
    for (let r = 0; r < numRows; r++) {
      if (rowHeights[r] === 0) rowHeights[r] = opts.nodeHeight;
    }

    const rowTop = new Array(numRows).fill(0);
    const rowBottom = new Array(numRows).fill(0);
    const rowCenter = new Array(numRows).fill(0);

    let cursorY = 80;
    for (let r = 0; r < numRows; r++) {
      rowTop[r] = snap(cursorY, opts.gridSnap);
      rowBottom[r] = snap(rowTop[r] + rowHeights[r], opts.gridSnap);
      rowCenter[r] = snap((rowTop[r] + rowBottom[r]) / 2, opts.gridSnap);
      cursorY = rowBottom[r] + opts.rowGap;
    }
    for (const n of nodes) {
      n.y = snap(rowCenter[n.row] - n.height / 2, opts.gridSnap);
    }

    return { numRows, rowHeights, rowTop, rowBottom, rowCenter };
  }

  // ---------------------------------------------------------------------------
  // Phase 5: Flow-Axis Gap Sizing & Column X-Coordinates
  // ---------------------------------------------------------------------------

  function assignHorizontalCoordinates(graph, orderedColumns, opts) {
    const { nodeMap, edges } = graph;
    const numCols = orderedColumns.length;
    const isTB = opts.direction === 'TB';

    const colWidths = orderedColumns.map(colNodes =>
      colNodes.length ? Math.max(...colNodes.map(n => n.width)) : opts.nodeWidth
    );

    const colGaps = new Array(Math.max(0, numCols - 1)).fill(opts.minColGap);

    for (let c = 0; c < numCols - 1; c++) {
      let required = opts.minColGap;
      let hasAngled = false;
      let hasBidirectional = false;
      let directCount = 0;

      for (const e of edges) {
        if (e.isSelfLoop) continue;
        const u = nodeMap.get(e.source);
        const v = nodeMap.get(e.target);
        const minC = Math.min(u.col, v.col);
        const maxC = Math.max(u.col, v.col);
        if (minC === c && maxC === c + 1) {
          directCount++;
          const rowDiff = Math.abs(u.row - v.row);
          if (rowDiff > 0) hasAngled = true;
          if (e.pairGroup && e.pairGroup.length >= 2) hasBidirectional = true;

          if (isTB) {
            const lh = e.labelSize.height || 0;
            const elbowAllowance = rowDiff === 0 ? 64 : Math.min(126, 76 + rowDiff * 24);
            if (lh + elbowAllowance > required) required = lh + elbowAllowance;
          } else {
            const lw = e.labelSize.width;
            const diagonalAllowance = rowDiff === 0 ? 44 : Math.min(86, 48 + rowDiff * 18);
            if (lw + diagonalAllowance > required) required = lw + diagonalAllowance;
          }
        }
      }

      if (hasBidirectional) required = Math.max(required, opts.minColGap + (isTB ? 28 : 55));
      if (hasAngled && directCount >= 4) required += (isTB ? 20 : 24);

      colGaps[c] = snap(clamp(required, opts.minColGap, opts.maxColGap), opts.gridSnap);
    }

    const colLeft = new Array(numCols).fill(0);
    const colRight = new Array(numCols).fill(0);
    const colCenter = new Array(numCols).fill(0);

    let cursorX = 60;
    for (let c = 0; c < numCols; c++) {
      colLeft[c] = snap(cursorX, opts.gridSnap);
      colRight[c] = snap(colLeft[c] + colWidths[c], opts.gridSnap);
      colCenter[c] = snap((colLeft[c] + colRight[c]) / 2, opts.gridSnap);
      if (c < numCols - 1) cursorX = colRight[c] + colGaps[c];
    }

    for (let c = 0; c < numCols; c++) {
      for (const n of orderedColumns[c]) {
        n.x = snap(colCenter[c] - n.width / 2, opts.gridSnap);
      }
    }

    return { colWidths, colGaps, colLeft, colRight, colCenter };
  }

  // ---------------------------------------------------------------------------
  // Phase 6: Octilinear (0° / 45° / 90°) Corridor Edge Routing
  // ---------------------------------------------------------------------------

  function cleanPoints(pts) {
    const out = [];
    for (const p of pts) {
      if (!out.length || Math.hypot(p.x - out[out.length - 1].x, p.y - out[out.length - 1].y) > 0.5) {
        out.push({ x: p.x, y: p.y });
      }
    }
    const simplified = [];
    for (let i = 0; i < out.length; i++) {
      if (i === 0 || i === out.length - 1) {
        simplified.push(out[i]);
        continue;
      }
      const a = simplified[simplified.length - 1];
      const b = out[i];
      const c = out[i + 1];
      const dx1 = b.x - a.x, dy1 = b.y - a.y;
      const dx2 = c.x - b.x, dy2 = c.y - b.y;
      if (Math.abs(dx1 * dy2 - dy1 * dx2) < 1e-3 && (dx1 * dx2 + dy1 * dy2) > 0) continue;
      simplified.push(b);
    }
    return simplified;
  }

  function segmentsIntersect(a1, a2, b1, b2) {
    if (
      Math.hypot(a1.x - b1.x, a1.y - b1.y) < 1 ||
      Math.hypot(a1.x - b2.x, a1.y - b2.y) < 1 ||
      Math.hypot(a2.x - b1.x, a2.y - b1.y) < 1 ||
      Math.hypot(a2.x - b2.x, a2.y - b2.y) < 1
    ) {
      return false;
    }
    const ccw = (p1, p2, p3) => (p3.y - p1.y) * (p2.x - p1.x) - (p2.y - p1.y) * (p3.x - p1.x);
    const d1 = ccw(b1, b2, a1), d2 = ccw(b1, b2, a2);
    const d3 = ccw(a1, a2, b1), d4 = ccw(a1, a2, b2);
    return ((d1 > EPS && d2 < -EPS) || (d1 < -EPS && d2 > EPS)) &&
           ((d3 > EPS && d4 < -EPS) || (d3 < -EPS && d4 > EPS));
  }

  function countPathCrossings(ptsA, ptsB) {
    let c = 0;
    for (let i = 0; i < ptsA.length - 1; i++) {
      for (let j = 0; j < ptsB.length - 1; j++) {
        if (segmentsIntersect(ptsA[i], ptsA[i + 1], ptsB[j], ptsB[j + 1])) c++;
      }
    }
    return c;
  }

  function segIntersectsRect(p1, p2, rect, pad) {
    const rx1 = rect.x - pad, ry1 = rect.y - pad;
    const rx2 = rect.x + rect.width + pad, ry2 = rect.y + rect.height + pad;
    if (Math.max(p1.x, p2.x) < rx1 || Math.min(p1.x, p2.x) > rx2 ||
        Math.max(p1.y, p2.y) < ry1 || Math.min(p1.y, p2.y) > ry2) {
      return false;
    }
    const dx = p2.x - p1.x, dy = p2.y - p1.y;
    let t0 = 0, t1 = 1;
    const checks = [[-dx, p1.x - rx1], [dx, rx2 - p1.x], [-dy, p1.y - ry1], [dy, ry2 - p1.y]];
    for (const [p, q] of checks) {
      if (Math.abs(p) < EPS) {
        if (q < 0) return false;
      } else {
        const r = q / p;
        if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
        else { if (r < t0) return false; if (r < t1) t1 = r; }
      }
    }
    return t0 <= t1;
  }

  function routeEdges(graph, orderedColumns, geom, opts) {
    const { nodes, nodeMap, edges, pairBuckets } = graph;
    const { numRows, rowTop, rowBottom, colLeft, colRight } = geom;

    function isRowClear(r, colA, colB) {
      const lo = Math.min(colA, colB) + 1;
      const hi = Math.max(colA, colB) - 1;
      for (let c = lo; c <= hi; c++) {
        for (const n of orderedColumns[c]) if (n.row === r) return false;
      }
      return true;
    }

    function isColSpanClear(c, rowA, rowB) {
      const lo = Math.min(rowA, rowB) + 1;
      const hi = Math.max(rowA, rowB) - 1;
      for (const n of orderedColumns[c]) {
        if (n.row >= lo && n.row <= hi) return false;
      }
      return true;
    }

    function isVerticalFaceClear(node, targetY) {
      const topY = Math.min(node.y, targetY);
      const botY = Math.max(node.y + node.height, targetY);
      for (const other of orderedColumns[node.col]) {
        if (other.id === node.id) continue;
        if (other.y + other.height > topY - 4 && other.y < botY + 4) return false;
      }
      return true;
    }

    // Assign symmetric parallel rail slots (reuse Phase 1 pairBuckets)
    for (const list of pairBuckets.values()) {
      if (list.length >= 2) {
        list.sort((a, b) => {
          if (a.isBackEdge !== b.isBackEdge) return a.isBackEdge ? 1 : -1;
          if (a.weight !== b.weight) return b.weight - a.weight;
          return cmpStr(a.id, b.id);
        });
        const mid = (list.length - 1) / 2;
        list.forEach((e, i) => { e.pairSlot = i - mid; });
      }
    }

    // Build an octilinear connector whose diagonals & vertical turns stay strictly inside
    // the box-free column gutter [gutterLo, gutterHi] so narrow nodes clear wider siblings.
    function buildOctilinearBetweenCols(x1, y1, x2, y2, slackFrac, gutterLo, gutterHi) {
      const dy = y2 - y1;
      const absDy = Math.abs(dy);
      if (absDy < 0.5) return cleanPoints([{ x: x1, y: y1 }, { x: x2, y: y2 }]);

      const dirX = x2 >= x1 ? 1 : -1;
      const gStart = dirX > 0 ? Math.max(x1, gutterLo) : Math.min(x1, gutterHi);
      const gEnd = dirX > 0 ? Math.min(x2, gutterHi) : Math.max(x2, gutterLo);
      const gWidth = Math.abs(gEnd - gStart);
      const stub = Math.min(opts.minStub, Math.max(4, gWidth * 0.14));
      const frac = dirX > 0 ? clamp(slackFrac, 0, 1) : clamp(1 - slackFrac, 0, 1);

      // Case 1: Full exact 45° diagonal fits strictly inside the column gutter
      if (gWidth >= absDy + 2 * stub) {
        const slack = gWidth - absDy - 2 * stub;
        const bx1 = gStart + dirX * (stub + slack * frac);
        const bx2 = bx1 + dirX * absDy;
        return cleanPoints([
          { x: x1, y: y1 },
          { x: bx1, y: y1 },
          { x: bx2, y: y2 },
          { x: x2, y: y2 },
        ]);
      }

      // Case 2: Steep jump -> horizontal stub -> 45° chamfer -> vertical -> 45° chamfer -> stub
      const chamfer = Math.max(0, Math.min(opts.maxChamfer, (gWidth - 2 * stub) / 2, absDy / 2));
      const signY = dy > 0 ? 1 : -1;
      const xLo = Math.min(gStart, gEnd) + stub + chamfer;
      const xHi = Math.max(gStart, gEnd) - stub - chamfer;
      const midX = xLo <= xHi ? xLo + (xHi - xLo) * clamp(slackFrac, 0, 1) : (gStart + gEnd) / 2;
      return cleanPoints([
        { x: x1, y: y1 },
        { x: midX - dirX * chamfer, y: y1 },
        { x: midX, y: y1 + signY * chamfer },
        { x: midX, y: y2 - signY * chamfer },
        { x: midX + dirX * chamfer, y: y2 },
        { x: x2, y: y2 },
      ]);
    }

    // Step 6a: Classify edges into routing families
    const directEdges = [];
    const sameColEdges = [];
    const straightLongEdges = [];
    const highwayEdges = [];
    const selfLoops = [];

    for (const e of edges) {
      const u = nodeMap.get(e.source);
      const v = nodeMap.get(e.target);
      if (e.isSelfLoop) selfLoops.push(e);
      else if (u.col === v.col) sameColEdges.push(e);
      else if (Math.abs(u.col - v.col) === 1) directEdges.push(e);
      else if (u.row === v.row && isRowClear(u.row, u.col, v.col) && e.corridor !== 'top' && e.corridor !== 'bottom') {
        straightLongEdges.push(e);
      } else {
        highwayEdges.push(e);
      }
    }

    // Step 6b: Side-port allocation keyed by Map<nodeId, { left, right }>
    const sidePorts = new Map();
    function registerPort(nodeId, side, edge, sortKey) {
      if (!sidePorts.has(nodeId)) sidePorts.set(nodeId, { left: [], right: [] });
      sidePorts.get(nodeId)[side].push({ edge, sortKey });
    }

    for (const e of [...directEdges, ...straightLongEdges]) {
      const u = nodeMap.get(e.source);
      const v = nodeMap.get(e.target);
      const forward = v.col > u.col;
      registerPort(u.id, forward ? 'right' : 'left', e, (v.y + v.height / 2) + e.pairSlot * 0.01);
      registerPort(v.id, forward ? 'left' : 'right', e, (u.y + u.height / 2) + e.pairSlot * 0.01);
    }

    const edgePortY = new Map();
    for (const [nodeId, faces] of sidePorts) {
      const node = nodeMap.get(nodeId);
      const center = node.y + node.height / 2;
      for (const list of [faces.left, faces.right]) {
        if (!list.length) continue;
        if (list.length === 1) {
          const { edge } = list[0];
          edgePortY.set(`${edge.id}\0${edge.source === nodeId ? 'src' : 'tgt'}`, center);
          continue;
        }
        list.sort((a, b) => a.sortKey - b.sortKey || cmpStr(a.edge.id, b.edge.id));
        const usable = Math.min(node.height * 0.64, (list.length - 1) * 20);
        const startY = center - usable / 2;
        const stepY = usable / (list.length - 1);
        list.forEach((item, idx) => {
          const slot = item.edge.source === nodeId ? 'src' : 'tgt';
          edgePortY.set(`${item.edge.id}\0${slot}`, Math.round((startY + idx * stepY) * 2) / 2);
        });
      }
    }

    const routed = new Map();

    // Direct & straight-long edges with monotonic same-slope 45° diagonal nesting
    const directGeom = [...directEdges, ...straightLongEdges].map(e => {
      const u = nodeMap.get(e.source);
      const v = nodeMap.get(e.target);
      const forward = v.col > u.col;
      const x1 = forward ? u.x + u.width : u.x;
      const x2 = forward ? v.x : v.x + v.width;
      let y1 = edgePortY.get(`${e.id}\0src`) ?? (u.y + u.height / 2);
      let y2 = edgePortY.get(`${e.id}\0tgt`) ?? (v.y + v.height / 2);

      if (u.row === v.row && e.pairSlot === 0 && Math.abs(y1 - y2) <= 14) {
        const avgY = Math.round(((y1 + y2) / 2) * 2) / 2;
        y1 = clamp(avgY, u.y + 10, u.y + u.height - 10);
        y2 = clamp(avgY, v.y + 10, v.y + v.height - 10);
      }
      if (e.pairSlot !== 0 && u.row === v.row) {
        const minH = Math.min(u.height, v.height);
        const maxSlot = Math.max(0.5, (e.pairGroup ? (e.pairGroup.length - 1) / 2 : 0.5));
        const effOffset = Math.min(opts.parallelRailOffset, Math.max(6, (minH - 18) / (2 * maxSlot)));
        const off = e.pairSlot * effOffset;
        const base = (u.y + u.height / 2 + v.y + v.height / 2) / 2;
        y1 = clamp(base + off, u.y + 8, u.y + u.height - 8);
        y2 = clamp(base + off, v.y + 8, v.y + v.height - 8);
      }

      const yL = forward ? y1 : y2;
      const yR = forward ? y2 : y1;
      const minCol = Math.min(u.col, v.col);
      return { e, u, v, x1, y1, x2, y2, yL, yR, gapKey: minCol };
    });

    const gapSlopeBuckets = new Map();
    for (const item of directGeom) {
      if (Math.abs(item.yR - item.yL) < 0.5) continue;
      const key = `${item.gapKey}:${item.yR > item.yL ? 'down' : 'up'}`;
      if (!gapSlopeBuckets.has(key)) gapSlopeBuckets.set(key, []);
      gapSlopeBuckets.get(key).push(item);
    }

    const slackMap = new Map();
    for (const [key, list] of gapSlopeBuckets) {
      const isDown = key.endsWith(':down');
      list.sort((a, b) => ((a.yL + a.yR) - (b.yL + b.yR)) || (a.yL - b.yL) || cmpStr(a.e.id, b.e.id));
      const m = list.length;
      list.forEach((item, idx) => {
        if (m === 1) slackMap.set(item.e.id, 0.5);
        else {
          const t = idx / (m - 1);
          slackMap.set(item.e.id, isDown ? (0.82 - t * 0.64) : (0.18 + t * 0.64));
        }
      });
    }

    for (const item of directGeom) {
      const { e, u, v, x1, y1, x2, y2, gapKey } = item;
      const gLo = colRight[gapKey];
      const gHi = gapKey + 1 < colLeft.length ? colLeft[gapKey + 1] : Math.max(x1, x2);
      const pts = buildOctilinearBetweenCols(x1, y1, x2, y2, slackMap.get(e.id) ?? 0.5, gLo, gHi);
      routed.set(e.id, { points: pts, routeType: u.row === v.row ? 'straight' : 'octilinear-direct' });
    }

    // Same-column vertical edges (check empty intermediate rows and clamp gutter jogs)
    const colJogTrack = new Map();
    for (const e of sameColEdges) {
      const u = nodeMap.get(e.source);
      const v = nodeMap.get(e.target);
      const down = v.row > u.row;
      const clearVert = Math.abs(v.row - u.row) === 1 || isColSpanClear(u.col, u.row, v.row);

      if (clearVert) {
        const minW = Math.min(u.width, v.width);
        const maxSlot = Math.max(0.5, (e.pairGroup ? (e.pairGroup.length - 1) / 2 : 0.5));
        const effOff = Math.min(opts.parallelRailOffset, Math.max(6, (minW - 18) / (2 * maxSlot)));
        const baseCx = (u.x + u.width / 2 + v.x + v.width / 2) / 2;
        const cx = clamp(
          baseCx + e.pairSlot * effOff,
          Math.max(u.x, v.x) + 10,
          Math.min(u.x + u.width, v.x + v.width) - 10
        );
        const y1 = down ? u.y + u.height : u.y;
        const y2 = down ? v.y : v.y + v.height;
        routed.set(e.id, {
          points: cleanPoints([{ x: cx, y: y1 }, { x: cx, y: y2 }]),
          routeType: 'vertical-direct',
        });
      } else {
        const x1 = u.x + u.width, y1 = u.y + u.height / 2;
        const x2 = v.x + v.width, y2 = v.y + v.height / 2;
        const idx = colJogTrack.get(u.col) || 0;
        colJogTrack.set(u.col, idx + 1);
        const nextColLeft = u.col + 1 < colLeft.length ? colLeft[u.col + 1] : colRight[u.col] + 80;
        const availGutter = Math.max(20, nextColLeft - colRight[u.col]);
        const jogX = Math.min(nextColLeft - 10, colRight[u.col] + 24 + idx * 18);
        const ch = Math.max(4, Math.min(16, (availGutter - 16) / 2, Math.abs(y2 - y1) / 2));
        const sy = y2 > y1 ? 1 : -1;
        routed.set(e.id, {
          points: cleanPoints([
            { x: x1, y: y1 },
            { x: jogX - ch, y: y1 },
            { x: jogX, y: y1 + sy * ch },
            { x: jogX, y: y2 - sy * ch },
            { x: jogX - ch, y: y2 },
            { x: x2, y: y2 },
          ]),
          routeType: 'vertical-gutter',
        });
      }
    }

    // Self-loops: separate multiple loops concentrically and respect rowGap clearance
    const selfLoopCount = new Map();
    for (const e of selfLoops) {
      const u = nodeMap.get(e.source);
      const idx = selfLoopCount.get(u.id) || 0;
      selfLoopCount.set(u.id, idx + 1);
      const maxTopRise = Math.max(14, (opts.rowGap - 14) * 0.72);
      const rise = Math.min(maxTopRise, 22 + idx * 14);
      const outSpan = 22 + idx * 14;
      const ch = Math.min(8, rise * 0.35, outSpan * 0.35);
      const xStart = u.x + u.width;
      const yStart = clamp(u.y + u.height * (0.3 + idx * 0.14), u.y + 10, u.y + u.height - 10);
      const xEnd = clamp(u.x + u.width * (0.68 - idx * 0.14), u.x + 16, u.x + u.width - 14);
      const yEnd = u.y;
      const outX = xStart + outSpan;
      const topY = u.y - rise;
      routed.set(e.id, {
        points: cleanPoints([
          { x: xStart, y: yStart },
          { x: outX - ch, y: yStart },
          { x: outX, y: yStart - ch },
          { x: outX, y: topY + ch },
          { x: outX - ch, y: topY },
          { x: xEnd + ch, y: topY },
          { x: xEnd, y: topY + ch },
          { x: xEnd, y: yEnd },
        ]),
        routeType: 'self-loop',
      });
    }

    // Step 6c: Express Highway Corridors with symmetric endpoint ramp helper,
    // per-face port spreading, gutter-clamped side exits, and incremental highway crossing tracking.
    const numBands = numRows + 1;
    const bandAssignments = Array.from({ length: numBands }, () => []);
    const bandBaseY = [rowTop[0] - opts.corridorMargin - 16];
    for (let r = 1; r < numRows; r++) bandBaseY.push(snap((rowBottom[r - 1] + rowTop[r]) / 2, 2));
    bandBaseY.push(rowBottom[numRows - 1] + opts.corridorMargin + 16);

    // Symmetric endpoint ramp builder: connects box `node` to horizontal track `yTrack`.
    // Returns points ordered from `node` -> `yTrack`, plus `trackX` where it joins `yTrack`.
    function buildHighwayEndpointRamp(node, otherNode, dirIntoTrack, yTrack, bandIdx, facePortFrac, maxRampReach) {
      const goingUp = yTrack < node.y;
      const goingDown = yTrack > node.y + node.height;
      const canFace = (goingUp || goingDown) &&
        ((bandIdx === 0 && isVerticalFaceClear(node, yTrack)) ||
         (bandIdx === numRows && isVerticalFaceClear(node, yTrack)) ||
         (bandIdx === node.row && goingUp) ||
         (bandIdx === node.row + 1 && goingDown));

      if (canFace) {
        const px = node.x + node.width * facePortFrac;
        const py = goingUp ? node.y : node.y + node.height;
        const dy = Math.abs(yTrack - py);
        const rampEndX = px + dirIntoTrack * dy;
        const directClear = dy <= maxRampReach && !nodes.some(other =>
          other.id !== node.id && other.id !== otherNode.id &&
          segIntersectsRect({ x: px, y: py }, { x: rampEndX, y: yTrack }, other, 6)
        );
        if (directClear) {
          return { pts: [{ x: px, y: py }, { x: rampEndX, y: yTrack }], trackX: rampEndX };
        }
        const ch = Math.max(6, Math.min(28, dy * 0.55, maxRampReach * 0.5));
        const signY = goingUp ? -1 : 1;
        const tx = px + dirIntoTrack * ch;
        return {
          pts: [{ x: px, y: py }, { x: px, y: yTrack - signY * ch }, { x: tx, y: yTrack }],
          trackX: tx,
        };
      }

      // Anchor side exit inside the box-free column gutter so narrow nodes clear wider siblings
      const sideRight = dirIntoTrack > 0;
      const sx = sideRight ? node.x + node.width : node.x;
      const centerY = node.y + node.height / 2;
      const sy = clamp(centerY + (yTrack < centerY ? -14 : 14), node.y + 12, node.y + node.height - 12);
      const gutterIdx = sideRight ? node.col : node.col - 1;
      const gLo = colRight[gutterIdx];
      const gHi = colLeft[gutterIdx + 1];
      const gStart = sideRight ? gLo : gHi;
      const gMid = (gLo + gHi) / 2;
      const gHalf = Math.abs(gMid - gStart);
      const dy = Math.abs(yTrack - sy);
      const signY = yTrack > sy ? 1 : -1;

      // Keep diagonal/vertical bends strictly inside [gLo + 8, gHi - 8]
      if (dy <= gHalf * 1.4 && dy <= 76 && dy <= maxRampReach) {
        const stub = Math.max(10, Math.min(24, gHalf - dy * 0.35));
        const xBend = gStart + dirIntoTrack * stub;
        const tx = xBend + dirIntoTrack * dy;
        return { pts: [{ x: sx, y: sy }, { x: xBend, y: sy }, { x: tx, y: yTrack }], trackX: tx };
      }

      const ch = Math.max(6, Math.min(24, Math.max(6, gHalf - 10) * 0.45, dy / 2));
      const xVert = clamp(gStart + dirIntoTrack * Math.min(gHalf, ch + 18), gLo + ch + 8, gHi - ch - 8);
      const tx = xVert + dirIntoTrack * ch;
      return {
        pts: [
          { x: sx, y: sy },
          { x: xVert - dirIntoTrack * ch, y: sy },
          { x: xVert, y: sy + signY * ch },
          { x: xVert, y: yTrack - signY * ch },
          { x: tx, y: yTrack },
        ],
        trackX: tx,
      };
    }

    function buildHighwayPath(e, yTrack, bandIdx, srcFaceFrac, tgtFaceFrac) {
      const u = nodeMap.get(e.source);
      const v = nodeMap.get(e.target);
      const forward = v.col > u.col;
      const dirX = forward ? 1 : -1;
      const spanPx = Math.abs((v.x + v.width / 2) - (u.x + u.width / 2));
      // Scale-aware horizontal reach limit prevents horizontal backtracking across column scales
      const maxReach = Math.max(40, Math.min(185, spanPx * 0.36));

      const sFrac = srcFaceFrac !== undefined ? srcFaceFrac : (forward ? 0.62 : 0.38);
      const tFrac = tgtFaceFrac !== undefined ? tgtFaceFrac : (forward ? 0.38 : 0.62);

      const srcRamp = buildHighwayEndpointRamp(u, v, dirX, yTrack, bandIdx, sFrac, maxReach);
      const tgtRamp = buildHighwayEndpointRamp(v, u, -dirX, yTrack, bandIdx, tFrac, maxReach);

      // Guard against horizontal backtracking on very tight span-2 graphs
      const backtracked = forward ? srcRamp.trackX > tgtRamp.trackX : srcRamp.trackX < tgtRamp.trackX;
      if (backtracked) {
        const tightReach = Math.max(12, spanPx * 0.16);
        const s2 = buildHighwayEndpointRamp(u, v, dirX, yTrack, bandIdx, sFrac, tightReach);
        const t2 = buildHighwayEndpointRamp(v, u, -dirX, yTrack, bandIdx, tFrac, tightReach);
        return {
          points: cleanPoints([...s2.pts, ...t2.pts.slice().reverse()]),
          xMin: Math.min(s2.trackX, t2.trackX),
          xMax: Math.max(s2.trackX, t2.trackX),
        };
      }

      return {
        points: cleanPoints([...srcRamp.pts, ...tgtRamp.pts.slice().reverse()]),
        xMin: Math.min(srcRamp.trackX, tgtRamp.trackX),
        xMax: Math.max(srcRamp.trackX, tgtRamp.trackX),
      };
    }

    highwayEdges.sort((a, b) => {
      const spanA = Math.abs(nodeMap.get(a.target).col - nodeMap.get(a.source).col);
      const spanB = Math.abs(nodeMap.get(b.target).col - nodeMap.get(b.source).col);
      return (spanB - spanA) || cmpStr(a.id, b.id);
    });

    const existingPaths = [...routed.values()].map(r => r.points);

    for (const e of highwayEdges) {
      const u = nodeMap.get(e.source);
      const v = nodeMap.get(e.target);
      const avgRow = (u.row + v.row) / 2;

      let bestBand = 0;
      let bestCost = Infinity;
      let bestPreview = null;

      for (let b = 0; b < numBands; b++) {
        let prefPenalty = 0;
        if (opts.useSemantics) {
          if (e.corridor === 'top' && b !== 0) prefPenalty += 5000;
          if (e.corridor === 'bottom' && b !== numBands - 1) prefPenalty += 5000;
          if (e.corridor === 'inner' && (b === 0 || b === numBands - 1)) prefPenalty += 1200;
          if (e.kind === 'error' && e.corridor === 'auto') {
            if (b === numBands - 1) prefPenalty -= 240;
            else if (b === 0) prefPenalty += 180;
          }
          if (e.kind === 'bypass' && e.corridor === 'auto') {
            if (b === 0 && avgRow <= (numRows - 1) / 2) prefPenalty -= 180;
            else if (b === numBands - 1 && avgRow > (numRows - 1) / 2) prefPenalty -= 180;
          }
        }

        const candidate = buildHighwayPath(e, bandBaseY[b], b);
        let crossings = 0;
        for (const p of existingPaths) crossings += countPathCrossings(candidate.points, p);

        let boxHits = 0;
        for (let i = 0; i < candidate.points.length - 1; i++) {
          for (const n of nodes) {
            if (n.id === u.id || n.id === v.id) continue;
            if (segIntersectsRect(candidate.points[i], candidate.points[i + 1], n, 3)) boxHits++;
          }
        }

        let len = 0;
        for (let i = 0; i < candidate.points.length - 1; i++) {
          len += Math.hypot(
            candidate.points[i + 1].x - candidate.points[i].x,
            candidate.points[i + 1].y - candidate.points[i].y
          );
        }

        const loadPenalty = bandAssignments[b].length * (b === 0 || b === numBands - 1 ? 25 : 95);
        const cost = boxHits * 20000 + crossings * 420 + len * 0.25 + loadPenalty + prefPenalty;
        if (cost < bestCost - EPS) {
          bestCost = cost;
          bestBand = b;
          bestPreview = candidate;
        }
      }

      bandAssignments[bestBand].push({ edge: e, xMin: bestPreview.xMin, xMax: bestPreview.xMax });
      // Update existingPaths immediately so subsequent highways account for crossings with earlier ones
      existingPaths.push(bestPreview.points);
    }

    // Spread multiple highway top/bottom ports sharing the same node face in nested-arch order:
    // Left-going edges on left half (innermost leftmost, outermost toward center);
    // Right-going edges on right half (outermost toward center, innermost rightmost).
    const facePortBuckets = new Map();
    for (let b = 0; b < numBands; b++) {
      for (const item of bandAssignments[b]) {
        const e = item.edge;
        const u = nodeMap.get(e.source);
        const v = nodeMap.get(e.target);
        const yB = bandBaseY[b];
        const uFace = yB < u.y ? 'top' : yB > u.y + u.height ? 'bottom' : null;
        const vFace = yB < v.y ? 'top' : yB > v.y + v.height ? 'bottom' : null;
        if (uFace) {
          const k = `${u.id}\0${uFace}`;
          if (!facePortBuckets.has(k)) facePortBuckets.set(k, []);
          facePortBuckets.get(k).push({ edge: e, role: 'src', selfX: u.x + u.width / 2, targetX: v.x + v.width / 2 });
        }
        if (vFace) {
          const k = `${v.id}\0${vFace}`;
          if (!facePortBuckets.has(k)) facePortBuckets.set(k, []);
          facePortBuckets.get(k).push({ edge: e, role: 'tgt', selfX: v.x + v.width / 2, targetX: u.x + u.width / 2 });
        }
      }
    }
    const facePortFracMap = new Map();
    for (const list of facePortBuckets.values()) {
      if (list.length <= 1) continue;
      list.sort((a, b) => {
        const sideA = a.targetX < a.selfX ? 0 : 1;
        const sideB = b.targetX < b.selfX ? 0 : 1;
        if (sideA !== sideB) return sideA - sideB;
        // Within each side, descending targetX orders ports for non-crossing nested arches
        return (b.targetX - a.targetX) || cmpStr(a.edge.id, b.edge.id);
      });
      list.forEach((entry, idx) => {
        const frac = 0.24 + (idx / (list.length - 1)) * 0.52;
        facePortFracMap.set(`${entry.edge.id}\0${entry.role}`, frac);
      });
    }

    // Nested-Arch Left-Edge Track Packing within each highway band
    for (let b = 0; b < numBands; b++) {
      const items = bandAssignments[b];
      if (!items.length) continue;
      items.sort((a, bItem) =>
        ((a.xMax - a.xMin) - (bItem.xMax - bItem.xMin)) ||
        (a.xMin - bItem.xMin) ||
        cmpStr(a.edge.id, bItem.edge.id)
      );

      const tracks = [];
      const assignedTrack = [];
      for (const item of items) {
        let t = -1;
        for (let k = 0; k < tracks.length; k++) {
          if (!tracks[k].some(iv => !(item.xMax + 24 <= iv[0] || iv[1] + 24 <= item.xMin))) {
            t = k;
            break;
          }
        }
        if (t === -1) { t = tracks.length; tracks.push([[item.xMin, item.xMax]]); }
        else tracks[t].push([item.xMin, item.xMax]);
        assignedTrack.push({ item, track: t });
      }

      const numTracks = tracks.length;
      for (const { item, track } of assignedTrack) {
        let yTrack;
        if (b === 0) yTrack = bandBaseY[0] - track * opts.corridorSpacing;
        else if (b === numBands - 1) yTrack = bandBaseY[b] + track * opts.corridorSpacing;
        else {
          const availGap = rowTop[b] - rowBottom[b - 1];
          const spacing = Math.min(opts.corridorSpacing, (availGap - 20) / Math.max(1, numTracks));
          yTrack = bandBaseY[b] + (track - (numTracks - 1) / 2) * spacing;
        }
        yTrack = Math.round(yTrack * 2) / 2;

        const e = item.edge;
        const finalRoute = buildHighwayPath(
          e,
          yTrack,
          b,
          facePortFracMap.get(`${e.id}\0src`),
          facePortFracMap.get(`${e.id}\0tgt`)
        );
        routed.set(e.id, {
          points: finalRoute.points,
          routeType: b === 0 ? 'highway-top' : b === numBands - 1 ? 'highway-bottom' : 'highway-inner',
        });
      }
    }

    return routed;
  }

  // ---------------------------------------------------------------------------
  // Phase 7: MRV Edge Label Placement (with AABB prefilter & branch-and-bound)
  // ---------------------------------------------------------------------------

  function placeLabels(graph, routed, opts) {
    const { nodes, edges } = graph;
    const isTB = opts.direction === 'TB';

    // Precompute per-edge segments and edge AABBs for fast collision filtering
    const edgeSegs = new Map();
    const edgeAabb = new Map();
    for (const e of edges) {
      const r = routed.get(e.id);
      if (!r) continue;
      const segs = [];
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (let i = 0; i < r.points.length - 1; i++) {
        const p1 = r.points[i], p2 = r.points[i + 1];
        const dx = p2.x - p1.x, dy = p2.y - p1.y;
        const len = Math.hypot(dx, dy);
        segs.push({
          p1, p2, dx, dy, len,
          isHorizontal: Math.abs(dy) < 0.5,
          isVertical: Math.abs(dx) < 0.5,
          isDiagonal: Math.abs(Math.abs(dx) - Math.abs(dy)) < 1.0 && len > 1,
        });
        minX = Math.min(minX, p1.x, p2.x);
        minY = Math.min(minY, p1.y, p2.y);
        maxX = Math.max(maxX, p1.x, p2.x);
        maxY = Math.max(maxY, p1.y, p2.y);
      }
      edgeSegs.set(e.id, segs);
      edgeAabb.set(e.id, { x: minX, y: minY, width: maxX - minX, height: maxY - minY });
    }

    // MRV ordering: shortest total path length first
    const labeledEdges = edges
      .filter(e => e.text && e.labelSize.width > 0 && routed.has(e.id))
      .map(e => ({
        edge: e,
        totalLen: (edgeSegs.get(e.id) || []).reduce((s, seg) => s + seg.len, 0),
      }))
      .sort((a, b) => (a.totalLen - b.totalLen) || cmpStr(a.edge.id, b.edge.id));

    const placedLabels = [];
    const labelPos = new Map();
    const ts = [0.5, 0.4, 0.6, 0.3, 0.7, 0.22, 0.78, 0.15, 0.85];

    for (const { edge } of labeledEdges) {
      const segs = edgeSegs.get(edge.id) || [];
      if (!segs.length) continue;
      const lw = edge.labelSize.width;
      const lh = edge.labelSize.height;

      // Ensure short edges (<16px) never silently lose their label
      const eligibleSegs = segs.filter(s => s.len >= 16);
      const useSegs = eligibleSegs.length
        ? eligibleSegs
        : [segs.reduce((a, b) => (b.len > a.len ? b : a), segs[0])];

      let best = null;
      let bestPenalty = Infinity;

      for (const seg of useSegs) {
        const offsets = seg.isHorizontal
          ? [[0, 0], [0, -16], [0, 16], [0, -32], [0, 32], [0, -56], [0, 56]]
          : seg.isVertical
            ? [[0, 0], [Math.round(lw * 0.32), 0], [-Math.round(lw * 0.32), 0], [Math.round(lw * 0.56), 0], [-Math.round(lw * 0.56), 0]]
            : [[0, 0], [0, -16], [0, 16], [20, -14], [-20, 14]];

        // Precompute segment suitability base penalty once per segment
        let segBase = 0;
        if (seg.isHorizontal) {
          if (seg.len >= lw + 12) segBase = -180;
          else if (seg.len >= lw * 0.65) segBase = -60;
          else segBase = 80;
        } else if (seg.isVertical) {
          if (isTB) {
            if (seg.len >= lh + 26) segBase = -150;
            else if (seg.len >= lh + 10) segBase = -50;
            else segBase = 70;
          } else {
            segBase = 90;
          }
        } else if (seg.isDiagonal) {
          segBase = seg.len < 55 ? 135 : 25;
        } else {
          segBase = 90;
        }

        const attachLimit = seg.isVertical ? lw * 0.45 : 18;

        for (const t of ts) {
          const cx = seg.p1.x + seg.dx * t;
          const cy = seg.p1.y + seg.dy * t;
          const tPen = Math.abs(t - 0.5) * 70;

          for (const [ox, oy] of offsets) {
            const perpDist = seg.isHorizontal ? Math.abs(oy) : seg.isVertical ? Math.abs(ox) : Math.hypot(ox, oy);
            let penalty = segBase + tPen + perpDist * 3.5 + (perpDist > attachLimit ? 6000 : 0);
            if (penalty >= bestPenalty) continue;

            const rect = { x: cx + ox - lw / 2, y: cy + oy - lh / 2, width: lw, height: lh };

            for (const n of nodes) {
              if (rectsOverlap(rect, n, 6)) {
                penalty += 20000;
                if (penalty >= bestPenalty) break;
              }
            }
            if (penalty >= bestPenalty) continue;

            for (const pl of placedLabels) {
              if (rectsOverlap(rect, pl, 5)) {
                penalty += 14000;
                if (penalty >= bestPenalty) break;
              }
            }
            if (penalty >= bestPenalty) continue;

            for (const other of edges) {
              if (other.id === edge.id) continue;
              const aabb = edgeAabb.get(other.id);
              if (!aabb || !rectsOverlap(rect, aabb, 2)) continue;
              const oSegs = edgeSegs.get(other.id);
              for (const os of oSegs) {
                if (segIntersectsRect(os.p1, os.p2, rect, 2)) {
                  penalty += 450;
                  break;
                }
              }
              if (penalty >= bestPenalty) break;
            }

            if (penalty < bestPenalty) {
              bestPenalty = penalty;
              best = { cx: rect.x + lw / 2, cy: rect.y + lh / 2, rect };
            }
          }
        }
      }

      if (best) {
        placedLabels.push({ id: edge.id, ...best.rect });
        labelPos.set(edge.id, {
          x: Math.round(best.cx * 10) / 10,
          y: Math.round(best.cy * 10) / 10,
          width: lw,
          height: lh,
        });
      }
    }

    return labelPos;
  }

  // ---------------------------------------------------------------------------
  // Geometric Analyzer & Quality Metrics
  // ---------------------------------------------------------------------------

  function analyzeLayout(layoutResult) {
    const nodes = layoutResult.nodes || [];
    const edges = layoutResult.edges || [];

    let nodeOverlaps = 0;
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        if (rectsOverlap(nodes[i], nodes[j], 0)) nodeOverlaps++;
      }
    }

    let edgeCrossings = 0;
    for (let i = 0; i < edges.length; i++) {
      for (let j = i + 1; j < edges.length; j++) {
        edgeCrossings += countPathCrossings(edges[i].points || [], edges[j].points || []);
      }
    }

    let totalSegments = 0;
    let octilinearSegments = 0;
    let boxPiercings = 0;

    for (const e of edges) {
      const pts = e.points || [];
      for (let i = 0; i < pts.length - 1; i++) {
        const dx = Math.abs(pts[i + 1].x - pts[i].x);
        const dy = Math.abs(pts[i + 1].y - pts[i].y);
        if (Math.hypot(dx, dy) < 0.5) continue;
        totalSegments++;
        if (dy < 0.75 || dx < 0.75 || Math.abs(dx - dy) < 1.25) octilinearSegments++;

        for (const n of nodes) {
          if (n.id === e.source || n.id === e.target) continue;
          if (segIntersectsRect(pts[i], pts[i + 1], n, -1)) boxPiercings++;
        }
      }
    }

    const labelRects = edges
      .filter(e => e.labelPos && e.text)
      .map(e => ({
        x: e.labelPos.x - e.labelPos.width / 2,
        y: e.labelPos.y - e.labelPos.height / 2,
        width: e.labelPos.width,
        height: e.labelPos.height,
      }));

    let labelCollisions = 0;
    for (let i = 0; i < labelRects.length; i++) {
      for (let j = i + 1; j < labelRects.length; j++) {
        if (rectsOverlap(labelRects[i], labelRects[j], 0)) labelCollisions++;
      }
      for (const n of nodes) {
        if (rectsOverlap(labelRects[i], n, 0)) labelCollisions++;
      }
    }

    return {
      nodeCount: nodes.length,
      edgeCount: edges.length,
      nodeOverlaps,
      edgeCrossings,
      boxPiercings,
      labelCollisions,
      totalSegments,
      octilinearSegments,
      octilinearPct: totalSegments ? Math.round((octilinearSegments / totalSegments) * 100) : 100,
      bounds: computeBounds(nodes, edges),
    };
  }

  function buildRawLayout(input, userOpts) {
    const opts = Object.assign({}, DEFAULT_OPTIONS, userOpts || {});
    const nodes = [];
    const nodeMap = new Map();
    for (const raw of (input.nodes || [])) {
      const id = String(raw.id);
      if (nodeMap.has(id)) throw new Error(`PLA: Duplicate node id "${id}"`);
      const sz = estimateNodeSize(raw, opts);
      const pos = raw.beforePosition || { x: 0, y: 0 };
      const rawRole = raw.role ? String(raw.role) : 'process';
      const node = {
        id,
        text: resolveNodeText(raw),
        x: pos.x,
        y: pos.y,
        width: sz.width,
        height: sz.height,
        role: VALID_ROLES.has(rawRole) ? rawRole : 'process',
        group: raw.group || null,
      };
      nodes.push(node);
      nodeMap.set(id, node);
    }

    function rectBorderPoint(fromNode, toCenter) {
      const cx = fromNode.x + fromNode.width / 2;
      const cy = fromNode.y + fromNode.height / 2;
      const dx = toCenter.x - cx, dy = toCenter.y - cy;
      if (Math.hypot(dx, dy) < 1) return { x: cx, y: cy };
      const sx = Math.abs(dx) > EPS ? (fromNode.width / 2) / Math.abs(dx) : Infinity;
      const sy = Math.abs(dy) > EPS ? (fromNode.height / 2) / Math.abs(dy) : Infinity;
      const t = Math.min(sx, sy);
      return { x: cx + dx * t, y: cy + dy * t };
    }

    const rawEdges = input.edges || [];
    const edgeIds = resolveEdgeIds(rawEdges);
    const edges = [];
    for (let idx = 0; idx < rawEdges.length; idx++) {
      const raw = rawEdges[idx];
      const u = nodeMap.get(String(raw.source));
      const v = nodeMap.get(String(raw.target));
      if (!u || !v) continue;
      const text = resolveEdgeText(raw);
      const ls = measureLabel(raw, text, opts);
      const p1 = rectBorderPoint(u, { x: v.x + v.width / 2, y: v.y + v.height / 2 });
      const p2 = rectBorderPoint(v, { x: u.x + u.width / 2, y: u.y + u.height / 2 });
      const rawKind = raw.kind ? String(raw.kind) : 'primary';
      edges.push({
        id: edgeIds[idx],
        source: u.id,
        target: v.id,
        text,
        kind: VALID_KINDS.has(rawKind) ? rawKind : 'primary',
        points: [p1, p2],
        labelPos: text ? { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2, width: ls.width, height: ls.height } : null,
      });
    }

    const out = { nodes, edges };
    out.metrics = analyzeLayout(out);
    out.bounds = out.metrics.bounds;
    return out;
  }

  // ---------------------------------------------------------------------------
  // Main Entry Point: PLA.layout(input, options)
  // ---------------------------------------------------------------------------

  function layout(input, userOpts) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const opts = Object.assign({}, DEFAULT_OPTIONS, userOpts || {});
    const isTB = String(opts.direction || 'LR').toUpperCase() === 'TB';
    opts.direction = isTB ? 'TB' : 'LR';

    const graph = normalizeGraph(input, opts);
    if (!graph.nodes.length) {
      return {
        nodes: [],
        edges: [],
        direction: opts.direction,
        bounds: { x: 0, y: 0, width: 0, height: 0 },
        metrics: analyzeLayout({ nodes: [], edges: [] }),
        hash: '00000000',
        elapsedMs: 0,
      };
    }

    const workOpts = isTB
      ? Object.assign({}, opts, {
          minColGap: userOpts && userOpts.minColGap !== undefined ? userOpts.minColGap : TB_DEFAULTS.minColGap,
          maxColGap: userOpts && userOpts.maxColGap !== undefined ? userOpts.maxColGap : TB_DEFAULTS.maxColGap,
          rowGap: userOpts && userOpts.rowGap !== undefined ? userOpts.rowGap : TB_DEFAULTS.rowGap,
          corridorSpacing: userOpts && userOpts.corridorSpacing !== undefined ? userOpts.corridorSpacing : TB_DEFAULTS.corridorSpacing,
          corridorMargin: userOpts && userOpts.corridorMargin !== undefined ? userOpts.corridorMargin : TB_DEFAULTS.corridorMargin,
          parallelRailOffset: userOpts && userOpts.parallelRailOffset !== undefined ? userOpts.parallelRailOffset : TB_DEFAULTS.parallelRailOffset,
          nodeWidth: opts.nodeHeight,
          nodeHeight: opts.nodeWidth,
        })
      : opts;

    if (isTB) {
      for (const n of graph.nodes) {
        const tmp = n.width;
        n.width = n.height;
        n.height = tmp;
      }
    }

    const { columns, numCols } = assignColumns(graph, workOpts);
    const { orderedColumns } = orderRows(graph, columns, workOpts);
    const vGeom = assignVerticalCoordinates(graph, orderedColumns, workOpts);
    const hGeom = assignHorizontalCoordinates(graph, orderedColumns, workOpts);
    const geom = Object.assign({}, vGeom, hGeom, { numCols });
    const routed = routeEdges(graph, orderedColumns, geom, workOpts);

    if (isTB) {
      for (const n of graph.nodes) {
        const tx = n.y, ty = n.x;
        const tw = n.height, th = n.width;
        n.x = tx;
        n.y = ty;
        n.width = tw;
        n.height = th;
      }
      for (const r of routed.values()) {
        r.points = r.points.map(p => ({ x: p.y, y: p.x }));
        if (r.routeType === 'highway-top') r.routeType = 'highway-left';
        else if (r.routeType === 'highway-bottom') r.routeType = 'highway-right';
      }
    }

    const labelPos = placeLabels(graph, routed, opts);

    const rawNodes = graph.nodes.map(n => ({
      id: n.id,
      text: n.text,
      x: n.x,
      y: n.y,
      width: n.width,
      height: n.height,
      col: isTB ? n.row : n.col,
      row: isTB ? n.col : n.row,
      rank: n.col,
      lane: n.row,
      role: n.role,
      group: n.group,
      priority: n.priority,
      lanePreference: n.lanePreference,
    }));

    const rawEdges = graph.edges.map(e => {
      const r = routed.get(e.id) || { points: [], routeType: 'none' };
      return {
        id: e.id,
        source: e.source,
        target: e.target,
        text: e.text,
        kind: e.kind,
        weight: e.weight,
        isBackEdge: e.isBackEdge,
        routeType: r.routeType,
        points: r.points,
        labelPos: labelPos.get(e.id) || null,
      };
    });

    // Shift coordinates to a positive (40, 40) origin
    const preBounds = computeBounds(rawNodes, rawEdges);
    const shiftX = Math.round(40 - (preBounds.x + BOUNDS_PAD));
    const shiftY = Math.round(40 - (preBounds.y + BOUNDS_PAD));

    for (const n of rawNodes) {
      n.x += shiftX;
      n.y += shiftY;
    }
    for (const e of rawEdges) {
      e.points = e.points.map(p => ({ x: p.x + shiftX, y: p.y + shiftY }));
      if (e.labelPos) {
        e.labelPos = Object.assign({}, e.labelPos, {
          x: e.labelPos.x + shiftX,
          y: e.labelPos.y + shiftY,
        });
      }
    }

    const colGuides = isTB
      ? vGeom.rowCenter.map((cx, i) => ({
          col: i,
          label: `L${i}`,
          left: vGeom.rowTop[i] + shiftX,
          right: vGeom.rowBottom[i] + shiftX,
          center: cx + shiftX,
        }))
      : hGeom.colCenter.map((cx, i) => ({
          col: i,
          label: `COL ${i}`,
          left: hGeom.colLeft[i] + shiftX,
          right: hGeom.colRight[i] + shiftX,
          center: cx + shiftX,
        }));

    const rowGuides = isTB
      ? hGeom.colCenter.map((cy, i) => ({
          row: i,
          label: `RANK ${i}`,
          top: hGeom.colLeft[i] + shiftY,
          bottom: hGeom.colRight[i] + shiftY,
          center: cy + shiftY,
        }))
      : vGeom.rowCenter.map((cy, i) => ({
          row: i,
          label: `R${i}`,
          top: vGeom.rowTop[i] + shiftY,
          bottom: vGeom.rowBottom[i] + shiftY,
          center: cy + shiftY,
        }));

    const result = {
      direction: opts.direction,
      nodes: rawNodes,
      edges: rawEdges,
      guides: { direction: opts.direction, columns: colGuides, rows: rowGuides },
    };

    const metrics = analyzeLayout(result);
    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    result.metrics = metrics;
    result.bounds = metrics.bounds;
    result.hash = hashLayout(result);
    result.elapsedMs = Math.round((t1 - t0) * 100) / 100;

    return result;
  }

  return {
    version: '0.1.0',
    DEFAULT_OPTIONS,
    layout,
    buildRawLayout,
    analyzeLayout,
  };
});
