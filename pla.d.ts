export type PlaDirection = 'LR' | 'TB';

export type PlaNodeRole =
  | 'entry'
  | 'process'
  | 'hub'
  | 'auxiliary'
  | 'sink';

export type PlaLanePreference = 'top' | 'middle' | 'bottom' | 'auto';

export type PlaEdgeKind =
  | 'primary'
  | 'secondary'
  | 'response'
  | 'feedback'
  | 'error'
  | 'bypass';

export type PlaCorridorPreference = 'auto' | 'top' | 'bottom' | 'inner';

export type PlaRouteType =
  | 'straight'
  | 'octilinear-direct'
  | 'vertical-direct'
  | 'vertical-gutter'
  | 'self-loop'
  | 'highway-top'
  | 'highway-bottom'
  | 'highway-left'
  | 'highway-right'
  | 'highway-inner'
  | 'none';

export interface PlaPoint {
  x: number;
  y: number;
}

export interface PlaSize {
  width: number;
  height: number;
}

export interface PlaBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Edge label placement in screen coordinates (`x`, `y` are the label center). */
export interface PlaLabelPos {
  /** Center X coordinate of the label pill. */
  x: number;
  /** Center Y coordinate of the label pill. */
  y: number;
  width: number;
  height: number;
}

export interface PlaNodeInputBase {
  id: string;
  text?: string;
  width?: number;
  height?: number;
  group?: string | null;
  priority?: number;
}

/**
 * Node input with mutually exclusive role/placement constraints:
 * - `'entry'` and `'sink'` anchor to start/end boundaries and cannot set `tier`.
 * - `'hub'` pulls toward the vertical center and cannot set `lanePreference: 'top' | 'bottom'`.
 * - `'auxiliary'` applies a default outer-lane bias and cannot set an explicit `lanePreference`.
 */
export type PlaNodeInput =
  | (PlaNodeInputBase & {
      role?: 'process';
      tier?: number | null;
      lanePreference?: PlaLanePreference;
    })
  | (PlaNodeInputBase & {
      role: 'entry' | 'sink';
      tier?: never;
      lanePreference?: PlaLanePreference;
    })
  | (PlaNodeInputBase & {
      role: 'hub';
      tier?: number | null;
      lanePreference?: 'middle' | 'auto';
    })
  | (PlaNodeInputBase & {
      role: 'auxiliary';
      tier?: number | null;
      lanePreference?: 'auto';
    });

/** Extended node input accepted by `buildRawLayout()` for pre-layout baseline rendering. */
export type PlaRawNodeInput = PlaNodeInput & {
  beforePosition?: PlaPoint;
};

export interface PlaEdgeInput {
  id?: string;
  source: string;
  target: string;
  text?: string;
  labelWidth?: number;
  labelHeight?: number;
  kind?: PlaEdgeKind;
  weight?: number;
  corridor?: PlaCorridorPreference;
}

export interface PlaGraphInput {
  nodes: PlaNodeInput[];
  edges: PlaEdgeInput[];
}

export interface PlaRawGraphInput {
  nodes: PlaRawNodeInput[];
  edges: PlaEdgeInput[];
}

export interface PlaOptions {
  direction?: PlaDirection;
  nodeWidth?: number;
  nodeHeight?: number;
  entryWidth?: number;
  entryHeight?: number;
  minColGap?: number;
  maxColGap?: number;
  rowGap?: number;
  corridorSpacing?: number;
  corridorMargin?: number;
  parallelRailOffset?: number;
  labelPaddingX?: number;
  labelHeight?: number;
  charWidth?: number;
  minStub?: number;
  maxChamfer?: number;
  gridSnap?: number;
  useSemantics?: boolean;
  measureNode?: ((node: PlaNodeInput) => PlaSize | null | undefined) | null;
  measureLabel?: ((edge: PlaEdgeInput, plainText: string) => PlaSize | null | undefined) | null;
}

export interface PlaLayoutNode {
  id: string;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  col: number;
  row: number;
  rank: number;
  lane: number;
  role: PlaNodeRole;
  group: string | null;
  priority: number;
  lanePreference: PlaLanePreference;
}

export interface PlaLayoutEdge {
  id: string;
  source: string;
  target: string;
  text: string;
  kind: PlaEdgeKind;
  weight: number;
  isBackEdge: boolean;
  routeType: PlaRouteType;
  points: PlaPoint[];
  labelPos: PlaLabelPos | null;
}

export interface PlaGuideColumn {
  col: number;
  label: string;
  left: number;
  right: number;
  center: number;
}

export interface PlaGuideRow {
  row: number;
  label: string;
  top: number;
  bottom: number;
  center: number;
}

export interface PlaMetrics {
  nodeCount: number;
  edgeCount: number;
  nodeOverlaps: number;
  edgeCrossings: number;
  boxPiercings: number;
  labelCollisions: number;
  totalSegments: number;
  octilinearSegments: number;
  octilinearPct: number;
  bounds: PlaBounds;
}

export interface PlaLayoutResult {
  direction: PlaDirection;
  nodes: PlaLayoutNode[];
  edges: PlaLayoutEdge[];
  guides?: {
    direction: PlaDirection;
    columns: PlaGuideColumn[];
    rows: PlaGuideRow[];
  };
  bounds: PlaBounds;
  metrics: PlaMetrics;
  hash: string;
  elapsedMs: number;
}

export interface PlaRawNode {
  id: string;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  role: PlaNodeRole;
  group: string | null;
}

export interface PlaRawEdge {
  id: string;
  source: string;
  target: string;
  text: string;
  kind: PlaEdgeKind;
  points: PlaPoint[];
  labelPos: PlaLabelPos | null;
}

export interface PlaRawLayoutResult {
  nodes: PlaRawNode[];
  edges: PlaRawEdge[];
  bounds: PlaBounds;
  metrics: PlaMetrics;
}

export interface PlaAnalyzableLayout {
  nodes: Array<{ id: string; x: number; y: number; width: number; height: number }>;
  edges: Array<{
    id?: string;
    source: string;
    target: string;
    text?: string;
    points: PlaPoint[];
    labelPos?: PlaLabelPos | null;
  }>;
}

export const version: string;
export const DEFAULT_OPTIONS: Readonly<Required<PlaOptions>>;

export function layout(input: PlaGraphInput, options?: PlaOptions): PlaLayoutResult;
export function buildRawLayout(input: PlaRawGraphInput, options?: PlaOptions): PlaRawLayoutResult;
export function analyzeLayout(layoutResult: PlaAnalyzableLayout): PlaMetrics;

declare const PLA: {
  readonly version: string;
  readonly DEFAULT_OPTIONS: Readonly<Required<PlaOptions>>;
  layout: typeof layout;
  buildRawLayout: typeof buildRawLayout;
  analyzeLayout: typeof analyzeLayout;
};

export default PLA;
