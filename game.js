// Marimba Periscope — 2-Stage Grid Stealth Chamber
(() => {
  'use strict';

  const TILE = 48;
  const COLS = 20;
  const ROWS = 12;
  const WORLD_W = COLS * TILE; // 960
  const WORLD_H = ROWS * TILE; // 576

  // --- Optional Web Audio Feedback ---
  class Sound {
    constructor() {
      this.ctx = null;
      this.muted = false;
    }
    unlock() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) this.ctx = new AC();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }
    toggle() {
      this.muted = !this.muted;
      return this.muted;
    }
    tone(freq, dur = 0.2, type = 'sine', vol = 0.14) {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(vol, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }
    playPrism() {
      this.tone(587.33, 0.18, 'triangle', 0.16);
      setTimeout(() => this.tone(880, 0.22, 'sine', 0.12), 55);
    }
    playExit() {
      [440, 554.37, 659.25, 880].forEach((f, i) => {
        setTimeout(() => this.tone(f, 0.26, 'triangle', 0.15), i * 80);
      });
    }
    playCaught() {
      this.tone(220, 0.22, 'sawtooth', 0.12);
      setTimeout(() => this.tone(160, 0.32, 'sawtooth', 0.14), 110);
    }
  }

  const sound = new Sound();

  // --- Grid Stage Definitions ---
  // Legend: '#' = wall, '.' = walkable floor, 'S' = player spawn,
  //         'P' = prism, 'H' = hazard, 'E' = exit
  const STAGES = [
    {
      name: 'Stage 1: Outer Gallery',
      emitter: { c: 0.5, r: 2.5, angle: 0 },
      grid: [
        '####################',
        '#..................#',
        '#......P.......P...#',
        '#..#...#...#.......#',
        '#..#.......#...#...#',
        '#S.#.......#...#..E#',
        '#..#.......#...#...#',
        '#..#...#...#.......#',
        '#..................#',
        '#..................#',
        '#..................#',
        '####################'
      ],
      sentries: [
        { speed: 78, range: 160, fov: 0.68, path: [{ c: 11.5, r: 1.5 }, { c: 11.5, r: 10.5 }] }
      ]
    },
    {
      name: 'Stage 2: Inner Sanctum',
      emitter: { c: 0.5, r: 1.5, angle: 0 },
      grid: [
        '####################',
        '#..P...H...#......E#',
        '#..#..H..U.#...#...#',
        '#..#...P..D#...#.P.#',
        '#..#..###..#...#...#',
        '#...H.#P#..H..U.D..#',
        '#..H..#.#..U...#...#',
        '#..#..###..#...#H..#',
        '#..#...U..D#...#H..#',
        '#S.#...P...#...#...#',
        '#..#..H....H..U#...#',
        '####################'
      ],
      sentries: [
        { speed: 128, range: 180, fov: 0.76, path: [{ c: 5.5, r: 1.5 }, { c: 10.5, r: 1.5 }, { c: 10.5, r: 3.5 }, { c: 5.5, r: 3.5 }] },
        { speed: 132, range: 180, fov: 0.74, path: [{ c: 10.5, r: 9.5 }, { c: 4.5, r: 9.5 }] },
        { speed: 138, range: 185, fov: 0.76, path: [{ c: 13.5, r: 2.5 }, { c: 13.5, r: 9.5 }, { c: 17.5, r: 9.5 }, { c: 17.5, r: 2.5 }] }
      ]
    }
  ];

  // --- DOM & Canvas ---
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');

  const ui = {
    hud: document.getElementById('hud'),
    controlsBar: document.getElementById('controlsBar'),
    stage: document.getElementById('hudStage'),
    goal: document.getElementById('hudGoal'),
    moves: document.getElementById('hudMoves'),
    safeTiles: document.getElementById('hudSafeTiles'),
    dampeners: document.getElementById('hudDampeners'),
    lives: document.getElementById('hudLives'),
    alertBar: document.getElementById('hudAlertBar'),
    time: document.getElementById('hudTime'),
    restartStageBtn: document.getElementById('restartStageBtn'),
    muteBtn: document.getElementById('muteBtn'),
    startOverlay: document.getElementById('startOverlay'),
    caughtOverlay: document.getElementById('caughtOverlay'),
    stageClearOverlay: document.getElementById('stageClearOverlay'),
    victoryOverlay: document.getElementById('victoryOverlay'),
    startBtn: document.getElementById('startBtn'),
    retryBtn: document.getElementById('retryBtn'),
    nextStageBtn: document.getElementById('nextStageBtn'),
    playAgainBtn: document.getElementById('playAgainBtn'),
    victorySubtitle: document.getElementById('victorySubtitle'),
    victoryTime: document.getElementById('victoryTime'),
    victorySpotted: document.getElementById('victorySpotted')
  };

  // --- State ---
  const state = {
    mode: 'title', // title | playing | caught | stageclear | victory
    stageIdx: 0,
    elapsed: 0,
    retries: 0,
    moves: 0,
    lives: 3,
    maxLives: 3,
    invuln: 0,
    hitFlash: 0,
    hitMsg: '',
    hitMsgTimer: 0,
    alert: 0,
    player: { col: 1, row: 5, x: 72, y: 264, r: 14 },
    walls: [],
    hazards: [],
    unstable: [],
    dampeners: [],
    prisms: [],
    selectedPrism: null,
    beamSegments: [],
    safeTiles: new Set(),
    exit: null,
    sentries: [],
    viewScale: 1,
    offsetX: 0,
    offsetY: 0,
    pulse: 0
  };

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const topReserve = 66;
    const bottomReserve = 46;
    const padX = 24;
    state.viewScale = Math.min(
      (w - padX) / WORLD_W,
      (h - topReserve - bottomReserve) / WORLD_H
    );
    state.offsetX = (w - WORLD_W * state.viewScale) * 0.5;
    state.offsetY = topReserve + (h - topReserve - bottomReserve - WORLD_H * state.viewScale) * 0.5;
  }

  function loadStage(idx) {
    state.stageIdx = idx;
    const def = STAGES[idx];
    state.walls = [];
    state.hazards = [];
    state.unstable = [];
    state.dampeners = [];
    state.prisms = [];
    state.selectedPrism = null;
    state.exit = null;
    state.alert = 0;

    for (let r = 0; r < ROWS; r++) {
      const row = def.grid[r];
      for (let c = 0; c < COLS; c++) {
        const ch = row[c];
        const x = c * TILE;
        const y = r * TILE;
        if (ch === '#') {
          state.walls.push({ x, y, w: TILE, h: TILE });
        } else if (ch === 'S') {
          state.player.col = c;
          state.player.row = r;
          state.player.x = x + TILE * 0.5;
          state.player.y = y + TILE * 0.5;
        } else if (ch === 'P') {
          state.prisms.push({ x: x + TILE * 0.5, y: y + TILE * 0.5, angle: 0, collected: false });
        } else if (ch === 'H') {
          state.hazards.push({ x: x + 6, y: y + 6, w: TILE - 12, h: TILE - 12 });
        } else if (ch === 'U') {
          state.unstable.push({ c, r, x, y, timer: 2.0, triggered: false, crumbled: false });
        } else if (ch === 'D') {
          // Off-beat phase offset based on position so dampeners alternate
          const idx = state.dampeners.length;
          state.dampeners.push({
            c, r,
            x: x + TILE * 0.5,
            y: y + TILE * 0.5,
            period: 3.4,
            phase: (idx * 1.15) % 3.4,
            active: false
          });
        } else if (ch === 'E') {
          state.exit = { x: x + 4, y: y + 4, w: TILE - 8, h: TILE - 8 };
        }
      }
    }

    state.sentries = def.sentries.map(s => {
      const pts = s.path.map(p => ({ x: p.c * TILE, y: p.r * TILE }));
      return {
        x: pts[0].x,
        y: pts[0].y,
        path: pts,
        targetIdx: 1 % pts.length,
        speed: s.speed,
        range: s.range,
        fov: s.fov,
        angle: Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x)
      };
    });

    ui.stage.textContent = `${idx + 1} / ${STAGES.length}`;
    if (ui.goal) ui.goal.textContent = idx === 0 ? 'Cross to Exit' : 'Dodge & Exit';
    updatePrismsHUD();
    updateLivesHUD();
    updateMovesHUD();
    ui.alertBar.style.width = '0%';
    refreshBeam();
  }

  function updateMovesHUD() {
    if (ui.moves) ui.moves.textContent = String(state.moves);
  }

  function updateDampenersHUD() {
    if (!ui.dampeners) return;
    if (state.dampeners.length === 0) {
      ui.dampeners.textContent = 'None';
      ui.dampeners.style.color = 'rgba(255, 245, 230, 0.55)';
    } else {
      const onCount = state.dampeners.filter(d => d.active).length;
      ui.dampeners.textContent = `${onCount} / ${state.dampeners.length} ON`;
      ui.dampeners.style.color = onCount > 0 ? '#d38cff' : '#9ee8d8';
    }
  }

  function updatePrismsHUD() {
    // Kept as a no-op if PRISMS pill is replaced by compact HUD
  }

  // --- Geometry & LOS ---
  function circleRectCollide(cx, cy, r, rect) {
    const nx = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
    const ny = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
    const dx = cx - nx;
    const dy = cy - ny;
    return (dx * dx + dy * dy) < (r * r);
  }

  function segIntersectsRect(x1, y1, x2, y2, rect) {
    let t0 = 0;
    let t1 = 1;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const checks = [
      [-dx, x1 - rect.x],
      [dx, rect.x + rect.w - x1],
      [-dy, y1 - rect.y],
      [dy, rect.y + rect.h - y1]
    ];
    for (const [p, q] of checks) {
      if (Math.abs(p) < 1e-8) {
        if (q < 0) return false;
      } else {
        const r = q / p;
        if (p < 0) {
          if (r > t1) return false;
          if (r > t0) t0 = r;
        } else {
          if (r < t0) return false;
          if (r < t1) t1 = r;
        }
      }
    }
    return true;
  }

  function canSentrySeePlayer(sentry) {
    const dx = state.player.x - sentry.x;
    const dy = state.player.y - sentry.y;
    const dist = Math.hypot(dx, dy);
    if (dist > sentry.range) return false;

    const toPlayer = Math.atan2(dy, dx);
    let diff = toPlayer - sentry.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    if (Math.abs(diff) > sentry.fov * 0.5) return false;

    for (const w of state.walls) {
      if (segIntersectsRect(sentry.x, sentry.y, state.player.x, state.player.y, w)) {
        return false;
      }
    }
    return true;
  }

  function failStage(reason = 'Hazard hit!') {
    if (state.invuln > 0) return;
    state.lives = Math.max(0, state.lives - 1);
    updateLivesHUD();
    sound.playCaught();
    state.hitFlash = 0.45;
    state.hitMsg = `${reason}  −1 LIFE`;
    state.hitMsgTimer = 1.6;

    if (state.lives <= 0) {
      state.mode = 'caught';
      state.retries++;
      ui.caughtOverlay.classList.remove('hidden');
      return;
    }

    // Respawn player at stage start with brief invulnerability
    const def = STAGES[state.stageIdx];
    for (let r = 0; r < ROWS; r++) {
      const c = def.grid[r].indexOf('S');
      if (c !== -1) {
        state.player.col = c;
        state.player.row = r;
        state.player.x = c * TILE + TILE * 0.5;
        state.player.y = r * TILE + TILE * 0.5;
        break;
      }
    }
    state.alert = 0;
    state.invuln = 1.6;
  }

  // --- Update ---
  function update(dt) {
    state.pulse += dt * 3.2;
    if (state.mode !== 'playing') return;

    state.elapsed += dt;
    ui.time.textContent = `${Math.floor(state.elapsed)}s`;
    if (state.invuln > 0) state.invuln = Math.max(0, state.invuln - dt);
    if (state.hitFlash > 0) state.hitFlash = Math.max(0, state.hitFlash - dt);
    if (state.hitMsgTimer > 0) state.hitMsgTimer = Math.max(0, state.hitMsgTimer - dt);

    // Smoothly snap player visual position to current tile center
    const targetX = state.player.col * TILE + TILE * 0.5;
    const targetY = state.player.row * TILE + TILE * 0.5;
    state.player.x += (targetX - state.player.x) * Math.min(1, dt * 18);
    state.player.y += (targetY - state.player.y) * Math.min(1, dt * 18);

    // Prisms pickup
    for (const p of state.prisms) {
      if (!p.collected && Math.hypot(state.player.x - p.x, state.player.y - p.y) < state.player.r + 12) {
        p.collected = true;
        if (state.selectedPrism === p) state.selectedPrism = null;
        refreshBeam();
        sound.playPrism();
        updatePrismsHUD();
      }
    }

    // Off-beat pulsing acoustic dampeners (Stage 2)
    let dampChanged = false;
    for (const d of state.dampeners) {
      const t = (state.elapsed + d.phase) % d.period;
      const shouldBeActive = t < d.period * 0.52;
      if (shouldBeActive !== d.active) {
        d.active = shouldBeActive;
        dampChanged = true;
      }
    }
    if (dampChanged) {
      refreshBeam();
    }

    // Unstable crumbling floor tiles (2-second countdown when stepped on)
    for (const u of state.unstable) {
      const onTile = state.player.col === u.c && state.player.row === u.r;
      if (onTile && !u.triggered && !u.crumbled) {
        u.triggered = true;
        sound.tone(320, 0.1, 'triangle', 0.12);
      }
      if (u.triggered && !u.crumbled) {
        u.timer -= dt;
        if (u.timer <= 0) {
          u.timer = 0;
          u.crumbled = true;
          sound.tone(130, 0.25, 'sawtooth', 0.13);
        }
      }
      if (u.crumbled && onTile) {
        failStage('Fell into pit!');
        return;
      }
    }

    // Hazard collision
    for (const h of state.hazards) {
      if (circleRectCollide(state.player.x, state.player.y, state.player.r - 3, h)) {
        failStage('Trap hit!');
        return;
      }
    }

    // Sentries patrol & vision
    let spotted = false;
    for (const s of state.sentries) {
      const target = s.path[s.targetIdx];
      const dx = target.x - s.x;
      const dy = target.y - s.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 4) {
        s.targetIdx = (s.targetIdx + 1) % s.path.length;
      } else {
        s.x += (dx / dist) * s.speed * dt;
        s.y += (dy / dist) * s.speed * dt;
        const desiredAngle = Math.atan2(dy, dx);
        let diff = desiredAngle - s.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        s.angle += diff * Math.min(1, dt * 8);
      }

      if (Math.hypot(state.player.x - s.x, state.player.y - s.y) < state.player.r + 14) {
        failStage('Sentry collision!');
        return;
      }

      if (canSentrySeePlayer(s)) {
        spotted = true;
      }
    }

    if (spotted) {
      state.alert = Math.min(1, state.alert + dt * 2.2);
      if (state.alert >= 1) {
        failStage('Spotted by sentry!');
        return;
      }
    } else {
      state.alert = Math.max(0, state.alert - dt * 1.4);
    }
    ui.alertBar.style.width = `${Math.round(state.alert * 100)}%`;

    // Exit check
    if (state.exit && circleRectCollide(state.player.x, state.player.y, state.player.r, state.exit)) {
      sound.playExit();
      if (state.stageIdx < STAGES.length - 1) {
        state.mode = 'stageclear';
        ui.stageClearOverlay.classList.remove('hidden');
      } else {
        state.mode = 'victory';
        ui.victorySubtitle.textContent = 'You cleared both grid chambers and reached the final Exit!';
        ui.victoryTime.textContent = `${Math.floor(state.elapsed)}s`;
        ui.victorySpotted.textContent = String(state.retries);
        ui.victoryOverlay.classList.remove('hidden');
      }
    }
  }

  function tracePitchBeam() {
    const def = STAGES[state.stageIdx];
    if (!def.emitter) return [];
    const segments = [];
    let ox = def.emitter.c * TILE;
    let oy = def.emitter.r * TILE;
    let angle = def.emitter.angle;
    const visited = new Set();

    for (let bounce = 0; bounce < 8; bounce++) {
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      let bestT = 1200;
      let hitPrism = null;

      // Check prism stalks
      for (const p of state.prisms) {
        if (p.collected || visited.has(p)) continue;
        const fx = ox - p.x;
        const fy = oy - p.y;
        const b = 2 * (fx * dx + fy * dy);
        const c = fx * fx + fy * fy - 18 * 18;
        const disc = b * b - 4 * c;
        if (disc >= 0) {
          const t = (-b - Math.sqrt(disc)) * 0.5;
          if (t > 8 && t < bestT) {
            bestT = t;
            hitPrism = p;
          }
        }
      }

      // Check active acoustic dampeners (intercept the beam when active)
      for (const d of state.dampeners) {
        if (!d.active) continue;
        const fx = ox - d.x;
        const fy = oy - d.y;
        const b = 2 * (fx * dx + fy * dy);
        const c = fx * fx + fy * fy - 20 * 20;
        const disc = b * b - 4 * c;
        if (disc >= 0) {
          const t = (-b - Math.sqrt(disc)) * 0.5;
          if (t > 8 && t < bestT) {
            bestT = t;
            hitPrism = null;
          }
        }
      }

      // Check walls (skip the emitter's own outer edge at t < 16)
      for (const w of state.walls) {
        const invX = dx !== 0 ? 1 / dx : 1e9;
        const invY = dy !== 0 ? 1 / dy : 1e9;
        const t1 = (w.x - ox) * invX;
        const t2 = (w.x + w.w - ox) * invX;
        const t3 = (w.y - oy) * invY;
        const t4 = (w.y + w.h - oy) * invY;
        const tmin = Math.max(Math.min(t1, t2), Math.min(t3, t4));
        const tmax = Math.min(Math.max(t1, t2), Math.max(t3, t4));
        if (tmax >= 0 && tmin <= tmax && tmin > 16 && tmin < bestT) {
          bestT = tmin;
          hitPrism = null;
        }
      }

      // Check board edges explicitly (0..WORLD_W, 0..WORLD_H)
      if (dx > 0) { const t = (WORLD_W - ox) / dx; if (t > 4 && t < bestT) { bestT = t; hitPrism = null; } }
      if (dx < 0) { const t = (0 - ox) / dx;       if (t > 4 && t < bestT) { bestT = t; hitPrism = null; } }
      if (dy > 0) { const t = (WORLD_H - oy) / dy; if (t > 4 && t < bestT) { bestT = t; hitPrism = null; } }
      if (dy < 0) { const t = (0 - oy) / dy;       if (t > 4 && t < bestT) { bestT = t; hitPrism = null; } }

      const ex = hitPrism ? hitPrism.x : ox + dx * bestT;
      const ey = hitPrism ? hitPrism.y : oy + dy * bestT;
      segments.push({
        x1: ox, y1: oy,
        x2: ex, y2: ey,
        bounce: bounce + 1,
        hitPrism
      });

      if (!hitPrism) break;
      visited.add(hitPrism);
      ox = hitPrism.x;
      oy = hitPrism.y;
      angle = hitPrism.angle;
    }

    return segments;
  }

  function computeSafeTiles(segments) {
    const safe = new Set();
    const grid = STAGES[state.stageIdx].grid;
    for (const seg of segments) {
      const dist = Math.hypot(seg.x2 - seg.x1, seg.y2 - seg.y1);
      const steps = Math.max(1, Math.ceil(dist / 8));
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const x = seg.x1 + (seg.x2 - seg.x1) * u;
        const y = seg.y1 + (seg.y2 - seg.y1) * u;
        const c = Math.floor(x / TILE);
        const r = Math.floor(y / TILE);
        if (c >= 0 && c < COLS && r >= 0 && r < ROWS && grid[r][c] !== '#') {
          safe.add(`${c},${r}`);
        }
      }
    }
    return safe;
  }

  function updateLivesHUD() {
    if (ui.lives) {
      ui.lives.textContent = '♥'.repeat(Math.max(0, state.lives)) + '♡'.repeat(Math.max(0, state.maxLives - state.lives));
    }
  }

  function refreshBeam() {
    state.beamSegments = tracePitchBeam();
    state.safeTiles = computeSafeTiles(state.beamSegments);
    if (ui.safeTiles) ui.safeTiles.textContent = String(state.safeTiles.size);
    updateDampenersHUD();
  }

  // --- Render ---
  function render() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    ctx.fillStyle = '#18100c';
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(state.offsetX, state.offsetY);
    ctx.scale(state.viewScale, state.viewScale);

    // Walkable floor grid (calm low-contrast espresso so active elements pop)
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const isEven = (r + c) % 2 === 0;
        ctx.fillStyle = isEven ? '#2c231e' : '#251d19';
        ctx.fillRect(c * TILE, r * TILE, TILE, TILE);
        ctx.strokeStyle = 'rgba(255, 240, 215, 0.04)';
        ctx.lineWidth = 1;
        ctx.strokeRect(c * TILE + 0.5, r * TILE + 0.5, TILE - 1, TILE - 1);

        // Safe corridor tile reached by the mallet pitch beam
        if (state.safeTiles.has(`${c},${r}`)) {
          const tx = c * TILE;
          const ty = r * TILE;
          ctx.fillStyle = 'rgba(46, 214, 168, 0.24)';
          ctx.fillRect(tx + 1, ty + 1, TILE - 2, TILE - 2);
          ctx.strokeStyle = 'rgba(90, 255, 208, 0.62)';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(tx + 3, ty + 3, TILE - 6, TILE - 6);
          // Subtle corner/center safe-path marker dot
          ctx.fillStyle = 'rgba(130, 255, 220, 0.72)';
          ctx.beginPath();
          ctx.arc(tx + TILE * 0.5, ty + TILE * 0.5, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Subtle helper to draw crisp pill labels that stay readable over cones
    function drawLabel(text, x, y, bgColor, textColor) {
      ctx.save();
      ctx.font = '800 9px "Segoe UI", system-ui, sans-serif';
      const tw = ctx.measureText(text).width;
      const pw = tw + 8;
      const ph = 13;
      ctx.fillStyle = bgColor;
      ctx.beginPath();
      ctx.roundRect(x - pw / 2, y - ph / 2, pw, ph, 4);
      ctx.fill();
      ctx.fillStyle = textColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, x, y + 0.5);
      ctx.restore();
    }

    // Stage 1 subtle in-world teaching cues (drawn on floor so board stays clean)
    if (state.stageIdx === 0) {
      drawLabel('1. WASD / ARROWS', 120, 316, 'rgba(20, 20, 20, 0.72)', '#e8fbff');
      drawLabel('2. CLICK + Q/E TO ROTATE', 360, 74, 'rgba(60, 38, 10, 0.80)', '#ffe6a3');
      drawLabel('3. TIME THE SENTRY', 552, 46, 'rgba(72, 22, 18, 0.80)', '#ffd2c9');
    }

    // Patrol paths (dashed amber route lines + waypoint dots)
    ctx.save();
    for (const s of state.sentries) {
      ctx.setLineDash([5, 7]);
      ctx.strokeStyle = 'rgba(244, 168, 59, 0.34)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      s.path.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      if (s.path.length > 2) ctx.closePath();
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(244, 168, 59, 0.55)';
      for (const p of s.path) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // Sentry vision cones (drawn under walls, entities, and labels)
    for (const s of state.sentries) {
      const sees = canSentrySeePlayer(s);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.arc(s.x, s.y, s.range, s.angle - s.fov / 2, s.angle + s.fov / 2);
      ctx.closePath();
      ctx.fillStyle = sees ? 'rgba(255, 72, 66, 0.30)' : 'rgba(244, 180, 50, 0.16)';
      ctx.fill();
      ctx.strokeStyle = sees ? 'rgba(255, 92, 86, 0.85)' : 'rgba(244, 180, 50, 0.55)';
      ctx.lineWidth = sees ? 2.2 : 1.5;
      ctx.stroke();
      ctx.restore();
    }

    // Unstable crumbling tiles (Stage 2)
    for (const u of state.unstable) {
      const ucx = u.x + TILE * 0.5;
      const ucy = u.y + TILE * 0.5;
      ctx.save();
      if (u.crumbled) {
        // Collapsed dark pit
        ctx.fillStyle = '#0d0806';
        ctx.fillRect(u.x + 2, u.y + 2, TILE - 4, TILE - 4);
        ctx.strokeStyle = 'rgba(240, 110, 94, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 4]);
        ctx.strokeRect(u.x + 3, u.y + 3, TILE - 6, TILE - 6);
        drawLabel('BROKEN', ucx, ucy, 'rgba(30, 12, 10, 0.94)', '#ff8577');
      } else {
        const ratio = u.triggered ? Math.max(0, u.timer / 2.0) : 1;
        const urgent = u.triggered && u.timer <= 0.75;
        const warn = u.triggered && !urgent;

        // Progressive shake as deadline gets closer
        const shakeAmt = !u.triggered ? 0 : (urgent ? 2.6 : 1.1);
        const shakeX = shakeAmt ? Math.sin(state.pulse * (urgent ? 22 : 12)) * shakeAmt : 0;
        const shakeY = shakeAmt ? Math.cos(state.pulse * (urgent ? 18 : 10)) * (shakeAmt * 0.5) : 0;
        ctx.translate(shakeX, shakeY);

        // Color shifts: ochre (idle) -> bright orange (warn) -> pulsing crimson (urgent)
        const fillCol = !u.triggered
          ? 'rgba(180, 130, 60, 0.25)'
          : urgent
            ? `rgba(220, 48, 42, ${0.55 + 0.28 * Math.sin(state.pulse * 16)})`
            : `rgba(244, 135, 38, ${0.42 + 0.2 * (1 - ratio)})`;
        const strokeCol = !u.triggered ? '#c9974c' : (urgent ? '#ff4d4d' : '#ff9f43');

        ctx.fillStyle = fillCol;
        ctx.strokeStyle = strokeCol;
        ctx.lineWidth = urgent ? 2.8 : 2;
        ctx.beginPath();
        ctx.roundRect(u.x + 3, u.y + 3, TILE - 6, TILE - 6, 5);
        ctx.fill();
        ctx.stroke();

        // Deepening crack lines
        ctx.strokeStyle = urgent ? '#ffe0e0' : (warn ? '#fff0d0' : 'rgba(255, 224, 160, 0.55)');
        ctx.lineWidth = urgent ? 2 : 1.4;
        ctx.beginPath();
        ctx.moveTo(u.x + 9, u.y + 9);
        ctx.lineTo(ucx, ucy - 2);
        ctx.lineTo(u.x + TILE - 9, u.y + 11);
        ctx.moveTo(ucx, ucy - 2);
        ctx.lineTo(u.x + TILE - 13, u.y + TILE - 9);
        if (u.triggered) {
          ctx.moveTo(ucx, ucy - 2);
          ctx.lineTo(u.x + 11, u.y + TILE - 11);
        }
        ctx.stroke();

        // Shrinking radial countdown ring when triggered
        if (u.triggered) {
          ctx.beginPath();
          ctx.arc(ucx, ucy - 2, 13, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
          ctx.strokeStyle = urgent ? '#ffffff' : '#ffe6a3';
          ctx.lineWidth = 3;
          ctx.stroke();

          // Bottom linear progress bar for quick peripheral reading
          const barW = TILE - 12;
          ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
          ctx.fillRect(u.x + 6, u.y + 5, barW, 4);
          ctx.fillStyle = urgent ? '#ff4d4d' : '#ffd269';
          ctx.fillRect(u.x + 6, u.y + 5, barW * ratio, 4);
        }

        const lbl = u.triggered ? `${u.timer.toFixed(1)}s` : 'CRACKED';
        const lblBg = urgent ? 'rgba(130, 14, 14, 0.96)' : 'rgba(72, 38, 10, 0.94)';
        const lblFg = urgent ? '#ffffff' : '#ffe6b0';
        drawLabel(lbl, ucx, u.y + TILE - 7, lblBg, lblFg);
      }
      ctx.restore();
    }

    // Hazards (distinct red warning plates with diagonal caution icon & TRAP label)
    const hPulse = 0.78 + 0.22 * Math.sin(state.pulse * 1.8);
    for (const hz of state.hazards) {
      const hcx = hz.x + hz.w / 2;
      const hcy = hz.y + hz.h / 2;
      ctx.save();
      ctx.fillStyle = `rgba(180, 38, 38, ${0.42 * hPulse})`;
      ctx.strokeStyle = '#ff5c5c';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(hz.x, hz.y, hz.w, hz.h, 6);
      ctx.fill();
      ctx.stroke();

      // Bold X hazard symbol
      ctx.strokeStyle = '#ffd1d1';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(hcx - 8, hcy - 9);
      ctx.lineTo(hcx + 8, hcy + 5);
      ctx.moveTo(hcx + 8, hcy - 9);
      ctx.lineTo(hcx - 8, hcy + 5);
      ctx.stroke();
      ctx.restore();

      drawLabel('TRAP', hcx, hz.y + hz.h - 6, 'rgba(90, 14, 14, 0.92)', '#ffd6d6');
    }

    // Exit tile (emerald archway with glowing border & EXIT label)
    if (state.exit) {
      const ex = state.exit;
      const ecx = ex.x + ex.w / 2;
      const ecy = ex.y + ex.h / 2;
      const glow = 0.65 + 0.35 * Math.sin(state.pulse);
      ctx.save();
      ctx.shadowColor = '#2ee6b6';
      ctx.shadowBlur = 22 * glow;
      ctx.fillStyle = 'rgba(20, 120, 96, 0.65)';
      ctx.strokeStyle = '#52ffd0';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(ex.x, ex.y, ex.w, ex.h, 8);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Upward/right exit chevron
      ctx.strokeStyle = '#e7fffa';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(ecx - 5, ecy - 10);
      ctx.lineTo(ecx + 4, ecy - 3);
      ctx.lineTo(ecx - 5, ecy + 4);
      ctx.stroke();
      ctx.restore();

      drawLabel('EXIT', ecx, ex.y + ex.h - 7, 'rgba(10, 74, 58, 0.95)', '#d9fff5');
    }

    // Walls (raised beveled blocks so corridors read instantly)
    for (const wl of state.walls) {
      ctx.fillStyle = '#4e3528';
      ctx.fillRect(wl.x, wl.y, wl.w, wl.h);
      // Top bevel highlight
      ctx.fillStyle = '#6b4937';
      ctx.fillRect(wl.x + 2, wl.y + 2, wl.w - 4, wl.h - 8);
      // Crisp border
      ctx.strokeStyle = '#8e634b';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(wl.x + 0.75, wl.y + 0.75, wl.w - 1.5, wl.h - 1.5);
    }

    // Mallet Pitch Beam path (live, redirected by prism stalks, stops at walls/edges)
    const beamSegments = state.beamSegments;
    const defEmitter = STAGES[state.stageIdx].emitter;
    if (beamSegments.length > 0) {
      for (const seg of beamSegments) {
        ctx.save();
        ctx.lineCap = 'round';
        // Outer amber glow
        ctx.strokeStyle = 'rgba(255, 196, 61, 0.72)';
        ctx.shadowColor = '#ffb72b';
        ctx.shadowBlur = 14;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(seg.x1, seg.y1);
        ctx.lineTo(seg.x2, seg.y2);
        ctx.stroke();

        // Crisp bright white-gold core
        ctx.shadowBlur = 0;
        ctx.strokeStyle = '#fff9df';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(seg.x1, seg.y1);
        ctx.lineTo(seg.x2, seg.y2);
        ctx.stroke();

        // Animated traveling pulse bead along the beam
        const t = (state.pulse * 0.55) % 1;
        const px = seg.x1 + (seg.x2 - seg.x1) * t;
        const py = seg.y1 + (seg.y2 - seg.y1) * t;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(px, py, 3.8, 0, Math.PI * 2);
        ctx.fill();

        // Highlight prism hit relay or wall/edge stop spark
        if (seg.hitPrism) {
          ctx.strokeStyle = '#fff3b0';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(seg.x2, seg.y2, 16, 0, Math.PI * 2);
          ctx.stroke();
          drawLabel(`${seg.bounce}`, seg.x2 + 14, seg.y2 - 14, 'rgba(92, 58, 12, 0.96)', '#fff3b0');
        } else {
          ctx.fillStyle = '#ffe28a';
          ctx.beginPath();
          ctx.arc(seg.x2, seg.y2, 5.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    // Off-beat Acoustic Dampeners (Stage 2)
    for (const d of state.dampeners) {
      ctx.save();
      ctx.translate(d.x, d.y);
      if (d.active) {
        const p = 0.78 + 0.22 * Math.sin(state.pulse * 3);
        ctx.shadowColor = '#b45cff';
        ctx.shadowBlur = 18 * p;
        ctx.fillStyle = 'rgba(130, 50, 210, 0.45)';
        ctx.strokeStyle = '#d38cff';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.arc(0, 0, 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Wave-cancel bars icon
        ctx.shadowBlur = 0;
        ctx.strokeStyle = '#f3d9ff';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-7, -7);
        ctx.lineTo(7, 7);
        ctx.moveTo(7, -7);
        ctx.lineTo(-7, 7);
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(70, 45, 95, 0.22)';
        ctx.strokeStyle = 'rgba(180, 120, 230, 0.42)';
        ctx.lineWidth = 1.8;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(0, 0, 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();

      drawLabel(
        d.active ? 'DAMP ON' : 'OFF',
        d.x,
        d.y + 21,
        d.active ? 'rgba(66, 20, 108, 0.95)' : 'rgba(42, 28, 56, 0.85)',
        d.active ? '#f0d6ff' : '#bda0d9'
      );
    }

    // Beam Emitter node on chamber wall
    if (defEmitter) {
      const ex = defEmitter.c * TILE;
      const ey = defEmitter.r * TILE;
      ctx.save();
      ctx.fillStyle = '#f4a83b';
      ctx.strokeStyle = '#fff5e6';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ex, ey, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      drawLabel('BEAM', ex + 4, ey - 18, 'rgba(92, 58, 12, 0.94)', '#ffe6a3');
    }

    // Prisms (bright amber diamond crystals with PRISM label & selection highlight)
    for (const p of state.prisms) {
      if (p.collected) continue;
      const isSelected = state.selectedPrism === p;
      const bob = Math.sin(state.pulse * 1.3 + p.x) * 2;

      if (isSelected) {
        ctx.save();
        ctx.translate(p.x, p.y - 2 + bob);
        // Outer pulsing selection halo
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([5, 4]);
        ctx.rotate(state.pulse * 0.6);
        ctx.beginPath();
        ctx.arc(0, 0, 20 + Math.sin(state.pulse * 2) * 2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      ctx.save();
      ctx.translate(p.x, p.y - 2 + bob);
      ctx.rotate(p.angle);
      ctx.shadowColor = isSelected ? '#ffffff' : '#f4a83b';
      ctx.shadowBlur = isSelected ? 20 : 12;

      // Directional prism mirror bar (clearly shows current orientation)
      ctx.fillStyle = isSelected ? '#fff0a8' : '#ffd56b';
      ctx.strokeStyle = isSelected ? '#26d4ff' : '#fff5d6';
      ctx.lineWidth = isSelected ? 2.8 : 2;
      ctx.beginPath();
      ctx.moveTo(15, 0);
      ctx.lineTo(-10, -10);
      ctx.lineTo(-5, 0);
      ctx.lineTo(-10, 10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Forward tip indicator dot
      ctx.shadowBlur = 0;
      ctx.fillStyle = isSelected ? '#0e4c64' : '#7a480a';
      ctx.beginPath();
      ctx.arc(6, 0, 2.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Compact orientation tag when selected
      const deg = ((Math.round((p.angle * 180) / Math.PI) % 360) + 360) % 360;
      drawLabel(
        isSelected ? `SELECTED ${deg}°` : 'PRISM',
        p.x,
        p.y + 18,
        isSelected ? 'rgba(10, 82, 108, 0.96)' : 'rgba(92, 58, 12, 0.92)',
        isSelected ? '#e8fbff' : '#ffe6a3'
      );
    }

    // Sentries (directional crimson chevron/shield bots with SENTRY label)
    for (const s of state.sentries) {
      const sees = canSentrySeePlayer(s);
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);
      ctx.shadowColor = sees ? '#ff3b3b' : '#f06e5e';
      ctx.shadowBlur = sees ? 18 : 8;
      ctx.fillStyle = sees ? '#ff3b3b' : '#d9483b';
      ctx.strokeStyle = '#fff5e6';
      ctx.lineWidth = 2;
      // Distinct pointed triangular sentry hull
      ctx.beginPath();
      ctx.moveTo(16, 0);
      ctx.lineTo(-12, -12);
      ctx.lineTo(-7, 0);
      ctx.lineTo(-12, 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Glowing front sensor eye
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#fff2a6';
      ctx.beginPath();
      ctx.arc(6, 0, 3.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      drawLabel(
        sees ? 'ALERT!' : 'SENTRY',
        s.x,
        s.y - 22,
        sees ? 'rgba(180, 18, 18, 0.96)' : 'rgba(90, 22, 18, 0.92)',
        sees ? '#ffffff' : '#ffd2c9'
      );
    }

    // Player (distinct bright cyan circle with double ring & YOU label)
    ctx.save();
    ctx.translate(state.player.x, state.player.y);
    ctx.shadowColor = '#3ec6b8';
    ctx.shadowBlur = 16;
    ctx.fillStyle = '#26d4ff';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(0, 0, state.player.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Inner core dot
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#e8fbff';
    ctx.beginPath();
    ctx.arc(0, 0, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    drawLabel('YOU', state.player.x, state.player.y - 22, 'rgba(10, 68, 88, 0.94)', '#dcf8ff');

    // Hit feedback banner & brief screen flash when losing a life
    if (state.hitMsgTimer > 0) {
      drawLabel(state.hitMsg, WORLD_W * 0.5, 42, 'rgba(145, 18, 18, 0.96)', '#ffe6e6');
    }
    if (state.hitFlash > 0) {
      ctx.fillStyle = `rgba(255, 60, 60, ${state.hitFlash * 0.55})`;
      ctx.fillRect(0, 0, WORLD_W, WORLD_H);
    }

    ctx.restore();
  }

  // --- Loop & Events ---
  let lastTs = performance.now();
  function loop(ts) {
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  function tryMovePlayer(dc, dr) {
    if (state.mode !== 'playing') return;
    const nc = state.player.col + dc;
    const nr = state.player.row + dr;
    // Prevent moving beyond board edges
    if (nc < 0 || nc >= COLS || nr < 0 || nr >= ROWS) return;
    // Prevent moving through walls
    if (STAGES[state.stageIdx].grid[nr][nc] === '#') return;
    state.player.col = nc;
    state.player.row = nr;
    state.moves++;
    updateMovesHUD();
  }

  function rotateSelectedPrism(dir) {
    if (state.mode !== 'playing' || !state.selectedPrism || state.selectedPrism.collected) return;
    state.selectedPrism.angle += dir * (Math.PI / 4); // 45-degree steps
    refreshBeam(); // immediately update beam route & safe corridor tiles
    sound.tone(dir > 0 ? 739.99 : 587.33, 0.09, 'triangle', 0.13);
  }

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    if (e.repeat) return;
    if (e.code === 'ArrowUp' || e.code === 'KeyW') tryMovePlayer(0, -1);
    else if (e.code === 'ArrowDown' || e.code === 'KeyS') tryMovePlayer(0, 1);
    else if (e.code === 'ArrowLeft' || e.code === 'KeyA') tryMovePlayer(-1, 0);
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') tryMovePlayer(1, 0);
    else if (e.code === 'KeyQ') rotateSelectedPrism(-1); // counter-clockwise
    else if (e.code === 'KeyE') rotateSelectedPrism(1);  // clockwise
    else if (e.code === 'KeyR') restartCurrentStage();
  });

  function restartCurrentStage() {
    if (state.mode !== 'playing' && state.mode !== 'caught') return;
    ui.caughtOverlay.classList.add('hidden');
    state.lives = state.maxLives;
    loadStage(state.stageIdx);
    state.mode = 'playing';
  }

  // Responsive click-to-select & click-again-to-rotate prism handler
  canvas.addEventListener('pointerdown', (e) => {
    if (state.mode !== 'playing') return;
    sound.unlock();
    const rect = canvas.getBoundingClientRect();
    const wx = (e.clientX - rect.left - state.offsetX) / state.viewScale;
    const wy = (e.clientY - rect.top - state.offsetY) / state.viewScale;

    let clicked = null;
    let bestDist = TILE * 0.65;
    for (const p of state.prisms) {
      if (p.collected) continue;
      const d = Math.hypot(wx - p.x, wy - p.y);
      if (d < bestDist) {
        bestDist = d;
        clicked = p;
      }
    }

    if (clicked && clicked === state.selectedPrism) {
      rotateSelectedPrism(1);
    } else {
      state.selectedPrism = clicked;
      if (clicked) {
        sound.tone(659.25, 0.12, 'triangle', 0.14);
      }
    }
  });

  window.addEventListener('resize', resize);

  ui.restartStageBtn.addEventListener('click', () => {
    sound.unlock();
    restartCurrentStage();
  });

  ui.muteBtn.addEventListener('click', () => {
    const muted = sound.toggle();
    ui.muteBtn.classList.toggle('muted', muted);
    ui.muteBtn.textContent = muted ? '✕' : '♪';
  });

  ui.startBtn.addEventListener('click', () => {
    sound.unlock();
    ui.startOverlay.classList.add('hidden');
    ui.hud.classList.remove('hidden');
    ui.controlsBar.classList.remove('hidden');
    state.elapsed = 0;
    state.retries = 0;
    state.moves = 0;
    state.lives = state.maxLives;
    loadStage(0);
    state.mode = 'playing';
  });

  ui.retryBtn.addEventListener('click', () => {
    ui.caughtOverlay.classList.add('hidden');
    state.lives = state.maxLives;
    loadStage(state.stageIdx);
    state.mode = 'playing';
  });

  ui.nextStageBtn.addEventListener('click', () => {
    ui.stageClearOverlay.classList.add('hidden');
    loadStage(state.stageIdx + 1);
    state.mode = 'playing';
  });

  ui.playAgainBtn.addEventListener('click', () => {
    ui.victoryOverlay.classList.add('hidden');
    state.elapsed = 0;
    state.retries = 0;
    state.moves = 0;
    state.lives = state.maxLives;
    loadStage(0);
    state.mode = 'playing';
  });

  resize();
  loadStage(0);
  requestAnimationFrame(loop);
})();
