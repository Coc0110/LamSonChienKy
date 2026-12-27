export type InkFormMode = 'narrow' | 'balanced' | 'wide';
export type InkSpeedMode = 'retreat' | 'fast' | 'normal' | 'slow' | 'ambush';

export interface InkPoint {
  x: number;
  y: number;
}

export interface InkWaypoint extends InkPoint {
  /** Dừng chờ tại điểm này bao nhiêu ngày trước khi đi tiếp */
  waitDays?: number;
  /** Khi tới điểm này tự động chuyển sang Tụ Phục Kích */
  ambushOnArrive?: boolean;
}

export type InkCombatFeedbackKind =
  | 'head'
  | 'flank'
  | 'pincer'
  | 'split'
  | 'ambush'
  | 'supply_cut'
  | 'trapped'
  | 'fortified';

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
  waypoints: InkWaypoint[];
  ambushCharge: number;
  isSupplyCut: boolean;
  linkedTargetStreamId?: string;
  parentStreamId?: string;
  isTrapped: boolean;
  /** Cố thủ tại Bản doanh Lam Sơn: chấm mực lớn & dày hơn, nhận thưởng thành lũy */
  isGarrisonedAtBase?: boolean;
  fortificationBonus?: number;
  /** Số ngày còn lại trước khi quân Minh rời thành xuất kích */
  departDelayDays?: number;
  /** Lệnh hẹn giờ xuất phát của người chơi (sau bao nhiêu ngày mới bắt đầu hành quân) */
  playerDepartDelayDays?: number;
  /** Tới đích cuối của lộ trình tự động ẩn phục */
  ambushOnArrive?: boolean;
  /** Tướng lĩnh cầm đội (mỗi đội bắt buộc có 1 tướng; đội của Lê Lợi bị diệt = Thất bại ngay) */
  generalId?: string;
  generalName?: string;
  isLeLoi?: boolean;
  /** Thời gian xung phong gọng kìm từ thế ẩn phục (giữ thế gọng kìm, khiến địch không kịp quay đầu) */
  pincerSpringTimer?: number;
  /** Trạng thái địch bị bất ngờ khi lọt ổ phục kích (khóa quay đầu trong thời gian ngắn) */
  shockTimer?: number;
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

export type IntelClueKind =
  | 'forecast'
  | 'movement'
  | 'camp_supply'
  | 'split_hint'
  | 'scout_report'
  | 'interrogation';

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
  /** Đang nằm trong Kho Mảnh (chưa kéo ra sa bàn chính) */
  inTray?: boolean;
  /** Legacy/fallback radius for hit/snap helpers */
  radiusPct: number;
  seed: number;
  liveReveal: boolean;
  snapshotTrails: MapIntelSnapshotTrail[];
}

export interface ActiveScoutPing {
  id: string;
  from: InkPoint;
  target: InkPoint;
  current: InkPoint;
  progress: number;
  districtName: string;
  completed: boolean;
  revealTimer: number;
}

export interface WatchtowerBearingHint {
  id: string;
  origin: InkPoint;
  targetDirectionPos: InkPoint;
  bearingLabel: string;
  summary: string;
  timer: number;
}

export type WarRoomScenarioMode =
  | 'free_skirmish'
  | 'raid_intercept'
  | 'raid_defense'
  | 'raid_evacuate';

export type EvacuationPhase =
  | 'retreating'
  | 'chi_linh_standoff'
  | 'ming_pursuing'
  | 'ming_withdrawing';

export type ChiLinhStance = 'conceal' | 'harass' | 'counterattack';

export type MingOccupierIntent =
  | 'marching'
  | 'securing'
  | 'searching'
  | 'low_supply_retreat'
  | 'pursuing_chi_linh';

export interface WarRoomSessionMeta {
  mode: WarRoomScenarioMode;
  sourceCityId: string;
  sourceName: string;
  targetCityId: string;
  targetName: string;
  enemyInitialTroops: number;
  lamSonInitialTroops: number;
  elapsedDays: number;
  prepDaysRemaining: number;
  fortificationBonus: number;
  fortificationSummary: string;
  chiLinhPos: InkPoint;
  lamSonPos: InkPoint;
  sourcePos: InkPoint;
  evacuationPhase?: EvacuationPhase;
  chiLinhStance?: ChiLinhStance;
  mingOccupationDays: number;
  mingOccupationTargetDays: number;
  mingOccupierIntent: MingOccupierIntent;
  baseDamagePct: number;
  foodLostPct: number;
  harassAlertLevel: number;
  watchtowerScanCooldown: number;
  /** Quân dự bị còn lại tại Bản Doanh Lam Sơn có thể huy động tạo thêm đội quân ngay trong sa bàn */
  baseReserveTroops?: number;
  /** Trạng thái giặc Minh tàn phá căn cứ khi Lê Lợi đã rút lui an toàn (3 canh giờ = 0.25 ngày rồi rút) */
  baseRazeState?: 'none' | 'razing' | 'razed_withdrawing';
  baseRazeDays?: number;
  baseRazeTargetDays?: number;
  outcome: 'ongoing' | 'victory' | 'defeat' | 'evacuated_survived';
  outcomeTitle?: string;
  outcomeSummary?: string;
  appliedToCampaign?: boolean;
}

export type SketchTool =
  | 'select'
  | 'draw_flow'
  | 'split_flow'
  | 'scout_ping'
  | 'sketch_enemy'
  | 'sketch_supply';

export interface SketchStroke {
  id: string;
  kind: 'enemy' | 'supply';
  points: InkPoint[];
  color: string;
  width: number;
}
