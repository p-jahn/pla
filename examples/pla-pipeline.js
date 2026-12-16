/**
 * Example 4: PLA Describing Itself (Detailed Pipeline)
 * Internal Stages, Heuristics & Routing Specialists of PLA
 *
 * 18 nodes, 26 edges faithfully mirroring pla.js in strict causal order:
 * Phase 1a (Normalize) -> Phase 1b (Priority FAS) -> TB Pre-Swap -> Phase 2 (Kahn Layering) ->
 * Perimeter Classifier -> Phase 3a/3b (Group Perms & Col Sweeps) ->
 * Phase 4 (Row-Grid DP) -> Phase 5 (Flow-Axis Gaps) ->
 * Phase 6 (Highway Packer, Ports & 45° Nest, Steep Fallback) ->
 * Axis Transform (LR/TB) -> Phase 7 (MRV Labels) -> Final Layout & Audit.
 */
(function (root, factory) {
  const data = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = data;
  } else {
    root.PLA_EXAMPLES = root.PLA_EXAMPLES || [];
    root.PLA_EXAMPLES.push(data);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  return {
    id: 'pla-pipeline',
    domain: 'PLA Algorithm',
    title: 'PLA Internal Pipeline — Stages, Heuristics & Routers',
    description:
      'Code-accurate self-portrait of PLA: normalization and host size hooks, semantic-priority cycle breaking, TB pre-swap, forward layering, post-layering perimeter classification, bounded group permutation and column sweeps, primary-weighted row-grid DP, flow-axis gap sizing, octilinear routing specialists, LR/TB axis transposition, screen-space MRV labeling, and geometric auditing.',
    nodes: [
      {
        id: 'graph-input',
        text: '**Graph Input**\nNodes · Edges · Options',
        role: 'entry',
        group: 'prep',
        beforePosition: { x: 15, y: 290 },
      },
      {
        id: 'phase1-norm',
        text: '**Phase 1a: Normalize**\nHints · Text · Pairs',
        role: 'hub',
        group: 'prep',
        priority: 2,
        beforePosition: { x: 220, y: 270 },
      },
      {
        id: 'tb-preswap',
        text: '**TB Axis Pre-Swap**\nSwap W↔H · Run as LR',
        role: 'process',
        group: 'top-track',
        lanePreference: 'top',
        visual: { style: 'auxiliary', badge: 'PRE-STEP' },
        beforePosition: { x: 465, y: 495 },
      },
      {
        id: 'semantic-fas',
        text: '**Phase 1b: Priority FAS**\nBack-Tag Resp/FB · Cut',
        role: 'process',
        group: 'spine',
        priority: 1.8,
        beforePosition: { x: 465, y: 55 },
      },
      {
        id: 'size-hooks',
        text: '**Size & Text Resolver**\nHost Hooks or Char Est.',
        role: 'process',
        group: 'sizing',
        lanePreference: 'bottom',
        visual: { style: 'store', badge: 'HELPER' },
        beforePosition: { x: 465, y: 275 },
      },
      {
        id: 'phase2-kahn',
        text: '**Phase 2: Kahn Layering**\nLongest-Path · Entry/Sink',
        role: 'process',
        group: 'spine',
        priority: 1.8,
        beforePosition: { x: 740, y: 255 },
      },
      {
        id: 'perimeter-split',
        text: '**Perimeter Classifier**\nSplit Δrank ≥ 2 Bypass/Err',
        role: 'process',
        group: 'top-track',
        lanePreference: 'top',
        visual: { style: 'store', badge: 'HELPER' },
        beforePosition: { x: 740, y: 485 },
      },
      {
        id: 'group-permute',
        text: '**Phase 3a: Group Perms**\nMulti-Col Blocks (≤120)',
        role: 'process',
        group: 'top-track',
        lanePreference: 'top',
        beforePosition: { x: 1015, y: 460 },
      },
      {
        id: 'col-sweeps',
        text: '**Phase 3b: Col Sweeps**\nVirtuals · Exact ≤6 · Sift',
        role: 'process',
        group: 'spine',
        priority: 1.8,
        beforePosition: { x: 1015, y: 65 },
      },
      {
        id: 'phase4-dp',
        text: '**Phase 4: Row-Grid DP**\nPrimary-Weighted Spine',
        role: 'hub',
        group: 'spine',
        priority: 2,
        beforePosition: { x: 1295, y: 185 },
      },
      {
        id: 'gap-sizer',
        text: '**Phase 5: Flow-Axis Gaps**\nLabels · Pairs · 45° Elbows',
        role: 'hub',
        group: 'spine',
        priority: 2,
        beforePosition: { x: 1295, y: 425 },
      },
      {
        id: 'highway-pack',
        text: '**Phase 6a: Highway Packer**\nBand Cost · Nested Arches',
        role: 'process',
        group: 'top-track',
        lanePreference: 'top',
        beforePosition: { x: 1575, y: 445 },
      },
      {
        id: 'diag-nest',
        text: '**Phase 6b: Ports & 45° Nest**\nFace Sort · Rails · Slack',
        role: 'process',
        group: 'spine',
        priority: 1.8,
        beforePosition: { x: 1575, y: 55 },
      },
      {
        id: 'chamfer-jog',
        text: '**Phase 6c: Steep Fallback**\n45° Stub + Vert Gutter',
        role: 'auxiliary',
        group: 'sizing',
        visual: { badge: 'FALLBACK' },
        beforePosition: { x: 1575, y: 245 },
      },
      {
        id: 'axis-xform',
        text: '**TB Axis Un-Swap**\nFlip X↔Y · Upright for Labels',
        role: 'hub',
        group: 'spine',
        priority: 2,
        beforePosition: { x: 1850, y: 390 },
      },
      {
        id: 'phase7-mrv',
        text: '**Phase 7: MRV Labels**\nShortest First · Attach Cost',
        role: 'process',
        group: 'spine',
        priority: 1.8,
        beforePosition: { x: 1850, y: 135 },
      },
      {
        id: 'layout-output',
        text: '**Final Layout & Hash**\nShifted Coords · FNV-1a',
        role: 'sink',
        group: 'spine',
        priority: 1.8,
        beforePosition: { x: 2130, y: 155 },
      },
      {
        id: 'metrics-audit',
        text: '**Geometric Metrics Audit**\nCrossings · Piercings · 45°',
        role: 'sink',
        group: 'audit',
        lanePreference: 'bottom',
        beforePosition: { x: 2130, y: 385 },
      },
    ],
    edges: [
      // Entry -> Phase 1a Normalize
      { id: 'd-in-norm', source: 'graph-input', target: 'phase1-norm', text: 'Raw graph & opts', kind: 'primary' },

      // Phase 1a -> Phase 1b + bidirectional size resolver
      { id: 'd-norm-fas', source: 'phase1-norm', target: 'semantic-fas', text: 'Weighted graph & pairs', kind: 'primary' },
      { id: 'd-norm-size', source: 'phase1-norm', target: 'size-hooks', text: 'Query box & label extents', kind: 'secondary' },
      { id: 'd-size-norm-resp', source: 'size-hooks', target: 'phase1-norm', text: 'Measured W × H', kind: 'response' },

      // Phase 1b Priority FAS -> TB Pre-Swap & Phase 2 Layering
      { id: 'd-fas-tb', source: 'semantic-fas', target: 'tb-preswap', text: 'If direction = TB', kind: 'secondary' },
      { id: 'd-tb-xform', source: 'tb-preswap', target: 'axis-xform', text: 'If TB: flip back after routing', kind: 'bypass', corridor: 'top' },
      { id: 'd-fas-kahn', source: 'semantic-fas', target: 'phase2-kahn', text: 'Acyclic forward DAG', kind: 'primary' },

      // Phase 2 Layering -> Perimeter Classifier (Δrank >= 2) & Phase 3b
      { id: 'd-kahn-perim', source: 'phase2-kahn', target: 'perimeter-split', text: 'Assigned column ranks', kind: 'secondary' },
      { id: 'd-kahn-sweeps', source: 'phase2-kahn', target: 'col-sweeps', text: 'Initial column buckets', kind: 'primary' },

      // Perimeter Classifier -> Group Perms (ramp clearance bias inside Phase 3)
      { id: 'd-perim-group', source: 'perimeter-split', target: 'group-permute', text: 'Ramp clearance & groups', kind: 'secondary' },

      // Phase 3a <-> Phase 3b bounded permutation scoring, then final sweeps -> Phase 4
      { id: 'd-group-sweeps', source: 'group-permute', target: 'col-sweeps', text: 'Seed & best snapshot', kind: 'secondary' },
      { id: 'd-sweeps-group-resp', source: 'col-sweeps', target: 'group-permute', text: 'Crossing cost score', kind: 'response' },
      { id: 'd-sweeps-dp', source: 'col-sweeps', target: 'phase4-dp', text: 'Min-crossing column order', kind: 'primary' },

      // Phase 4 Row-Grid DP -> Phase 5 Flow-Axis Gaps & Phase 6a Highway row bands
      { id: 'd-dp-gaps', source: 'phase4-dp', target: 'gap-sizer', text: 'Row diffs & snapped Y', kind: 'primary' },
      { id: 'd-dp-highway', source: 'phase4-dp', target: 'highway-pack', text: 'Row corridor bands', kind: 'secondary' },

      // Size Resolver feeds Phase 5 (column gaps) and Phase 7 (label pill rects)
      { id: 'd-size-gaps', source: 'size-hooks', target: 'gap-sizer', text: 'Label width / height', kind: 'secondary' },
      { id: 'd-size-mrv', source: 'size-hooks', target: 'phase7-mrv', text: 'Label pill W × H', kind: 'secondary', corridor: 'bottom' },

      // Phase 5 Flow-Axis Gaps -> All three Phase 6 Routing Specialists
      { id: 'd-gaps-highway', source: 'gap-sizer', target: 'highway-pack', text: 'Column X bounds', kind: 'secondary' },
      { id: 'd-gaps-diag', source: 'gap-sizer', target: 'diag-nest', text: 'Column gutters & rects', kind: 'primary' },
      { id: 'd-gaps-chamfer', source: 'gap-sizer', target: 'chamfer-jog', text: 'dx < |dy| + 2·stub', kind: 'secondary' },

      // Phase 6 Specialists -> Axis Transform (LR/TB)
      { id: 'd-highway-xform', source: 'highway-pack', target: 'axis-xform', text: 'Nested highway paths', kind: 'secondary' },
      { id: 'd-diag-xform', source: 'diag-nest', target: 'axis-xform', text: '0° / 45° direct paths', kind: 'primary' },
      { id: 'd-chamfer-xform', source: 'chamfer-jog', target: 'axis-xform', text: '0° / 45° / 90° jogs', kind: 'secondary' },

      // Axis Transform -> Phase 7 MRV Labels -> Output & Metrics Audit
      { id: 'd-xform-mrv', source: 'axis-xform', target: 'phase7-mrv', text: 'Upright screen geometry', kind: 'primary' },
      { id: 'd-mrv-out', source: 'phase7-mrv', target: 'layout-output', text: 'Collision-free layout', kind: 'primary' },
      { id: 'd-mrv-audit', source: 'phase7-mrv', target: 'metrics-audit', text: 'Run geometric audit', kind: 'secondary' },
    ],
  };
});
