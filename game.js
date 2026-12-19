/* ============================================================
   RETRO PLATFORMER — Jana, Rayan & Elyas
   10-Stage Fullscreen Adventure
   Themes · Parallax · Moving Platforms · Springs · Spikes
   Checkpoints · Jumper & Flyer enemies · Touch Controls
   HTML5 Canvas + JavaScript + Web Audio API
   ============================================================ */

(() => {
  'use strict';

  /* ---------------- Canvas & world constants ---------------- */
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');

  const STAGE_DATA = window.RETRO_STAGES;
  const STAGES = STAGE_DATA.STAGES;
  const COLS = STAGE_DATA.COLS;
  const ROWS = STAGE_DATA.ROWS;
  const GROUND_ROW = STAGE_DATA.GROUND_ROW;
  const CASTLE_COL = STAGE_DATA.CASTLE_COL;

  const TILE = 40;
  const WORLD_W = COLS * TILE;  // 6400
  const WORLD_H = ROWS * TILE;  // 480
  const GROUND_Y = GROUND_ROW * TILE; // 440

  /* ---------------- View state (fullscreen, pixel-crisp) ---------------- */
  let viewW = 800;
  let viewH = 480;
  let viewTop = 0; // world-space y of the top edge of the screen (<= 0)

  function computeView() {
    const view = document.getElementById('game-view');
    const cssW = Math.max(1, view.clientWidth || window.innerWidth);
    const cssH = Math.max(1, view.clientHeight || window.innerHeight);
    const aspect = cssW / cssH;

    // Landscape shows the full 480-unit stage height. Tall/portrait screens
    // extend the view upward into more sky, keeping the visible width at
    // least 8 tiles (~320 world units) so the level stays playable.
    let vh = WORLD_H;
    let vw = vh * aspect;
    if (vw < 320) {
      vw = 320;
      vh = Math.round(vw / aspect);
    }
    vh = Math.min(vh, 1500);

    const wpx = Math.max(1, Math.round(vw));
    const hpx = Math.max(1, Math.round(vh));

    canvas.width = wpx;
    canvas.height = hpx;

    viewW = wpx;
    viewH = hpx;
    viewTop = WORLD_H - viewH;

    ctx.imageSmoothingEnabled = false;
    camX = clamp(camX, 0, Math.max(0, WORLD_W - viewW));
  }

  /* ---------------- Input ---------------- */
  const keys = Object.create(null);
  const BLOCKED_KEYS = new Set([
    'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space',
    'KeyW', 'KeyA', 'KeyS', 'KeyD'
  ]);

  window.addEventListener('keydown', (e) => {
    if (BLOCKED_KEYS.has(e.code)) e.preventDefault();
    keys[e.code] = true;
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });
  window.addEventListener('blur', () => { clearKeys(); });

  function clearKeys() {
    for (const k in keys) keys[k] = false;
    document.querySelectorAll('.touch-btn.pressed').forEach(b => b.classList.remove('pressed'));
  }

  /* ---------------- Touch controls ---------------- */
  const touchControlsEl = document.getElementById('touch-controls');
  const isTouchDevice =
    ('ontouchstart' in window) ||
    (navigator.maxTouchPoints || 0) > 0 ||
    (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);

  if (isTouchDevice) document.body.classList.add('touch-mode');

  function bindHoldButton(btn, code) {
    if (!btn) return;
    btn.tabIndex = -1;
    const press = (e) => {
      if (e) e.preventDefault();
      keys[code] = true;
      btn.classList.add('pressed');
      ensureAudio();
    };
    const release = (e) => {
      if (e) e.preventDefault();
      keys[code] = false;
      btn.classList.remove('pressed');
    };
    btn.addEventListener('touchstart', press, { passive: false });
    btn.addEventListener('touchend', release, { passive: false });
    btn.addEventListener('touchcancel', release, { passive: false });
    btn.addEventListener('mousedown', (e) => { if (e.button === 0) press(e); });
    btn.addEventListener('mouseup', (e) => { if (e.button === 0) release(e); });
    btn.addEventListener('mouseleave', () => {
      if (keys[code]) { keys[code] = false; btn.classList.remove('pressed'); }
    });
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  bindHoldButton(document.getElementById('btn-touch-left'), 'ArrowLeft');
  bindHoldButton(document.getElementById('btn-touch-right'), 'ArrowRight');
  bindHoldButton(document.getElementById('btn-touch-jump'), 'Space');

  // Stop page scroll / zoom while a run is active
  document.addEventListener('touchmove', (e) => {
    if (gameState === 'PLAYING' || gameState === 'CLEAR' || gameState === 'DYING') {
      e.preventDefault();
    }
  }, { passive: false });
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  canvas.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  function updateTouchUI() {
    const gameActive = document.getElementById('game-screen').classList.contains('active');
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    const show = gameActive && (isTouchDevice || coarse || window.innerWidth <= 860);
    touchControlsEl.classList.toggle('visible', show);
  }

  window.addEventListener('resize', () => {
    if (document.getElementById('game-screen').classList.contains('active')) computeView();
    updateTouchUI();
  });
  window.addEventListener('orientationchange', () => {
    setTimeout(() => {
      if (document.getElementById('game-screen').classList.contains('active')) computeView();
      updateTouchUI();
    }, 120);
  });

  /* ---------------- Audio (Web Audio API) ---------------- */
  let audioCtx = null;

  function ensureAudio() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
  }

  function tone(freq, opts = {}) {
    if (!audioCtx) return;
    const {
      type = 'square',
      dur = 0.12,
      vol = 0.12,
      delay = 0,
      endFreq = null
    } = opts;
    const t0 = audioCtx.currentTime + delay;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  const SFX = {
    jump: () => tone(320, { type: 'square', dur: 0.14, vol: 0.14, endFreq: 640 }),
    coin: () => {
      tone(988, { type: 'square', dur: 0.07, vol: 0.12 });
      tone(1319, { type: 'square', dur: 0.16, vol: 0.12, delay: 0.07 });
    },
    stomp: () => tone(210, { type: 'sawtooth', dur: 0.16, vol: 0.16, endFreq: 70 }),
    bump: () => tone(180, { type: 'square', dur: 0.09, vol: 0.12, endFreq: 120 }),
    boost: () => tone(220, { type: 'triangle', dur: 0.24, vol: 0.16, endFreq: 880 }),
    dash: () => tone(520, { type: 'triangle', dur: 0.1, vol: 0.1, endFreq: 900 }),
    spring: () => {
      tone(300, { type: 'triangle', dur: 0.2, vol: 0.16, endFreq: 820 });
      tone(600, { type: 'sine', dur: 0.12, vol: 0.06, delay: 0.05, endFreq: 1200 });
    },
    checkpoint: () => {
      tone(784, { type: 'square', dur: 0.1, vol: 0.12 });
      tone(1047, { type: 'square', dur: 0.2, vol: 0.12, delay: 0.09 });
    },
    die: () => {
      tone(420, { type: 'square', dur: 0.18, vol: 0.16, endFreq: 180 });
      tone(200, { type: 'square', dur: 0.38, vol: 0.16, delay: 0.18, endFreq: 60 });
    },
    win: () => {
      const melody = [523, 659, 784, 1047, 880, 1047, 1319, 1568];
      const lengths = [0.12, 0.12, 0.12, 0.18, 0.12, 0.12, 0.14, 0.34];
      let t = 0;
      melody.forEach((f, i) => {
        tone(f, { type: 'square', dur: lengths[i] + 0.06, vol: 0.13, delay: t });
        t += lengths[i];
      });
      tone(262, { type: 'triangle', dur: t, vol: 0.08 });
    }
  };

  /* ---------------- Characters & sprites ---------------- */
  const ASSET_PATHS = {
    jana: 'Assets/Jana.png',
    rayan: 'Assets/Rayan.png',
    elyas: 'Assets/Elyas.png'
  };

  const images = {};

  // Measured sprite-sheet geometry for the 2048x2048 sheets
  // (each sheet is 4 equal 512px-wide frames)
  const SPRITES = {
    jana:  { cropX: 24, cropY: 718, cropW: 448, cropH: 700, drawW: 37, drawH: 58 },
    rayan: { cropX: 40, cropY: 702, cropW: 426, cropH: 668, drawW: 37, drawH: 58 },
    elyas: { cropX: 16, cropY: 798, cropW: 434, cropH: 464, drawW: 54, drawH: 58 }
  };
  const SHEET_FRAME_W = 512;

  const CHARACTERS = {
    jana: {
      name: 'Jana',
      speed: 4.5,
      dashSpeed: 9,
      jump: -12.4,
      gravity: 0.72,
      maxFall: 15,
      dash: true,
      doubleJump: false,
      hover: false
    },
    rayan: {
      name: 'Rayan',
      speed: 3.6,
      dashSpeed: 3.6,
      jump: -15.2,
      gravity: 0.72,
      maxFall: 15,
      dash: false,
      doubleJump: false,
      hover: false
    },
    elyas: {
      name: 'Elyas',
      speed: 3.1,
      dashSpeed: 3.1,
      jump: -10.4,
      gravity: 0.5,
      maxFall: 8,
      dash: false,
      doubleJump: true,
      hover: true
    }
  };

  /* ---------------- Tiles ---------------- */
  const T = { EMPTY: 0, GROUND: 1, MYSTERY: 2, PLATFORM: 3, USED: 4 };

  /* ---------------- Theme palettes ---------------- */
  const THEMES = {
    meadow: {
      sky: [[0, '#5fb8ff'], [0.55, '#9ad9ff'], [1, '#d9f1ff']],
      pit: 'void',
      ambient: 'none',
      ground: { base: '#a9622d', line: '#8a4b1f', hi: '#c07a3f', top: '#3ea65a', topHi: '#54c974' },
      platform: { base: '#c9a26b', dark: '#8f6d3f', light: '#e6c48e' },
      used: { base: '#8a5a2c', dark: '#6d4520' },
      castle: { body: '#9a9ab5', inner: '#b6b6d1', mortar: 'rgba(90,90,120,0.55)', tower: '#8a8aa8', door: '#3a2a1a', win: '#2a2a44', winGlow: '#ffe066', flag: '#e2483d', pole: '#d7d7e6', knob: '#ffe066' }
    },
    desert: {
      sky: [[0, '#3b1f6b'], [0.42, '#a5476e'], [0.72, '#ff8f50'], [1, '#ffce7a']],
      pit: 'void',
      ambient: 'none',
      ground: { base: '#d9a35b', line: '#a9732f', hi: '#f0c27f', top: '#f6d28a', topHi: '#ffe6b0' },
      platform: { base: '#e0b06a', dark: '#9c6a30', light: '#f7d493' },
      used: { base: '#a06a34', dark: '#7a4f25' },
      castle: { body: '#c48a4a', inner: '#dfa861', mortar: 'rgba(120,78,28,0.5)', tower: '#b2773a', door: '#45270f', win: '#3a2210', winGlow: '#ffe066', flag: '#8f3fd0', pole: '#ecd9b0', knob: '#ffe066' }
    },
    night: {
      sky: [[0, '#030718'], [0.5, '#0a1238'], [1, '#1b2666']],
      pit: 'lava',
      ambient: 'none',
      ground: { base: '#363a58', line: '#232741', hi: '#4a5078', top: '#5b6191', topHi: '#7d84b5' },
      platform: { base: '#4a4f72', dark: '#2a2e4a', light: '#7d84b5', glow: 'rgba(110,231,255,0.75)' },
      used: { base: '#4a3a5a', dark: '#342844' },
      castle: { body: '#474c78', inner: '#5a6091', mortar: 'rgba(26,30,64,0.6)', tower: '#3b406b', door: '#17122e', win: '#111634', winGlow: '#9fe4ff', flag: '#ff4d8a', pole: '#c9cbe6', knob: '#9fb0ff' }
    },
    blossom: {
      sky: [[0, '#ffd3e8'], [0.5, '#ffb0d2'], [1, '#ffe4ef']],
      pit: 'void',
      ambient: 'petals',
      ground: { base: '#a05a6a', line: '#7a3f52', hi: '#c47c8a', top: '#ff9ac4', topHi: '#ffc2de' },
      platform: { base: '#e7b3c0', dark: '#b07182', light: '#ffd9e4' },
      used: { base: '#8f5560', dark: '#6e3d49' },
      castle: { body: '#d08aa0', inner: '#e8a9bb', mortar: 'rgba(120,60,80,0.5)', tower: '#bc7690', door: '#5a2a3a', win: '#4a1f30', winGlow: '#ffe066', flag: '#ff4f8b', pole: '#ffe0ec', knob: '#ffe066' }
    },
    ice: {
      sky: [[0, '#6fb7e8'], [0.5, '#bfe4ff'], [1, '#eefaff']],
      pit: 'void',
      ambient: 'snow',
      ground: { base: '#7fc0e8', line: '#5a94c0', hi: '#b8e4ff', top: '#eaf8ff', topHi: '#ffffff' },
      platform: { base: '#bfe8ff', dark: '#84b8d8', light: '#ffffff' },
      used: { base: '#7aa6c4', dark: '#5a809c' },
      castle: { body: '#8fbfdc', inner: '#b3d9ef', mortar: 'rgba(60,100,140,0.5)', tower: '#7aa9c8', door: '#2a4a60', win: '#1c3348', winGlow: '#aef3ff', flag: '#3fb0ff', pole: '#e6f6ff', knob: '#ffffff' }
    },
    jungle: {
      sky: [[0, '#0b2a1f'], [0.5, '#164a33'], [1, '#2f7a4e']],
      pit: 'water',
      ambient: 'fireflies',
      ground: { base: '#5d6b2f', line: '#3f4a1d', hi: '#7f9147', top: '#49b35a', topHi: '#6fe07f' },
      platform: { base: '#8a6a3a', dark: '#5c4522', light: '#b08a54' },
      used: { base: '#54602a', dark: '#3c451d' },
      castle: { body: '#8a7a4a', inner: '#a6965f', mortar: 'rgba(60,50,20,0.5)', tower: '#7a6a3e', door: '#3a2c14', win: '#2a240f', winGlow: '#ffe066', flag: '#3ede6a', pole: '#e0d2a2', knob: '#ffe066' }
    },
    cave: {
      sky: [[0, '#020a14'], [0.5, '#06182a'], [1, '#0d2b45']],
      pit: 'water',
      ambient: 'drips',
      ground: { base: '#3a4a5e', line: '#25303f', hi: '#5a7187', top: '#5b7a95', topHi: '#88b3d1' },
      platform: { base: '#41566d', dark: '#263442', light: '#6f8fa8', glow: 'rgba(110,231,255,0.5)' },
      used: { base: '#354455', dark: '#232f3d' },
      castle: { body: '#43566b', inner: '#566e88', mortar: 'rgba(20,30,45,0.6)', tower: '#37485b', door: '#141f2c', win: '#0e1a28', winGlow: '#7fe6ff', flag: '#39d0e0', pole: '#c8dbe8', knob: '#9fe8ff' }
    },
    volcano: {
      sky: [[0, '#140609'], [0.46, '#35100e'], [0.78, '#7a2412'], [1, '#d8561f']],
      pit: 'lava',
      ambient: 'embers',
      ground: { base: '#3a2424', line: '#241414', hi: '#5c3a36', top: '#7a3b2a', topHi: '#ff7a3a' },
      platform: { base: '#4a2c28', dark: '#2a1715', light: '#7a4a40', glow: 'rgba(255,120,40,0.65)' },
      used: { base: '#352020', dark: '#221313' },
      castle: { body: '#4a2e2a', inner: '#623c35', mortar: 'rgba(20,8,6,0.6)', tower: '#3e2521', door: '#190b09', win: '#1c0d0a', winGlow: '#ff9a3a', flag: '#ff5a1e', pole: '#d6a08f', knob: '#ffb066' }
    },
    sky: {
      sky: [[0, '#2f8fe8'], [0.5, '#7cc4ff'], [1, '#dff3ff']],
      pit: 'void',
      ambient: 'none',
      ground: { base: '#c8d6ef', line: '#9aaacb', hi: '#e9f2ff', top: '#ffffff', topHi: '#ffffff' },
      platform: { base: '#e9f2ff', dark: '#b7c7e3', light: '#ffffff' },
      used: { base: '#b3c2dd', dark: '#8fa0c0' },
      castle: { body: '#b9c9e6', inner: '#d7e4f7', mortar: 'rgba(100,120,170,0.45)', tower: '#a6b8d9', door: '#4a5b7a', win: '#34435f', winGlow: '#fff3a8', flag: '#ffd93b', pole: '#ffffff', knob: '#ffe066' }
    },
    cosmic: {
      sky: [[0, '#050318'], [0.5, '#12093a'], [1, '#2a1266']],
      pit: 'void',
      ambient: 'none',
      ground: { base: '#3c2a63', line: '#241845', hi: '#5c4691', top: '#a679ff', topHi: '#d6b3ff' },
      platform: { base: '#4a357a', dark: '#2c1e4f', light: '#8d6be0', glow: 'rgba(214,179,255,0.7)' },
      used: { base: '#3a2a5c', dark: '#251a3f' },
      castle: { body: '#3e2f6b', inner: '#52418a', mortar: 'rgba(15,8,35,0.6)', tower: '#34265c', door: '#120a28', win: '#100a22', winGlow: '#c8a2ff', flag: '#b06bff', pole: '#cfc3ef', knob: '#e0d0ff' }
    }
  };

  function themeOf(stage) {
    return THEMES[stage.theme] || THEMES.meadow;
  }

  /* ---------------- Game state ---------------- */
  let gameState = 'SELECT'; // SELECT | PLAYING | CLEAR | DYING | WIN | OVER
  let selectedChar = null;
  let coins = 0;
  let score = 0;
  let lives = 3;
  let stageIndex = 0;

  let level = null; // { grid, coinSpots, stage, cpActive }
  let player = null;
  let enemies = [];
  let coinObjects = [];
  let movers = [];
  let particles = [];
  let bumps = [];
  let springAnims = [];
  let camX = 0;
  let lastTime = 0;
  let time = 0;
  let rafId = 0;
  let loopGen = 0;

  let bannerTimer = 0;
  let clearTimer = 0;
  let deathTimer = 0;
  let overTimer = 0;

  let spawnPoint = { x: 70, y: GROUND_Y - 44 };

  /* ---------------- Helpers ---------------- */
  function isSolid(c, r) {
    if (c < 0 || c >= COLS) return true;
    if (r < 0 || r >= ROWS) return false;
    const t = level.grid[r][c];
    return t === T.GROUND || t === T.MYSTERY || t === T.USED;
  }

  function aabb(ax, ay, aw, ah, bx, by, bw, bh) {
    return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
  }

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function clampInt(v, lo, hi) { v = Math.round(v); return clamp(v, lo, hi); }
  function wrap(x, period) { return ((x % period) + period) % period; }
  function hash(k) {
    const s = Math.sin(k * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
  }
  function eachSpaced(spacing, layer, fn) {
    const k0 = Math.floor(layer / spacing) - 1;
    const k1 = Math.ceil((layer + viewW) / spacing) + 1;
    for (let k = k0; k <= k1; k++) fn(k * spacing - layer, k);
  }

  function isSpringCol(c) {
    const s = level && level.stage && level.stage.springs;
    return !!s && s.indexOf(c) !== -1;
  }

  /* ---------------- Star field (night / cosmic) ---------------- */
  const stars = [];
  for (let i = 0; i < 150; i++) {
    stars.push({
      nx: Math.random(),
      ny: Math.random(),
      r: Math.random() < 0.85 ? 1 + Math.random() * 1.2 : 2 + Math.random() * 1.3,
      phase: Math.random() * Math.PI * 2,
      speed: 0.5 + Math.random() * 1.5,
      c: Math.random() < 0.25 ? '#cfe4ff' : '#ffffff'
    });
  }

  /* ---------------- Ambient particles (per theme) ---------------- */
  let ambient = [];
  let ambientType = 'none';

  function initAmbient(theme) {
    ambientType = THEMES[theme] ? THEMES[theme].ambient : 'none';
    ambient = [];
    if (ambientType === 'none') return;
    const count = ambientType === 'fireflies' ? 22 : (ambientType === 'embers' ? 36 : 44);
    for (let i = 0; i < count; i++) {
      ambient.push({
        nx: Math.random(),
        ny: Math.random(),
        phase: Math.random() * Math.PI * 2,
        size: 1.5 + Math.random() * 2.5,
        sp: 0.6 + Math.random() * 0.9
      });
    }
  }

  function updateAmbient(f) {
    if (ambientType === 'none') return;
    for (const a of ambient) {
      a.phase += 0.02 * f;
      if (ambientType === 'petals') {
        a.nx += (0.00045 * a.sp + Math.sin(a.phase) * 0.0006) * f;
        a.ny += 0.00075 * a.sp * f;
      } else if (ambientType === 'snow') {
        a.nx += Math.sin(a.phase * 0.8) * 0.00035 * f;
        a.ny += 0.0007 * a.sp * f;
      } else if (ambientType === 'fireflies') {
        a.nx += Math.sin(a.phase + time * 0.01) * 0.0004 * f;
        a.ny += Math.cos(a.phase * 1.3) * 0.0003 * f;
      } else if (ambientType === 'drips') {
        a.ny += 0.0018 * a.sp * f;
      } else if (ambientType === 'embers') {
        a.nx += Math.sin(a.phase) * 0.0005 * f;
        a.ny -= 0.0008 * a.sp * f;
      }
      a.nx = wrap(a.nx, 1);
      a.ny = wrap(a.ny, 1);
    }
  }

  /* ---------------- Player ---------------- */
  class Player {
    constructor(charKey) {
      this.charKey = charKey;
      this.cfg = CHARACTERS[charKey];
      this.w = charKey === 'elyas' ? 38 : 30;
      this.h = charKey === 'elyas' ? 38 : 44;
      this.reset();
    }

    reset() {
      this.x = 70;
      this.y = (GROUND_ROW * TILE) - this.h;
      this.vx = 0;
      this.vy = 0;
      this.onGround = true;
      this.facing = 1;
      this.animTime = 0;
      this.frame = 0;
      this.prevJump = false;
      this.hoverAvail = true;
      this.hovering = false;
      this.boosting = 0;
      this.boostFx = 0;
      this.jumpCut = false;
      this.dashTimer = 0;
      this.dashCooldown = 0;
      this.dead = false;
      this.won = false;
      this.standingOn = null;
    }

    update(f) {
      if (this.dead || this.won) return;

      const cfg = this.cfg;

      /* --- ride moving platforms from last frame --- */
      if (this.standingOn) {
        const m = this.standingOn;
        this.x += m.dx;
        this.y += m.dy;
      }

      /* --- horizontal input --- */
      let moveDir = 0;
      if (keys['ArrowLeft'] || keys['KeyA']) moveDir = -1;
      if (keys['ArrowRight'] || keys['KeyD']) moveDir = 1;
      if (moveDir !== 0) this.facing = moveDir;

      /* --- dash (Jana) --- */
      const wantDash = keys['ShiftLeft'] || keys['ShiftRight'];
      if (cfg.dash && wantDash && this.dashCooldown <= 0 && moveDir !== 0) {
        this.dashTimer = 11;
        this.dashCooldown = 48;
        SFX.dash();
      }
      if (this.dashCooldown > 0) this.dashCooldown -= f;
      if (this.dashTimer > 0) this.dashTimer -= f;

      if (this.dashTimer > 0) {
        this.vx = this.facing * cfg.dashSpeed;
      } else {
        this.vx = moveDir * cfg.speed;
      }

      /* --- jump --- */
      const wantJump = keys['Space'] || keys['ArrowUp'] || keys['KeyW'];

      if (wantJump && !this.prevJump) {
        if (this.onGround) {
          this.vy = cfg.jump;
          this.onGround = false;
          this.jumpCut = false;
          this.standingOn = null;
          SFX.jump();
        } else if (cfg.doubleJump && this.hoverAvail) {
          this.vy = cfg.jump * 0.85;
          this.hoverAvail = false;
          this.jumpCut = false;
          this.boostFx = 22;
          SFX.boost();
        }
      }

      // variable jump height
      if (!wantJump && this.prevJump && this.vy < -5 && !this.jumpCut) {
        this.vy *= 0.55;
        this.jumpCut = true;
      }
      this.prevJump = wantJump;

      /* --- hover (Elyas) --- */
      this.hovering = false;
      if (cfg.hover && !this.onGround && wantJump && this.vy > 0) {
        if (this.vy > 1.5) {
          this.vy = 1.5;
          this.hovering = true;
        }
      }

      /* --- gravity --- */
      const g = this.hovering ? cfg.gravity * 0.25 : cfg.gravity;
      this.vy += g * f;
      if (this.vy > cfg.maxFall) this.vy = cfg.maxFall;

      /* --- move & collide --- */
      this.moveX(this.vx * f);
      this.onGround = false;
      this.standingOn = null;
      this.moveY(this.vy * f);

      /* --- bounds --- */
      if (this.x < 0) this.x = 0;

      /* --- fall into pit / lava / water --- */
      if (this.y + this.h > GROUND_Y + 36 || this.y > WORLD_H + 80) {
        this.die();
        return;
      }

      /* --- reach castle / flag at end of stage --- */
      if (this.x + this.w > CASTLE_COL * TILE) {
        this.win();
        return;
      }

      /* --- animation --- */
      this.animTime += f;
      if (!this.onGround) {
        this.frame = 3;
      } else if (this.vx !== 0) {
        const spd = this.dashTimer > 0 ? 4 : 8;
        this.frame = 1 + (Math.floor(this.animTime / spd) % 2);
      } else {
        this.frame = 0;
      }

      if (this.boostFx > 0) this.boostFx -= f;
      if (this.boosting > 0) this.boosting -= f;

      // boost trail particles
      if (this.boostFx > 0 && Math.random() < 0.6) {
        particles.push({
          x: this.x + this.w / 2 + (Math.random() - 0.5) * 16,
          y: this.y + this.h + 6,
          vx: (Math.random() - 0.5) * 1.4,
          vy: 1.5 + Math.random() * 1.6,
          life: 26,
          maxLife: 26,
          color: Math.random() < 0.5 ? '#ffb347' : '#ff6b35',
          size: 4 + Math.random() * 3
        });
      }
    }

    moveX(dx) {
      this.x += dx;
      const top = Math.floor(this.y / TILE);
      const bottom = Math.floor((this.y + this.h - 1) / TILE);

      if (dx > 0) {
        const c = Math.floor((this.x + this.w - 1) / TILE);
        for (let r = top; r <= bottom; r++) {
          if (isSolid(c, r)) {
            this.x = c * TILE - this.w;
            this.vx = 0;
            break;
          }
        }
      } else if (dx < 0) {
        const c = Math.floor(this.x / TILE);
        for (let r = top; r <= bottom; r++) {
          if (isSolid(c, r)) {
            this.x = (c + 1) * TILE;
            this.vx = 0;
            break;
          }
        }
      }
    }

    moveY(dy) {
      this.y += dy;
      const left = Math.floor(this.x / TILE);
      const right = Math.floor((this.x + this.w - 1) / TILE);
      let landedRow = -1;
      let landedCol = -1;

      if (dy > 0) {
        const prevBottom = this.y + this.h - dy;
        const r = Math.floor((this.y + this.h) / TILE);
        for (let c = left; c <= right; c++) {
          if (c < 0 || c >= COLS || r < 0 || r >= ROWS) continue;
          const t = level.grid[r][c];
          const solid = (t === T.GROUND || t === T.MYSTERY || t === T.USED);
          const platform = (t === T.PLATFORM && prevBottom <= r * TILE + 4);
          if (solid || platform) {
            this.y = r * TILE - this.h;
            this.vy = 0;
            this.onGround = true;
            this.hoverAvail = true;
            landedRow = r;
            landedCol = c;
            break;
          }
        }

        // moving platforms (one-way, from above)
        if (!this.onGround) {
          for (const m of movers) {
            if (this.x + this.w <= m.x || this.x >= m.x + m.w) continue;
            const bottom = this.y + this.h;
            if (bottom >= m.y && prevBottom <= m.y + 10 && this.vy >= 0) {
              this.y = m.y - this.h;
              this.vy = 0;
              this.onGround = true;
              this.hoverAvail = true;
              this.standingOn = m;
              break;
            }
          }
        }

        // spring pads launch the player
        if (this.onGround && landedRow === GROUND_ROW && isSpringCol(landedCol)) {
          const power = (level.stage.springPower || 15.5);
          this.vy = -power;
          this.onGround = false;
          this.hoverAvail = true;
          springAnims.push({ col: landedCol, t: 1 });
          SFX.spring();
        }
      } else if (dy < 0) {
        const r = Math.floor(this.y / TILE);
        for (let c = left; c <= right; c++) {
          if (isSolid(c, r)) {
            this.y = (r + 1) * TILE;
            this.vy = 0;
            if (level.grid[r][c] === T.MYSTERY) {
              this.bumpBlock(c, r);
            }
            break;
          }
        }
      }
    }

    bumpBlock(c, r) {
      level.grid[r][c] = T.USED;
      bumps.push({ c, r, t: 1 });
      score += 100;
      coins++;
      SFX.bump();
      SFX.coin();
      updateHUD();
      for (let i = 0; i < 8; i++) {
        particles.push({
          x: c * TILE + TILE / 2,
          y: r * TILE,
          vx: (Math.random() - 0.5) * 2.4,
          vy: -Math.random() * 2.6 - 0.6,
          life: 28,
          maxLife: 28,
          color: '#ffe066',
          size: 3 + Math.random() * 2
        });
      }
    }

    die() {
      if (this.dead || this.won) return;
      this.dead = true;
      this.standingOn = null;
      SFX.die();
      lives = Math.max(0, lives - 1);
      updateHUD();

      const gen = loopGen;
      clearTimeout(deathTimer);
      clearTimeout(overTimer);

      if (lives <= 0) {
        gameState = 'OVER';
        overTimer = setTimeout(() => {
          overTimer = 0;
          if (gen !== loopGen) return;
          document.getElementById('gameover-stage').textContent = STAGES[stageIndex].hud;
          document.getElementById('gameover-coins').textContent = coins;
          document.getElementById('gameover-score').textContent = score;
          switchScreen('gameover-screen');
        }, 700);
      } else {
        gameState = 'DYING';
        deathTimer = setTimeout(() => {
          deathTimer = 0;
          if (gen !== loopGen || lives <= 0) return;
          respawnPlayer();
        }, 700);
      }
    }

    win() {
      if (this.won || this.dead) return;
      this.won = true;
      gameState = 'CLEAR';
      showStageClear();
    }

    draw() {
      const img = images[this.charKey];
      if (!img) return;
      const sp = SPRITES[this.charKey];

      const dx = Math.round(this.x + this.w / 2 - sp.drawW / 2);
      const dy = Math.round(this.y + this.h - sp.drawH + 6);

      ctx.save();
      if (this.facing < 0) {
        ctx.translate(dx + sp.drawW, dy);
        ctx.scale(-1, 1);
      } else {
        ctx.translate(dx, dy);
      }
      ctx.drawImage(
        img,
        this.frame * SHEET_FRAME_W + sp.cropX,
        sp.cropY,
        sp.cropW,
        sp.cropH,
        0,
        0,
        sp.drawW,
        sp.drawH
      );
      ctx.restore();
    }
  }

  /* ---------------- Enemies ---------------- */
  class Enemy {
    constructor(spec, speedMul = 1) {
      this.type = spec.type || 'walker';
      this.w = this.type === 'flyer' ? 36 : 32;
      this.h = this.type === 'flyer' ? 28 : 30;
      this.x = spec.col * TILE;
      this.minX = spec.min * TILE;
      this.maxX = (spec.max + 1) * TILE - this.w;
      this.dir = Math.random() < 0.5 ? -1 : 1;
      this.speed = 1.15 * speedMul * (this.type === 'jumper' ? 0.85 : 1);
      this.dead = false;
      this.squash = 0;
      this.anim = Math.random() * Math.PI * 2;
      this.vy = 0;
      this.baseRow = spec.baseRow || 6;

      if (this.type === 'flyer') {
        this.baseY = this.baseRow * TILE;
        this.y = this.baseY;
      } else {
        this.y = GROUND_Y - this.h;
      }
    }

    update(f) {
      if (this.dead) {
        if (this.squash > 0) this.squash -= f;
        return;
      }
      this.x += this.dir * this.speed * f;
      if (this.x <= this.minX) { this.x = this.minX; this.dir = 1; }
      if (this.x >= this.maxX) { this.x = this.maxX; this.dir = -1; }
      this.anim += f;

      if (this.type === 'jumper') {
        this.vy += 0.62 * f;
        this.y += this.vy * f;
        if (this.y >= GROUND_Y - this.h) {
          this.y = GROUND_Y - this.h;
          this.vy = -9.6;
        }
      } else if (this.type === 'flyer') {
        this.y = this.baseY + Math.sin(this.anim * 0.045) * 24;
      }
    }

    draw() {
      if (this.dead && this.squash <= 0) return;
      const x = Math.round(this.x);
      const squashed = this.dead;
      const h = squashed ? this.h * 0.4 : this.h;
      const y = this.y + (this.h - h);

      if (this.type === 'flyer') {
        const flap = Math.sin(time * 0.35 + this.anim) * 8;
        ctx.fillStyle = '#b46a9a';
        ctx.beginPath();
        ctx.moveTo(x + 4, y + 12);
        ctx.lineTo(x - 10, y + 2 + flap);
        ctx.lineTo(x + 8, y + 20);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(x + this.w - 4, y + 12);
        ctx.lineTo(x + this.w + 10, y + 2 + flap);
        ctx.lineTo(x + this.w - 8, y + 20);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#8a3cb4';
        ctx.fillRect(x + 4, y + 6, this.w - 8, h - 8);
        ctx.fillStyle = '#5e2380';
        ctx.fillRect(x + 4, y + h - 6, this.w - 8, 4);

        if (!squashed) {
          ctx.fillStyle = '#fff';
          ctx.fillRect(x + 9, y + 11, 7, 7);
          ctx.fillRect(x + this.w - 16, y + 11, 7, 7);
          ctx.fillStyle = '#1a1a1a';
          ctx.fillRect(x + 12, y + 13, 3, 4);
          ctx.fillRect(x + this.w - 13, y + 13, 3, 4);
        } else {
          ctx.fillStyle = '#fff';
          ctx.fillRect(x + 10, y + 3, 5, 3);
          ctx.fillRect(x + this.w - 15, y + 3, 5, 3);
        }
        return;
      }

      // shadow
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(x + 3, GROUND_Y - 4, this.w - 6, 4);

      if (this.type === 'jumper') {
        const sq = this.vy > 0 ? 1 : 0.86;
        const hh = h * sq;
        ctx.fillStyle = '#3dba5a';
        ctx.fillRect(x + 2, this.y + this.h - hh, this.w - 4, hh);
        ctx.fillStyle = '#278a3e';
        ctx.fillRect(x + 2, this.y + this.h - 6, this.w - 4, 5);
        if (!squashed) {
          ctx.fillStyle = '#fff';
          ctx.fillRect(x + 8, this.y + this.h - hh + 7, 7, 7);
          ctx.fillRect(x + this.w - 15, this.y + this.h - hh + 7, 7, 7);
          ctx.fillStyle = '#111';
          ctx.fillRect(x + 11, this.y + this.h - hh + 9, 3, 4);
          ctx.fillRect(x + this.w - 12, this.y + this.h - hh + 9, 3, 4);
        } else {
          ctx.fillStyle = '#fff';
          ctx.fillRect(x + 8, y + 3, 6, 3);
          ctx.fillRect(x + 18, y + 3, 6, 3);
        }
        return;
      }

      // walker (classic red)
      ctx.fillStyle = '#e2483d';
      ctx.fillRect(x, y, this.w, h);
      ctx.fillStyle = '#a92c22';
      ctx.fillRect(x, y + h - 6, this.w, 6);

      if (!squashed) {
        ctx.fillStyle = '#5a1a14';
        const foot = Math.sin(this.anim * 0.25) > 0 ? 0 : 4;
        ctx.fillRect(x + 3, y + h - 3, 8, 4);
        ctx.fillRect(x + this.w - 11 - foot, y + h - 3, 8, 4);

        const eyeOff = this.dir > 0 ? this.w - 12 : 4;
        ctx.fillStyle = '#fff';
        ctx.fillRect(x + eyeOff, y + 7, 8, 8);
        ctx.fillStyle = '#1a1a1a';
        const pupilOff = this.dir > 0 ? x + eyeOff + 4 : x + eyeOff + 1;
        ctx.fillRect(pupilOff, y + 9, 3, 4);

        ctx.fillStyle = '#7a1a12';
        ctx.fillRect(x + eyeOff - 1, y + 5, 10, 2);
      } else {
        ctx.fillStyle = '#fff';
        ctx.fillRect(x + 8, y + 4, 6, 3);
        ctx.fillRect(x + 18, y + 4, 6, 3);
      }
    }
  }

  /* ---------------- Coins ---------------- */
  class Coin {
    constructor(c, r) {
      this.x = c * TILE + TILE / 2;
      this.y = r * TILE + TILE / 2;
      this.size = 12;
      this.collected = false;
      this.phase = Math.random() * Math.PI * 2;
    }

    update(f) {
      this.phase += 0.09 * f;
    }

    draw() {
      if (this.collected) return;
      const wobble = Math.abs(Math.cos(this.phase));
      const rx = Math.max(3, this.size * wobble);
      const bob = Math.sin(this.phase * 0.6) * 2;

      ctx.save();
      ctx.translate(this.x, this.y + bob);

      ctx.fillStyle = '#ffd93b';
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, this.size, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#c9920a';
      ctx.lineWidth = 2;
      ctx.stroke();

      if (rx > 4) {
        ctx.fillStyle = '#fff3a8';
        ctx.beginPath();
        ctx.ellipse(-rx * 0.3, -this.size * 0.3, rx * 0.3, this.size * 0.34, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  /* ---------------- Moving platforms ---------------- */
  class Mover {
    constructor(spec) {
      this.axis = spec.axis;
      this.len = spec.len;
      this.w = spec.len * TILE;
      this.x = spec.c1 * TILE;
      this.y = spec.r1 * TILE;
      this.x1 = spec.c1 * TILE;
      this.y1 = spec.r1 * TILE;
      this.x2 = spec.c2 * TILE;
      this.y2 = spec.r2 * TILE;
      this.speed = spec.speed || 0.012;
      this.mapT = Math.random();
      this.dir = 1;
      this.dx = 0;
      this.dy = 0;
    }

    update(f) {
      const bx = this.x, by = this.y;
      this.mapT += this.dir * this.speed * f;
      if (this.mapT >= 1) { this.mapT = 1; this.dir = -1; }
      if (this.mapT <= 0) { this.mapT = 0; this.dir = 1; }
      const ease = 0.5 - 0.5 * Math.cos(this.mapT * Math.PI);
      this.x = this.x1 + (this.x2 - this.x1) * ease;
      this.y = this.y1 + (this.y2 - this.y1) * ease;
      this.dx = this.x - bx;
      this.dy = this.y - by;
    }

    draw() {
      const th = THEMES[STAGES[stageIndex].theme] || THEMES.meadow;
      const x = Math.round(this.x);
      const y = Math.round(this.y);
      ctx.fillStyle = th.platform.base;
      ctx.fillRect(x, y, this.w, 16);
      ctx.fillStyle = th.platform.dark;
      ctx.fillRect(x, y + 12, this.w, 5);
      ctx.fillStyle = th.platform.light;
      ctx.fillRect(x + 2, y + 2, this.w - 4, 5);
      if (th.platform.glow) {
        ctx.fillStyle = th.platform.glow;
        ctx.fillRect(x, y, this.w, 2);
      }
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      for (let i = 0; i < this.len; i++) {
        ctx.fillRect(x + i * TILE + TILE / 2 - 2, y + 8, 4, 4);
      }
    }
  }

  /* ---------------- HUD ---------------- */
  function updateHUD() {
    const charName = player ? player.cfg.name : (selectedChar ? CHARACTERS[selectedChar].name : '');
    document.getElementById('hud-char').textContent = charName;
    document.getElementById('hud-stage').textContent = STAGES[stageIndex].hud;
    document.getElementById('hud-coins').textContent = coins;
    document.getElementById('hud-score').textContent = score;
    document.getElementById('hud-lives').textContent = lives > 0 ? '♥'.repeat(lives) : '—';
  }

  /* ---------------- Level building ---------------- */
  function buildLevel(stage) {
    const grid = [];
    for (let r = 0; r < ROWS; r++) grid.push(new Array(COLS).fill(T.EMPTY));

    for (let c = 0; c < COLS; c++) grid[GROUND_ROW][c] = T.GROUND;

    for (const [a, b] of (stage.pitRanges || [])) {
      for (let c = a; c <= b; c++) {
        if (c >= 0 && c < COLS) grid[GROUND_ROW][c] = T.EMPTY;
      }
    }
    for (const [a, b] of (stage.spikes || [])) {
      for (let c = a; c <= b; c++) {
        if (c >= 0 && c < COLS) grid[GROUND_ROW][c] = T.GROUND;
      }
    }

    for (const p of (stage.platforms || [])) {
      const start = p[0], len = p[1], row = p[2] || 9;
      for (let i = 0; i < len; i++) {
        const c = start + i;
        if (c >= 0 && c < COLS) grid[row][c] = T.PLATFORM;
      }
    }

    for (const [start, len] of (stage.mystery || [])) {
      for (let i = 0; i < len; i++) {
        const c = start + i;
        if (c >= 0 && c < COLS) grid[7][c] = T.MYSTERY;
      }
    }

    const coinSpots = [];
    for (const [a, b] of (stage.groundCoins || [])) {
      for (let c = a; c <= b; c++) {
        if (c < 0 || c >= COLS) continue;
        if (grid[GROUND_ROW][c] !== T.GROUND) continue;
        coinSpots.push([c, 10]);
      }
    }
    for (const p of (stage.platforms || [])) {
      const start = p[0], len = p[1], row = p[2] || 9;
      for (let i = 0; i < len; i++) {
        const c = start + i;
        if (c < 0 || c >= COLS) continue;
        // don't hide platform coins inside mystery blocks above them
        if (row - 1 >= 0 && grid[row - 1][c] === T.MYSTERY) continue;
        coinSpots.push([c, row - 1]);
      }
    }

    return { grid, coinSpots };
  }

  /* ---------------- Stage flow ---------------- */
  function clearAllTimers() {
    clearTimeout(bannerTimer);
    clearTimeout(clearTimer);
    clearTimeout(deathTimer);
    clearTimeout(overTimer);
    bannerTimer = clearTimer = deathTimer = overTimer = 0;
  }

  function hideStageOverlays() {
    const bannerEl = document.getElementById('stage-banner');
    const clearEl = document.getElementById('stage-clear');
    if (bannerEl) bannerEl.classList.remove('show');
    if (clearEl) clearEl.classList.remove('show');
  }

  function showStageBanner(text) {
    const bannerEl = document.getElementById('stage-banner');
    if (!bannerEl) return;
    bannerEl.textContent = text;
    bannerEl.classList.add('show');
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => {
      bannerTimer = 0;
      bannerEl.classList.remove('show');
    }, 1900);
  }

  function showStageClear() {
    const isLast = stageIndex === STAGES.length - 1;
    const clearEl = document.getElementById('stage-clear');
    const sub = document.getElementById('stage-clear-sub');
    const nextStage = STAGES[stageIndex + 1];
    sub.textContent = isLast
      ? 'ALL 10 STAGES COMPLETE!'
      : `NEXT: STAGE ${nextStage.hud} · ${nextStage.name}`;
    clearEl.classList.add('show');
    SFX.win();

    const gen = loopGen;
    clearTimeout(clearTimer);
    clearTimer = setTimeout(() => {
      clearTimer = 0;
      if (gen !== loopGen || gameState !== 'CLEAR') return;
      clearEl.classList.remove('show');
      if (!isLast) {
        startStage(stageIndex + 1);
      } else {
        gameState = 'WIN';
        showWinScreen();
      }
    }, 1900);
  }

  function resetStageObjects() {
    const stage = STAGES[stageIndex];
    const built = buildLevel(stage);
    level = { grid: built.grid, coinSpots: built.coinSpots, stage: stage, cpActive: {}, theme: stage.theme };
    coinObjects = built.coinSpots.map(([c, r]) => new Coin(c, r));
    enemies = stage.enemies.map(spec => new Enemy(spec, stage.enemySpeedMul));
    movers = (stage.movers || []).map(spec => new Mover(spec));
    particles = [];
    bumps = [];
    springAnims = [];
  }

  function startStage(idx) {
    stageIndex = clampInt(idx, 0, STAGES.length - 1);
    resetStageObjects();
    camX = 0;
    player = new Player(selectedChar);
    spawnPoint = { x: 70, y: GROUND_Y - 44 };
    initAmbient(STAGES[stageIndex].theme);
    hideStageOverlays();
    gameState = 'PLAYING';
    updateHUD();
    showStageBanner(`STAGE ${STAGES[stageIndex].hud} · ${STAGES[stageIndex].name}`);
  }

  function respawnPlayer() {
    resetStageObjects();
    player = new Player(selectedChar);
    player.x = spawnPoint.x;
    player.y = spawnPoint.y - (player.h - 44);
    camX = clamp(spawnPoint.x - viewW * 0.36, 0, Math.max(0, WORLD_W - viewW));
    gameState = 'PLAYING';
    updateHUD();
    showStageBanner('TRY AGAIN!');
  }

  function showWinScreen() {
    document.getElementById('win-coins').textContent = coins;
    document.getElementById('win-score').textContent = score;
    switchScreen('win-screen');
  }

  function beginRun(charKey, stageIdx) {
    ensureAudio();
    const key = CHARACTERS[charKey] ? charKey : 'jana';
    selectedChar = key;
    coins = 0;
    score = 0;
    lives = 3;
    loopGen++;
    clearAllTimers();
    switchScreen('game-screen');
    computeView();
    startStage(stageIdx);
    if (rafId) cancelAnimationFrame(rafId);
    lastTime = performance.now();
    rafId = requestAnimationFrame(frame);
  }

  /* ---------------- Collisions ---------------- */
  function handleCollisions() {
    if (!player || player.dead || player.won) return;

    for (const coin of coinObjects) {
      if (coin.collected) continue;
      if (aabb(player.x, player.y, player.w, player.h,
               coin.x - coin.size, coin.y - coin.size, coin.size * 2, coin.size * 2)) {
        coin.collected = true;
        coins++;
        score += 100;
        SFX.coin();
        updateHUD();
        for (let i = 0; i < 6; i++) {
          particles.push({
            x: coin.x,
            y: coin.y,
            vx: (Math.random() - 0.5) * 2.6,
            vy: -Math.random() * 2.4 - 0.5,
            life: 20,
            maxLife: 20,
            color: '#ffe98a',
            size: 3
          });
        }
      }
    }

    // Checkpoints
    const cps = level.stage.checkpoints || [];
    for (let i = 0; i < cps.length; i++) {
      if (level.cpActive[i]) continue;
      const cx = cps[i] * TILE + TILE / 2;
      if (Math.abs((player.x + player.w / 2) - cx) < 26) {
        level.cpActive[i] = true;
        spawnPoint = { x: cps[i] * TILE + TILE / 2 - player.w / 2, y: GROUND_Y - 44 };
        SFX.checkpoint();
        score += 50;
        updateHUD();
        for (let k = 0; k < 10; k++) {
          particles.push({
            x: cx,
            y: GROUND_Y - 50 - Math.random() * 30,
            vx: (Math.random() - 0.5) * 2,
            vy: -Math.random() * 2 - 0.5,
            life: 30,
            maxLife: 30,
            color: '#7fffc0',
            size: 3
          });
        }
      }
    }

    // Spike strips
    const spikes = level.stage.spikes || [];
    for (const [a, b] of spikes) {
      const sx0 = a * TILE + 4;
      const sx1 = (b + 1) * TILE - 4;
      if (aabb(player.x, player.y, player.w, player.h, sx0, GROUND_Y - 16, sx1 - sx0, 16)) {
        player.die();
        return;
      }
    }

    // Enemies
    for (const enemy of enemies) {
      if (enemy.dead) continue;
      if (aabb(player.x, player.y, player.w, player.h,
               enemy.x, enemy.y, enemy.w, enemy.h)) {
        const stomping = player.vy > 0 &&
          (player.y + player.h - enemy.y) < 22 &&
          player.y < enemy.y;
        if (stomping) {
          enemy.dead = true;
          enemy.squash = 18;
          player.vy = -9.5;
          player.onGround = false;
          player.standingOn = null;
          score += 200;
          SFX.stomp();
          updateHUD();
          for (let i = 0; i < 8; i++) {
            particles.push({
              x: enemy.x + enemy.w / 2,
              y: enemy.y + enemy.h / 2,
              vx: (Math.random() - 0.5) * 3.2,
              vy: -Math.random() * 2.4 - 0.4,
              life: 22,
              maxLife: 22,
              color: enemy.type === 'jumper' ? '#9affb0' : (enemy.type === 'flyer' ? '#d6a2ff' : '#ff8c7a'),
              size: 3 + Math.random() * 2
            });
          }
        } else {
          player.die();
          return;
        }
      }
    }
  }

  /* ---------------- Effects update ---------------- */
  function updateEffects(f) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * f;
      p.y += p.vy * f;
      p.vy += 0.08 * f;
      p.life -= f;
      if (p.life <= 0) particles.splice(i, 1);
    }
    for (let i = bumps.length - 1; i >= 0; i--) {
      bumps[i].t -= 0.06 * f;
      if (bumps[i].t <= -1) bumps.splice(i, 1);
    }
    for (let i = springAnims.length - 1; i >= 0; i--) {
      springAnims[i].t -= 0.05 * f;
      if (springAnims[i].t <= 0) springAnims.splice(i, 1);
    }
  }

  /* ---------------- Update ---------------- */
  function update(f) {
    time += f;
    updateAmbient(f);

    for (const m of movers) m.update(f);

    if (gameState === 'PLAYING') {
      player.update(f);
      if (gameState !== 'PLAYING') return;

      for (const enemy of enemies) enemy.update(f);
      for (const coin of coinObjects) coin.update(f);

      updateEffects(f);
      handleCollisions();
      if (gameState !== 'PLAYING') return;

      const target = player.x - viewW * 0.36;
      camX += (target - camX) * Math.min(1, 0.12 * f);
      camX = clamp(camX, 0, Math.max(0, WORLD_W - viewW));
    } else if (gameState === 'CLEAR' || gameState === 'DYING') {
      for (const coin of coinObjects) coin.update(f);
      updateEffects(f);
    }
  }

  /* ---------------- Background helpers ---------------- */
  const TAU = Math.PI * 2;

  function fillSky(stops) {
    const g = ctx.createLinearGradient(0, 0, 0, viewH);
    for (const [p, c] of stops) g.addColorStop(p, c);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, viewW, viewH);
  }

  function drawCloud(x, y, s) {
    ctx.beginPath();
    ctx.arc(x, y, 20 * s, 0, TAU);
    ctx.arc(x + 24 * s, y + 6 * s, 16 * s, 0, TAU);
    ctx.arc(x - 24 * s, y + 8 * s, 14 * s, 0, TAU);
    ctx.arc(x + 6 * s, y - 12 * s, 14 * s, 0, TAU);
    ctx.fill();
  }

  function hillBumps(layer, spacing, height, color, base) {
    ctx.fillStyle = color;
    eachSpaced(spacing, layer, (x, k) => {
      const h = height * (0.75 + 0.35 * hash(k));
      ctx.beginPath();
      ctx.ellipse(x + spacing / 2, base, spacing * 0.55, h, 0, Math.PI, 0);
      ctx.fill();
    });
  }

  function mountainLayer(layer, spacing, height, color, base, capColor) {
    eachSpaced(spacing, layer, (x, k) => {
      const h = height * (0.72 + 0.55 * hash(k * 1.7 + 3));
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(x, base);
      ctx.lineTo(x + spacing * 0.34, base - h);
      ctx.lineTo(x + spacing * 0.5, base - h * 0.62);
      ctx.lineTo(x + spacing * 0.7, base - h * 0.9);
      ctx.lineTo(x + spacing, base);
      ctx.closePath();
      ctx.fill();
      if (capColor) {
        ctx.fillStyle = capColor;
        ctx.beginPath();
        ctx.moveTo(x + spacing * 0.34, base - h);
        ctx.lineTo(x + spacing * 0.44, base - h * 0.72);
        ctx.lineTo(x + spacing * 0.34, base - h * 0.78);
        ctx.lineTo(x + spacing * 0.24, base - h * 0.7);
        ctx.closePath();
        ctx.fill();
      }
    });
  }

  function drawStarsField(par) {
    for (const s of stars) {
      const sx = wrap(s.nx * viewW - par, viewW);
      const sy = s.ny * (viewH - 30);
      const tw = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(time * 0.04 * s.speed + s.phase));
      ctx.globalAlpha = tw;
      ctx.fillStyle = s.c;
      const sz = Math.ceil(s.r);
      const rx = Math.round(sx), ry = Math.round(sy);
      ctx.fillRect(rx, ry, sz, sz);
      if (s.r > 2) {
        ctx.fillRect(rx - 1, ry + 1, sz + 2, 1);
        ctx.fillRect(rx + 1, ry - 1, 1, sz + 2);
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawMoon(x, y, r, glowColor) {
    const glow = ctx.createRadialGradient(x, y, r * 0.25, x, y, r * 3.2);
    glow.addColorStop(0, glowColor);
    glow.addColorStop(1, 'rgba(150,170,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - r * 3.4, y - r * 3.4, r * 6.8, r * 6.8);

    ctx.fillStyle = '#f4f1cf';
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    ctx.fillStyle = '#dcd6a4';
    ctx.beginPath(); ctx.arc(x - r * 0.33, y - r * 0.24, r * 0.21, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(x + r * 0.38, y + r * 0.28, r * 0.17, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(x + r * 0.05, y - r * 0.52, r * 0.12, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(x - r * 0.48, y + r * 0.48, r * 0.14, 0, TAU); ctx.fill();
  }

  /* ---------------- Background: Sunny Meadow ---------------- */
  function drawMeadowBg() {
    fillSky(THEMES.meadow.sky);

    ctx.fillStyle = 'rgba(255, 245, 170, 0.9)';
    ctx.beginPath();
    ctx.arc(viewW - 110, 70, 34, 0, TAU);
    ctx.fill();

    const gy = GROUND_Y - viewTop;

    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    eachSpaced(300, camX * 0.22, (x, k) => {
      drawCloud(x + 40, 46 + (Math.abs(k) % 3) * 36, 1 + (Math.abs(k) % 2) * 0.25);
    });

    hillBumps(camX * 0.45, 340, 130, '#4ea36b', gy);

    ctx.fillStyle = '#2f7a4d';
    eachSpaced(200, camX * 0.7, (x) => {
      ctx.beginPath(); ctx.arc(x + 40, gy - 6, 38, Math.PI, 0); ctx.fill();
      ctx.beginPath(); ctx.arc(x + 86, gy - 2, 28, Math.PI, 0); ctx.fill();
    });
  }

  /* ---------------- Background: Sunset Desert ---------------- */
  function drawDunes(layer, spacing, height, color, base) {
    ctx.fillStyle = color;
    eachSpaced(spacing, layer, (x) => {
      ctx.beginPath();
      ctx.ellipse(x + spacing / 2, base, spacing / 2, height, 0, Math.PI, 0);
      ctx.fill();
    });
  }

  function drawPyramids(layer, base) {
    eachSpaced(620, layer, (x) => {
      const px = x + 80, w = 260, h = 200;
      ctx.fillStyle = '#a86a30';
      ctx.beginPath();
      ctx.moveTo(px + w / 2, base - h); ctx.lineTo(px + w, base); ctx.lineTo(px + w / 2, base);
      ctx.closePath(); ctx.fill();

      ctx.fillStyle = '#d9a04a';
      ctx.beginPath();
      ctx.moveTo(px, base); ctx.lineTo(px + w / 2, base - h); ctx.lineTo(px + w / 2, base);
      ctx.closePath(); ctx.fill();

      ctx.strokeStyle = '#f2c979';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(px, base); ctx.lineTo(px + w / 2, base - h); ctx.stroke();

      ctx.strokeStyle = 'rgba(120,78,30,0.35)';
      ctx.lineWidth = 2;
      for (let i = 1; i < 5; i++) {
        const yy = base - (h * i) / 6;
        const halfW = (w / 2) * (1 - i / 5) * 0.9;
        ctx.beginPath();
        ctx.moveTo(px + w / 2 - halfW, yy);
        ctx.lineTo(px + w / 2 + halfW, yy);
        ctx.stroke();
      }

      const qx = x + 360, w2 = 150, h2 = 112;
      ctx.fillStyle = '#9b622c';
      ctx.beginPath();
      ctx.moveTo(qx + w2 / 2, base - h2); ctx.lineTo(qx + w2, base); ctx.lineTo(qx + w2 / 2, base);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#cf9445';
      ctx.beginPath();
      ctx.moveTo(qx, base); ctx.lineTo(qx + w2 / 2, base - h2); ctx.lineTo(qx + w2 / 2, base);
      ctx.closePath(); ctx.fill();
    });
  }

  function drawCacti(layer, base) {
    eachSpaced(250, layer, (x, k) => {
      const cx = x + 70;
      const h = 62 + ((Math.abs(k) % 3) * 10);
      const gy = base + 2;

      ctx.fillStyle = '#2f6b3f';
      ctx.fillRect(cx, gy - h, 16, h);
      ctx.fillRect(cx - 16, gy - h * 0.62, 16, 9);
      ctx.fillRect(cx - 16, gy - h * 0.86, 9, h * 0.3);
      ctx.fillRect(cx + 16, gy - h * 0.52, 16, 9);
      ctx.fillRect(cx + 23, gy - h * 0.78, 9, h * 0.32);
      ctx.fillStyle = '#42905a';
      ctx.fillRect(cx + 2, gy - h + 2, 4, h - 4);
      ctx.fillStyle = '#ff6b8a';
      ctx.fillRect(cx + 5, gy - h - 5, 6, 6);
    });
  }

  function drawDesertBg() {
    fillSky(THEMES.desert.sky);

    const sx = viewW - 164, sy = 292;
    const glow = ctx.createRadialGradient(sx, sy, 8, sx, sy, 150);
    glow.addColorStop(0, 'rgba(255,240,170,0.95)');
    glow.addColorStop(0.35, 'rgba(255,175,70,0.6)');
    glow.addColorStop(1, 'rgba(255,120,40,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sx - 160, sy - 160, 320, 320);
    ctx.fillStyle = '#ffeaa8';
    ctx.beginPath(); ctx.arc(sx, sy, 52, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,200,120,0.35)';
    ctx.fillRect(sx - 52, sy + 18, 104, 6);
    ctx.fillRect(sx - 44, sy + 32, 88, 5);

    const base = GROUND_Y - viewTop;

    drawDunes(camX * 0.18, 460, 120, '#b65a55', base);
    drawPyramids(camX * 0.45, base);
    drawDunes(camX * 0.58, 360, 74, '#e39a56', base);
    drawCacti(camX * 0.8, base);
  }

  /* ---------------- Background: Starry Night ---------------- */
  function drawNightBg() {
    fillSky(THEMES.night.sky);

    drawStarsField(camX * 0.03);

    drawMoon(viewW - 140 - camX * 0.02, 88, 42, 'rgba(230,238,255,0.35)');

    const base = GROUND_Y - viewTop;
    mountainLayer(camX * 0.22, 560, 150, '#0a0f2e', base, null);
    mountainLayer(camX * 0.42, 400, 110, '#111842', base, null);
  }

  /* ---------------- Background: Blossom Breeze ---------------- */
  function drawBlossomBg() {
    fillSky(THEMES.blossom.sky);

    // soft sun
    const sx = viewW - 120, sy = 84;
    const glow = ctx.createRadialGradient(sx, sy, 6, sx, sy, 120);
    glow.addColorStop(0, 'rgba(255,255,235,0.8)');
    glow.addColorStop(1, 'rgba(255,255,235,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sx - 130, sy - 130, 260, 260);

    const base = GROUND_Y - viewTop;

    // distant pink hills
    hillBumps(camX * 0.3, 420, 110, '#e78fb5', base);
    hillBumps(camX * 0.45, 300, 70, '#d97aa3', base);

    // cherry trees
    eachSpaced(280, camX * 0.65, (x, k) => {
      const tx = x + 90;
      const th = 70 + (Math.abs(k) % 3) * 14;
      ctx.fillStyle = '#6b3f4a';
      ctx.fillRect(tx, base - th, 12, th);
      ctx.fillRect(tx - 12, base - th * 0.72, 12, 8);
      ctx.fillStyle = '#ff9ac4';
      ctx.beginPath(); ctx.arc(tx + 6, base - th - 10, 32, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffc2de';
      ctx.beginPath(); ctx.arc(tx - 10, base - th - 24, 22, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(tx + 26, base - th - 28, 20, 0, TAU); ctx.fill();
    });
  }

  /* ---------------- Background: Frozen Peaks ---------------- */
  function drawIceBg() {
    fillSky(THEMES.ice.sky);

    const base = GROUND_Y - viewTop;

    mountainLayer(camX * 0.2, 520, 190, '#8fbfe0', base, '#f4fbff');
    mountainLayer(camX * 0.4, 360, 130, '#6aa8d4', base, '#e8f8ff');

    // snow drifts
    hillBumps(camX * 0.62, 320, 56, '#eaf6ff', base);
  }

  /* ---------------- Background: Jungle Rapids ---------------- */
  function drawJungleBg() {
    fillSky(THEMES.jungle.sky);

    // sun shafts
    for (let i = 0; i < 4; i++) {
      const sx = wrap(i * 320 + 120 - camX * 0.1, 1280);
      ctx.fillStyle = 'rgba(200,255,180,0.07)';
      ctx.beginPath();
      ctx.moveTo(sx - 40, 0);
      ctx.lineTo(sx + 60, 0);
      ctx.lineTo(sx + 170, viewH);
      ctx.lineTo(sx + 20, viewH);
      ctx.closePath();
      ctx.fill();
    }

    const base = GROUND_Y - viewTop;

    // distant canopy
    hillBumps(camX * 0.28, 260, 120, '#0f3a28', base);

    // large trees
    eachSpaced(300, camX * 0.6, (x, k) => {
      const tx = x + 60;
      const th = 150 + (Math.abs(k) % 2) * 50;
      ctx.fillStyle = '#2a1f12';
      ctx.fillRect(tx, base - th, 16, th);
      ctx.fillStyle = '#1c5a3d';
      ctx.beginPath(); ctx.arc(tx + 8, base - th, 46, 0, TAU); ctx.fill();
      ctx.fillStyle = '#267a52';
      ctx.beginPath(); ctx.arc(tx - 16, base - th - 18, 30, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(tx + 34, base - th - 22, 28, 0, TAU); ctx.fill();
      // vines
      ctx.strokeStyle = '#2c6a45';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(tx - 10, base - th + 24);
      ctx.quadraticCurveTo(tx - 22, base - th * 0.5, tx - 12, base - 20);
      ctx.stroke();
    });
  }

  /* ---------------- Background: Deep Sea Cavern ---------------- */
  function drawCaveBg() {
    fillSky(THEMES.cave.sky);

    const base = GROUND_Y - viewTop;

    // back rock
    eachSpaced(520, camX * 0.22, (x, k) => {
      const h = 190 + hash(k) * 80;
      ctx.fillStyle = '#0a1a2b';
      ctx.beginPath();
      ctx.moveTo(x, base);
      ctx.lineTo(x + 140, base - h);
      ctx.lineTo(x + 300, base - h * 0.7);
      ctx.lineTo(x + 520, base);
      ctx.closePath();
      ctx.fill();
    });

    // stalactites hang only inside the extra sky above the stage (if any)
    const ceilH = viewTop < 0 ? -viewTop : 0;
    if (ceilH > 24) {
      eachSpaced(110, camX * 0.35, (x, k) => {
        const len = Math.min(40 + hash(k * 3.1) * 120, ceilH - 8);
        if (len <= 0) return;
        ctx.fillStyle = '#081624';
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + 44, 0);
        ctx.lineTo(x + 22, len);
        ctx.closePath();
        ctx.fill();
      });
    }

    // glowing crystals
    eachSpaced(330, camX * 0.55, (x, k) => {
      const cx = x + 160;
      const cy = base - 60 - hash(k * 2.3) * 60;
      const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, 46);
      glow.addColorStop(0, 'rgba(120,225,255,0.45)');
      glow.addColorStop(1, 'rgba(120,225,255,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(cx - 50, cy - 50, 100, 100);
      ctx.fillStyle = '#7fe6ff';
      ctx.beginPath();
      ctx.moveTo(cx, cy - 18); ctx.lineTo(cx + 9, cy); ctx.lineTo(cx, cy + 20); ctx.lineTo(cx - 9, cy);
      ctx.closePath(); ctx.fill();
    });
  }

  /* ---------------- Background: Volcano Forge ---------------- */
  function drawVolcanoBg() {
    fillSky(THEMES.volcano.sky);

    const base = GROUND_Y - viewTop;

    // distant volcano
    eachSpaced(900, camX * 0.14, (x, k) => {
      const vx = x + 200;
      const vw = 420, vh = 250;
      ctx.fillStyle = '#2a0f0c';
      ctx.beginPath();
      ctx.moveTo(vx, base);
      ctx.lineTo(vx + vw * 0.42, base - vh);
      ctx.lineTo(vx + vw * 0.58, base - vh);
      ctx.lineTo(vx + vw, base);
      ctx.closePath();
      ctx.fill();
      // lava lake on top
      ctx.fillStyle = '#ff8a2a';
      ctx.fillRect(vx + vw * 0.43, base - vh - 2, vw * 0.14, 6);
      // lava streaks
      ctx.fillStyle = 'rgba(255,110,30,0.8)';
      ctx.beginPath();
      ctx.moveTo(vx + vw * 0.47, base - vh + 4);
      ctx.lineTo(vx + vw * 0.44, base - vh * 0.45);
      ctx.lineTo(vx + vw * 0.48, base - vh * 0.45);
      ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(vx + vw * 0.54, base - vh + 4);
      ctx.lineTo(vx + vw * 0.6, base - vh * 0.35);
      ctx.lineTo(vx + vw * 0.64, base - vh * 0.35);
      ctx.closePath(); ctx.fill();
      // smoke
      const phase = (time * 0.004 + Math.abs(k)) % 1;
      ctx.fillStyle = 'rgba(90,70,70,' + (0.35 * (1 - phase)).toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(vx + vw * 0.5 + Math.sin(time * 0.01 + k) * 10, base - vh - 20 - phase * 110, 20 + phase * 26, 0, TAU);
      ctx.fill();
    });

    // glowing haze near the horizon
    const haze = ctx.createLinearGradient(0, base - 120, 0, base);
    haze.addColorStop(0, 'rgba(255,110,30,0)');
    haze.addColorStop(1, 'rgba(255,110,30,0.28)');
    ctx.fillStyle = haze;
    ctx.fillRect(0, base - 120, viewW, 120);

    // lava veins flowing down
    hillBumps(camX * 0.4, 380, 90, '#1c0a08', base);
  }

  /* ---------------- Background: Sky Kingdom ---------------- */
  function drawSkyBg() {
    fillSky(THEMES.sky.sky);

    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    eachSpaced(360, camX * 0.16, (x, k) => {
      drawCloud(x + 60, 60 + (Math.abs(k) % 3) * 34, 1.3 + (Math.abs(k) % 2) * 0.4);
    });
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    eachSpaced(260, camX * 0.32, (x, k) => {
      drawCloud(x + 30, 110 + (Math.abs(k) % 3) * 40, 0.9 + (Math.abs(k) % 2) * 0.3);
    });

    const base = GROUND_Y - viewTop;

    // floating islands
    eachSpaced(520, camX * 0.5, (x, k) => {
      const ix = x + 200;
      const iy = base - 100 - hash(k * 1.9) * 70;
      ctx.fillStyle = '#8a7a5a';
      ctx.beginPath();
      ctx.moveTo(ix, iy);
      ctx.lineTo(ix + 130, iy);
      ctx.lineTo(ix + 90, iy + 34);
      ctx.lineTo(ix + 40, iy + 34);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#6fdc8c';
      ctx.fillRect(ix, iy - 6, 130, 8);
    });
  }

  /* ---------------- Background: Cosmic Crown ---------------- */
  function drawCosmicBg() {
    fillSky(THEMES.cosmic.sky);

    drawStarsField(camX * 0.05);

    // nebulas
    const neb = [
      { x: 0.22, y: 0.3, r: 190, c: 'rgba(170,90,255,0.22)' },
      { x: 0.68, y: 0.45, r: 220, c: 'rgba(70,150,255,0.18)' },
      { x: 0.45, y: 0.72, r: 160, c: 'rgba(255,90,190,0.14)' }
    ];
    for (const n of neb) {
      const nx = wrap(n.x * viewW - camX * 0.08, viewW);
      const ny = n.y * viewH;
      const g = ctx.createRadialGradient(nx, ny, 10, nx, ny, n.r);
      g.addColorStop(0, n.c);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(nx - n.r, ny - n.r, n.r * 2, n.r * 2);
    }

    // ringed planet
    const px = viewW - 170 - camX * 0.04;
    const py = 110;
    ctx.strokeStyle = 'rgba(190,170,255,0.6)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(px, py, 64, 16, -0.3, 0, TAU);
    ctx.stroke();
    const pg = ctx.createRadialGradient(px - 12, py - 12, 4, px, py, 40);
    pg.addColorStop(0, '#c9b3ff');
    pg.addColorStop(1, '#5a3ea8');
    ctx.fillStyle = pg;
    ctx.beginPath(); ctx.arc(px, py, 38, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath(); ctx.arc(px - 12, py - 12, 10, 0, TAU); ctx.fill();

    // little moon
    drawMoon(140 - camX * 0.03, 120, 18, 'rgba(210,200,255,0.3)');
  }

  function drawBackground() {
    const theme = STAGES[stageIndex].theme;
    if (theme === 'desert') drawDesertBg();
    else if (theme === 'night') drawNightBg();
    else if (theme === 'blossom') drawBlossomBg();
    else if (theme === 'ice') drawIceBg();
    else if (theme === 'jungle') drawJungleBg();
    else if (theme === 'cave') drawCaveBg();
    else if (theme === 'volcano') drawVolcanoBg();
    else if (theme === 'sky') drawSkyBg();
    else if (theme === 'cosmic') drawCosmicBg();
    else drawMeadowBg();
  }

  /* ---------------- Ambient particles ---------------- */
  function drawAmbient() {
    if (ambientType === 'none') return;
    for (const a of ambient) {
      const x = a.nx * viewW;
      const y = a.ny * viewH;
      if (ambientType === 'petals') {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(a.phase);
        ctx.fillStyle = '#ffb7d5';
        ctx.fillRect(-a.size, -a.size * 0.6, a.size * 2, a.size * 1.2);
        ctx.restore();
      } else if (ambientType === 'snow') {
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.beginPath();
        ctx.arc(x, y, a.size * 0.8, 0, TAU);
        ctx.fill();
      } else if (ambientType === 'fireflies') {
        const p = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(a.phase * 2));
        ctx.globalAlpha = p;
        ctx.fillStyle = 'rgba(200,255,120,0.25)';
        ctx.beginPath();
        ctx.arc(x, y, a.size * 2.2, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#e9ff8a';
        ctx.beginPath();
        ctx.arc(x, y, a.size * 0.8, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = 1;
      } else if (ambientType === 'drips') {
        ctx.fillStyle = 'rgba(150,220,255,0.65)';
        ctx.fillRect(x, y, 2, a.size * 3.2);
      } else if (ambientType === 'embers') {
        const p = 0.5 + 0.5 * Math.sin(a.phase * 3);
        ctx.globalAlpha = p;
        ctx.fillStyle = '#ffb04a';
        ctx.fillRect(x, y, a.size, a.size);
        ctx.globalAlpha = 1;
      }
    }
  }

  /* ---------------- Tiles ---------------- */
  function drawMysteryTile(x, y) {
    ctx.fillStyle = '#f3c322';
    ctx.fillRect(x, y, TILE, TILE);
    ctx.fillStyle = '#ffe27a';
    ctx.fillRect(x + 2, y + 2, TILE - 4, TILE - 4);
    ctx.strokeStyle = '#8f6a00';
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 1.5, y + 1.5, TILE - 3, TILE - 3);
    ctx.fillStyle = '#8f6a00';
    ctx.fillRect(x + 4, y + 4, 4, 4);
    ctx.fillRect(x + TILE - 8, y + 4, 4, 4);
    ctx.fillRect(x + 4, y + TILE - 8, 4, 4);
    ctx.fillRect(x + TILE - 8, y + TILE - 8, 4, 4);
    ctx.fillStyle = '#7a5600';
    ctx.font = 'bold 22px "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', x + TILE / 2, y + TILE / 2 + 1);
  }

  function drawTiles() {
    const th = themeOf(STAGES[stageIndex]);
    const g = th.ground;
    const startCol = Math.max(0, Math.floor(camX / TILE) - 1);
    const endCol = Math.min(COLS - 1, Math.floor((camX + viewW) / TILE) + 1);

    for (let r = 0; r < ROWS; r++) {
      for (let c = startCol; c <= endCol; c++) {
        const t = level.grid[r][c];
        if (t === T.EMPTY) continue;

        const x = Math.round(c * TILE - camX);
        const y = r * TILE;

        if (t === T.GROUND) {
          ctx.fillStyle = g.base;
          ctx.fillRect(x, y, TILE, TILE);
          ctx.fillStyle = g.line;
          ctx.fillRect(x, y + TILE - 4, TILE, 4);
          ctx.fillRect(x, y + TILE / 2 - 2, TILE, 2);
          ctx.fillStyle = g.hi;
          ctx.fillRect(x + 2, y + 2, TILE / 2 - 3, TILE / 2 - 5);
          ctx.fillRect(x + TILE / 2 + 1, y + 2, TILE / 2 - 3, TILE / 2 - 5);
          if (r === GROUND_ROW) {
            ctx.fillStyle = g.top;
            ctx.fillRect(x, y, TILE, 10);
            ctx.fillStyle = g.topHi;
            ctx.fillRect(x, y, TILE, 4);
          }
        } else if (t === T.PLATFORM) {
          const p = th.platform;
          ctx.fillStyle = p.base;
          ctx.fillRect(x, y, TILE, 16);
          ctx.fillStyle = p.dark;
          ctx.fillRect(x, y + 12, TILE, 5);
          ctx.fillStyle = p.light;
          ctx.fillRect(x + 2, y + 2, TILE - 4, 5);
          if (p.glow) {
            ctx.fillStyle = p.glow;
            ctx.fillRect(x, y, TILE, 2);
          }
        } else if (t === T.MYSTERY) {
          drawMysteryTile(x, y);
        } else if (t === T.USED) {
          ctx.fillStyle = th.used.base;
          ctx.fillRect(x, y, TILE, TILE);
          ctx.fillStyle = th.used.dark;
          ctx.fillRect(x + 3, y + 3, TILE - 6, TILE - 6);
        }
      }
    }

    // bump offsets
    for (const b of bumps) {
      const off = Math.sin((1 - Math.abs(b.t)) * Math.PI) * 9;
      const x = Math.round(b.c * TILE - camX);
      const y = b.r * TILE - off;
      ctx.fillStyle = th.used.base;
      ctx.fillRect(x, y, TILE, TILE);
      ctx.fillStyle = th.used.dark;
      ctx.fillRect(x + 3, y + 3, TILE - 6, TILE - 6);
    }
  }

  /* ---------------- Springs ---------------- */
  function drawSprings() {
    const springs = level.stage.springs || [];
    for (const c of springs) {
      const x = Math.round(c * TILE - camX);
      if (x < -TILE || x > viewW + TILE) continue;
      let comp = 0;
      for (const s of springAnims) {
        if (s.col === c) comp = Math.sin(s.t * Math.PI) * 8;
      }
      // base plate on the ground
      ctx.fillStyle = '#5a5f7a';
      ctx.fillRect(x + 4, GROUND_Y - 8, TILE - 8, 8);
      // coil
      ctx.fillStyle = '#e0a92e';
      for (let i = 0; i < 3; i++) {
        ctx.fillRect(x + 8, GROUND_Y - 16 + comp + i * 4, TILE - 16, 2);
      }
      // top pad
      ctx.fillStyle = '#ff6b6b';
      ctx.fillRect(x + 2, GROUND_Y - 22 + comp, TILE - 4, 6);
      ctx.fillStyle = '#ff9c9c';
      ctx.fillRect(x + 4, GROUND_Y - 22 + comp, TILE - 8, 2);
    }
  }

  /* ---------------- Spikes ---------------- */
  function drawSpikes() {
    const spikes = level.stage.spikes || [];
    for (const [a, b] of spikes) {
      for (let c = a; c <= b; c++) {
        const x = Math.round(c * TILE - camX);
        if (x < -TILE || x > viewW + TILE) continue;
        ctx.fillStyle = '#8b93a8';
        ctx.fillRect(x, GROUND_Y - 3, TILE, 3);
        ctx.fillStyle = '#d7deec';
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.moveTo(x + 2 + i * 12, GROUND_Y);
          ctx.lineTo(x + 8 + i * 12, GROUND_Y - 15);
          ctx.lineTo(x + 14 + i * 12, GROUND_Y);
          ctx.closePath();
          ctx.fill();
        }
      }
    }
  }

  /* ---------------- Checkpoints ---------------- */
  function drawCheckpoints() {
    const cps = level.stage.checkpoints || [];
    for (let i = 0; i < cps.length; i++) {
      const x = Math.round(cps[i] * TILE + TILE / 2 - camX);
      if (x < -60 || x > viewW + 60) continue;
      const active = !!level.cpActive[i];

      if (active) {
        ctx.fillStyle = 'rgba(110,255,160,0.15)';
        ctx.fillRect(x - 10, GROUND_Y - 104, 20, 104);
      }

      ctx.fillStyle = '#d7d7e6';
      ctx.fillRect(x - 2, GROUND_Y - 86, 4, 86);

      ctx.fillStyle = active ? '#6effa0' : '#8b93a8';
      ctx.beginPath();
      ctx.arc(x, GROUND_Y - 90, 6, 0, TAU);
      ctx.fill();

      const wave = active ? Math.sin(time * 0.15) * 3 : 0;
      ctx.fillStyle = active ? '#3adf7a' : '#7a8296';
      ctx.beginPath();
      ctx.moveTo(x + 2, GROUND_Y - 84);
      ctx.lineTo(x + 30 + wave, GROUND_Y - 74);
      ctx.lineTo(x + 2, GROUND_Y - 64);
      ctx.closePath();
      ctx.fill();
    }
  }

  /* ---------------- Pits (void / lava / water) ---------------- */
  function drawLiquid(x0, x1, c0, c1, c2, c3, glowColor, seed) {
    const surf = GROUND_Y + 18;

    const glow = ctx.createLinearGradient(0, surf - 26, 0, surf);
    glow.addColorStop(0, 'rgba(0,0,0,0)');
    glow.addColorStop(1, glowColor);
    ctx.fillStyle = glow;
    ctx.fillRect(x0, surf - 26, x1 - x0, 26);

    const grad = ctx.createLinearGradient(0, surf, 0, WORLD_H);
    grad.addColorStop(0, c0);
    grad.addColorStop(0.25, c1);
    grad.addColorStop(0.7, c2);
    grad.addColorStop(1, c3);

    ctx.beginPath();
    ctx.moveTo(x0, WORLD_H);
    for (let px = x0; px <= x1; px += 8) {
      const wy = surf + Math.sin((px + camX) * 0.06 + time * 0.08) * 3;
      ctx.lineTo(px, wy);
    }
    ctx.lineTo(x1, WORLD_H);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // bright surface line
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let px = x0; px <= x1; px += 8) {
      const wy = surf + Math.sin((px + camX) * 0.06 + time * 0.08) * 3;
      if (px === x0) ctx.moveTo(px, wy); else ctx.lineTo(px, wy);
    }
    ctx.stroke();

    // bubbles
    const w = Math.max(1, x1 - x0 - 24);
    for (let i = 0; i < 3; i++) {
      const bx = x0 + 12 + wrap(i * 37 + seed * 13, w);
      const by = surf - 4 + Math.sin(time * 0.1 + i * 2.1 + seed) * 3;
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.beginPath();
      ctx.arc(bx, by, 2 + (i % 2), 0, TAU);
      ctx.fill();
    }
  }

  function drawPits() {
    const stage = STAGES[stageIndex];
    const th = themeOf(stage);
    for (const [a, b] of (stage.pitRanges || [])) {
      const x0 = a * TILE - camX;
      const x1 = (b + 1) * TILE - camX;
      if (x1 < -20 || x0 > viewW + 20) continue;

      if (th.pit === 'lava') {
        drawLiquid(x0, x1, '#ffe066', '#ff9a1e', '#e2400f', '#8f1508', 'rgba(255,140,30,0.45)', a);
      } else if (th.pit === 'water') {
        drawLiquid(x0, x1, '#bfefff', '#59c8f0', '#1d82c4', '#0c4a7a', 'rgba(120,210,255,0.35)', a);
      } else {
        const grad = ctx.createLinearGradient(0, GROUND_Y, 0, WORLD_H);
        grad.addColorStop(0, 'rgba(0,0,0,0.32)');
        grad.addColorStop(1, 'rgba(0,0,0,0.72)');
        ctx.fillStyle = grad;
        ctx.fillRect(x0, GROUND_Y, x1 - x0, WORLD_H - GROUND_Y);
      }
    }
  }

  /* ---------------- Castle & flag ---------------- */
  function drawCastleAndFlag() {
    const theme = STAGES[stageIndex].theme;
    const grand = (stageIndex === STAGES.length - 1) || theme === 'night' || theme === 'cosmic';
    const baseX = CASTLE_COL * TILE - camX;
    const groundY = GROUND_Y;
    const pal = themeOf(STAGES[stageIndex]).castle;

    const cw = grand ? 320 : 260;
    const ch = grand ? 235 : 190;

    // Flagpole
    const poleX = baseX - (grand ? 110 : 90);
    if (poleX > -100 && poleX < viewW + 100) {
      const poleH = grand ? 280 : 230;
      ctx.fillStyle = pal.pole;
      ctx.fillRect(poleX, groundY - poleH, 6, poleH);
      ctx.fillStyle = pal.knob;
      ctx.beginPath();
      ctx.arc(poleX + 3, groundY - poleH - 4, grand ? 10 : 8, 0, TAU);
      ctx.fill();

      const wave = Math.sin(time * 0.12) * 4;
      const flagY = groundY - poleH + 4;
      const flagW = grand ? 82 : 60;

      if (grand) {
        const fl = ctx.createRadialGradient(poleX + 40, flagY + 18, 2, poleX + 40, flagY + 18, 46);
        fl.addColorStop(0, 'rgba(255,255,255,0.28)');
        fl.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = fl;
        ctx.fillRect(poleX, flagY - 28, 110, 92);
      }

      ctx.fillStyle = pal.flag;
      ctx.beginPath();
      ctx.moveTo(poleX + 6, flagY);
      ctx.lineTo(poleX + 6 + flagW + wave, flagY + 18);
      ctx.lineTo(poleX + 6, flagY + 36);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(poleX + 26, flagY + 18, 6, 0, TAU);
      ctx.fill();
    }

    // Castle body
    if (baseX > -cw - 120 && baseX < viewW + 120) {
      if (grand) {
        const cglow = ctx.createRadialGradient(baseX + cw / 2, groundY - ch / 2, 40, baseX + cw / 2, groundY - ch / 2, 260);
        cglow.addColorStop(0, 'rgba(150,160,255,0.22)');
        cglow.addColorStop(1, 'rgba(150,160,255,0)');
        ctx.fillStyle = cglow;
        ctx.fillRect(baseX - 120, groundY - ch - 170, cw + 240, ch + 210);
      }

      if (grand) {
        for (const side of [0, 1]) {
          const tw = 54;
          const th = ch + 46;
          const tx = side === 0 ? baseX - tw + 12 : baseX + cw - 12;

          ctx.fillStyle = pal.tower;
          ctx.fillRect(tx, groundY - th, tw, th);
          ctx.fillStyle = pal.inner;
          ctx.fillRect(tx + 4, groundY - th + 10, tw - 8, th - 10);

          for (let i = 0; i < 2; i++) {
            ctx.fillStyle = pal.tower;
            ctx.fillRect(tx + i * 28, groundY - th - 18, 20, 20);
          }

          ctx.fillStyle = pal.tower;
          ctx.beginPath();
          ctx.moveTo(tx - 4, groundY - th - 18);
          ctx.lineTo(tx + tw / 2, groundY - th - 74);
          ctx.lineTo(tx + tw + 4, groundY - th - 18);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = 'rgba(255,255,255,0.12)';
          ctx.fillRect(tx + tw / 2 - 16, groundY - th + 36, 32, 40);
          ctx.fillStyle = pal.winGlow;
          ctx.fillRect(tx + tw / 2 - 8, groundY - th + 44, 16, 24);
        }
      }

      ctx.fillStyle = pal.body;
      ctx.fillRect(baseX, groundY - ch, cw, ch);
      ctx.fillStyle = pal.inner;
      ctx.fillRect(baseX + 6, groundY - ch + 6, cw - 12, ch - 12);

      ctx.strokeStyle = pal.mortar;
      ctx.lineWidth = 2;
      for (let y = groundY - ch + 22; y < groundY; y += 22) {
        ctx.beginPath();
        ctx.moveTo(baseX + 6, y);
        ctx.lineTo(baseX + cw - 6, y);
        ctx.stroke();
      }

      const battCount = grand ? 6 : 5;
      const battW = grand ? 40 : 34;
      const battStep = cw / battCount;
      for (let i = 0; i < battCount; i++) {
        ctx.fillStyle = pal.body;
        ctx.fillRect(baseX + i * battStep + 4, groundY - ch - 22, battW, 24);
      }

      const towerW = grand ? 104 : 92;
      const towerH = grand ? 96 : 74;
      ctx.fillStyle = pal.tower;
      ctx.fillRect(baseX + cw / 2 - towerW / 2, groundY - ch - towerH, towerW, towerH);

      const tCount = grand ? 4 : 3;
      const tW = grand ? 20 : 22;
      for (let i = 0; i < tCount; i++) {
        ctx.fillStyle = pal.body;
        ctx.fillRect(baseX + cw / 2 - towerW / 2 + i * (towerW / tCount), groundY - ch - towerH - 22, tW, 24);
      }

      if (grand) {
        ctx.fillStyle = pal.tower;
        ctx.beginPath();
        ctx.moveTo(baseX + cw / 2 - towerW / 2 - 6, groundY - ch - towerH - 20);
        ctx.lineTo(baseX + cw / 2, groundY - ch - towerH - 92);
        ctx.lineTo(baseX + cw / 2 + towerW / 2 + 6, groundY - ch - towerH - 20);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = 'rgba(255,255,255,0.16)';
        ctx.beginPath();
        ctx.arc(baseX + cw / 2, groundY - ch - towerH - 98, 20, 0, TAU);
        ctx.fill();
        ctx.fillStyle = pal.winGlow;
        ctx.beginPath();
        ctx.arc(baseX + cw / 2, groundY - ch - towerH - 98, 8, 0, TAU);
        ctx.fill();
      }

      const doorW = grand ? 88 : 72;
      const doorH = grand ? 115 : 96;
      const doorX = baseX + cw / 2 - doorW / 2;
      ctx.fillStyle = pal.door;
      ctx.fillRect(doorX, groundY - doorH, doorW, doorH);
      ctx.beginPath();
      ctx.arc(doorX + doorW / 2, groundY - doorH, doorW / 2, Math.PI, 0);
      ctx.fill();

      const winW = grand ? 30 : 26;
      const winH = grand ? 34 : 30;
      const wy = groundY - ch + 30;

      if (grand) {
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.fillRect(baseX + 22, wy - 6, winW + 16, winH + 12);
        ctx.fillRect(baseX + cw - 30 - winW - 8, wy - 6, winW + 16, winH + 12);
      }

      ctx.fillStyle = pal.win;
      ctx.fillRect(baseX + 30, wy, winW, winH);
      ctx.fillRect(baseX + cw - 30 - winW, wy, winW, winH);
      ctx.fillStyle = pal.winGlow;
      ctx.fillRect(baseX + 34, wy + 4, winW - 8, winH - 8);
      ctx.fillRect(baseX + cw - 30 - winW + 4, wy + 4, winW - 8, winH - 8);

      if (grand) {
        ctx.fillStyle = pal.winGlow;
        ctx.fillRect(baseX + cw / 2 - 12, groundY - ch - towerH + 26, 24, 30);
      }
    }
  }

  /* ---------------- Particles & render ---------------- */
  function drawParticles() {
    for (const p of particles) {
      const a = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(p.x - p.size / 2), Math.round(p.y - p.size / 2), p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  function render() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    drawBackground();

    ctx.save();
    ctx.translate(0, -viewTop);

    drawTiles();
    drawSpikes();
    drawSprings();
    drawCheckpoints();
    drawPits();

    ctx.save();
    ctx.translate(-camX, 0);

    for (const m of movers) {
      if (m.x - camX < -m.w - 40 || m.x - camX > viewW + 40) continue;
      m.draw();
    }
    for (const coin of coinObjects) {
      if (coin.collected) continue;
      if (coin.x - camX < -40 || coin.x - camX > viewW + 40) continue;
      coin.draw();
    }
    for (const enemy of enemies) {
      if (enemy.x - camX < -80 || enemy.x - camX > viewW + 80) continue;
      enemy.draw();
    }
    if (player) player.draw();
    drawParticles();

    ctx.restore();

    drawCastleAndFlag();
    ctx.restore();

    drawAmbient();
  }

  /* ---------------- Main loop ---------------- */
  function frame(ts) {
    const active = gameState === 'PLAYING' || gameState === 'CLEAR' || gameState === 'DYING';
    if (!active) { rafId = 0; return; }

    const gen = loopGen;
    const dt = Math.min(34, ts - lastTime || 16.67);
    lastTime = ts;
    const f = dt / 16.6667;

    update(f);
    render();

    if (gen !== loopGen) return;
    if (gameState === 'PLAYING' || gameState === 'CLEAR' || gameState === 'DYING') {
      rafId = requestAnimationFrame(frame);
    } else {
      rafId = 0;
    }
  }

  /* ---------------- Screens ---------------- */
  function switchScreen(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    const target = document.getElementById(id);
    if (target) target.classList.add('active');

    const isGame = id === 'game-screen';
    document.body.classList.toggle('playing', isGame);

    if (!isGame) {
      clearKeys();
      hideStageOverlays();
    }

    updateTouchUI();
  }

  function toCharacterSelect() {
    loopGen++;
    clearAllTimers();
    clearKeys();
    gameState = 'SELECT';
    switchScreen('char-select');
  }

  /* ---------------- Asset loading ---------------- */
  function loadAssets() {
    const entries = Object.entries(ASSET_PATHS);
    let loaded = 0;

    entries.forEach(([key, path]) => {
      const img = new Image();
      img.onload = () => {
        images[key] = img;
        loaded++;
        if (loaded === entries.length) drawPreviews(0);
      };
      img.onerror = () => {
        console.warn('Failed to load image:', path);
        loaded++;
        if (loaded === entries.length) drawPreviews(0);
      };
      img.src = path;
    });
  }

  function drawPreviews(ts) {
    const ids = { jana: 'preview-jana', rayan: 'preview-rayan', elyas: 'preview-elyas' };
    const drawH = 92;

    for (const key of Object.keys(ids)) {
      const cv = document.getElementById(ids[key]);
      const img = images[key];
      if (!cv || !img) continue;
      const cx = cv.getContext('2d');
      cx.imageSmoothingEnabled = false;
      cx.clearRect(0, 0, cv.width, cv.height);

      const sp = SPRITES[key];
      const aspect = sp.cropW / sp.cropH;
      const drawW = drawH * aspect;

      let frame;
      if (key === 'elyas') {
        frame = (Math.floor((ts || 0) / 260) % 2) ? 3 : 0;
      } else {
        const cycle = Math.floor(((ts || 0) / 220) % 4);
        frame = cycle === 0 ? 0 : cycle === 3 ? 3 : cycle - 1;
      }

      const dx = (cv.width - drawW) / 2;
      const dy = (cv.height - drawH) / 2;

      cx.drawImage(
        img,
        frame * SHEET_FRAME_W + sp.cropX,
        sp.cropY,
        sp.cropW,
        sp.cropH,
        dx,
        dy,
        drawW,
        drawH
      );
    }
  }

  function previewLoop(ts) {
    const select = document.getElementById('char-select');
    if (select && select.classList.contains('active')) {
      drawPreviews(ts);
    }
    requestAnimationFrame(previewLoop);
  }

  /* ---------------- Build stage chips & replay buttons ---------------- */
  function buildStageLists() {
    const chipList = document.getElementById('stage-preview-list');
    if (chipList) {
      chipList.innerHTML = '';
      STAGES.forEach((st) => {
        const chip = document.createElement('div');
        chip.className = 'stage-chip theme-' + st.theme;
        const code = document.createElement('span');
        code.className = 'stage-chip-code';
        code.textContent = st.hud;
        const name = document.createElement('span');
        name.className = 'stage-chip-name';
        name.textContent = st.name;
        chip.appendChild(code);
        chip.appendChild(name);
        chipList.appendChild(chip);
      });
    }

    const replay = document.getElementById('replay-buttons');
    if (replay) {
      replay.innerHTML = '';
      STAGES.forEach((st, i) => {
        const btn = document.createElement('button');
        btn.className = 'btn btn-stage';
        btn.type = 'button';
        btn.dataset.stage = String(i);
        const span = document.createElement('span');
        span.textContent = st.hud;
        const small = document.createElement('small');
        small.textContent = st.name;
        btn.appendChild(span);
        btn.appendChild(small);
        btn.addEventListener('click', () => {
          beginRun(selectedChar || 'jana', i);
        });
        replay.appendChild(btn);
      });
    }
  }

  /* ---------------- Tilt prompt (mobile portrait) ---------------- */
  const tiltPromptEl = document.getElementById('tilt-prompt');
  const btnTiltOk = document.getElementById('btn-tilt-ok');

  function isPortrait() {
    return window.innerHeight > window.innerWidth;
  }

  function isMobile() {
    return isTouchDevice || window.innerWidth <= 760;
  }

  function updateTiltPrompt() {
    if (!tiltPromptEl || !btnTiltOk) return;
    const show = isMobile() && isPortrait() && gameState === 'SELECT';
    tiltPromptEl.classList.toggle('visible', show);
  }

  if (btnTiltOk) {
    btnTiltOk.addEventListener('click', () => {
      if (tiltPromptEl) tiltPromptEl.classList.remove('visible');
    });
  }

  window.addEventListener('resize', updateTiltPrompt);
  window.addEventListener('orientationchange', () => {
    setTimeout(updateTiltPrompt, 150);
  });

  /* ---------------- UI wiring ---------------- */
  document.querySelectorAll('.char-card').forEach(card => {
    const startThis = () => {
      const charKey = card.dataset.char;
      document.querySelectorAll('.char-card').forEach(c => c.classList.remove('selected'));
      card.classList.add('selected');
      beginRun(charKey, 0);
    };

    const btn = card.querySelector('.select-btn');
    if (btn) {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        startThis();
      });
    }
    card.addEventListener('click', startThis);
  });

  document.getElementById('btn-play-again-win').addEventListener('click', () => {
    beginRun(selectedChar || 'jana', 0);
  });
  document.getElementById('btn-back-win').addEventListener('click', toCharacterSelect);

  document.getElementById('btn-play-again-lose').addEventListener('click', () => {
    beginRun(selectedChar || 'jana', 0);
  });
  document.getElementById('btn-back-lose').addEventListener('click', toCharacterSelect);

  /* ---------------- Boot ---------------- */
  buildStageLists();
  loadAssets();
  requestAnimationFrame(previewLoop);
  updateTouchUI();
  computeView();
  updateTiltPrompt();
})();
