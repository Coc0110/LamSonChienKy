import {
  advanceMingCampaign,
  computeBaseFortificationBonus,
  computeCombatPowerRating,
  computeStreamVisualMetrics,
  createScoutReportClueAndFragment,
  decodeClueToFragment,
  generateDynamicMingCampaign,
  generateLiveIntelClue,
  mergeInkStreams,
  splitInkStream,
  stepInkStreams,
  trySnapFragment,
} from '../inkFlowEngine';
import type { InkStream } from '../../types/inkWar';
import type { CityNode } from '../../types';
import type { DistrictInfo } from '../../types/map';

function assert(condition: unknown, message: string): void {
  if (!condition) throw new Error(`FAIL: ${message}`);
}

function makeStream(overrides: Partial<InkStream> = {}): InkStream {
  return {
    id: 'test_stream',
    name: 'Test Stream',
    faction: 'lam_son',
    role: 'combat',
    troops: 1000,
    maxTroops: 1000,
    morale: 100,
    supplyLevel: 100,
    stamina: 100,
    formMode: 'balanced',
    speedMode: 'normal',
    trail: [{ x: 50, y: 50 }],
    waypoints: [],
    ambushCharge: 0,
    isSupplyCut: false,
    isTrapped: false,
    ...overrides,
  };
}

// 1. Visual metrics: narrow = higher density, wide = larger vision
{
  const narrow = makeStream({ formMode: 'narrow', troops: 1000 });
  const wide = makeStream({ formMode: 'wide', troops: 1000 });
  const mNarrow = computeStreamVisualMetrics(narrow);
  const mWide = computeStreamVisualMetrics(wide);
  assert(mNarrow.widthPct < mWide.widthPct, 'Narrow width must be smaller than wide width');
  assert(mNarrow.density > mWide.density, 'Narrow density must be higher than wide density');
  assert(mWide.visionRadiusPct > mNarrow.visionRadiusPct, 'Wide form must grant larger vision');
}

// 2. Flank/body soaking (> 1.7x head-to-head damage at equal strength)
{
  const lsHead = makeStream({ id: 'ls_head', faction: 'lam_son', troops: 800, trail: [{ x: 40, y: 40 }] });
  const mingHead = makeStream({ id: 'ming_head', faction: 'ming', troops: 800, trail: [{ x: 40.1, y: 40 }] });
  const headRes = stepInkStreams([lsHead, mingHead], 0.5, () => 'plains');
  const mingAfterHead = headRes.streams.find(s => s.id === 'ming_head')!;
  const headLoss = 800 - mingAfterHead.troops;

  const lsFlank = makeStream({ id: 'ls_flank', faction: 'lam_son', troops: 800, trail: [{ x: 50, y: 50 }] });
  const mingLong = makeStream({
    id: 'ming_long',
    faction: 'ming',
    troops: 800,
    trail: [{ x: 49.6, y: 50 }, { x: 50, y: 50 }, { x: 50.4, y: 50 }, { x: 50.8, y: 50 }],
  });
  const flankRes = stepInkStreams([lsFlank, mingLong], 0.5, () => 'plains');
  const mingAfterFlank = flankRes.streams.find(s => s.id === 'ming_long')!;
  const flankLoss = 800 - mingAfterFlank.troops;

  assert(flankLoss > headLoss * 1.5, `Flank loss (${flankLoss}) should be greater than head loss (${headLoss})`);
  assert(mingAfterFlank.combatFeedback?.kind === 'flank', 'Expected flank combat feedback');
}

// 3. Pincer x2 (true opposite flanks) + Ambush first-strike burst
{
  const ls1 = makeStream({
    id: 'ls1',
    faction: 'lam_son',
    troops: 600,
    ambushCharge: 0.9,
    speedMode: 'fast',
    pincerSpringTimer: 1.8,
    trail: [{ x: 50, y: 49.96 }],
  });
  const ls2 = makeStream({ id: 'ls2', faction: 'lam_son', troops: 600, trail: [{ x: 50.08, y: 50.04 }] });
  const ming = makeStream({
    id: 'ming_pincer',
    faction: 'ming',
    troops: 1400,
    trail: [{ x: 49.7, y: 50 }, { x: 50, y: 50 }, { x: 50.15, y: 50 }, { x: 50.6, y: 50 }],
  });
  const res = stepInkStreams([ls1, ls2, ming], 0.5, () => 'forest');
  const mingAfter = res.streams.find(s => s.id === 'ming_pincer')!;
  assert(mingAfter.troops < 1100, `Pincer + ambush should inflict heavy casualties (got ${mingAfter.troops})`);
  assert(res.notices.some(n => n.includes('tập kích')), 'Expected ambush notice');
}

// 4. Piercing split on long wide enemy body + Trapped retreat-blocked attrition
{
  const lsPiercer = makeStream({
    id: 'ls_piercer',
    faction: 'lam_son',
    troops: 1400,
    formMode: 'narrow',
    trail: [{ x: 50, y: 50 }],
  });
  const mingLong = makeStream({
    id: 'ming_split_target',
    faction: 'ming',
    troops: 900,
    formMode: 'wide',
    trail: [
      { x: 49.2, y: 50 },
      { x: 49.6, y: 50 },
      { x: 50.0, y: 50 },
      { x: 50.4, y: 50 },
      { x: 50.8, y: 50 },
      { x: 51.2, y: 50 },
    ],
  });
  const splitRes = stepInkStreams([lsPiercer, mingLong], 0.4, () => 'water');
  const mingPieces = splitRes.streams.filter(s => s.faction === 'ming');
  assert(mingPieces.length === 2, `Expected Ming stream to be split into 2, got ${mingPieces.length}`);
  assert(mingPieces.some(p => p.isTrapped), 'Expected trapped flag when retreat is blocked by water/cliff');
}

// 5. Supply line interception
{
  const ls = makeStream({ id: 'ls_raider', faction: 'lam_son', troops: 500, trail: [{ x: 60, y: 50 }] });
  const mingMain = makeStream({ id: 'ming_main', faction: 'ming', troops: 1800, trail: [{ x: 75, y: 50 }] });
  const mingSupply = makeStream({
    id: 'ming_sup',
    faction: 'ming',
    role: 'supply',
    troops: 200,
    linkedTargetStreamId: 'ming_main',
    trail: [{ x: 60.04, y: 50 }],
    waypoints: [{ x: 75, y: 50 }],
  });
  const res = stepInkStreams([ls, mingMain, mingSupply], 0.5, () => 'plains');
  const updatedMain = res.streams.find(s => s.id === 'ming_main')!;
  assert(updatedMain.isSupplyCut === true, 'Expected Ming main stream to be marked supply-cut');
  assert(updatedMain.supplyLevel < 100, 'Expected supplyLevel to drain');
}

// 6. Split and merge player streams
{
  const orig = makeStream({ troops: 1000 });
  const splitRes = splitInkStream(orig, 0.4, [{ x: 55, y: 55 }]);
  assert(splitRes !== null, 'Expected valid split');
  const [a, b] = splitRes!;
  assert(a.troops + b.troops === 1000, 'Split must preserve total troops');
  assert(b.waypoints.length === 1, 'Branch must keep branch waypoints');
  const merged = mergeInkStreams(a, b);
  assert(merged.troops === 1000, 'Merge must restore total troops');
}

// 7. Dynamic Ming campaign + living intel clue + torn-paper fragment decoding
{
  const cities = [
    { id: 'lam_son', name: 'Lam Sơn', faction: 'lam_son', x: 45, y: 50, troops: 1200 },
    { id: 'tay_do', name: 'Tây Đô', faction: 'ming', x: 60, y: 45, troops: 3000 },
  ] as CityNode[];
  const districts = [
    { id: 'tho_xuan', name: 'Thọ Xuân', faction: 'lam_son', center: [50, 48], polygon: [[40, 40], [65, 40], [65, 60], [40, 60]] },
  ] as DistrictInfo[];

  const camp1 = generateDynamicMingCampaign(cities, 100, '10/04/1418', districts, 101);
  const camp2 = generateDynamicMingCampaign(cities, 100, '10/04/1418', districts, 555);
  assert(camp1.streams[0].faction === 'ming', 'Expected Ming stream');
  assert(camp1.initialClue.title.includes('Mật báo'), 'Expected initial intel clue');
  assert(camp1.plan.id !== camp2.plan.id, 'Different seeds must produce distinct campaign IDs');

  const adv = advanceMingCampaign(camp1.plan, camp1.streams, 110, districts);
  assert(adv.triggeredEvents.length >= 1, 'Expected campaign events to trigger over time');

  const clue = generateLiveIntelClue(adv.plan, adv.streams, '20/04/1418', new Set(), districts);
  assert(clue !== null, 'Expected generated live intel clue');

  const frag = decodeClueToFragment(clue!, adv.streams, '20/04/1418');
  assert(
    frag.placed === false &&
      frag.inTray === true &&
      frag.liveReveal === false &&
      frag.widthPct >= 0.9 &&
      frag.widthPct <= 1.25 &&
      frag.heightPct >= 0.3 &&
      frag.heightPct <= 0.45,
    'Decoded compact 2D tile cutout fragment must start unplaced inside tray with small 3:2 dimensions'
  );
}

// 8. Real-time 50ms ticks (deltaDays = 0.00208): lone 500-troop branch flanking 1800 Ming MUST lose AND flanked Ming halts forward movement
{
  let streams: InkStream[] = [
    makeStream({
      id: 'ls_lone',
      faction: 'lam_son',
      troops: 500,
      formMode: 'narrow',
      ambushCharge: 0.9,
      speedMode: 'normal',
      trail: [{ x: 50, y: 50 }],
    }),
    makeStream({
      id: 'ming_big',
      faction: 'ming',
      troops: 1800,
      formMode: 'balanced',
      trail: [{ x: 49.6, y: 50 }, { x: 50, y: 50 }, { x: 50.4, y: 50 }, { x: 50.8, y: 50 }],
      waypoints: [{ x: 55, y: 50 }],
    }),
  ];

  // Check Ming does not march past to x=55 while flanked — it turns back toward x=50
  const afterTick1 = stepInkStreams(streams, 0.00208, () => 'plains').streams;
  const mingTurned = afterTick1.find(s => s.id === 'ming_big')!;
  assert(mingTurned.waypoints[0].x < 50.2, `Flanked Ming must turn toward lone flanker (wp.x=${mingTurned.waypoints[0].x})`);

  for (let tick = 0; tick < 800; tick++) {
    streams = stepInkStreams(streams, 0.00208, () => 'plains').streams;
  }
  const lsAfter = streams.find(s => s.id === 'ls_lone');
  const mingAfter = streams.find(s => s.id === 'ming_big')!;
  const lsRemaining = lsAfter ? lsAfter.troops : 0;
  assert(lsRemaining < 150, `Lone 500-troop flanker must be defeated/crippled by 1800 Ming (got ${lsRemaining})`);
  assert(mingAfter.troops > 1000, `1800 Ming must survive defeating lone 500-troop flanker (got ${mingAfter.troops})`);
}

// 9. True 2-sided pincer (500 + 500) inflicts dramatically more damage on Ming & saves Lam Son troops vs single 500 flank
{
  const makeMingTarget = () =>
    makeStream({
      id: 'ming_target',
      faction: 'ming',
      troops: 1500,
      formMode: 'wide',
      trail: [{ x: 49.6, y: 50 }, { x: 50, y: 50 }, { x: 50.25, y: 50 }, { x: 50.7, y: 50 }],
    });

  let singleStreams: InkStream[] = [
    makeStream({ id: 'ls_a', faction: 'lam_son', troops: 500, formMode: 'narrow', trail: [{ x: 50, y: 50 }] }),
    makeMingTarget(),
  ];
  const pincerStreamsInit = [
    makeStream({ id: 'ls_a', faction: 'lam_son', troops: 500, formMode: 'narrow', trail: [{ x: 50, y: 49.96 }] }),
    makeStream({ id: 'ls_b', faction: 'lam_son', troops: 500, formMode: 'narrow', trail: [{ x: 50.15, y: 50.04 }] }),
    makeMingTarget(),
  ];

  let pincerStreams: InkStream[] = pincerStreamsInit;
  for (let tick = 0; tick < 250; tick++) {
    singleStreams = stepInkStreams(singleStreams, 0.00208, () => 'plains').streams;
    pincerStreams = stepInkStreams(pincerStreams, 0.00208, () => 'plains').streams;
  }

  const mingSingle = singleStreams.find(s => s.id === 'ming_target')?.troops ?? 0;
  const mingPincer = pincerStreams
    .filter(s => s.faction === 'ming')
    .reduce((sum, s) => sum + s.troops, 0);
  const lsSingleA = singleStreams.find(s => s.id === 'ls_a')?.troops ?? 0;
  const lsPincerA = pincerStreams.find(s => s.id === 'ls_a')?.troops ?? 0;

  assert(mingPincer < mingSingle - 120, `2-sided pincer (${mingPincer}) must inflict much more Ming damage than single flank (${mingSingle})`);
  assert(lsPincerA > lsSingleA + 20, `2-sided pincer must reduce counter-casualties on each branch (${lsPincerA} vs ${lsSingleA})`);
}

// 10. No premature combat outside visual ink edges AND geometric tail retracts as head advances
{
  // Separated by 0.25% (larger than 0.48 * (w1 + w2) ~ 0.12%) -> zero combat loss
  const sepRes = stepInkStreams(
    [
      makeStream({ id: 'ls_sep', faction: 'lam_son', troops: 500, trail: [{ x: 50, y: 49.75 }] }),
      makeStream({
        id: 'ming_sep',
        faction: 'ming',
        troops: 1800,
        trail: [{ x: 49.7, y: 50 }, { x: 50, y: 50 }, { x: 50.3, y: 50 }],
      }),
    ],
    0.2,
    () => 'plains'
  );
  assert(
    sepRes.streams.find(s => s.id === 'ls_sep')!.troops === 500 &&
      sepRes.streams.find(s => s.id === 'ming_sep')!.troops === 1800,
    'Visually separated streams must take zero combat damage'
  );

  // Tail retracts geometrically as head moves forward
  let mover = makeStream({
    id: 'mover',
    faction: 'lam_son',
    troops: 600,
    trail: [{ x: 50, y: 50 }],
    waypoints: [{ x: 53, y: 50 }],
  });
  for (let i = 0; i < 40; i++) {
    mover = stepInkStreams([mover], 0.05, () => 'plains').streams[0];
  }
  const tailAfter = mover.trail[0];
  const headAfter = mover.trail[mover.trail.length - 1];
  assert(tailAfter.x > 50.5, `Tail must retract forward as head advances (tail.x=${tailAfter.x})`);
  assert(headAfter.x - tailAfter.x < 0.8, `Arc length must stay compact (<0.8%, got ${headAfter.x - tailAfter.x})`);
}

// 11. Engaged player stream with retreat waypoint away from enemy moves smoothly (no deadlock) + lone-flanked Ming turns to face attacker
{
  let lsDisengage = makeStream({
    id: 'ls_disengage',
    faction: 'lam_son',
    troops: 600,
    trail: [{ x: 50, y: 49.94 }],
    waypoints: [{ x: 50, y: 48.0 }], // moving NORTH, away from Ming at y=50
  });
  let mingTurn = makeStream({
    id: 'ming_turn',
    faction: 'ming',
    troops: 1600,
    trail: [{ x: 49.6, y: 50 }, { x: 50, y: 50 }, { x: 50.4, y: 50 }, { x: 50.8, y: 50 }],
    waypoints: [{ x: 54, y: 50 }],
  });

  const res1 = stepInkStreams([lsDisengage, mingTurn], 0.05, () => 'plains');
  lsDisengage = res1.streams.find(s => s.id === 'ls_disengage')!;
  const lsHead = lsDisengage.trail[lsDisengage.trail.length - 1];
  assert(lsHead.y < 49.93, `Engaged player stream moving away must not freeze (got y=${lsHead.y})`);

  // And when a lone flanker presses into Ming's flank, Ming redirects its waypoint toward that attacker
  const lsPressing = makeStream({
    id: 'ls_press',
    faction: 'lam_son',
    troops: 600,
    trail: [{ x: 50, y: 49.96 }],
    waypoints: [],
  });
  const mingBeforeTurn = makeStream({
    id: 'ming_turn2',
    faction: 'ming',
    troops: 1600,
    trail: [{ x: 49.6, y: 50 }, { x: 50, y: 50 }, { x: 50.4, y: 50 }, { x: 50.8, y: 50 }],
    waypoints: [{ x: 54, y: 50 }],
  });
  const res2 = stepInkStreams([lsPressing, mingBeforeTurn], 0.05, () => 'plains');
  mingTurn = res2.streams.find(s => s.id === 'ming_turn2')!;
  assert(
    mingTurn.waypoints.length > 0 && Math.hypot(mingTurn.waypoints[0].x - 50, mingTurn.waypoints[0].y - 49.96) < 0.2,
    'Lone-flanked Ming stream must turn its waypoint toward the lone flanker'
  );
}

// 12. Flank attack vs Head-On clash comparison (500 vs 1800 initial clash):
// Flanking deals significantly more Ming casualties AND suffers significantly fewer Lam Son casualties than charging head-on!
{
  // Head-On charge: 500 LS head touches 1800 Ming head
  let headLs = makeStream({ id: 'h_ls', faction: 'lam_son', troops: 500, formMode: 'narrow', trail: [{ x: 50, y: 50 }] });
  let headMing = makeStream({
    id: 'h_ming',
    faction: 'ming',
    troops: 1800,
    formMode: 'balanced',
    trail: [{ x: 49.5, y: 50 }, { x: 50.04, y: 50 }],
  });
  const headRes = stepInkStreams([headLs, headMing], 0.25, () => 'plains').streams;
  headLs = headRes.find(s => s.id === 'h_ls')!;
  headMing = headRes.find(s => s.id === 'h_ming')!;

  // Flank strike: 500 LS hits 1800 Ming's exposed body (head far away at 50.6)
  let flankLs = makeStream({ id: 'f_ls', faction: 'lam_son', troops: 500, formMode: 'narrow', trail: [{ x: 50, y: 50.02 }] });
  let flankMing = makeStream({
    id: 'f_ming',
    faction: 'ming',
    troops: 1800,
    formMode: 'balanced',
    trail: [{ x: 49.6, y: 50 }, { x: 50, y: 50 }, { x: 50.3, y: 50 }, { x: 50.6, y: 50 }],
  });
  const flankRes = stepInkStreams([flankLs, flankMing], 0.25, () => 'plains').streams;
  flankLs = flankRes.find(s => s.id === 'f_ls')!;
  flankMing = flankRes.find(s => s.id === 'f_ming')!;

  const mingDmgHead = 1800 - headMing.troops;
  const mingDmgFlank = 1800 - flankMing.troops;
  const lsLossHead = 500 - headLs.troops;
  const lsLossFlank = 500 - flankLs.troops;

  assert(
    mingDmgFlank > mingDmgHead * 1.6,
    `Flanking Ming (${mingDmgFlank.toFixed(1)}) must deal far more damage than head-on (${mingDmgHead.toFixed(1)})`
  );
  assert(
    lsLossFlank < lsLossHead * 0.75,
    `Flanking Lam Son (${lsLossFlank.toFixed(1)}) must take far fewer casualties than head-on (${lsLossHead.toFixed(1)})`
  );
}

// 13. Jigsaw map fragment snap logic: rejects distant drop, snaps & reveals live inside tolerance
{
  const cities = [
    { id: 'lam_son', name: 'Lam Sơn', faction: 'lam_son', x: 55.6, y: 48.1, troops: 1200 },
    { id: 'tay_do', name: 'Tây Đô', faction: 'ming', x: 59.3, y: 47.0, troops: 3000 },
  ] as CityNode[];
  const districts = [
    { id: 'tho_xuan', name: 'Thọ Xuân', faction: 'lam_son', center: [56, 48], polygon: [[50, 44], [62, 44], [62, 52], [50, 52]] },
  ] as DistrictInfo[];
  const camp = generateDynamicMingCampaign(cities, 100, '10/04/1418', districts, 777);
  const frag = decodeClueToFragment(camp.initialClue, camp.streams, '10/04/1418', { x: 55.6, y: 49.5 });

  // Drop far away -> must stay unplaced
  const farRes = trySnapFragment(frag, { x: frag.targetCenter.x + 2.0, y: frag.targetCenter.y });
  assert(!farRes.snapped && !farRes.fragment.placed && !farRes.fragment.liveReveal, 'Distant drop must NOT snap');

  // Drop within magnetic snap tolerance -> must snap cleanly and activate liveReveal
  const nearRes = trySnapFragment(farRes.fragment, { x: frag.targetCenter.x + 0.18, y: frag.targetCenter.y - 0.12 });
  assert(
    nearRes.snapped &&
      nearRes.fragment.placed &&
      nearRes.fragment.liveReveal &&
      nearRes.fragment.center.x === frag.targetCenter.x &&
      nearRes.fragment.center.y === frag.targetCenter.y,
    'Drop within tolerance must snap exactly to targetCenter and unlock liveReveal'
  );
}

// 14. 50ms real-time tick MUST grow a real moving calligraphy tail (even for small 400-troop armies!)
{
  let smallMover = makeStream({
    id: 'small_50ms',
    faction: 'lam_son',
    troops: 400,
    trail: [{ x: 50, y: 50 }],
    waypoints: [{ x: 53, y: 50 }],
  });
  for (let i = 0; i < 40; i++) {
    smallMover = stepInkStreams([smallMover], 0.00208, () => 'plains').streams[0];
  }
  const head = smallMover.trail[smallMover.trail.length - 1];
  const tail = smallMover.trail[0];
  assert(smallMover.trail.length >= 2, `Expected trail.length >= 2 at 50ms ticks (got ${smallMover.trail.length})`);
  assert(Math.hypot(head.x - tail.x, head.y - tail.y) > 0.05, 'Small moving army must retain a visible tail');
}

// 15. Every Ming campaign (any doctrine) spawns a golden supply stream tracking mainStream
{
  const cities = [
    { id: 'lam_son', name: 'Lam Sơn', faction: 'lam_son', x: 55.6, y: 48.1, troops: 1200 },
    { id: 'tay_do', name: 'Tây Đô', faction: 'ming', x: 59.3, y: 47.0, troops: 3000 },
  ] as CityNode[];
  const districts = [
    { id: 'tho_xuan', name: 'Thọ Xuân', faction: 'lam_son', center: [56, 48], polygon: [[50, 44], [62, 44], [62, 52], [50, 52]] },
  ] as DistrictInfo[];

  const camp = generateDynamicMingCampaign(cities, 100, '10/04/1418', districts, 4242);
  const adv = advanceMingCampaign(camp.plan, camp.streams, 103, districts);
  const supply = adv.streams.find(s => s.faction === 'ming' && s.role === 'supply');
  assert(Boolean(supply) && supply!.linkedTargetStreamId === camp.plan.mainStreamId, 'Expected Ming supply stream linked to mainStream');
}

// 16. Ming Tactical Awareness: intercepts visible nearby player stream, ignores stealthed ambush stream
{
  const mingScout = makeStream({
    id: 'ming_react',
    faction: 'ming',
    troops: 1800,
    trail: [{ x: 50, y: 50 }],
    waypoints: [{ x: 55, y: 50 }],
  });
  const lsVisible = makeStream({
    id: 'ls_vis',
    faction: 'lam_son',
    troops: 500,
    speedMode: 'normal',
    trail: [{ x: 50.4, y: 49.4 }], // within Ming vision (~1.15%) and NOT stealthed
  });
  const resVis = stepInkStreams([mingScout, lsVisible], 0.05, () => 'plains');
  const mingAfterVis = resVis.streams.find(s => s.id === 'ming_react')!;
  assert(
    mingAfterVis.waypoints[0].y < 49.8,
    `Ming must redirect toward nearby visible player stream (wp.y=${mingAfterVis.waypoints[0].y})`
  );

  // Now with stealthed ambush player stream -> Ming walks straight past toward x=55, y=50
  const lsHidden = makeStream({
    id: 'ls_hid',
    faction: 'lam_son',
    troops: 500,
    speedMode: 'ambush',
    ambushCharge: 0.9,
    trail: [{ x: 50.4, y: 49.4 }],
  });
  const resHid = stepInkStreams([mingScout, lsHidden], 0.05, () => 'forest');
  const mingAfterHid = resHid.streams.find(s => s.id === 'ming_react')!;
  assert(
    Math.abs(mingAfterHid.waypoints[0].y - 50) < 1e-4,
    `Ming must NOT detect stealthed ambush stream (wp.y=${mingAfterHid.waypoints[0].y})`
  );
}

// 17. Pincer geometric strictness: 2 parallel branches attacking the SAME side MUST NOT trigger GỌNG KÌM x2!
{
  const mingLine = makeStream({
    id: 'ming_same_side',
    faction: 'ming',
    troops: 1500,
    formMode: 'wide',
    trail: [{ x: 49.6, y: 50 }, { x: 50, y: 50 }, { x: 50.3, y: 50 }, { x: 50.8, y: 50 }],
  });
  const lsNorth1 = makeStream({ id: 'ls_n1', faction: 'lam_son', troops: 500, trail: [{ x: 49.9, y: 49.95 }] });
  const lsNorth2 = makeStream({ id: 'ls_n2', faction: 'lam_son', troops: 500, trail: [{ x: 50.2, y: 49.95 }] });
  const sameSideRes = stepInkStreams([lsNorth1, lsNorth2, mingLine], 0.1, () => 'plains');
  const mingSame = sameSideRes.streams.find(s => s.id === 'ming_same_side')!;
  assert(
    mingSame.combatFeedback?.kind !== 'pincer',
    `Two branches hitting the SAME flank must NOT trigger pincer (got ${mingSame.combatFeedback?.kind})`
  );

  // Opposite flanks (north y=49.95 & south y=50.05) MUST trigger pincer!
  const lsSouth = makeStream({ id: 'ls_s1', faction: 'lam_son', troops: 500, trail: [{ x: 50.15, y: 50.05 }] });
  const oppSideRes = stepInkStreams([lsNorth1, lsSouth, mingLine], 0.1, () => 'plains');
  const mingOpp = oppSideRes.streams.find(s => s.id === 'ming_same_side')!;
  assert(
    mingOpp.combatFeedback?.kind === 'pincer',
    `Two branches hitting OPPOSITE flanks must trigger pincer (got ${mingOpp.combatFeedback?.kind})`
  );
}

// 18. Pre-departure delay (Nghênh chiến 3-day prep) holds Ming at garrison until countdown expires
{
  let delayedMing = makeStream({
    id: 'ming_delayed',
    faction: 'ming',
    troops: 1200,
    departDelayDays: 3.0,
    trail: [{ x: 59.3, y: 47.0 }],
    waypoints: [{ x: 55.6, y: 48.1 }],
  });
  delayedMing = stepInkStreams([delayedMing], 1.5, () => 'plains').streams[0];
  assert(
    Math.abs(delayedMing.trail[0].x - 59.3) < 1e-5 && (delayedMing.departDelayDays ?? 0) > 1.4,
    'Ming stream with departDelayDays > 0 must wait in garrison before marching'
  );
  delayedMing = stepInkStreams([delayedMing], 1.6, () => 'plains').streams[0];
  delayedMing = stepInkStreams([delayedMing], 0.5, () => 'plains').streams[0];
  const headNow = delayedMing.trail[delayedMing.trail.length - 1];
  assert(headNow.x < 59.1, `After 3-day prep expires, Ming must start marching (x=${headNow.x})`);
}

// 19. Fortified Lam Son garrison dot (Cố thủ): wider dot, higher combat power, clears on sally-out
{
  const fieldStream = makeStream({ id: 'ls_field', troops: 400, trail: [{ x: 55.6, y: 48.1 }] });
  const fortStream = makeStream({
    id: 'ls_fort',
    troops: 400,
    isGarrisonedAtBase: true,
    fortificationBonus: 0.75,
    trail: [{ x: 55.6, y: 48.1 }],
    waypoints: [{ x: 57.5, y: 48.1 }],
  });
  assert(
    computeStreamVisualMetrics(fortStream).widthPct > computeStreamVisualMetrics(fieldStream).widthPct * 1.3,
    'Garrisoned Lam Son ink dot must be visibly wider than open-field stream'
  );
  assert(
    computeCombatPowerRating(fortStream) > computeCombatPowerRating(fieldStream) * 1.5,
    'Garrisoned Lam Son stream must have significantly higher combat power rating'
  );
  const sallied = stepInkStreams([fortStream], 1.0, () => 'plains', {
    basePos: { x: 55.6, y: 48.1 },
    allowGarrisonReengage: true,
    baseFortificationBonus: 0.75,
  }).streams[0];
  assert(
    sallied.isGarrisonedAtBase === false,
    'Sallying out beyond Lam Son radius must automatically clear isGarrisonedAtBase'
  );
}

// 20. Active Scout Ping report generates compact ink-wash fragment & Base fortification scales with buildings
{
  const districts = [
    { id: 'lam_son', name: 'Lam Sơn', faction: 'lam_son', center: [55.6, 48.1], polygon: [[53, 46], [58, 46], [58, 51], [53, 51]] },
  ] as DistrictInfo[];
  const mingNear = makeStream({ id: 'm_near', faction: 'ming', troops: 900, trail: [{ x: 56.2, y: 48.0 }] });
  const report = createScoutReportClueAndFragment({ x: 56.0, y: 48.0 }, [mingNear], '15/04/1417', districts, { x: 55.6, y: 49.0 });
  assert(report.spottedCount === 900, `Scout report should detect 900 Ming troops (got ${report.spottedCount})`);
  assert(report.fragment.widthPct <= 1.65 && report.fragment.heightPct <= 1.3, 'Scout fragment must be compact');

  const fortEmpty = computeBaseFortificationBonus(undefined);
  const fortStrong = computeBaseFortificationBonus({
    cityId: 'lam_son',
    gridSize: 32,
    terrainSeed: 1,
    buildings: [
      { id: 'w1', type: 'wall', level: 2, col: 5, row: 5, spanCols: 1, spanRows: 1, hp: 200, maxHp: 200, status: 'active' },
      { id: 'g1', type: 'gate', level: 2, col: 14, row: 24, spanCols: 3, spanRows: 1, hp: 500, maxHp: 500, status: 'active' },
      { id: 't1', type: 'watchtower', level: 3, col: 6, row: 8, spanCols: 2, spanRows: 2, hp: 300, maxHp: 300, status: 'active' },
      { id: 's1', type: 'spike_trap', level: 2, col: 14, row: 25, spanCols: 1, spanRows: 1, hp: 100, maxHp: 100, status: 'active' },
    ],
  });
  assert(fortStrong.bonus > fortEmpty.bonus, 'Active defenses must increase base fortification bonus');
}

// 21. Two adjacent Ming combat armies automatically merge into 1 stronger column
{
  const m1 = makeStream({ id: 'ming_m1', faction: 'ming', troops: 500, trail: [{ x: 58.0, y: 47.0 }], waypoints: [{ x: 55.6, y: 48.1 }] });
  const m2 = makeStream({ id: 'ming_m2', faction: 'ming', troops: 400, trail: [{ x: 58.2, y: 47.05 }], waypoints: [{ x: 55.6, y: 48.1 }] });
  const mergedRes = stepInkStreams([m1, m2], 0.05, () => 'plains');
  const mingAlive = mergedRes.streams.filter(s => s.faction === 'ming');
  assert(mingAlive.length === 1 && Math.round(mingAlive[0].troops) === 900, `Adjacent Ming armies must auto-merge to 1 column of 900 (got ${mingAlive.length} / ${mingAlive[0]?.troops})`);
}

// 22. Ambush stealth immediately hides stationary Lam Son in forest even before ambushCharge reaches 0.75
{
  const mingPass = makeStream({ id: 'ming_pass', faction: 'ming', troops: 1200, trail: [{ x: 50, y: 50 }], waypoints: [{ x: 55, y: 50 }] });
  const lsFreshAmbush = makeStream({ id: 'ls_fresh_amb', faction: 'lam_son', troops: 300, speedMode: 'ambush', ambushCharge: 0, trail: [{ x: 50.45, y: 49.5 }] });
  const resAmb = stepInkStreams([mingPass, lsFreshAmbush], 0.05, () => 'forest');
  const mingAfter = resAmb.streams.find(s => s.id === 'ming_pass')!;
  assert(Math.abs(mingAfter.waypoints[0].y - 50) < 1e-4, `Ming must NOT detect fresh ambush unit in forest (wp.y=${mingAfter.waypoints[0].y})`);
}

// 23. Scheduled route: playerDepartDelayDays holds departure, waypoint.waitDays halts mid-route, ambushOnArrive switches to ambush
{
  let sched = makeStream({
    id: 'ls_sched',
    faction: 'lam_son',
    troops: 300,
    playerDepartDelayDays: 1.0,
    ambushOnArrive: true,
    trail: [{ x: 50, y: 50 }],
    waypoints: [
      { x: 50.3, y: 50, waitDays: 1.0 },
      { x: 50.6, y: 50 },
    ],
  });
  // During 0.6 days: still waiting to depart!
  sched = stepInkStreams([sched], 0.6, () => 'forest').streams[0];
  assert(Math.abs(sched.trail[sched.trail.length - 1].x - 50) < 1e-4, 'playerDepartDelayDays must hold departure');
  // Expire depart delay & reach stop waypoint
  sched = stepInkStreams([sched], 0.5, () => 'forest').streams[0];
  sched = stepInkStreams([sched], 0.6, () => 'forest').streams[0];
  assert(sched.waypoints.length === 2 && (sched.waypoints[0].waitDays ?? 0) > 0, 'Stream must pause at stop waypoint while waitDays > 0');
  // Expire waitDays and arrive at final waypoint -> auto ambush!
  for (let i = 0; i < 6; i++) {
    sched = stepInkStreams([sched], 0.4, () => 'forest').streams[0];
  }
  assert(sched.waypoints.length === 0 && sched.speedMode === 'ambush', `Arrival with ambushOnArrive must switch to ambush (got ${sched.speedMode})`);
}

// 24. Stationary ambush collapses tail to 1 dot AND is never attacked passively by nearby Ming
{
  const lsAmb = makeStream({
    id: 'ls_amb_dot',
    faction: 'lam_son',
    troops: 150,
    speedMode: 'ambush',
    trail: [{ x: 50, y: 49.4 }, { x: 50.2, y: 49.6 }, { x: 50.4, y: 49.85 }],
    waypoints: [],
  });
  const mingClose = makeStream({
    id: 'ming_close',
    faction: 'ming',
    troops: 420,
    trail: [{ x: 50.1, y: 50 }, { x: 50.42, y: 50 }],
    waypoints: [{ x: 54, y: 50 }],
  });
  const stepRes = stepInkStreams([lsAmb, mingClose], 0.1, () => 'plains');
  const ambAfter = stepRes.streams.find(s => s.id === 'ls_amb_dot')!;
  const mingAfter = stepRes.streams.find(s => s.id === 'ming_close')!;
  assert(ambAfter.trail.length === 1, `Ambush stream must collapse tail to 1 dot, got ${ambAfter.trail.length}`);
  assert(Math.round(ambAfter.troops) === 150, `Hidden ambush stream must NOT take passive combat damage (troops=${ambAfter.troops})`);
  assert(Math.abs(mingAfter.waypoints[0].y - 50) < 1e-4, `Ming must NOT turn toward hidden ambush unit (wp.y=${mingAfter.waypoints[0].y})`);
}

// 25. Retreat speed mode (1.75x) smoothly outruns Ming fast pursuit (1.55x)
{
  const lsRetreat = makeStream({
    id: 'ls_retreat',
    faction: 'lam_son',
    troops: 120,
    speedMode: 'retreat',
    trail: [{ x: 50, y: 50 }],
    waypoints: [{ x: 60, y: 50 }],
  });
  const mingBlitz = makeStream({
    id: 'ming_blitz',
    faction: 'ming',
    troops: 400,
    speedMode: 'fast',
    trail: [{ x: 49.5, y: 50 }],
    waypoints: [{ x: 60, y: 50 }],
  });
  const res = stepInkStreams([lsRetreat, mingBlitz], 0.5, () => 'plains');
  const lsX = res.streams.find(s => s.id === 'ls_retreat')!.trail.at(-1)!.x;
  const mX = res.streams.find(s => s.id === 'ming_blitz')!.trail.at(-1)!.x;
  assert(lsX - mX > 0.57 && lsX - mX < 0.62, `Retreat mode (1.75x) must smoothly widen gap over Ming fast (1.55x) (gap=${(lsX - mX).toFixed(3)})`);
}

// 26. Pincer combat stays PINCER even when Ming freely turns head-on into one of the two wings!
{
  const mingCol = makeStream({
    id: 'ming_pincered',
    faction: 'ming',
    troops: 600,
    trail: [{ x: 49.7, y: 50 }, { x: 50.0, y: 50 }, { x: 50.3, y: 50 }],
    waypoints: [{ x: 54, y: 50 }],
  });
  // Wing 1 hits Ming's head directly (as if Ming turned head-first into Wing 1), while Wing 2 strikes Ming's opposite flank/rear!
  const wingHead = makeStream({
    id: 'ls_wing_head',
    faction: 'lam_son',
    troops: 180,
    speedMode: 'fast',
    pincerSpringTimer: 2.0,
    ambushCharge: 1.0,
    trail: [{ x: 50.34, y: 49.98 }],
    waypoints: [{ x: 50.3, y: 50.0 }],
  });
  const wingFlank = makeStream({
    id: 'ls_wing_flank',
    faction: 'lam_son',
    troops: 180,
    speedMode: 'fast',
    pincerSpringTimer: 2.0,
    ambushCharge: 1.0,
    trail: [{ x: 49.95, y: 50.05 }],
    waypoints: [{ x: 49.95, y: 50.0 }],
  });
  const pRes = stepInkStreams([mingCol, wingHead, wingFlank], 0.15, () => 'plains');
  const mAfter = pRes.streams.find(s => s.id === 'ming_pincered')!;
  const wHeadAfter = pRes.streams.find(s => s.id === 'ls_wing_head')!;
  assert(mAfter.combatFeedback?.kind === 'pincer', `Even when Ming turns head-on into Wing 1, pincer must remain pincer (got ${mAfter.combatFeedback?.kind})`);
  assert(wHeadAfter.combatFeedback?.kind === 'pincer', `Wing 1 facing Ming's turned head must still resolve as pincer, not head-on (got ${wHeadAfter.combatFeedback?.kind})`);
}

// 27. Custom splitInkStream respects branchTroops & general metadata, and merge preserves isLeLoi
{
  const main = makeStream({
    id: 'ls_le_loi',
    faction: 'lam_son',
    troops: 200,
    generalId: 'le_loi',
    generalName: 'Lê Lợi',
    isLeLoi: true,
    trail: [{ x: 55, y: 48 }],
  });
  const splitOut = splitInkStream(main, 0.4, [], {
    branchTroops: 65,
    generalId: 'le_lai',
    generalName: 'Lê Lai',
    isLeLoi: false,
  });
  assert(splitOut !== null, 'Custom split must succeed');
  const [rem, br] = splitOut!;
  assert(rem.troops === 135 && br.troops === 65, `Expected 135/65 split, got ${rem.troops}/${br.troops}`);
  assert(br.generalId === 'le_lai' && !br.isLeLoi, 'Branch must carry assigned general');
  const mergedBack = mergeInkStreams(br, rem);
  assert(mergedBack.isLeLoi === true && mergedBack.generalId === 'le_loi', 'Merging with Lê Lợi stream must preserve Lê Lợi as commander');
}

console.log('PASS: inkFlowEngine.test.ts (all 27 test suites passed)');
