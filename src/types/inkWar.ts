export type InkFormMode = 'narrow' | 'balanced' | 'wide';
export type InkSpeedMode = 'fast' | 'normal' | 'slow' | 'ambush';

export interface InkPoint {
  x: number;
  y: number;
}

export type InkCombatFeedbackKind =
  | 'head'
  | 'flank'
  | 'pincer'
  | 'split'
  | 'ambush'
  | 'supply_cut'
  | 'trapped';

export interface InkCombatFeedback {
  kind: InkCombatFeedbackKind;
  timer: number;
  point: InkPoint;
}

export interface InkStream {
  id: string;
  name: string;
  faction: 'lam_son' | 'ming';
  role: 'combat' | 'supply' | 'decoy';
  formationId?: string;
  troops: number;
  maxTroops: number;
  morale: number;
  supplyLevel: number;
  stamina: number;
  formMode: InkFormMode;
  speedMode: InkSpeedMode;
  trail: InkPoint[];
  waypoints: InkPoint[];
  ambushCharge: number;
  isSupplyCut: boolean;
  linkedTargetStreamId?: string;
  parentStreamId?: string;
  isTrapped: boolean;
  combatFeedback?: InkCombatFeedback;
}

export type MingDoctrine = 'pincer' | 'feint_flank' | 'supply_march' | 'blitz';

export type MingPlanEventKind =
  | 'depart'
  | 'camp_wait_supply'
  | 'launch_supply'
  | 'split'
  | 'feint'
  | 'assault';

export interface MingPlanEvent {
  id: string;
  kind: MingPlanEventKind;
  triggerDayOffset: number;
  pos: InkPoint;
  districtName: string;
  triggered: boolean;
  summary: string;
}

export interface MingCampaignPlan {
  id: string;
  generalName: string;
  doctrine: MingDoctrine;
  sourceCityId: string;
  targetCityId: string;
  targetPos: InkPoint;
  initialTroops: number;
  startTotalDays: number;
  startDateLabel: string;
  active: boolean;
  events: MingPlanEvent[];
  mainStreamId: string;
  supplyStreamId?: string;
  branchStreamId?: string;
}

export type IntelClueKind = 'forecast' | 'movement' | 'camp_supply' | 'split_hint';

export interface IntelClue {
  id: string;
  createdDayLabel: string;
  kind: IntelClueKind;
  title: string;
  body: string;
  targetPos: InkPoint;
  districtName: string;
  decoded: boolean;
  fragmentId?: string;
  sourceEventId?: string;
}

export interface MapIntelSnapshotTrail {
  role: 'combat' | 'supply' | 'decoy';
  points: InkPoint[];
  widthPct: number;
  opacity: number;
}

export interface MapIntelFragment {
  id: string;
  clueId: string;
  label: string;
  capturedDateLabel: string;
  /** Current position on map (dragged until placed) */
  center: InkPoint;
  /** True location on the map where this fragment belongs */
  targetCenter: InkPoint;
  widthPct: number;
  heightPct: number;
  placed: boolean;
  /** Legacy/fallback radius for hit/snap helpers */
  radiusPct: number;
  seed: number;
  liveReveal: boolean;
  snapshotTrails: MapIntelSnapshotTrail[];
}

export type SketchTool =
  | 'select'
  | 'draw_flow'
  | 'split_flow'
  | 'sketch_enemy'
  | 'sketch_supply';

export interface SketchStroke {
  id: string;
  kind: 'enemy' | 'supply';
  points: InkPoint[];
  color: string;
  width: number;
}
