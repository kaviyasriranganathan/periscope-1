// Marimba Periscope — 2D Percussion Amphitheater Resource Game
(() => {
  'use strict';

  // --- Audio Engine (Procedural Web Audio Marimba Synth) ---
  class AudioEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
      // Warm D-major pentatonic frequencies across two octaves
      this.scale = [
        293.66, 329.63, 369.99, 440.00, 493.88,
        587.33, 659.25, 739.99, 880.00, 987.77, 1174.66
      ];
    }

    unlock() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }

    toggleMute() {
      this.muted = !this.muted;
      return this.muted;
    }

    playNote(step = 0, volume = 0.22, type = 'marimba') {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      const freq = this.scale[Math.max(0, Math.min(this.scale.length - 1, step))];

      const osc = this.ctx.createOscillator();
      const overtone = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const overGain = this.ctx.createGain();

      osc.type = type === 'drum' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(type === 'drum' ? freq * 0.45 : freq, now);
      if (type === 'drum') {
        osc.frequency.exponentialRampToValueAtTime(freq * 0.22, now + 0.2);
      }

      overtone.type = 'triangle';
      overtone.frequency.setValueAtTime(freq * (type === 'prism' ? 3 : 4), now);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(volume, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, now + (type === 'prism' ? 0.28 : 0.45));

      overGain.gain.setValueAtTime(0.001, now);
      overGain.gain.linearRampToValueAtTime(volume * 0.22, now + 0.004);
      overGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

      osc.connect(gain);
      overtone.connect(overGain);
      overGain.connect(gain);
      gain.connect(this.ctx.destination);

      osc.start(now);
      overtone.start(now);
      osc.stop(now + 0.5);
      overtone.stop(now + 0.12);
    }

    playClear() {
      if (this.muted || !this.ctx) return;
      [0, 2, 4, 5, 7].forEach((n, i) => {
        setTimeout(() => this.playNote(n, 0.18, 'marimba'), i * 95);
      });
    }
  }

  // --- Constants & Tool Config ---
  const TOOLS = {
    aim:    { cost: 0,  label: 'Aim / Rotate' },
    mirror: { cost: 20, label: 'Mirror Stalk', color: '#fbd286' },
    split:  { cost: 40, label: 'Split Stalk',  color: '#3ec6b8' },
    amp:    { cost: 55, label: 'Amp Stalk',    color: '#f06e5e' }
  };

  // --- Canvas & DOM References ---
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');

  const ui = {
    hud: document.getElementById('hud'),
    palette: document.getElementById('palette'),
    movement: document.getElementById('hudMovement'),
    resonance: document.getElementById('hudResonance'),
    combo: document.getElementById('hudCombo'),
    harmonyText: document.getElementById('hudHarmonyText'),
    harmonyBar: document.getElementById('hudHarmonyBar'),
    timer: document.getElementById('hudTimer'),
    energyBar: document.getElementById('hudEnergyBar'),
    muteBtn: document.getElementById('muteBtn'),
    pulseBtn: document.getElementById('pulseBtn'),
    autoBtn: document.getElementById('autoBtn'),
    startOverlay: document.getElementById('startOverlay'),
    clearOverlay: document.getElementById('clearOverlay'),
    overOverlay: document.getElementById('overOverlay'),
    startBtn: document.getElementById('startBtn'),
    nextBtn: document.getElementById('nextBtn'),
    restartBtn: document.getElementById('restartBtn'),
    clearTitle: document.getElementById('clearTitle'),
    clearSubtitle: document.getElementById('clearSubtitle'),
    clearBonus: document.getElementById('clearBonus'),
    clearBestChain: document.getElementById('clearBestChain'),
    overSubtitle: document.getElementById('overSubtitle'),
    overMovement: document.getElementById('overMovement'),
    overHarmony: document.getElementById('overHarmony'),
    toast: document.getElementById('toast'),
    toolBtns: Array.from(document.querySelectorAll('.tool-btn'))
  };

  const audio = new AudioEngine();

  // --- Game State ---
  let width = 1280;
  let height = 720;
  let dpr = 1;
  let cx = 640;
  let cy = 600;
  let stageRadius = 460;

  const state = {
    mode: 'title', // title | playing | clear | gameover
    movement: 1,
    resonance: 60,
    harmony: 0,
    totalHarmony: 0,
    harmonyGoal: 120,
    timer: 75,
    energy: 100,
    combo: 1,
    comboTimer: 0,
    bestChain: 0,
    tool: 'aim',
    autoPulse: false,
    autoCooldown: 0,
    aimAngle: -Math.PI / 2,
    pointer: { x: 640, y: 260 },
    hoveredSocket: null,
    sockets: [],
    resonators: [],
    beams: [],        // active animated beam segments
    particles: [],
    ripples: [],
    floats: [],
    motes: [],
    time: 0,
    toastTimer: 0,
    pulseCooldown: 0
  };

  // --- Layout & Level Generation ---
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    cx = width * 0.5;
    cy = height * 0.80;
    stageRadius = Math.min(width * 0.44, height * 0.68);

    if (state.sockets.length > 0 || state.resonators.length > 0) {
      layoutEntities();
    }
    initMotes();
  }

  function initMotes() {
    state.motes = Array.from({ length: 34 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 1 + Math.random() * 2.2,
      vx: (Math.random() - 0.5) * 10,
      vy: -6 - Math.random() * 14,
      a: 0.12 + Math.random() * 0.35
    }));
  }

  function polarToXY(rFactor, angle) {
    return {
      x: cx + Math.cos(angle) * stageRadius * rFactor,
      y: cy + Math.sin(angle) * stageRadius * rFactor
    };
  }

  function buildMovement(movementNum) {
    state.movement = movementNum;
    state.harmony = 0;
    state.harmonyGoal = 110 + (movementNum - 1) * 65;
    state.timer = Math.max(55, 80 - (movementNum - 1) * 3);
    state.energy = 100;
    state.combo = 1;
    state.comboTimer = 0;
    state.bestChain = 0;
    state.beams = [];
    state.ripples = [];
    state.floats = [];
    state.particles = [];

    // Curved amphitheater sockets where players place prism stalks
    state.sockets = [];
    const tierConfigs = [
      { r: 0.40, count: 5, spread: Math.PI * 0.66 },
      { r: 0.64, count: 7, spread: Math.PI * 0.78 }
    ];
    let id = 0;
    tierConfigs.forEach((tier, tIdx) => {
      for (let i = 0; i < tier.count; i++) {
        const u = tier.count === 1 ? 0.5 : i / (tier.count - 1);
        const angle = -Math.PI / 2 - tier.spread / 2 + u * tier.spread;
        state.sockets.push({
          id: id++,
          rFactor: tier.r,
          tierAngle: angle,
          x: 0,
          y: 0,
          stalk: null
        });
      }
    });

    // Starter prism stalks so the player immediately sees reflections working
    const s1 = state.sockets[1];
    const s2 = state.sockets[8];
    if (s1) s1.stalk = { type: 'mirror', angle: Math.PI * 0.18, pulse: 0 };
    if (s2) s2.stalk = { type: 'mirror', angle: -Math.PI * 0.22, pulse: 0 };

    // Outer & mid-tier Marimba Resonators & Tempo Drums
    state.resonators = [];
    const resCount = 7 + Math.min(4, movementNum);
    const spread = Math.PI * 0.84;
    for (let i = 0; i < resCount; i++) {
      const u = i / (resCount - 1);
      const angle = -Math.PI / 2 - spread / 2 + u * spread;
      const isDrum = (i === 1 || i === resCount - 2);
      const isGold = (!isDrum && (i % 3 === 1));
      state.resonators.push({
        rFactor: isDrum ? 0.84 : (i % 2 === 0 ? 0.88 : 0.78),
        tierAngle: angle,
        x: 0,
        y: 0,
        radius: isDrum ? 24 : 20,
        kind: isDrum ? 'drum' : (isGold ? 'gold' : 'marimba'),
        note: i % audio.scale.length,
        value: isDrum ? 8 : (isGold ? 22 : 12),
        cooldown: 0,
        glow: 0
      });
    }

    layoutEntities();
    updateHUD();
  }

  function layoutEntities() {
    state.sockets.forEach(s => {
      const p = polarToXY(s.rFactor, s.tierAngle);
      s.x = p.x;
      s.y = p.y;
    });
    state.resonators.forEach(r => {
      const p = polarToXY(r.rFactor, r.tierAngle);
      r.x = p.x;
      r.y = p.y;
    });
  }

  // --- Helpers ---
  function showToast(msg) {
    ui.toast.textContent = msg;
    ui.toast.classList.remove('hidden');
    state.toastTimer = 2.0;
  }

  function setTool(tool) {
    if (!TOOLS[tool]) return;
    state.tool = tool;
    ui.toolBtns.forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tool === tool);
    });
  }

  function addFloat(x, y, text, color) {
    state.floats.push({ x, y, text, color, life: 1.0, vy: -38 });
  }

  function addRipple(x, y, color, maxR = 52) {
    state.ripples.push({ x, y, r: 8, maxR, color, life: 1.0 });
  }

  function burstParticles(x, y, color, count = 10) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 40 + Math.random() * 140;
      state.particles.push({
        x, y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        r: 2 + Math.random() * 3,
        color,
        life: 0.5 + Math.random() * 0.4
      });
    }
  }

  // --- Beam Raycasting & Prism Physics ---
  function rayCircleIntersect(ox, oy, dx, dy, cx0, cy0, r) {
    const fx = ox - cx0;
    const fy = oy - cy0;
    const b = 2 * (fx * dx + fy * dy);
    const c = fx * fx + fy * fy - r * r;
    const disc = b * b - 4 * c;
    if (disc < 0) return null;
    const sqrtD = Math.sqrt(disc);
    const t1 = (-b - sqrtD) * 0.5;
    if (t1 > 6) return t1;
    return null;
  }

  function fireBeam() {
    if (state.mode !== 'playing') return;
    if (state.pulseCooldown > 0) return;
    if (state.energy < 10) {
      showToast('Low mallet energy! Hit Tempo Drums to recharge.');
      return;
    }

    audio.unlock();
    state.energy = Math.max(0, state.energy - 9);
    state.pulseCooldown = 0.22;

    const muzzleX = cx + Math.cos(state.aimAngle) * 38;
    const muzzleY = cy + Math.sin(state.aimAngle) * 38;

    const rays = [{
      ox: muzzleX,
      oy: muzzleY,
      dx: Math.cos(state.aimAngle),
      dy: Math.sin(state.aimAngle),
      bounces: 0,
      power: 1,
      visited: new Set(),
      color: '#fbd286'
    }];

    let chainHits = 0;
    const maxSegments = 18;
    let segCount = 0;

    audio.playNote(0, 0.14, 'marimba');
    addRipple(muzzleX, muzzleY, '#f4a83b', 34);

    while (rays.length > 0 && segCount < maxSegments) {
      const ray = rays.shift();
      segCount++;

      let bestT = stageRadius * 1.18;
      let hit = null;

      // Check prism stalks
      for (const s of state.sockets) {
        if (!s.stalk || ray.visited.has(s)) continue;
        const t = rayCircleIntersect(ray.ox, ray.oy, ray.dx, ray.dy, s.x, s.y, 19);
        if (t !== null && t < bestT) {
          bestT = t;
          hit = { kind: 'stalk', target: s };
        }
      }

      // Check resonators
      for (const r of state.resonators) {
        if (ray.visited.has(r)) continue;
        const t = rayCircleIntersect(ray.ox, ray.oy, ray.dx, ray.dy, r.x, r.y, r.radius + 3);
        if (t !== null && t < bestT) {
          bestT = t;
          hit = { kind: 'resonator', target: r };
        }
      }

      const ex = ray.ox + ray.dx * bestT;
      const ey = ray.oy + ray.dy * bestT;

      state.beams.push({
        x1: ray.ox, y1: ray.oy,
        x2: ex, y2: ey,
        color: ray.color,
        width: ray.power > 1 ? 6 : 4,
        life: 0.45
      });

      if (!hit) continue;

      if (hit.kind === 'stalk') {
        const s = hit.target;
        const stalk = s.stalk;
        stalk.pulse = 1;
        chainHits++;
        audio.playNote(Math.min(10, ray.bounces + 3), 0.16, 'prism');
        addRipple(s.x, s.y, TOOLS[stalk.type].color, 44);
        burstParticles(s.x, s.y, TOOLS[stalk.type].color, 6);

        if (ray.bounces < 5) {
          const nextVisited = new Set(ray.visited);
          nextVisited.add(s);

          // Mirror reflection across stalk face normal
          const nx = Math.cos(stalk.angle + Math.PI / 2);
          const ny = Math.sin(stalk.angle + Math.PI / 2);
          const dot = ray.dx * nx + ray.dy * ny;
          const rdx = ray.dx - 2 * dot * nx;
          const rdy = ray.dy - 2 * dot * ny;

          if (stalk.type === 'mirror') {
            rays.push({
              ox: s.x, oy: s.y,
              dx: rdx, dy: rdy,
              bounces: ray.bounces + 1,
              power: ray.power,
              visited: nextVisited,
              color: '#fbd286'
            });
          } else if (stalk.type === 'amp') {
            rays.push({
              ox: s.x, oy: s.y,
              dx: rdx, dy: rdy,
              bounces: ray.bounces + 1,
              power: Math.min(4, ray.power * 2),
              visited: nextVisited,
              color: '#f06e5e'
            });
          } else if (stalk.type === 'split') {
            const spread = 0.34;
            const baseA = Math.atan2(rdy, rdx);
            [-spread, spread].forEach(offset => {
              rays.push({
                ox: s.x, oy: s.y,
                dx: Math.cos(baseA + offset),
                dy: Math.sin(baseA + offset),
                bounces: ray.bounces + 1,
                power: ray.power,
                visited: nextVisited,
                color: '#3ec6b8'
              });
            });
          }
        }
      } else if (hit.kind === 'resonator') {
        const res = hit.target;
        res.glow = 1;
        chainHits++;

        const chainMult = 1 + ray.bounces * 0.5;
        const gained = Math.round(res.value * ray.power * chainMult * (1 + (state.combo - 1) * 0.15));
        state.resonance += gained;
        state.harmony += gained;
        state.totalHarmony += gained;
        state.combo = Math.min(8, state.combo + 1);
        state.comboTimer = 3.2;

        if (res.kind === 'drum') {
          state.energy = Math.min(100, state.energy + 30);
          audio.playNote(res.note, 0.25, 'drum');
          addFloat(res.x, res.y - 24, `+${gained} ♪  +ENERGY`, '#3ec6b8');
          addRipple(res.x, res.y, '#3ec6b8', 68);
        } else if (res.kind === 'gold') {
          audio.playNote(Math.min(10, res.note + ray.bounces), 0.24, 'marimba');
          addFloat(res.x, res.y - 24, `+${gained} ♪`, '#f4a83b');
          addRipple(res.x, res.y, '#f4a83b', 62);
        } else {
          audio.playNote(Math.min(10, res.note + ray.bounces), 0.2, 'marimba');
          addFloat(res.x, res.y - 24, `+${gained} ♪`, '#fff5e6');
          addRipple(res.x, res.y, '#fbd286', 50);
        }

        burstParticles(res.x, res.y, res.kind === 'drum' ? '#3ec6b8' : '#f4a83b', 12);

        if (state.harmony >= state.harmonyGoal && state.mode === 'playing') {
          completeMovement();
        }
      }
    }

    if (chainHits > state.bestChain) {
      state.bestChain = chainHits;
    }

    updateHUD();
  }

  function completeMovement() {
    state.mode = 'clear';
    const bonus = 30 + state.movement * 10;
    state.resonance += bonus;
    audio.playClear();
    ui.clearTitle.textContent = `Movement ${state.movement} Complete!`;
    ui.clearSubtitle.textContent = `The amphitheater rings with warm resonance. Ready for Movement ${state.movement + 1}?`;
    ui.clearBonus.textContent = `+${bonus} ♪`;
    ui.clearBestChain.textContent = String(state.bestChain);
    ui.clearOverlay.classList.remove('hidden');
  }

  function triggerGameOver() {
    state.mode = 'gameover';
    ui.overSubtitle.textContent = `The Conductor's tempo ended on Movement ${state.movement}. Every bounce made the hall sing.`;
    ui.overMovement.textContent = String(state.movement);
    ui.overHarmony.textContent = String(state.totalHarmony);
    ui.overOverlay.classList.remove('hidden');
  }

  // --- HUD ---
  function updateHUD() {
    ui.movement.textContent = String(state.movement);
    ui.resonance.textContent = String(state.resonance);
    ui.combo.textContent = `x${state.combo}`;
    ui.harmonyText.textContent = `${Math.min(state.harmony, state.harmonyGoal)} / ${state.harmonyGoal}`;
    ui.harmonyBar.style.width = `${Math.min(100, (state.harmony / state.harmonyGoal) * 100)}%`;
    ui.timer.textContent = `${Math.ceil(state.timer)}s`;
    ui.energyBar.style.width = `${Math.max(0, Math.min(100, state.energy))}%`;
  }

  // --- Input Handling ---
  function findSocketAt(x, y) {
    for (const s of state.sockets) {
      if (Math.hypot(x - s.x, y - s.y) < 26) return s;
    }
    return null;
  }

  canvas.addEventListener('pointermove', (e) => {
    const rect = canvas.getBoundingClientRect();
    state.pointer.x = e.clientX - rect.left;
    state.pointer.y = e.clientY - rect.top;

    // Clamp aim to upper amphitheater arc
    let angle = Math.atan2(state.pointer.y - cy, state.pointer.x - cx);
    if (angle > -0.15) angle = -0.15;
    if (angle < -Math.PI + 0.15) angle = -Math.PI + 0.15;
    state.aimAngle = angle;

    state.hoveredSocket = findSocketAt(state.pointer.x, state.pointer.y);
  });

  canvas.addEventListener('pointerdown', (e) => {
    if (state.mode !== 'playing') return;
    if (e.button === 2) return; // handled by contextmenu
    audio.unlock();

    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const socket = findSocketAt(x, y);

    if (socket) {
      if (socket.stalk) {
        if (state.tool === 'aim') {
          socket.stalk.angle += Math.PI / 8;
          socket.stalk.pulse = 0.8;
          audio.playNote(4, 0.12, 'prism');
          addRipple(socket.x, socket.y, '#fbd286', 32);
        } else if (state.tool !== socket.stalk.type) {
          const cost = TOOLS[state.tool].cost;
          if (state.resonance >= cost) {
            state.resonance -= cost;
            socket.stalk.type = state.tool;
            socket.stalk.pulse = 1;
            audio.playNote(6, 0.16, 'prism');
            updateHUD();
          } else {
            showToast(`Need ${cost} ♪ Resonance`);
          }
        } else {
          socket.stalk.angle += Math.PI / 8;
          socket.stalk.pulse = 0.8;
          audio.playNote(4, 0.12, 'prism');
        }
      } else if (state.tool !== 'aim') {
        const cost = TOOLS[state.tool].cost;
        if (state.resonance >= cost) {
          state.resonance -= cost;
          socket.stalk = {
            type: state.tool,
            angle: state.aimAngle + Math.PI / 3,
            pulse: 1
          };
          audio.playNote(5, 0.18, 'prism');
          burstParticles(socket.x, socket.y, TOOLS[state.tool].color, 10);
          updateHUD();
        } else {
          showToast(`Need ${cost} ♪ Resonance`);
        }
      } else {
        fireBeam();
      }
      return;
    }

    fireBeam();
  });

  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (state.mode !== 'playing') return;
    const rect = canvas.getBoundingClientRect();
    const socket = findSocketAt(e.clientX - rect.left, e.clientY - rect.top);
    if (socket && socket.stalk) {
      const refund = Math.round(TOOLS[socket.stalk.type].cost * 0.6);
      state.resonance += refund;
      socket.stalk = null;
      addFloat(socket.x, socket.y - 12, `+${refund} ♪`, '#fbd286');
      updateHUD();
    }
  });

  window.addEventListener('keydown', (e) => {
    if (state.mode !== 'playing') return;
    if (e.code === 'Space') {
      e.preventDefault();
      fireBeam();
    } else if (e.key === '1') setTool('aim');
    else if (e.key === '2') setTool('mirror');
    else if (e.key === '3') setTool('split');
    else if (e.key === '4') setTool('amp');
    else if (e.key === 'r' || e.key === 'R') {
      if (state.hoveredSocket && state.hoveredSocket.stalk) {
        state.hoveredSocket.stalk.angle += Math.PI / 8;
        state.hoveredSocket.stalk.pulse = 0.8;
        audio.playNote(4, 0.12, 'prism');
      }
    }
  });

  ui.toolBtns.forEach(btn => {
    btn.addEventListener('click', () => setTool(btn.dataset.tool));
  });

  ui.pulseBtn.addEventListener('click', () => fireBeam());

  ui.autoBtn.addEventListener('click', () => {
    state.autoPulse = !state.autoPulse;
    ui.autoBtn.textContent = state.autoPulse ? 'AUTO: ON' : 'AUTO: OFF';
    ui.autoBtn.classList.toggle('on', state.autoPulse);
  });

  ui.muteBtn.addEventListener('click', () => {
    const muted = audio.toggleMute();
    ui.muteBtn.classList.toggle('muted', muted);
    ui.muteBtn.textContent = muted ? '✕' : '♪';
  });

  ui.startBtn.addEventListener('click', () => {
    audio.unlock();
    ui.startOverlay.classList.add('hidden');
    ui.hud.classList.remove('hidden');
    ui.palette.classList.remove('hidden');
    state.mode = 'playing';
    state.resonance = 60;
    state.totalHarmony = 0;
    buildMovement(1);
  });

  ui.nextBtn.addEventListener('click', () => {
    ui.clearOverlay.classList.add('hidden');
    state.mode = 'playing';
    buildMovement(state.movement + 1);
  });

  ui.restartBtn.addEventListener('click', () => {
    ui.overOverlay.classList.add('hidden');
    state.mode = 'playing';
    state.resonance = 60;
    state.totalHarmony = 0;
    buildMovement(1);
  });

  // --- Update Loop ---
  function update(dt) {
    state.time += dt;

    // Ambient dust motes
    for (const m of state.motes) {
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.y < -10) { m.y = height + 10; m.x = Math.random() * width; }
      if (m.x < -10) m.x = width + 10;
      if (m.x > width + 10) m.x = -10;
    }

    if (state.toastTimer > 0) {
      state.toastTimer -= dt;
      if (state.toastTimer <= 0) ui.toast.classList.add('hidden');
    }

    if (state.mode === 'playing') {
      state.timer -= dt;
      if (state.timer <= 0) {
        state.timer = 0;
        triggerGameOver();
      }
      state.energy = Math.min(100, state.energy + dt * 7.5);
      if (state.pulseCooldown > 0) state.pulseCooldown -= dt;

      if (state.comboTimer > 0) {
        state.comboTimer -= dt;
        if (state.comboTimer <= 0) state.combo = 1;
      }

      if (state.autoPulse) {
        state.autoCooldown -= dt;
        if (state.autoCooldown <= 0 && state.energy >= 20) {
          state.autoCooldown = 0.72;
          fireBeam();
        }
      }
      updateHUD();
    }

    for (const s of state.sockets) {
      if (s.stalk && s.stalk.pulse > 0) {
        s.stalk.pulse = Math.max(0, s.stalk.pulse - dt * 2.5);
      }
    }

    for (const r of state.resonators) {
      if (r.glow > 0) r.glow = Math.max(0, r.glow - dt * 2.2);
    }

    for (let i = state.beams.length - 1; i >= 0; i--) {
      state.beams[i].life -= dt;
      if (state.beams[i].life <= 0) state.beams.splice(i, 1);
    }

    for (let i = state.ripples.length - 1; i >= 0; i--) {
      const rp = state.ripples[i];
      rp.life -= dt * 1.8;
      rp.r = rp.maxR * (1 - rp.life);
      if (rp.life <= 0) state.ripples.splice(i, 1);
    }

    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.96;
      p.vy *= 0.96;
      if (p.life <= 0) state.particles.splice(i, 1);
    }

    for (let i = state.floats.length - 1; i >= 0; i--) {
      const f = state.floats[i];
      f.life -= dt * 0.95;
      f.y += f.vy * dt;
      if (f.life <= 0) state.floats.splice(i, 1);
    }
  }

  // --- Rendering ---
  function drawBackground() {
    const grad = ctx.createRadialGradient(cx, cy, 40, cx, cy, stageRadius * 1.45);
    grad.addColorStop(0, '#5a3824');
    grad.addColorStop(0.55, '#342217');
    grad.addColorStop(1, '#1c120d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Curved amphitheater seating tiers
    const tiers = [0.24, 0.40, 0.52, 0.64, 0.78, 0.92];
    tiers.forEach((rf, i) => {
      ctx.beginPath();
      ctx.arc(cx, cy, stageRadius * rf, Math.PI, 0, false);
      ctx.strokeStyle = i % 2 === 0
        ? 'rgba(244, 168, 59, 0.16)'
        : 'rgba(255, 232, 198, 0.08)';
      ctx.lineWidth = i === 1 || i === 3 ? 3 : 2;
      ctx.stroke();
    });

    // Subtle radial acoustic ribs
    ctx.strokeStyle = 'rgba(255, 232, 198, 0.04)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i <= 8; i++) {
      const a = -Math.PI + (i / 8) * Math.PI;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * stageRadius * 0.18, cy + Math.sin(a) * stageRadius * 0.18);
      ctx.lineTo(cx + Math.cos(a) * stageRadius * 0.98, cy + Math.sin(a) * stageRadius * 0.98);
      ctx.stroke();
    }

    // Floating dust motes
    for (const m of state.motes) {
      ctx.fillStyle = `rgba(251, 210, 134, ${m.a})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawAimPreview() {
    if (state.mode !== 'playing') return;
    ctx.save();
    ctx.setLineDash([7, 9]);
    ctx.strokeStyle = 'rgba(251, 210, 134, 0.34)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(state.aimAngle) * 38, cy + Math.sin(state.aimAngle) * 38);
    ctx.lineTo(cx + Math.cos(state.aimAngle) * stageRadius * 0.95, cy + Math.sin(state.aimAngle) * stageRadius * 0.95);
    ctx.stroke();
    ctx.restore();
  }

  function drawSocketsAndStalks() {
    for (const s of state.sockets) {
      const isHover = state.hoveredSocket === s;
      // Stone socket base
      ctx.beginPath();
      ctx.arc(s.x, s.y, 18, 0, Math.PI * 2);
      ctx.fillStyle = isHover ? 'rgba(244, 168, 59, 0.22)' : 'rgba(28, 18, 12, 0.55)';
      ctx.fill();
      ctx.strokeStyle = isHover ? '#f4a83b' : 'rgba(255, 232, 198, 0.22)';
      ctx.lineWidth = isHover ? 2.5 : 1.5;
      ctx.stroke();

      if (s.stalk) {
        const st = s.stalk;
        const col = TOOLS[st.type].color;
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(st.angle);

        // Glow ring when hit
        if (st.pulse > 0) {
          ctx.beginPath();
          ctx.arc(0, 0, 20 + st.pulse * 8, 0, Math.PI * 2);
          ctx.strokeStyle = col;
          ctx.globalAlpha = st.pulse * 0.7;
          ctx.lineWidth = 2.5;
          ctx.stroke();
          ctx.globalAlpha = 1;
        }

        // Prism bar
        ctx.fillStyle = col;
        ctx.shadowColor = col;
        ctx.shadowBlur = 10 + st.pulse * 12;
        ctx.beginPath();
        ctx.roundRect(-22, -5, 44, 10, 5);
        ctx.fill();

        // Center brass pin
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#2b1b12';
        ctx.beginPath();
        ctx.arc(0, 0, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }
    }
  }

  function drawResonators() {
    for (const r of state.resonators) {
      const baseColor = r.kind === 'drum' ? '#3ec6b8' : (r.kind === 'gold' ? '#f4a83b' : '#d98a5f');
      ctx.save();
      ctx.translate(r.x, r.y);

      if (r.glow > 0) {
        ctx.shadowColor = baseColor;
        ctx.shadowBlur = 18 * r.glow;
      }

      if (r.kind === 'drum') {
        ctx.beginPath();
        ctx.arc(0, 0, r.radius, 0, Math.PI * 2);
        ctx.fillStyle = '#1f4f4a';
        ctx.fill();
        ctx.strokeStyle = baseColor;
        ctx.lineWidth = 3.5;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(0, 0, r.radius * 0.55, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255, 245, 230, 0.35)';
        ctx.lineWidth = 2;
        ctx.stroke();
      } else {
        // Wooden marimba resonator block
        ctx.rotate(r.tierAngle + Math.PI / 2);
        ctx.fillStyle = r.kind === 'gold' ? '#7a4f1b' : '#5e3422';
        ctx.strokeStyle = baseColor;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(-22, -13, 44, 26, 7);
        ctx.fill();
        ctx.stroke();

        // Sound slit
        ctx.fillStyle = baseColor;
        ctx.beginPath();
        ctx.arc(-10, 0, 3, 0, Math.PI * 2);
        ctx.arc(10, 0, 3, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  function drawPeriscope() {
    ctx.save();
    ctx.translate(cx, cy);

    // Pedestal base
    ctx.beginPath();
    ctx.arc(0, 0, 42, 0, Math.PI * 2);
    ctx.fillStyle = '#2d1c13';
    ctx.fill();
    ctx.strokeStyle = '#f4a83b';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Rotating mallet periscope barrel
    ctx.rotate(state.aimAngle);
    ctx.fillStyle = '#d4943a';
    ctx.strokeStyle = '#fff5e6';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(0, -10, 42, 20, 8);
    ctx.fill();
    ctx.stroke();

    // Mallet tip lens
    ctx.fillStyle = '#fbd286';
    ctx.shadowColor = '#f4a83b';
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.arc(40, 0, 8, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawEffects() {
    // Ripples
    for (const rp of state.ripples) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, rp.life * 0.7);
      ctx.strokeStyle = rp.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Active pitch beams
    for (const b of state.beams) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, b.life * 2.2);
      ctx.strokeStyle = b.color;
      ctx.shadowColor = b.color;
      ctx.shadowBlur = 14;
      ctx.lineWidth = b.width;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.lineTo(b.x2, b.y2);
      ctx.stroke();

      // Inner bright core
      ctx.strokeStyle = '#fff9ee';
      ctx.lineWidth = b.width * 0.35;
      ctx.stroke();
      ctx.restore();
    }

    // Particles
    for (const p of state.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Floating score numbers
    ctx.font = '800 14px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (const f of state.floats) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, f.life);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }
  }

  function render() {
    drawBackground();
    drawAimPreview();
    drawSocketsAndStalks();
    drawResonators();
    drawPeriscope();
    drawEffects();
  }

  // --- Main Loop ---
  let lastTs = performance.now();
  function loop(ts) {
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  window.addEventListener('resize', resize);
  resize();
  buildMovement(1);
  requestAnimationFrame(loop);
})();
