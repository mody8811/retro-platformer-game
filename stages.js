/* ============================================================
   RETRO PLATFORMER — STAGE DEFINITIONS (10 stages)
   Themes: meadow, desert, night, blossom, ice, jungle,
           cave, volcano, sky, cosmic
   Layout keys:
     pitRanges  [[a,b], ...] cols (2–3 wide)
     platforms  [[startCol, len, row], ...]  (row 8 or 9)
     mystery    [[startCol, len], ...]       (row 7)
     groundCoins[[a,b], ...]  rows of coins on the ground
     springs    [col, ...]    bounce pads
     spikes     [[a,b], ...]  ground spike strips
     checkpoints[col, ...]    checkpoint posts
     movers     [{axis, c1, c2, r1, r2, len, speed}]
     enemies    [{col, min, max, type, baseRow?}]
     enemySpeedMul, springPower
   ============================================================ */
(function (root) {
  'use strict';

  const COLS = 160;
  const ROWS = 12;
  const GROUND_ROW = 11;
  const CASTLE_COL = 152;
  const HAZARD_MIN = 10;
  const HAZARD_MAX = 124; // last column that may hold a ground hazard

  /* ---------------- tiny seeded RNG ---------------- */
  function mulberry32(a) {
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const rint = (rng, a, b) => a + Math.floor(rng() * (b - a + 1));

  /* ---------------- hand-authored stages 1–3 ---------------- */
  const BASE_STAGE = {
    springs: [],
    spikes: [],
    checkpoints: [],
    movers: [],
    springPower: 15.5
  };

  function walker(col, min, max) {
    return { col: col, min: min, max: max, type: 'walker' };
  }

  const HAND_STAGES = [
    {
      hud: '1-1',
      name: 'Sunny Meadow',
      theme: 'meadow',
      enemySpeedMul: 1,
      pitRanges: [[24, 25], [55, 56], [90, 91], [125, 126]],
      platforms: [[3, 3, 9], [28, 3, 9], [44, 2, 9], [62, 4, 9], [82, 3, 9], [100, 3, 9], [120, 3, 9], [138, 4, 9]],
      mystery: [[13, 2], [50, 3], [86, 2], [108, 3], [144, 2]],
      groundCoins: [[3, 6], [14, 17], [30, 34], [47, 50], [65, 69], [77, 81], [95, 99], [113, 117], [136, 140], [148, 151]],
      enemies: [
        walker(15, 7, 21), walker(33, 29, 42), walker(47, 44, 53), walker(64, 59, 73),
        walker(80, 75, 88), walker(101, 95, 112), walker(118, 114, 123), walker(137, 131, 148)
      ]
    },
    {
      hud: '1-2',
      name: 'Sunset Desert',
      theme: 'desert',
      enemySpeedMul: 1.3,
      pitRanges: [[20, 21], [40, 41], [60, 61], [88, 89], [110, 111], [128, 129]],
      platforms: [[2, 3, 9], [24, 3, 9], [43, 3, 9], [64, 4, 9], [83, 3, 9], [103, 3, 9], [122, 3, 9], [136, 4, 9]],
      mystery: [[12, 2], [34, 2], [52, 3], [76, 2], [98, 3], [118, 2], [142, 2]],
      groundCoins: [
        [2, 8], [10, 16], [22, 28], [30, 38], [44, 50],
        [54, 58], [62, 70], [74, 86], [90, 98], [100, 108],
        [114, 120], [123, 127], [131, 138], [142, 151]
      ],
      enemies: [
        walker(10, 4, 18), walker(29, 23, 38), walker(49, 44, 58), walker(70, 63, 86),
        walker(99, 91, 108), walker(120, 114, 127), walker(138, 131, 150)
      ],
      checkpoints: [43, 112]
    },
    {
      hud: '1-3',
      name: 'Starry Night Castle',
      theme: 'night',
      enemySpeedMul: 1.15,
      pitRanges: [[18, 19], [36, 37], [52, 53], [68, 69], [86, 87], [104, 105], [120, 121], [134, 135]],
      platforms: [[4, 3, 9], [22, 3, 9], [40, 3, 9], [56, 4, 9], [74, 3, 9], [92, 3, 9], [110, 3, 9], [126, 3, 9], [140, 4, 9]],
      mystery: [[14, 2], [32, 2], [48, 3], [64, 2], [80, 3], [98, 2], [116, 3], [138, 2]],
      groundCoins: [
        [4, 10], [12, 16], [22, 30], [40, 48], [56, 64],
        [74, 84], [92, 100], [110, 118], [125, 132], [140, 150]
      ],
      enemies: [
        walker(10, 3, 17), walker(28, 22, 35), walker(46, 40, 51), walker(62, 55, 67),
        walker(79, 72, 85), walker(97, 90, 103), walker(114, 107, 119), walker(128, 124, 133),
        walker(144, 137, 152)
      ],
      checkpoints: [38, 89]
    }
  ];

  /* ---------------- procedural stages 4–10 ---------------- */
  // counts grow steadily; `gimmicks` picks which extras are emphasised
  const GEN_CONFIGS = [
    { hud: '1-4',  name: 'Blossom Breeze',      theme: 'blossom', speed: 1.08, seed: 4104,
      pits: 5, pitMax: 2, spikes: 2, spikeMax: 2, springs: 2, checkpoints: 1,
      platforms: 9,  mystery: 6, walkers: 5, jumpers: 0, flyers: 0, hmovers: 0, vmovers: 1 },
    { hud: '1-5',  name: 'Frozen Peaks',        theme: 'ice',     speed: 1.14, seed: 5105,
      pits: 6, pitMax: 2, spikes: 3, spikeMax: 2, springs: 2, checkpoints: 1,
      platforms: 10, mystery: 6, walkers: 5, jumpers: 1, flyers: 1, hmovers: 0, vmovers: 2 },
    { hud: '1-6',  name: 'Jungle Rapids',       theme: 'jungle',  speed: 1.2,  seed: 6106,
      pits: 6, pitMax: 3, spikes: 4, spikeMax: 2, springs: 2, checkpoints: 2,
      platforms: 10, mystery: 7, walkers: 6, jumpers: 1, flyers: 2, hmovers: 2, vmovers: 1 },
    { hud: '1-7',  name: 'Deep Sea Cavern',     theme: 'cave',    speed: 1.26, seed: 7107,
      pits: 7, pitMax: 3, spikes: 5, spikeMax: 2, springs: 3, checkpoints: 2,
      platforms: 11, mystery: 7, walkers: 6, jumpers: 2, flyers: 2, hmovers: 2, vmovers: 2 },
    { hud: '1-8',  name: 'Volcano Forge',       theme: 'volcano', speed: 1.32, seed: 8108,
      pits: 7, pitMax: 3, spikes: 6, spikeMax: 3, springs: 3, checkpoints: 2,
      platforms: 12, mystery: 8, walkers: 7, jumpers: 2, flyers: 3, hmovers: 2, vmovers: 2 },
    { hud: '1-9',  name: 'Sky Kingdom',         theme: 'sky',     speed: 1.38, seed: 9109,
      pits: 8, pitMax: 3, spikes: 6, spikeMax: 3, springs: 4, checkpoints: 3,
      platforms: 12, mystery: 8, walkers: 7, jumpers: 3, flyers: 3, hmovers: 2, vmovers: 3 },
    { hud: '1-10', name: 'Cosmic Crown',        theme: 'cosmic',  speed: 1.45, seed: 10110,
      pits: 8, pitMax: 3, spikes: 7, spikeMax: 3, springs: 4, checkpoints: 3,
      platforms: 13, mystery: 9, walkers: 8, jumpers: 3, flyers: 4, hmovers: 3, vmovers: 3 }
  ];

  function genStage(cfg) {
    const rng = mulberry32(cfg.seed);
    // ground types: 'ground' | 'pit' | 'spike' | 'spring' | 'cp'
    const ground = new Array(COLS).fill('ground');

    function freeRange(a, b, pad) {
      if (a - pad < 1 || b + pad > COLS - 2) return false;
      for (let c = a - pad; c <= b + pad; c++) {
        if (ground[c] !== 'ground') return false;
      }
      return true;
    }
    function setRange(a, b, type, pad) {
      for (let c = a; c <= b; c++) ground[c] = type;
      for (let c = a - pad; c <= b + pad; c++) {
        if (c >= 0 && c < COLS && ground[c] === 'ground') ground[c] = 'pad';
      }
    }

    /* --- 1. checkpoints (spread over the level) --- */
    const checkpoints = [];
    const cpTargets = cfg.checkpoints === 1 ? [62] :
      cfg.checkpoints === 2 ? [46, 92] : [40, 76, 104];
    for (const t of cpTargets) {
      let placed = false;
      for (let d = 0; d < 26 && !placed; d++) {
        for (const s of [1, -1]) {
          const c = t + s * d;
          if (c >= HAZARD_MIN && c <= HAZARD_MAX && freeRange(c, c, 2)) {
            setRange(c, c, 'cp', 2);
            checkpoints.push(c);
            placed = true;
            break;
          }
        }
      }
    }

    /* --- 2. pits --- */
    const pitRanges = [];
    for (let i = 0; i < cfg.pits; i++) {
      for (let attempt = 0; attempt < 80; attempt++) {
        const len = rint(rng, 2, cfg.pitMax);
        const a = rint(rng, HAZARD_MIN, HAZARD_MAX - len + 1);
        const b = a + len - 1;
        if (!freeRange(a, b, 1)) continue;
        // keep pits separated from one another a little extra
        let ok = true;
        for (const [pa, pb] of pitRanges) {
          if (!(b + 2 < pa || a - 2 > pb)) { ok = false; break; }
        }
        if (!ok) continue;
        setRange(a, b, 'pit', 1);
        pitRanges.push([a, b]);
        break;
      }
    }
    pitRanges.sort((x, y) => x[0] - y[0]);

    /* --- 3. spikes --- */
    const spikes = [];
    for (let i = 0; i < cfg.spikes; i++) {
      for (let attempt = 0; attempt < 80; attempt++) {
        const len = rint(rng, 1, cfg.spikeMax);
        const a = rint(rng, HAZARD_MIN, HAZARD_MAX - len + 1);
        const b = a + len - 1;
        if (!freeRange(a, b, 2)) continue;
        setRange(a, b, 'spike', 1);
        spikes.push([a, b]);
        break;
      }
    }
    spikes.sort((x, y) => x[0] - y[0]);

    /* --- 4. springs (bounce pads) --- */
    const springs = [];
    for (let i = 0; i < cfg.springs; i++) {
      for (let attempt = 0; attempt < 80; attempt++) {
        const c = rint(rng, HAZARD_MIN, HAZARD_MAX);
        if (!freeRange(c, c, 1)) continue;
        setRange(c, c, 'spring', 1);
        springs.push(c);
        break;
      }
    }
    springs.sort((x, y) => x - y);

    /* --- 5. ground coins (3-on, 1-off rhythm on free ground) --- */
    const groundCoins = [];
    {
      let runStart = -1;
      for (let c = 1; c <= 150; c++) {
        const open = c >= 1 && c <= 150 && ground[c] === 'ground' && (c % 4) !== 0;
        if (open) {
          if (runStart < 0) runStart = c;
        } else if (runStart >= 0) {
          groundCoins.push([runStart, c - 1]);
          runStart = -1;
        }
      }
      if (runStart >= 0) groundCoins.push([runStart, 150]);
    }

    /* --- 6. static platforms (rows 8 & 9) --- */
    const platforms = [];
    const platAt = { 8: new Array(COLS).fill(0), 9: new Array(COLS).fill(0) };
    function platFree(row, a, b) {
      const arr = platAt[row];
      for (let c = a - 1; c <= b + 1; c++) {
        if (c < 0 || c >= COLS) continue;
        if (arr[c]) return false;
      }
      return true;
    }
    for (let i = 0; i < cfg.platforms; i++) {
      for (let attempt = 0; attempt < 40; attempt++) {
        const len = rint(rng, 2, 4);
        const row = rng() < 0.68 ? 9 : 8;
        const a = rint(rng, 6, 142 - len);
        const b = a + len - 1;
        if (!platFree(row, a, b)) continue;
        for (let c = a; c <= b; c++) platAt[row][c] = 1;
        platforms.push([a, len, row]);
        break;
      }
    }
    platforms.sort((x, y) => x[0] - y[0]);

    /* --- 7. mystery ? blocks (row 7) --- */
    const mystery = [];
    const mysAt = new Array(COLS).fill(0);
    for (let i = 0; i < cfg.mystery; i++) {
      for (let attempt = 0; attempt < 40; attempt++) {
        const len = rint(rng, 2, 3);
        const a = rint(rng, 8, 142 - len);
        const b = a + len - 1;
        let ok = true;
        for (let c = a - 1; c <= b + 1; c++) {
          if (c >= 0 && c < COLS && mysAt[c]) { ok = false; break; }
        }
        if (!ok) continue;
        for (let c = a; c <= b; c++) mysAt[c] = 1;
        mystery.push([a, len]);
        break;
      }
    }
    mystery.sort((x, y) => x[0] - y[0]);

    /* --- 8. moving platforms --- */
    const movers = [];
    // horizontal movers glide over wide pits
    let hmade = 0;
    const widePits = pitRanges.filter(([a, b]) => (b - a + 1) >= 2);
    // prefer 3-wide pits first
    widePits.sort((x, y) => (y[1] - y[0]) - (x[1] - x[0]));
    for (const [a, b] of widePits) {
      if (hmade >= cfg.hmovers) break;
      const len = 2;
      const c1 = Math.max(2, a - 1);
      const c2 = Math.min(COLS - 2 - len, b - 1);
      if (c2 <= c1) continue;
      movers.push({ axis: 'h', c1: c1, c2: c2, r1: 9, r2: 9, len: len, speed: 0.012 });
      hmade++;
    }
    // vertical lifts over clear ground columns
    let vmade = 0;
    for (let attempt = 0; attempt < 200 && vmade < cfg.vmovers; attempt++) {
      const c = rint(rng, HAZARD_MIN, HAZARD_MAX - 1);
      if (ground[c] !== 'ground' || ground[c + 1] !== 'ground') continue;
      let clash = false;
      for (const row of [8, 9]) {
        for (let k = c - 1; k <= c + 2; k++) {
          if (k >= 0 && k < COLS && platAt[row][k]) { clash = true; break; }
        }
      }
      for (let k = c - 1; k <= c + 2; k++) {
        if (k >= 0 && k < COLS && mysAt[k]) clash = true;
      }
      for (const m of movers) {
        if (m.axis === 'v' && Math.abs(m.c1 - c) < 4) clash = true;
        if (m.axis === 'h' && Math.abs(m.c1 - c) < 4) clash = true;
      }
      if (clash) continue;
      const top = rng() < 0.5 ? 5 : 6;
      movers.push({ axis: 'v', c1: c, c2: c, r1: top, r2: 9, len: 2, speed: 0.01 });
      vmade++;
    }

    /* --- 9. enemies --- */
    // build walkable ground segments (continuous 'ground' columns only)
    const segments = [];
    let segStart = -1;
    for (let c = 0; c <= COLS; c++) {
      const ok = c < COLS && ground[c] === 'ground';
      if (ok) {
        if (segStart < 0) segStart = c;
      } else if (segStart >= 0) {
        const s2 = Math.max(segStart, 3);
        const e2 = Math.min(c - 1, 150);
        if (e2 - s2 + 1 >= 7) segments.push([s2, e2]);
        segStart = -1;
      }
    }
    // split long segments into 7–12 wide patrol ranges
    const ranges = [];
    for (const [s, e] of segments) {
      let a = s;
      while (e - a + 1 >= 7) {
        const len = Math.min(rint(rng, 7, 12), e - a + 1);
        ranges.push([a, a + len - 1]);
        a += len + 2;
      }
    }
    // shuffle ranges so enemies spread out
    for (let i = ranges.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const t = ranges[i]; ranges[i] = ranges[j]; ranges[j] = t;
    }

    const enemies = [];
    for (let i = 0; i < cfg.walkers && ranges.length; i++) {
      const r = ranges[i % ranges.length];
      const col = rint(rng, r[0] + 1, r[1] - 1);
      enemies.push({ col: col, min: r[0], max: r[1], type: 'walker' });
    }
    for (let i = 0; i < cfg.jumpers && ranges.length; i++) {
      const r = ranges[(i + Math.floor(ranges.length / 2)) % ranges.length];
      const col = rint(rng, r[0] + 1, r[1] - 1);
      enemies.push({ col: col, min: r[0], max: r[1], type: 'jumper' });
    }
    for (let i = 0; i < cfg.flyers; i++) {
      const col = rint(rng, HAZARD_MIN, 138);
      const span = rint(rng, 2, 4);
      const min = Math.max(6, col - span);
      const max = Math.min(146 - 1, col + span);
      const baseRow = rint(rng, 5, 8);
      enemies.push({ col: col, min: min, max: max, type: 'flyer', baseRow: baseRow });
    }

    return {
      hud: cfg.hud,
      name: cfg.name,
      theme: cfg.theme,
      enemySpeedMul: cfg.speed,
      springPower: 15.5,
      pitRanges: pitRanges,
      platforms: platforms,
      mystery: mystery,
      groundCoins: groundCoins,
      springs: springs,
      spikes: spikes,
      checkpoints: checkpoints,
      movers: movers,
      enemies: enemies
    };
  }

  /* ---------------- assemble ---------------- */
  const STAGES = [];

  for (let i = 0; i < HAND_STAGES.length; i++) {
    STAGES.push(Object.assign({}, BASE_STAGE, HAND_STAGES[i]));
  }
  for (let i = 0; i < GEN_CONFIGS.length; i++) {
    STAGES.push(genStage(GEN_CONFIGS[i]));
  }

  root.RETRO_STAGES = {
    COLS: COLS,
    ROWS: ROWS,
    GROUND_ROW: GROUND_ROW,
    CASTLE_COL: CASTLE_COL,
    STAGES: STAGES
  };

  /* Node export for validation scripts (harmless in browsers) */
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = root.RETRO_STAGES;
  }
})(typeof window !== 'undefined' ? window : globalThis);