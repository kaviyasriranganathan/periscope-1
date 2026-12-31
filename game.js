// Marimba Periscope — 2-Stage Chamber Stealth Game
(() => {
  'use strict';

  const WORLD_W = 960;
  const WORLD_H = 580;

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
    tone(freq, dur = 0.22, type = 'sine', vol = 0.16) {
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
    playExit() {
      [440, 554.37, 659.25, 880].forEach((f, i) => {
        setTimeout(() => this.tone(f, 0.28, 'triangle', 0.16), i * 85);
      });
    }
    playCaught() {
      this.tone(220, 0.25, 'sawtooth', 0.12);
      setTimeout(() => this.tone(165, 0.35, 'sawtooth', 0.14), 120);
    }
  }

  const sound = new Sound();

  // --- Stage Definitions (Both must be completed to win) ---
  const STAGES = [
    {
      name: 'Stage 1: Outer Gallery',
      spawn: { x: 80, y: WORLD_H / 2 },
      exit: { x: 870, y: WORLD_H / 2, w: 46, h: 96 },
      walls: [
        // Outer perimeter walls
        { x: 0, y: 0, w: WORLD_W, h: 24 },
        { x: 0, y: WORLD_H - 24, w: WORLD_W, h: 24 },
        { x: 0, y: 0, w: 24, h: WORLD_H },
        { x: WORLD_W - 24, y: 0, w: 24, h: WORLD_H },
        // Interior acoustic pillars (cover)
        { x: 220, y: 120, w: 48, h: 140 },
        { x: 220, y: 340, w: 48, h: 140 },
        { x: 450, y: 205, w: 60, h: 170 },
        { x: 680, y: 110, w: 48, h: 150 },
        { x: 680, y: 330, w: 48, h: 150 }
      ],
      sentries: [
        {
          speed: 95,
          range: 175,
          fov: 0.72,
          path: [{ x: 350, y: 95 }, { x: 350, y: 485 }]
        },
        {
          speed: 105,
          range: 180,
          fov: 0.72,
          path: [{ x: 590, y: 485 }, { x: 590, y: 95 }]
        }
      ]
    },
    {
      name: 'Stage 2: Inner Sanctum',
      spawn: { x: 76, y: 495 },
      exit: { x: 865, y: 80, w: 46, h: 86 },
      walls: [
        // Outer perimeter walls
        { x: 0, y: 0, w: WORLD_W, h: 24 },
        { x: 0, y: WORLD_H - 24, w: WORLD_W, h: 24 },
        { x: 0, y: 0, w: 24, h: WORLD_H },
        { x: WORLD_W - 24, y: 0, w: 24, h: WORLD_H },
        // Interior cover corridors
        { x: 185, y: 320, w: 46, h: 170 },
        { x: 185, y: 85, w: 46, h: 145 },
        { x: 375, y: 200, w: 195, h: 46 },
        { x: 375, y: 350, w: 195, h: 46 },
        { x: 700, y: 140, w: 46, h: 220 },
        { x: 700, y: 440, w: 46, h: 116 }
      ],
      sentries: [
        {
          speed: 120,
          range: 185,
          fov: 0.75,
          path: [{ x: 300, y: 85 }, { x: 300, y: 495 }]
        },
        {
          speed: 115,
          range: 190,
          fov: 0.70,
          path: [{ x: 390, y: 115 }, { x: 635, y: 115 }]
        },
        {
          speed: 125,
          range: 185,
          fov: 0.75,
          path: [{ x: 635, y: 495 }, { x: 635, y: 280 }, { x: 825, y: 280 }, { x: 825, y: 495 }]
        }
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
    alertBar: document.getElementById('hudAlertBar'),
    time: document.getElementById('hudTime'),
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
    alert: 0, // 0..1
    player: { x: 80, y: 290, r: 14, speed: 195 },
    sentries: [],
    keys: new Set(),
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

    const pad = 34;
    state.viewScale = Math.min((w - pad) / WORLD_W, (h - pad - 56) / WORLD_H);
    state.offsetX = (w - WORLD_W * state.viewScale) * 0.5;
    state.offsetY = (h - WORLD_H * state.viewScale) * 0.5 + 8;
  }

  function loadStage(idx) {
    state.stageIdx = idx;
    const def = STAGES[idx];
    state.player.x = def.spawn.x;
    state.player.y = def.spawn.y;
    state.alert = 0;
    state.sentries = def.sentries.map(s => ({
      x: s.path[0].x,
      y: s.path[0].y,
      path: s.path,
      targetIdx: 1 % s.path.length,
      speed: s.speed,
      range: s.range,
      fov: s.fov,
      angle: Math.atan2(s.path[1].y - s.path[0].y, s.path[1].x - s.path[0].x)
    }));
    ui.stage.textContent = `${idx + 1} / ${STAGES.length}`;
    ui.alertBar.style.width = '0%';
  }

  // --- Geometry & Line-of-Sight ---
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

  function canSentrySeePlayer(sentry, walls) {
    const dx = state.player.x - sentry.x;
    const dy = state.player.y - sentry.y;
    const dist = Math.hypot(dx, dy);
    if (dist > sentry.range) return false;

    const toPlayer = Math.atan2(dy, dx);
    let diff = toPlayer - sentry.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    if (Math.abs(diff) > sentry.fov * 0.5) return false;

    for (const w of walls) {
      if (segIntersectsRect(sentry.x, sentry.y, state.player.x, state.player.y, w)) {
        return false;
      }
    }
    return true;
  }

  // --- Update ---
  function update(dt) {
    state.pulse += dt * 3;
    if (state.mode !== 'playing') return;

    state.elapsed += dt;
    ui.time.textContent = `${Math.floor(state.elapsed)}s`;

    const def = STAGES[state.stageIdx];

    // Player movement
    let mx = 0;
    let my = 0;
    if (state.keys.has('KeyW') || state.keys.has('ArrowUp')) my -= 1;
    if (state.keys.has('KeyS') || state.keys.has('ArrowDown')) my += 1;
    if (state.keys.has('KeyA') || state.keys.has('ArrowLeft')) mx -= 1;
    if (state.keys.has('KeyD') || state.keys.has('ArrowRight')) mx += 1;

    if (mx !== 0 || my !== 0) {
      const len = Math.hypot(mx, my);
      const sneak = state.keys.has('ShiftLeft') || state.keys.has('ShiftRight');
      const spd = state.player.speed * (sneak ? 0.55 : 1);
      const vx = (mx / len) * spd * dt;
      const vy = (my / len) * spd * dt;

      const tryX = state.player.x + vx;
      if (!def.walls.some(w => circleRectCollide(tryX, state.player.y, state.player.r, w))) {
        state.player.x = tryX;
      }
      const tryY = state.player.y + vy;
      if (!def.walls.some(w => circleRectCollide(state.player.x, tryY, state.player.r, w))) {
        state.player.y = tryY;
      }
    }

    // Update sentries & check vision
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

      if (canSentrySeePlayer(s, def.walls)) {
        spotted = true;
      }
    }

    if (spotted) {
      state.alert = Math.min(1, state.alert + dt * 2.2);
      if (state.alert >= 1) {
        state.mode = 'caught';
        state.retries++;
        sound.playCaught();
        ui.caughtOverlay.classList.remove('hidden');
      }
    } else {
      state.alert = Math.max(0, state.alert - dt * 1.4);
    }
    ui.alertBar.style.width = `${Math.round(state.alert * 100)}%`;

    // Check exit reached
    if (circleRectCollide(state.player.x, state.player.y, state.player.r, def.exit)) {
      sound.playExit();
      if (state.stageIdx < STAGES.length - 1) {
        state.mode = 'stageclear';
        ui.stageClearOverlay.classList.remove('hidden');
      } else {
        state.mode = 'victory';
        ui.victorySubtitle.textContent = 'You slipped past every patrolling sentry and escaped both chambers!';
        ui.victoryTime.textContent = `${Math.floor(state.elapsed)}s`;
        ui.victorySpotted.textContent = String(state.retries);
        ui.victoryOverlay.classList.remove('hidden');
      }
    }
  }

  // --- Rendering ---
  function render() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    ctx.fillStyle = '#1a120d';
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(state.offsetX, state.offsetY);
    ctx.scale(state.viewScale, state.viewScale);

    const def = STAGES[state.stageIdx];

    // Chamber floor
    ctx.fillStyle = '#2d1f17';
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // Subtle tile grid
    ctx.strokeStyle = 'rgba(255, 232, 198, 0.05)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= WORLD_W; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, WORLD_H);
      ctx.stroke();
    }
    for (let y = 0; y <= WORLD_H; y += 48) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(WORLD_W, y);
      ctx.stroke();
    }

    // Patrol path guide lines (subtle)
    ctx.save();
    ctx.setLineDash([6, 8]);
    ctx.strokeStyle = 'rgba(244, 168, 59, 0.16)';
    ctx.lineWidth = 2;
    for (const s of state.sentries) {
      ctx.beginPath();
      s.path.forEach((p, i) => {
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      if (s.path.length > 2) ctx.closePath();
      ctx.stroke();
    }
    ctx.restore();

    // Glowing Exit zone
    const ex = def.exit;
    const glow = 0.65 + 0.35 * Math.sin(state.pulse);
    ctx.save();
    ctx.shadowColor = '#3ec6b8';
    ctx.shadowBlur = 22 * glow;
    ctx.fillStyle = 'rgba(62, 198, 184, 0.28)';
    ctx.strokeStyle = '#3ec6b8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(ex.x, ex.y, ex.w, ex.h, 10);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#e7fffa';
    ctx.font = '800 11px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('EXIT', ex.x + ex.w / 2, ex.y + ex.h / 2);
    ctx.restore();

    // Sentry vision cones
    for (const s of state.sentries) {
      const sees = canSentrySeePlayer(s, def.walls);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.arc(s.x, s.y, s.range, s.angle - s.fov / 2, s.angle + s.fov / 2);
      ctx.closePath();
      ctx.fillStyle = sees ? 'rgba(240, 110, 94, 0.34)' : 'rgba(244, 168, 59, 0.20)';
      ctx.fill();
      ctx.strokeStyle = sees ? 'rgba(240, 110, 94, 0.7)' : 'rgba(244, 168, 59, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }

    // Walls & pillars
    for (const wl of def.walls) {
      ctx.fillStyle = '#533524';
      ctx.fillRect(wl.x, wl.y, wl.w, wl.h);
      ctx.strokeStyle = '#8b5a3c';
      ctx.lineWidth = 2;
      ctx.strokeRect(wl.x + 1, wl.y + 1, wl.w - 2, wl.h - 2);
    }

    // Sentries
    for (const s of state.sentries) {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);
      ctx.fillStyle = '#f06e5e';
      ctx.strokeStyle = '#fff5e6';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Eye / lantern front
      ctx.fillStyle = '#fbd286';
      ctx.beginPath();
      ctx.arc(10, 0, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Player
    ctx.save();
    ctx.translate(state.player.x, state.player.y);
    ctx.shadowColor = '#3ec6b8';
    ctx.shadowBlur = 14;
    ctx.fillStyle = '#3ec6b8';
    ctx.strokeStyle = '#fff5e6';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, state.player.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  // --- Loop & Input ---
  let lastTs = performance.now();
  function loop(ts) {
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    state.keys.add(e.code);
  });

  window.addEventListener('keyup', (e) => {
    state.keys.delete(e.code);
  });

  window.addEventListener('resize', resize);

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
    loadStage(0);
    state.mode = 'playing';
  });

  ui.retryBtn.addEventListener('click', () => {
    ui.caughtOverlay.classList.add('hidden');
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
    loadStage(0);
    state.mode = 'playing';
  });

  resize();
  loadStage(0);
  requestAnimationFrame(loop);
})();
