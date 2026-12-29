/* 圣诞树的十九秒 — a music-driven Christmas card.
   The whole picture is a pure function of the audio timeline (t in seconds),
   so pausing, scrubbing and replaying always draw the exact same moment. */
(() => {
  'use strict';

  /* ------------------------------------------------------------------ */
  /*  1. Cue sheet & DOM                                                 */
  /* ------------------------------------------------------------------ */

  const CUES = {
    duration: 19,
    beats: [0.4, 1.06, 1.72, 2.38, 3.04, 3.7, 4.36, 5.02, 5.68, 6.34, 7.0, 7.66, 8.4, 8.88, 9.36, 9.84, 10.32, 10.8, 11.28, 11.76, 12.24, 12.72, 13.2, 13.68, 14.16, 14.64, 15.12, 15.6, 16.08, 16.56],
    accents: [0.4, 3.04, 5.68, 8.4, 10.32, 12.24, 14.16, 16.08],
    bells: [1.39, 2.71, 4.03, 5.35, 6.67, 7.99, 9.12, 10.08, 11.04, 12.0, 12.96, 13.92, 14.88, 15.84, 16.8],
    sections: { opening: 0, faster: 8.4, ending: 17.35 }
  };
  const DURATION = CUES.duration;
  const BEATS = CUES.beats;
  const ACCENTS = CUES.accents;
  const BELLS = CUES.bells;
  const SEC = CUES.sections;
  const ACCENT_BEAT = BEATS.map((b) => ACCENTS.some((a) => Math.abs(a - b) < 0.002));

  const ACTS = [
    { id: 'opening', no: 'ACT I · 0.0 – 8.4s', name: '初雪点亮' },
    { id: 'faster', no: 'ACT II · 8.4 – 17.35s', name: '加速圆舞' },
    { id: 'ending', no: 'ACT III · 17.35 – 19.0s', name: '余音收束' }
  ];

  const stage = document.querySelector('#stage');
  const canvas = document.querySelector('#scene');
  const audio = document.querySelector('#music');
  const playBtn = document.querySelector('#play');
  const playLabel = document.querySelector('#playLabel');
  const consoleEl = document.querySelector('.console');
  const seek = document.querySelector('#seek');
  const timeNow = document.querySelector('#timeNow');
  const timeTotal = document.querySelector('#timeTotal');
  const actChip = document.querySelector('#actChip');
  const actNo = document.querySelector('#actNo');
  const actName = document.querySelector('#actName');
  const greeting = document.querySelector('#greeting');
  const cueRail = document.querySelector('#cueRail');

  /* ------------------------------------------------------------------ */
  /*  2. Math, colour & palettes                                         */
  /* ------------------------------------------------------------------ */

  const TAU = Math.PI * 2;
  const N_TIERS = 6;
  const LOBES = 6;
  const BELL_ZONES = 6;

  const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const mod = (v, m) => ((v % m) + m) % m;
  const smoothstep = (a, b, x) => {
    const t = clamp((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
  const mixArr = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  const rgb = (c, a = 1) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${clamp(a).toFixed(3)})`;

  function makeRng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  const PAL_OPENING = {
    skyTop: [3, 8, 19], skyMid: [7, 24, 39], skyLow: [15, 48, 56],
    moonHi: [247, 242, 220], moonLo: [149, 188, 186], glow: [255, 209, 128],
    auroraA: [65, 220, 205], auroraB: [95, 170, 255], auroraC: [255, 214, 140],
    hillFar: [16, 47, 61], hillMid: [23, 63, 74], hillNear: [35, 85, 92],
    snowTop: [82, 138, 150], snowBot: [8, 28, 42], snowHi: [223, 246, 244],
    treeDark: [3, 34, 33], treeMid: [7, 66, 54], treeLight: [22, 112, 84], treeRim: [123, 222, 173], frost: [214, 244, 234],
    gold: [255, 216, 143], rose: [236, 115, 128], mint: [126, 242, 210], ivory: [255, 243, 220]
  };

  const PAL_FASTER = {
    skyTop: [8, 6, 26], skyMid: [27, 22, 60], skyLow: [72, 39, 72],
    moonHi: [255, 234, 186], moonLo: [238, 145, 121], glow: [255, 170, 120],
    auroraA: [255, 120, 165], auroraB: [255, 197, 104], auroraC: [122, 239, 214],
    hillFar: [29, 34, 72], hillMid: [38, 43, 86], hillNear: [58, 56, 105],
    snowTop: [130, 116, 170], snowBot: [19, 19, 50], snowHi: [255, 232, 228],
    treeDark: [7, 25, 39], treeMid: [11, 73, 68], treeLight: [37, 138, 101], treeRim: [175, 246, 190], frost: [238, 251, 239],
    gold: [255, 203, 118], rose: [255, 110, 143], mint: [124, 242, 214], ivory: [255, 244, 227]
  };

  const PAL_ENDING = {
    skyTop: [8, 10, 28], skyMid: [32, 26, 52], skyLow: [88, 54, 58],
    moonHi: [255, 246, 214], moonLo: [250, 190, 118], glow: [255, 205, 122],
    auroraA: [255, 206, 124], auroraB: [255, 228, 177], auroraC: [128, 224, 182],
    hillFar: [36, 33, 54], hillMid: [50, 42, 63], hillNear: [76, 61, 75],
    snowTop: [164, 141, 142], snowBot: [35, 28, 44], snowHi: [255, 245, 226],
    treeDark: [8, 31, 33], treeMid: [16, 76, 60], treeLight: [45, 144, 99], treeRim: [214, 248, 198], frost: [255, 247, 227],
    gold: [255, 218, 142], rose: [255, 154, 154], mint: [155, 236, 200], ivory: [255, 247, 230]
  };

  const PAL_KEYS = Object.keys(PAL_OPENING);

  const BAUBLE = {
    crimson: { hi: [255, 196, 190], mid: [221, 66, 88], lo: [88, 11, 30], glow: [255, 104, 126] },
    gold: { hi: [255, 246, 208], mid: [232, 174, 72], lo: [104, 58, 14], glow: [255, 198, 104] },
    ivory: { hi: [255, 255, 247], mid: [213, 228, 221], lo: [90, 116, 122], glow: [255, 232, 194] },
    teal: { hi: [205, 255, 241], mid: [32, 168, 148], lo: [5, 62, 66], glow: [106, 238, 212] },
    plum: { hi: [246, 210, 255], mid: [156, 74, 188], lo: [48, 16, 78], glow: [218, 146, 255] },
    rose: { hi: [255, 214, 216], mid: [232, 104, 122], lo: [96, 25, 42], glow: [255, 146, 164] }
  };

  const BULB = {
    gold: { core: [255, 243, 205], glow: [255, 198, 100] },
    ivory: { core: [255, 252, 240], glow: [255, 230, 180] },
    rose: { core: [255, 224, 228], glow: [255, 116, 142] },
    mint: { core: [225, 255, 244], glow: [96, 236, 204] }
  };

  /* ------------------------------------------------------------------ */
  /*  3. The musical timeline helpers                                    */
  /* ------------------------------------------------------------------ */

  function lastIndexAt(arr, t) {
    let lo = 0, hi = arr.length - 1, ans = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (arr[mid] <= t + 1e-7) { ans = mid; lo = mid + 1; }
      else hi = mid - 1;
    }
    return ans;
  }

  function cuePulseAt(arr, t, decay, attack = 0.03) {
    const i = lastIndexAt(arr, t);
    if (i < 0) return { idx: -1, pulse: 0, age: 99 };
    const age = Math.max(0, t - arr[i]);
    // a quick snap at the cue, then exponential release
    const rise = Math.min(1, (age + 0.02) / attack);
    return { idx: i, pulse: rise * Math.exp(-age / decay), age };
  }

  function getPulses(t, mood) {
    const beat = cuePulseAt(BEATS, t, mood.beatDecay);
    const accent = cuePulseAt(ACCENTS, t, mood.accentDecay);
    const zoneDecay = lerp(0.62, 0.50, mood.f) + 0.06 * mood.e;
    const zones = [];
    for (let z = 0; z < BELL_ZONES; z++) {
      let idx = -1;
      for (let j = z; j < BELLS.length; j += BELL_ZONES) {
        if (BELLS[j] <= t + 1e-7) idx = j;
      }
      if (idx >= 0) {
        const age = t - BELLS[idx];
        zones.push({ idx, age, pulse: Math.min(1, (age + 0.02) / 0.03) * Math.exp(-age / zoneDecay) });
      } else {
        zones.push({ idx: -1, age: 999, pulse: 0 });
      }
    }
    const bell = cuePulseAt(BELLS, t, 0.46);
    let maxZone = 0;
    for (const z of zones) if (z.pulse > maxZone) maxZone = z.pulse;
    return {
      beatIdx: beat.idx, beatEnv: beat.pulse, beatAge: beat.age,
      accentIdx: accent.idx, accentEnv: accent.pulse, accentAge: accent.age,
      bellIdx: bell.idx, bellEnv: Math.max(bell.pulse, maxZone), bellAge: bell.age,
      zones
    };
  }

  // A soft wave that travels from the top of the tree to the bottom after each beat.
  function waveHit(level, pulses) {
    if (pulses.beatIdx < 0) return 0;
    const age = pulses.beatAge;
    if (age > 0.64) return 0;
    const pos = 0.02 + age * 2.65;
    const d = Math.abs(level - pos);
    if (d > 0.38) return 0;
    return (1 - d / 0.38) * Math.exp(-age / 0.34) * Math.min(1, pulses.beatEnv * 1.25 + 0.1);
  }

  // Rotation of the celestial rings: slow in the opening, quicker and then winding down.
  function clockAngle(t) {
    const a = clamp(t, 0, DURATION);
    const tF = SEC.faster, tE = SEC.ending;
    if (a <= tF) return a * 0.14;
    const aF = tF * 0.14;
    if (a <= tE) return aF + (a - tF) * 0.62;
    const aE = aF + (tE - tF) * 0.62;
    return aE + 0.62 * 0.42 * (1 - Math.exp(-(a - tE) / 0.42));
  }

  // Integrated snow-flow speed: slow opening, fast middle, gentle ending.
  const FLOW_SEGMENTS = [
    { a: 0, b: 8.4, va: 0.60, vb: 0.60 },
    { a: 8.4, b: 9.2, va: 0.60, vb: 1.35 },
    { a: 9.2, b: 17.35, va: 1.35, vb: 1.35 },
    { a: 17.35, b: 18.6, va: 1.35, vb: 0.35 },
    { a: 18.6, b: 19.1, va: 0.35, vb: 0.35 }
  ];

  function flowTime(t) {
    const target = clamp(t, 0, DURATION);
    let acc = 0;
    for (const seg of FLOW_SEGMENTS) {
      if (target <= seg.a) break;
      const end = Math.min(target, seg.b);
      const u = end - seg.a;
      const dv = (seg.vb - seg.va) / (seg.b - seg.a);
      acc += seg.va * u + 0.5 * dv * u * u;
      if (target <= seg.b) break;
    }
    return acc;
  }

  function getMood(t) {
    const f = smoothstep(SEC.faster, SEC.faster + 0.8, t);
    const e = smoothstep(SEC.ending, SEC.ending + 0.75, t);
    const pal = {};
    for (const key of PAL_KEYS) {
      const a = PAL_OPENING[key], b = PAL_FASTER[key], c = PAL_ENDING[key];
      pal[key] = [
        lerp(lerp(a[0], b[0], f), c[0], e),
        lerp(lerp(a[1], b[1], f), c[1], e),
        lerp(lerp(a[2], b[2], f), c[2], e)
      ];
    }
    const lighting = clamp(Math.min(1, 0.64 + 0.36 * smoothstep(0.1, 7.4, t) + f * 0.4) + 0.05 * e, 0, 1.15);
    const energy = lerp(0.55, 1.0, f) * lerp(1.0, 0.30, e);
    const beatDecay = lerp(0.27, 0.19, f) * lerp(1, 1.12, e);
    const accentDecay = lerp(0.62, 0.50, f) * lerp(1, 1.15, e);
    return { f, e, endingP: e, fastP: f, pal, lighting, energy, beatDecay, accentDecay };
  }

  function getAct(t) {
    return t < SEC.faster ? ACTS[0] : t < SEC.ending ? ACTS[1] : ACTS[2];
  }

  /* ------------------------------------------------------------------ */
  /*  4. Small drawing primitives                                        */
  /* ------------------------------------------------------------------ */

  const glowCache = new Map();

  function glowSprite(col) {
    const key = col.join(',');
    let sprite = glowCache.get(key);
    if (sprite) return sprite;
    sprite = document.createElement('canvas');
    sprite.width = 128;
    sprite.height = 128;
    const g = sprite.getContext('2d');
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, rgb(col, 1));
    grad.addColorStop(0.28, rgb(col, 0.62));
    grad.addColorStop(0.62, rgb(col, 0.16));
    grad.addColorStop(1, rgb(col, 0));
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    glowCache.set(key, sprite);
    return sprite;
  }

  function drawGlow(ctx, col, x, y, radius, alpha) {
    if (alpha <= 0.004 || radius <= 0) return;
    const sprite = glowSprite(col);
    const prev = ctx.globalAlpha;
    ctx.globalAlpha = prev * clamp(alpha);
    ctx.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2);
    ctx.globalAlpha = prev;
  }

  function drawFourPointStar(ctx, x, y, outer, inner, col, alpha) {
    if (alpha <= 0.004 || outer <= 0) return;
    ctx.fillStyle = rgb(col, alpha);
    ctx.beginPath();
    ctx.moveTo(x, y - outer);
    ctx.lineTo(x + inner, y - inner);
    ctx.lineTo(x + outer, y);
    ctx.lineTo(x + inner, y + inner);
    ctx.lineTo(x, y + outer);
    ctx.lineTo(x - inner, y + inner);
    ctx.lineTo(x - outer, y);
    ctx.lineTo(x - inner, y - inner);
    ctx.closePath();
    ctx.fill();
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    const rr = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  function applyTierPoint(tf, x, y) {
    return {
      x: tf.px + (x - tf.px) * tf.sx + tf.dx,
      y: tf.py + (y - tf.py) * tf.sy + tf.dy
    };
  }

  /* ------------------------------------------------------------------ */
  /*  5. Build the procedural scene for the current stage size           */
  /* ------------------------------------------------------------------ */

  function buildScene(canvasEl, W, H, dpr) {
    const ctx = canvasEl.getContext('2d');
    const Ht = Math.min(H * 0.74, W * 0.98);
    const cx = W * 0.5;
    const floorY = H * 0.86;
    const starY = floorY - Ht;
    const haloCy = starY + Ht * 0.45;
    const R = Ht * 0.335;
    const orbitR = R * 1.36;
    const foliageTop = starY + Ht * 0.085;
    const foliageBot = floorY - Ht * 0.075;
    const foliageH = foliageBot - foliageTop;
    const tierH = foliageH * 0.275;
    const stepY = (foliageH - tierH) / (N_TIERS - 1);
    const widthFracs = [0.092, 0.146, 0.198, 0.247, 0.293, 0.338];
    const rnd = makeRng(0xC0FFEE);

    /* ---- fir tiers ---- */
    const tiers = [];
    for (let k = 0; k < N_TIERS; k++) {
      const hw = Ht * widthFracs[k];
      const yTop = (foliageTop + k * stepY) - floorY;
      const h = tierH;
      const topW = k === 0 ? Math.max(1.5, Ht * 0.006) : hw * 0.15;
      const edgePts = [];
      for (let j = 0; j <= LOBES; j++) {
        const u = -1 + 2 * j / LOBES;
        edgePts.push({ x: u * hw, y: yTop + h * (0.855 + 0.095 * u * u) });
      }
      const lobeBulge = h * 0.12;
      const arcs = [
        { ex: -hw * 0.88, ey: yTop + h * 0.60, cx: -hw * 0.36, cy: yTop + h * 0.38 },
        { ex: hw * 0.88, ey: yTop + h * 0.60, cx: hw * 0.36, cy: yTop + h * 0.38 }
      ];
      for (let j = 1; j < LOBES; j++) {
        const ep = edgePts[j];
        arcs.push({ ex: ep.x * 0.985, ey: ep.y - h * 0.065, cx: ep.x * 0.45, cy: yTop + h * 0.42 });
      }
      const needles = [];
      for (let j = 0; j < LOBES; j++) {
        const p0 = edgePts[j], p1 = edgePts[j + 1];
        const mx = (p0.x + p1.x) / 2;
        const my = Math.max(p0.y, p1.y) + lobeBulge;
        for (const s of [0.34, 0.5, 0.66]) {
          const qx = (1 - s) * (1 - s) * p0.x + 2 * (1 - s) * s * mx + s * s * p1.x;
          const qy = (1 - s) * (1 - s) * p0.y + 2 * (1 - s) * s * my + s * s * p1.y;
          const base = Math.PI / 2 + (s - 0.5) * 0.9;
          for (let n = 0; n < 2; n++) {
            const ang = base + (n === 0 ? -1 : 1) * (0.34 + rnd() * 0.26);
            const len = h * (0.052 + rnd() * 0.035);
            needles.push({
              x1: qx, y1: qy,
              x2: qx + Math.cos(ang) * len,
              y2: qy + Math.sin(ang) * len,
              a: 0.26 + rnd() * 0.28,
              warm: rnd() < 0.45
            });
          }
        }
      }
      tiers.push({ k, hw, topW, yTop, h, edgePts, lobeBulge, arcs, needles });
    }

    /* ---- fairy-light swags ---- */
    const swags = [];
    const bulbs = [];
    const bulbMats = ['gold', 'ivory', 'rose', 'mint'];
    for (let k = 0; k < N_TIERS; k++) {
      const tier = tiers[k];
      const x0 = -tier.hw * 0.40, x1 = tier.hw * 0.40;
      const y0 = tier.yTop + tier.h * 0.22;
      const yc = tier.yTop + tier.h * 0.76;
      const count = k === 0 ? 3 : 7;
      const pts = [];
      for (let i = 0; i < count; i++) {
        const s = 0.08 + 0.84 * i / (count - 1);
        const x = (1 - s) * (1 - s) * x0 + s * s * x1;
        const y = (1 - s) * (1 - s) * y0 + 2 * (1 - s) * s * yc + s * s * y0;
        const zone = (k < 2 ? 0 : k < 4 ? 2 : 4) + (s < 0.5 ? 0 : 1);
        const bulb = {
          tier: k, x, y, zone, phase: rnd() * TAU,
          mat: bulbMats[(i + k * 2) % 4],
          level: (k + 0.5) / N_TIERS
        };
        pts.push(bulb);
        bulbs.push(bulb);
      }
      swags.push({ tier: k, pts });
    }

    /* ---- glass baubles ---- */
    const ornaments = [];
    const ornMats = ['crimson', 'gold', 'crimson', 'teal', 'ivory', 'gold', 'crimson', 'rose', 'gold', 'crimson', 'plum', 'ivory', 'crimson', 'teal', 'gold'];
    const ornCounts = [3, 5, 6, 6, 7, 7];
    let ornIdx = 0;
    for (let k = 0; k < N_TIERS; k++) {
      const tier = tiers[k];
      const count = ornCounts[k];
      for (let i = 0; i < count; i++) {
        const u = count === 1 ? 0 : (-1 + 2 * i / (count - 1));
        const uu = clamp(u + (rnd() - 0.5) * 0.24, -1, 1);
        const f = 0.10 + 0.27 * (i % 2 === 0 ? (0.16 + 0.36 * rnd()) : (0.58 + 0.42 * rnd()));
        const x = uu * tier.hw * (0.19 + 0.98 * f);
        const y = tier.yTop + tier.h * f;
        const r = Ht * (0.0175 + rnd() * 0.0048) * (0.68 + 0.36 * k / (N_TIERS - 1));
        const shape = (ornIdx % 9 === 4) ? 'diamond' : (ornIdx % 11 === 7 ? 'drop' : 'ball');
        const mat = ornMats[ornIdx % ornMats.length];
        const zone = (k < 2 ? 0 : k < 4 ? 2 : 4) + (x < 0 ? 0 : 1);
        ornaments.push({
          tier: k, x, y, r, mat, shape, zone,
          phase: rnd() * TAU, swing: rnd() * TAU,
          hang: r * (2.3 + rnd() * 0.95),
          level: (k + 0.5) / N_TIERS,
          band: shape === 'ball' && rnd() < 0.34
        });
        ornIdx++;
      }
    }

    const zoneAnchors = [];
    for (let z = 0; z < BELL_ZONES; z++) {
      const list = ornaments.filter((o) => o.zone === z);
      if (list.length) {
        let sx = 0, sy = 0, st = 0;
        for (const o of list) { sx += o.x; sy += o.y; st += o.tier; }
        zoneAnchors.push({ x: sx / list.length, y: sy / list.length, tier: Math.round(st / list.length) });
      } else {
        const fb = tiers[2];
        zoneAnchors.push({ x: (z % 2 === 0 ? -1 : 1) * fb.hw * 0.25, y: fb.yTop + fb.h * 0.28, tier: 2 });
      }
    }

    /* ---- glittering dust on the tree ---- */
    const sparkles = [];
    const sparkleMats = ['ivory', 'gold', 'rose', 'ivory', 'gold'];
    for (let i = 0; i < 28; i++) {
      const k = Math.min(N_TIERS - 1, Math.floor(rnd() * N_TIERS));
      const tier = tiers[k];
      const f = 0.08 + 0.30 * rnd();
      const u = rnd() * 2 - 1;
      const x = u * tier.hw * (0.17 + 0.95 * f) * 0.94;
      const y = tier.yTop + tier.h * f;
      sparkles.push({
        tier: k, x, y, size: Ht * (0.0034 + rnd() * 0.0042),
        col: sparkleMats[i % sparkleMats.length],
        zone: (k < 2 ? 0 : k < 4 ? 2 : 4) + (x < 0 ? 0 : 1),
        phase: rnd() * TAU, speed: 1.1 + rnd() * 2.1,
        level: (k + 0.5) / N_TIERS
      });
    }

    /* ---- moon craters, sky stars ---- */
    const craters = [];
    for (let i = 0; i < 8; i++) {
      const a = rnd() * TAU;
      const rad = Math.sqrt(rnd()) * 0.68;
      craters.push({ x: Math.cos(a) * rad, y: Math.sin(a) * rad, r: 0.05 + rnd() * 0.08 });
    }

    const skyStars = [];
    const skyCount = Math.round(clamp(W / 14, 36, 86));
    for (let i = 0; i < skyCount; i++) {
      skyStars.push({
        x: rnd() * W, y: rnd() * H * 0.68,
        r: Ht * (0.0010 + rnd() * 0.0019) * (rnd() < 0.15 ? 1.5 : 1),
        big: rnd() < 0.14,
        alpha: 0.34 + rnd() * 0.52,
        speed: 0.6 + rnd() * 1.8,
        phase: rnd() * TAU,
        warm: rnd() < 0.35
      });
    }

    /* ---- horizon, hills, snow field ---- */
    const makeBand = (baseY, amp, phase) => {
      const p = new Path2D();
      p.moveTo(0, H);
      const n = 30;
      for (let i = 0; i <= n; i++) {
        const x = W * i / n;
        const y = baseY + amp * Math.sin((x / W) * TAU * 1.25 + phase) + amp * 0.35 * Math.sin((x / W) * TAU * 2.7 + phase * 1.7);
        p.lineTo(x, y);
      }
      p.lineTo(W, H);
      p.closePath();
      return p;
    };
    const hillFar = makeBand(floorY - Ht * 0.052, Ht * 0.024, 0.6);
    const hillMid = makeBand(floorY - Ht * 0.026, Ht * 0.015, 2.3);

    const groundEdge = (x) => {
      const u = clamp((x - cx) / (W * 0.5), -1.3, 1.3);
      return floorY - Ht * 0.004 + Ht * 0.015 * u * u + Ht * 0.0035 * Math.sin((x / W) * TAU * 1.7 + 0.5);
    };
    const snow = new Path2D();
    const snowEdge = [];
    for (let i = 0; i <= 34; i++) {
      const x = W * i / 34;
      const y = groundEdge(x);
      snowEdge.push({ x, y });
      if (i === 0) snow.moveTo(x, y); else snow.lineTo(x, y);
    }
    snow.lineTo(W, H);
    snow.lineTo(0, H);
    snow.closePath();

    const duneLeft = new Path2D();
    duneLeft.moveTo(0, groundEdge(0) + Ht * 0.022);
    duneLeft.bezierCurveTo(W * 0.10, groundEdge(W * 0.1) + Ht * 0.030, W * 0.20, floorY + Ht * 0.070, W * 0.36, H);
    duneLeft.lineTo(0, H);
    duneLeft.closePath();
    const duneRight = new Path2D();
    duneRight.moveTo(W, groundEdge(W) + Ht * 0.022);
    duneRight.bezierCurveTo(W * 0.90, groundEdge(W * 0.9) + Ht * 0.030, W * 0.80, floorY + Ht * 0.070, W * 0.64, H);
    duneRight.lineTo(W, H);
    duneRight.closePath();

    /* ---- snowy pines & two little village houses ---- */
    const pines = [];
    const addPine = (x, fh, layer, jitter) => {
      pines.push({
        x, baseY: groundEdge(x) + Ht * 0.014,
        h: Ht * fh * jitter, layer, shade: rnd()
      });
    };
    if (W < 620) {
      addPine(W * 0.040, 0.092, 0, 1.00);
      addPine(W * 0.108, 0.064, 0, 0.94);
      addPine(W * 0.892, 0.070, 0, 1.03);
      addPine(W * 0.960, 0.098, 0, 0.97);
    } else {
      const defs = [
        [0.028, 0.125, 0, 1.00], [0.062, 0.088, 0, 0.92], [0.100, 0.142, 0, 1.05],
        [0.140, 0.095, 0, 0.96], [0.182, 0.118, 1, 1.00], [0.232, 0.074, 1, 0.92]
      ];
      for (const d of defs) {
        addPine(W * d[0], d[1], d[2], d[3]);
        addPine(W * (1 - d[0]), d[1], d[2], d[3] * 1.06);
      }
    }

    const cottages = [];
    if (W >= 760) {
      const cBase = floorY - Ht * 0.028;
      const off = Math.min(W * 0.325, Ht * 1.04);
      cottages.push({ x: cx - off, baseY: cBase, size: Ht * 0.082, phase: 0.6 });
      cottages.push({ x: cx + off, baseY: cBase - Ht * 0.004, size: Ht * 0.068, phase: 2.4 });
    }

    /* ---- snowfall (analytic, deterministic for every t) ---- */
    const snowBack = [];
    const snowFront = [];
    const nBack = Math.round(clamp(W / 15, 26, 76));
    const nFront = Math.round(clamp(W / 38, 10, 28));
    for (let i = 0; i < nBack; i++) {
      snowBack.push({
        x0: rnd() * W, y0: rnd() * H,
        r: Ht * (0.0022 + rnd() * 0.0028),
        vy: Ht * (0.060 + rnd() * 0.080),
        vx: Ht * (-0.012 + rnd() * 0.024),
        drift: Ht * (0.007 + rnd() * 0.018),
        swirl: 0.6 + rnd() * 1.2,
        phase: rnd() * TAU,
        alpha: 0.28 + rnd() * 0.42
      });
    }
    for (let i = 0; i < nFront; i++) {
      snowFront.push({
        x0: rnd() * W, y0: rnd() * H,
        r: Ht * (0.0048 + rnd() * 0.0052),
        vy: Ht * (0.095 + rnd() * 0.085),
        vx: Ht * (-0.022 + rnd() * 0.044),
        drift: Ht * (0.012 + rnd() * 0.026),
        swirl: 0.5 + rnd() * 1.0,
        phase: rnd() * TAU,
        alpha: 0.30 + rnd() * 0.30
      });
    }

    const groundSparkles = [];
    for (let i = 0; i < 24; i++) {
      groundSparkles.push({
        x: W * (0.03 + 0.94 * rnd()),
        y: lerp(floorY + Ht * 0.028, H - 8, rnd()),
        size: Ht * (0.0022 + rnd() * 0.0034),
        warm: rnd() < 0.6,
        phase: rnd() * TAU,
        speed: 1.0 + rnd() * 1.8,
        beat: 0.35 + rnd() * 0.65
      });
    }

    const bokeh = [];
    const nBokeh = W < 560 ? 6 : 11;
    for (let i = 0; i < nBokeh; i++) {
      const side = i % 2;
      const band = rnd();
      bokeh.push({
        x: side === 0 ? W * (0.025 + 0.15 * band) : W * (0.825 + 0.15 * band),
        y: H * (0.12 + 0.58 * rnd()),
        r: Ht * (0.018 + 0.036 * rnd()),
        col: i % 4,
        alpha: 0.10 + 0.10 * rnd(),
        phase: rnd() * TAU,
        speed: 0.5 + rnd() * 0.7,
        drift: Ht * (0.010 + 0.022 * rnd())
      });
    }

    /* ---- presents below the tree ---- */
    const giftBaseY = floorY + Ht * 0.012;
    const gifts = [
      { x: -0.360, w: 0.135, h: 0.105, box: [168, 30, 54], ribbon: [255, 214, 132], backOffset: -0.012, delay: 0.04, bounce: 0.8, tilt: 0.018, phase: 0.4 },
      { x: 0.375, w: 0.118, h: 0.125, box: [16, 94, 88], ribbon: [255, 236, 204], backOffset: -0.010, delay: 0.08, bounce: 0.7, tilt: -0.016, phase: 1.7 },
      { x: 0.005, w: 0.142, h: 0.078, box: [124, 42, 86], ribbon: [247, 205, 122], backOffset: -0.015, delay: 0.12, bounce: 0.6, tilt: 0.010, phase: 2.9 },
      { x: -0.175, w: 0.155, h: 0.120, box: [238, 222, 196], ribbon: [190, 52, 76], backOffset: 0.004, delay: 0.06, bounce: 1.0, tilt: -0.020, phase: 4.1 },
      { x: 0.215, w: 0.145, h: 0.100, box: [46, 48, 102], ribbon: [255, 210, 128], backOffset: 0.006, delay: 0.10, bounce: 0.9, tilt: 0.018, phase: 5.3 }
    ].sort((a, b) => a.backOffset - b.backOffset);

    return {
      ctx, W, H, dpr, Ht, cx, floorY, starY, haloCy, R, orbitR,
      topStarLocal: -Ht,
      foliageTop, foliageBot, foliageBotLocal: foliageBot - floorY,
      tiers, swags, bulbs, ornaments, zoneAnchors, sparkles,
      craters, skyStars, hillFar, hillMid, snow, snowEdge, duneLeft, duneRight,
      pines, cottages, snowBack, snowFront, groundSparkles, bokeh,
      gifts, giftBaseY
    };
  }

  /* ------------------------------------------------------------------ */
  /*  6. Scene painters                                                  */
  /* ------------------------------------------------------------------ */

  function drawSky(sc, mood) {
    const { ctx, W, H, cx, haloCy, R } = sc;
    const { pal, f, e } = mood;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, rgb(pal.skyTop));
    g.addColorStop(0.55, rgb(pal.skyMid));
    g.addColorStop(1, rgb(pal.skyLow));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    const rg = ctx.createRadialGradient(cx, haloCy, R * 0.15, cx, haloCy, Math.max(W, H) * 0.58);
    rg.addColorStop(0, rgb(pal.glow, 0.14 + 0.05 * f + 0.06 * e));
    rg.addColorStop(0.48, rgb(pal.glow, 0.05 + 0.02 * e));
    rg.addColorStop(1, rgb(pal.glow, 0));
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, W, H);
  }

  function drawSkyStars(sc, t, mood, pulses) {
    const { ctx } = sc;
    const { pal, lighting } = mood;
    for (const s of sc.skyStars) {
      const tw = 0.55 + 0.45 * Math.sin(t * s.speed + s.phase);
      const a = clamp(s.alpha * (0.45 + 0.55 * tw) * (0.72 + 0.35 * Math.min(1.1, lighting)) + pulses.bellEnv * 0.10 * (s.big ? 1 : 0.4));
      if (s.big) {
        drawFourPointStar(ctx, s.x, s.y, s.r * 3.1, s.r * 0.78, s.warm ? pal.ivory : [206, 228, 255], a);
      } else {
        ctx.fillStyle = rgb(s.warm ? pal.ivory : [206, 228, 255], a);
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, TAU);
        ctx.fill();
      }
    }
  }

  function drawAurora(sc, t, mood, pulses) {
    const { ctx, W, H } = sc;
    const { pal, f, e } = mood;
    const defs = [
      { y0: 0.075, amp: 0.036, freq: 1.10, ph: 0.4, spd: 0.42, thick: 0.075, col: pal.auroraA, alpha: 0.22 },
      { y0: 0.130, amp: 0.050, freq: 0.78, ph: 2.3, spd: -0.30, thick: 0.105, col: pal.auroraB, alpha: 0.14 },
      { y0: 0.045, amp: 0.030, freq: 1.60, ph: 4.0, spd: 0.55, thick: 0.055, col: pal.auroraC, alpha: 0.12 }
    ];
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const d of defs) {
      const n = 26;
      const top = [];
      const speed = d.spd * (1 + 0.6 * f);
      for (let i = 0; i <= n; i++) {
        const u = i / n;
        const y = H * (d.y0 + d.amp * Math.sin(u * TAU * d.freq + t * speed + d.ph) + d.amp * 0.35 * Math.sin(u * TAU * d.freq * 2.3 - t * speed * 0.7 + d.ph * 1.7));
        top.push({ x: u * W, y });
      }
      const th = H * d.thick * (1 + 0.3 * f);
      const grad = ctx.createLinearGradient(0, H * d.y0 - H * d.amp, 0, H * d.y0 + th + H * d.amp);
      const boost = 0.8 + 0.45 * f + 0.25 * e + 0.2 * pulses.accentEnv;
      grad.addColorStop(0, rgb(d.col, 0));
      grad.addColorStop(0.34, rgb(d.col, d.alpha * boost));
      grad.addColorStop(0.70, rgb(d.col, d.alpha * 0.5 * boost));
      grad.addColorStop(1, rgb(d.col, 0));
      ctx.beginPath();
      for (let i = 0; i <= n; i++) {
        if (i === 0) ctx.moveTo(top[i].x, top[i].y); else ctx.lineTo(top[i].x, top[i].y);
      }
      for (let i = n; i >= 0; i--) {
        const wob = 0.56 + 0.28 * Math.sin((i / n) * TAU * 1.4 + t * d.spd * 0.8 + d.ph * 2);
        ctx.lineTo(top[i].x, top[i].y + th * wob);
      }
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.beginPath();
      for (let i = 0; i <= n; i++) {
        if (i === 0) ctx.moveTo(top[i].x, top[i].y); else ctx.lineTo(top[i].x, top[i].y);
      }
      ctx.strokeStyle = rgb(pal.ivory, 0.10 + 0.09 * f + 0.05 * e);
      ctx.lineWidth = Math.max(1, H * 0.002);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawBellMarkers(sc, t, mood, pulses) {
    const { ctx, Ht, cx, haloCy, orbitR } = sc;
    const { pal, e } = mood;
    const cols = [pal.gold, pal.rose, pal.mint, pal.ivory];
    const glowCols = [[255, 198, 104], [255, 120, 146], [104, 238, 208], [255, 236, 196]];

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let j = 0; j < BELLS.length; j++) {
      const played = BELLS[j] <= t + 1e-7;
      if (!played) continue;
      const ang = -Math.PI / 2 + (j + 0.5) * TAU / BELLS.length;
      const x = cx + Math.cos(ang) * orbitR;
      const y = haloCy + Math.sin(ang) * orbitR;
      const age = t - BELLS[j];
      const pulse = Math.min(1, (age + 0.02) / 0.03) * Math.exp(-age / 0.48);
      const gr = Ht * (0.036 + 0.032 * pulse + 0.008 * e);
      drawGlow(ctx, glowCols[j % 4], x, y, gr, 0.42 + 0.42 * pulse);
    }
    ctx.restore();

    ctx.save();
    for (let j = 0; j < BELLS.length; j++) {
      const ang = -Math.PI / 2 + (j + 0.5) * TAU / BELLS.length;
      const x = cx + Math.cos(ang) * orbitR;
      const y = haloCy + Math.sin(ang) * orbitR;
      const played = BELLS[j] <= t + 1e-7;
      if (!played) {
        const s = Ht * 0.0075;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.PI / 4);
        ctx.strokeStyle = rgb(pal.gold, 0.34);
        ctx.lineWidth = Math.max(0.9, Ht * 0.0022);
        ctx.strokeRect(-s / 2, -s / 2, s, s);
        ctx.restore();
        continue;
      }
      const age = t - BELLS[j];
      const pulse = Math.min(1, (age + 0.02) / 0.03) * Math.exp(-age / 0.48);
      const col = cols[j % 4];
      const baseR = Ht * (0.011 + 0.008 * pulse + 0.0026 * e * (0.6 + 0.4 * Math.sin(t * 2 + j)));
      if (age < 1.0) {
        const q = clamp(age / 1.0);
        ctx.strokeStyle = rgb(col, (1 - q) * (1 - q) * 0.72);
        ctx.lineWidth = Math.max(1, Ht * 0.0032) * (1 - q * 0.6);
        ctx.beginPath();
        ctx.arc(x, y, baseR * (1.5 + q * 4.8), 0, TAU);
        ctx.stroke();
      }
      if (pulse > 0.22) {
        const spread = 0.4 + (1 - pulse) * 0.8;
        ctx.strokeStyle = rgb(pal.ivory, pulse * 0.72);
        ctx.lineWidth = Math.max(1, Ht * 0.0022);
        ctx.lineCap = 'round';
        for (let k = 0; k < 8; k++) {
          const a2 = -Math.PI / 2 + j * 0.7 + k * Math.PI / 4;
          const r0 = baseR * (1.7 + spread);
          const r1 = baseR * (3.1 + spread * 1.8);
          ctx.beginPath();
          ctx.moveTo(x + Math.cos(a2) * r0, y + Math.sin(a2) * r0);
          ctx.lineTo(x + Math.cos(a2) * r1, y + Math.sin(a2) * r1);
          ctx.stroke();
        }
      }
      drawFourPointStar(ctx, x, y, baseR * 2.0, baseR * 0.48, col, 0.96);
      ctx.fillStyle = rgb(pal.ivory, 0.95);
      ctx.beginPath();
      ctx.arc(x, y, baseR * 0.42, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawHalo(sc, t, mood, pulses) {
    const { ctx, Ht, cx, haloCy, R, orbitR } = sc;
    const { pal, f, e } = mood;

    // slow sunburst behind the moon
    ctx.save();
    ctx.translate(cx, haloCy);
    ctx.globalCompositeOperation = 'lighter';
    const rayN = 12;
    const a0 = clockAngle(t) * 0.55;
    for (let i = 0; i < rayN; i++) {
      ctx.save();
      ctx.rotate(a0 + i * TAU / rayN);
      const rr = R * (1.80 + 0.12 * Math.sin(t * 0.9 + i * 1.7));
      const ww = R * (0.032 + 0.018 * f + 0.014 * e);
      const gr = ctx.createLinearGradient(R * 0.55, 0, rr, 0);
      gr.addColorStop(0, rgb(pal.gold, 0.10 + 0.06 * f + 0.06 * e + 0.06 * pulses.accentEnv));
      gr.addColorStop(1, rgb(pal.gold, 0));
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.moveTo(R * 0.55, -ww * 0.22);
      ctx.lineTo(rr, -ww);
      ctx.lineTo(rr, ww);
      ctx.lineTo(R * 0.55, ww * 0.22);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    // soft outer glow
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const gg = ctx.createRadialGradient(cx, haloCy, R * 0.82, cx, haloCy, R * 2.02);
    gg.addColorStop(0, rgb(pal.glow, 0.30 + 0.08 * f + 0.10 * e + 0.14 * pulses.accentEnv));
    gg.addColorStop(0.45, rgb(pal.glow, 0.10 + 0.04 * f + 0.05 * e + 0.05 * pulses.beatEnv));
    gg.addColorStop(1, rgb(pal.glow, 0));
    ctx.fillStyle = gg;
    ctx.fillRect(cx - R * 2.05, haloCy - R * 2.05, R * 4.1, R * 4.1);
    ctx.restore();

    // moon disc
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, haloCy, R, 0, TAU);
    ctx.clip();
    const mg = ctx.createRadialGradient(cx - R * 0.30, haloCy - R * 0.34, R * 0.04, cx, haloCy, R * 1.08);
    mg.addColorStop(0, rgb(pal.moonHi, 0.98));
    mg.addColorStop(0.55, rgb(mixArr(pal.moonHi, pal.moonLo, 0.55), 0.96));
    mg.addColorStop(1, rgb(pal.moonLo, 0.92));
    ctx.fillStyle = mg;
    ctx.fillRect(cx - R, haloCy - R, R * 2, R * 2);
    const craterCol = mixArr(pal.moonLo, pal.skyMid, 0.48);
    for (const c of sc.craters) {
      ctx.fillStyle = rgb(craterCol, 0.15 + 0.05 * e);
      ctx.beginPath();
      ctx.arc(cx + c.x * R, haloCy + c.y * R, c.r * R, 0, TAU);
      ctx.fill();
    }
    const sg = ctx.createLinearGradient(cx - R, haloCy - R, cx + R, haloCy + R);
    sg.addColorStop(0, rgb(pal.skyMid, 0));
    sg.addColorStop(0.55, rgb(pal.skyMid, 0.03));
    sg.addColorStop(1, rgb(pal.skyMid, 0.30));
    ctx.fillStyle = sg;
    ctx.fillRect(cx - R, haloCy - R, R * 2, R * 2);
    ctx.restore();

    // rings & beat ticks
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = rgb(pal.ivory, 0.58);
    ctx.lineWidth = Math.max(1.2, R * 0.013);
    ctx.beginPath();
    ctx.arc(cx, haloCy, R, 0, TAU);
    ctx.stroke();

    ctx.strokeStyle = rgb(pal.gold, 0.32 + 0.15 * e);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, haloCy, R * 1.045, 0, TAU);
    ctx.stroke();

    ctx.save();
    ctx.translate(cx, haloCy);
    ctx.rotate(clockAngle(t) * 0.45);
    ctx.beginPath();
    ctx.arc(0, 0, R * 1.10, 0, TAU);
    ctx.setLineDash([R * 0.028, R * 0.056]);
    ctx.strokeStyle = rgb(pal.gold, 0.40 + 0.15 * f + 0.15 * e);
    ctx.lineWidth = Math.max(1, R * 0.009);
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = rgb(pal.gold, 0.16 + 0.06 * e);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, haloCy, orbitR, 0, TAU);
    ctx.stroke();

    const tickInner = R * 1.165;
    for (let i = 0; i < BEATS.length; i++) {
      const ang = -Math.PI / 2 + i * TAU / BEATS.length;
      const isAcc = ACCENT_BEAT[i];
      const played = i <= pulses.beatIdx;
      const current = i === pulses.beatIdx;
      const gl = current ? pulses.beatEnv : 0;
      let len = R * (isAcc ? 0.118 : 0.074);
      if (current) len *= 1 + 0.38 * gl;
      const alpha = played
        ? clamp((isAcc ? 0.86 : 0.62) + 0.36 * gl + 0.24 * e)
        : clamp(0.17 + 0.05 * Math.sin(t * 1.7 + i * 0.9));
      const col = isAcc ? pal.gold : pal.ivory;
      ctx.strokeStyle = rgb(col, alpha);
      ctx.lineWidth = Math.max(1.1, R * 0.022) * (isAcc ? 1.3 : 1) * (current ? 1 + 0.45 * gl : 1);
      const ca = Math.cos(ang), sa = Math.sin(ang);
      ctx.beginPath();
      ctx.moveTo(cx + ca * tickInner, haloCy + sa * tickInner);
      ctx.lineTo(cx + ca * (tickInner + len), haloCy + sa * (tickInner + len));
      ctx.stroke();
      if (played && (isAcc || current)) {
        ctx.fillStyle = rgb(pal.ivory, clamp(0.72 + 0.28 * gl));
        ctx.beginPath();
        ctx.arc(cx + ca * (tickInner + len + R * 0.04), haloCy + sa * (tickInner + len + R * 0.04),
          Math.max(1.2, R * 0.018) * (current ? 1 + 0.8 * gl : 1), 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();

    drawBellMarkers(sc, t, mood, pulses);
  }

  function drawPines(sc, t, mood, pulses, layer) {
    const { ctx } = sc;
    const { pal } = mood;
    for (const p of sc.pines) {
      if (p.layer !== layer) continue;
      const x = p.x, by = p.baseY, h = p.h, w = h * 0.56;
      const baseCol = layer === 0
        ? mixArr(pal.hillFar, pal.skyTop, 0.20)
        : mixArr(pal.hillNear, pal.hillMid, 0.28);
      const col = mixArr(baseCol, layer === 0 ? pal.hillFar : pal.hillNear, 0.35 * p.shade);

      ctx.fillStyle = rgb(mixArr(col, [4, 8, 14], 0.55));
      ctx.fillRect(x - w * 0.06, by - h * 0.15, w * 0.12, h * 0.16);

      const parts = [
        { top: by - h, bot: by - h * 0.42, hw: w * 0.30 },
        { top: by - h * 0.72, bot: by - h * 0.22, hw: w * 0.43 },
        { top: by - h * 0.46, bot: by - h * 0.04, hw: w * 0.55 }
      ];
      for (const tp of parts) {
        ctx.beginPath();
        ctx.moveTo(x, tp.top);
        ctx.lineTo(x + tp.hw, tp.bot);
        ctx.lineTo(x + tp.hw * 0.25, tp.bot - h * 0.03);
        ctx.lineTo(x - tp.hw * 0.25, tp.bot - h * 0.03);
        ctx.lineTo(x - tp.hw, tp.bot);
        ctx.closePath();
        ctx.fillStyle = rgb(col);
        ctx.fill();

        ctx.strokeStyle = rgb(pal.snowHi, 0.28 + 0.10 * mood.lighting * 0.5);
        ctx.lineWidth = Math.max(1, h * 0.03);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x - tp.hw * 0.15, tp.top + (tp.bot - tp.top) * 0.42);
        ctx.lineTo(x - tp.hw * 0.90, tp.bot - h * 0.02);
        ctx.stroke();
      }
    }
  }

  function drawCottages(sc, t, mood, pulses) {
    if (!sc.cottages.length) return;
    const { ctx } = sc;
    const { pal, lighting } = mood;
    for (const c of sc.cottages) {
      const w = c.size, bodyH = w * 0.62, roofH = w * 0.55;
      const flick = 0.76 + 0.24 * Math.sin(t * 6.5 + c.phase) + 0.22 * pulses.beatEnv;

      ctx.save();
      ctx.translate(c.x, c.baseY);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      drawGlow(ctx, [255, 190, 100], 0, -bodyH * 0.58, w * 1.55, 0.20 + 0.12 * pulses.beatEnv + 0.07 * mood.e);
      ctx.restore();

      // chimney with drifting snow-smoke
      ctx.fillStyle = rgb(mixArr(pal.hillMid, [18, 16, 30], 0.45));
      ctx.fillRect(w * 0.20, -bodyH - roofH * 0.84, w * 0.12, roofH * 0.56);
      for (let i = 0; i < 3; i++) {
        const p = mod(t * 0.16 + i * 0.31 + c.phase * 0.1, 1);
        const sx = w * 0.26 + Math.sin(t * 0.8 + i * 1.7 + c.phase) * w * 0.07 + p * w * 0.16;
        const sy = -bodyH - roofH * 0.86 - p * w * 0.62;
        ctx.fillStyle = rgb(pal.snowHi, 0.09 * (1 - p) * (0.6 + 0.4 * lighting));
        ctx.beginPath();
        ctx.arc(sx, sy, w * (0.055 + p * 0.12), 0, TAU);
        ctx.fill();
      }

      // walls
      const wall = mixArr(pal.hillNear, [22, 20, 38], 0.42);
      ctx.fillStyle = rgb(wall);
      ctx.fillRect(-w * 0.5, -bodyH, w, bodyH);
      ctx.fillStyle = rgb(mixArr(wall, [4, 6, 14], 0.35));
      ctx.fillRect(w * 0.12, -bodyH, w * 0.38, bodyH);

      // snowy roof
      ctx.beginPath();
      ctx.moveTo(-w * 0.58, -bodyH);
      ctx.lineTo(0, -bodyH - roofH);
      ctx.lineTo(w * 0.58, -bodyH);
      ctx.closePath();
      ctx.fillStyle = rgb(mixArr(pal.hillMid, [10, 14, 26], 0.32));
      ctx.fill();
      ctx.strokeStyle = rgb(pal.snowHi, 0.55);
      ctx.lineWidth = Math.max(1.5, w * 0.07);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-w * 0.50, -bodyH - w * 0.02);
      ctx.lineTo(-w * 0.02, -bodyH - roofH + w * 0.035);
      ctx.stroke();

      // glowing windows
      const ww = w * 0.17, wh = w * 0.20;
      ctx.fillStyle = rgb([255, 206, 120], clamp(0.74 * flick + 0.14 * mood.e));
      ctx.fillRect(-w * 0.31, -bodyH * 0.76, ww, wh);
      ctx.fillRect(w * 0.03, -bodyH * 0.76, ww, wh);
      ctx.strokeStyle = rgb([44, 26, 28], 0.82);
      ctx.lineWidth = Math.max(0.8, w * 0.024);
      for (const wx of [-w * 0.31, w * 0.03]) {
        ctx.beginPath();
        ctx.moveTo(wx + ww * 0.5, -bodyH * 0.76);
        ctx.lineTo(wx + ww * 0.5, -bodyH * 0.76 + wh);
        ctx.moveTo(wx, -bodyH * 0.76 + wh * 0.5);
        ctx.lineTo(wx + ww, -bodyH * 0.76 + wh * 0.5);
        ctx.stroke();
      }
      ctx.fillStyle = rgb([18, 14, 26]);
      ctx.fillRect(-w * 0.07, -bodyH * 0.44, w * 0.14, bodyH * 0.44);
      ctx.restore();
    }
  }

  function drawHills(sc, t, mood, pulses) {
    const { ctx, W, H, Ht, cx, floorY } = sc;
    const { pal, e } = mood;

    let g = ctx.createLinearGradient(0, floorY - Ht * 0.09, 0, H);
    g.addColorStop(0, rgb(pal.hillFar));
    g.addColorStop(1, rgb(mixArr(pal.hillFar, pal.skyLow, 0.5)));
    ctx.fillStyle = g;
    ctx.fill(sc.hillFar);

    drawPines(sc, t, mood, pulses, 0);
    drawCottages(sc, t, mood, pulses);

    g = ctx.createLinearGradient(0, floorY - Ht * 0.05, 0, H);
    g.addColorStop(0, rgb(pal.hillMid));
    g.addColorStop(1, rgb(mixArr(pal.hillMid, pal.skyLow, 0.45)));
    ctx.fillStyle = g;
    ctx.fill(sc.hillMid);

    drawPines(sc, t, mood, pulses, 1);

    g = ctx.createLinearGradient(0, floorY - Ht * 0.02, 0, H);
    g.addColorStop(0, rgb(pal.snowTop));
    g.addColorStop(0.34, rgb(mixArr(pal.snowTop, pal.snowBot, 0.55)));
    g.addColorStop(1, rgb(pal.snowBot));
    ctx.fillStyle = g;
    ctx.fill(sc.snow);

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = rgb(pal.snowHi, 0.065 + 0.04 * e);
    ctx.fill(sc.duneLeft);
    ctx.fill(sc.duneRight);
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = rgb(pal.snowHi, 0.32 + 0.10 * e);
    ctx.lineWidth = Math.max(1.2, Ht * 0.0034);
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i < sc.snowEdge.length; i++) {
      const p = sc.snowEdge[i];
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawSnow(sc, t, mood, front) {
    const { ctx, W, H } = sc;
    const { pal } = mood;
    const list = front ? sc.snowFront : sc.snowBack;
    const ft = flowTime(t);
    ctx.save();
    for (const f of list) {
      const y = mod(f.y0 + f.vy * ft, H + 30) - 15;
      const x = mod(f.x0 + f.vx * ft + Math.sin(ft * f.swirl + f.phase) * f.drift, W + 40) - 20;
      const a = clamp(f.alpha * (front ? (0.66 + 0.24 * mood.e) : (0.80 + 0.20 * mood.lighting)));
      if (front && f.r > sc.Ht * 0.0054) {
        ctx.fillStyle = rgb(pal.snowHi, a * 0.13);
        ctx.beginPath();
        ctx.arc(x, y, f.r * 2.5, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = rgb(pal.snowHi, a);
      ctx.beginPath();
      ctx.arc(x, y, f.r, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawGroundBase(sc, t, mood, pulses) {
    const { ctx, Ht, cx, floorY } = sc;
    const { pal, f, e } = mood;

    ctx.save();
    ctx.fillStyle = 'rgba(2,7,15,0.42)';
    ctx.beginPath();
    ctx.ellipse(cx, floorY + Ht * 0.018, Ht * 0.38, Ht * 0.042, 0, 0, TAU);
    ctx.fill();

    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(cx, floorY + Ht * 0.008);
    ctx.scale(1, 0.24);
    const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, Ht * 0.55);
    const a = 0.28 + 0.08 * f + 0.10 * e + 0.14 * pulses.accentEnv + 0.06 * pulses.beatEnv;
    gr.addColorStop(0, rgb(pal.glow, a));
    gr.addColorStop(0.4, rgb(pal.glow, a * 0.42));
    gr.addColorStop(1, rgb(pal.glow, 0));
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.arc(0, 0, Ht * 0.55, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  /* ---- tree ---- */

  function computeTierTfs(sc, t, mood, pulses) {
    const energy = mood.energy;
    const spot = pulses.beatIdx >= 0 ? pulses.beatIdx % N_TIERS : -1;
    return sc.tiers.map((tier, k) => {
      const lagT = t - k * 0.026;
      const b = cuePulseAt(BEATS, lagT, mood.beatDecay).pulse;
      const a = cuePulseAt(ACCENTS, lagT, mood.accentDecay).pulse;
      const sp = k === spot ? b : 0;
      let sx = 1 + energy * (b * 0.017 + a * 0.018 + sp * 0.040);
      let sy = 1 - energy * b * 0.010 + energy * a * 0.014;
      if (mood.e > 0) {
        const br = Math.sin(t * 1.6 + k * 0.55) * mood.e;
        sx += br * 0.006;
        sy -= br * 0.004;
      }
      return { k, px: 0, py: tier.yTop + tier.h * 0.28, sx, sy, dx: 0, dy: 0 };
    });
  }

  function drawTier(ctx, tier, tf, pal, mood) {
    ctx.save();
    ctx.translate(tf.px + tf.dx, tf.py + tf.dy);
    ctx.scale(tf.sx, tf.sy);
    ctx.translate(-tf.px, -tf.py);

    const { yTop, h, hw, topW, edgePts, lobeBulge, arcs, needles } = tier;
    const path = new Path2D();
    path.moveTo(0, yTop - h * 0.045);
    path.quadraticCurveTo(-topW * 0.9, yTop - h * 0.02, -topW * 1.65, yTop + h * 0.055);
    path.bezierCurveTo(-hw * 0.38, yTop + h * 0.18, -hw * 0.82, yTop + h * 0.52, edgePts[0].x, edgePts[0].y);
    for (let j = 0; j < LOBES; j++) {
      const p0 = edgePts[j], p1 = edgePts[j + 1];
      path.quadraticCurveTo((p0.x + p1.x) / 2, Math.max(p0.y, p1.y) + lobeBulge, p1.x, p1.y);
    }
    path.bezierCurveTo(hw * 0.82, yTop + h * 0.52, hw * 0.38, yTop + h * 0.18, topW * 1.65, yTop + h * 0.055);
    path.quadraticCurveTo(topW * 0.9, yTop - h * 0.02, 0, yTop - h * 0.045);
    path.closePath();

    // shadow cast on the tier above
    ctx.save();
    ctx.translate(0, h * 0.035);
    ctx.fillStyle = 'rgba(2,12,15,0.32)';
    ctx.fill(path);
    ctx.restore();

    const g = ctx.createLinearGradient(-hw, yTop, hw, yTop + h * 0.95);
    g.addColorStop(0, rgb(pal.treeDark));
    g.addColorStop(0.26, rgb(pal.treeMid));
    g.addColorStop(0.50, rgb(pal.treeLight));
    g.addColorStop(0.74, rgb(pal.treeMid));
    g.addColorStop(1, rgb(pal.treeDark));
    ctx.fillStyle = g;
    ctx.fill(path);

    // volume, branch fans and lower shadow (clipped to the bough)
    ctx.save();
    ctx.clip(path);
    const hl = ctx.createRadialGradient(-hw * 0.18, yTop + h * 0.20, 0, -hw * 0.18, yTop + h * 0.20, hw * 0.95);
    hl.addColorStop(0, rgb(pal.treeRim, 0.22));
    hl.addColorStop(0.55, rgb(pal.treeRim, 0.05));
    hl.addColorStop(1, rgb(pal.treeRim, 0));
    ctx.fillStyle = hl;
    ctx.fillRect(-hw * 1.1, yTop - h * 0.12, hw * 2.2, h * 1.3);

    const sh = ctx.createLinearGradient(0, yTop + h * 0.58, 0, yTop + h * 1.08);
    sh.addColorStop(0, rgb(pal.treeDark, 0));
    sh.addColorStop(1, rgb(pal.treeDark, 0.56));
    ctx.fillStyle = sh;
    ctx.fillRect(-hw * 1.1, yTop + h * 0.50, hw * 2.2, h * 0.62);

    ctx.lineCap = 'round';
    for (const arc of arcs) {
      ctx.beginPath();
      ctx.moveTo(0, yTop + h * 0.10);
      ctx.quadraticCurveTo(arc.cx, arc.cy, arc.ex, arc.ey);
      ctx.strokeStyle = rgb(pal.treeDark, 0.34);
      ctx.lineWidth = Math.max(1.4, h * 0.026);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, yTop + h * 0.095);
      ctx.quadraticCurveTo(arc.cx, arc.cy - h * 0.012, arc.ex, arc.ey - h * 0.012);
      ctx.strokeStyle = rgb(pal.treeRim, 0.18 + 0.05 * mood.lighting);
      ctx.lineWidth = Math.max(1, h * 0.015);
      ctx.stroke();
    }
    ctx.restore();

    // frosted outer slopes, scalloped hems and pine needles
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-topW * 1.5, yTop + h * 0.06);
    ctx.bezierCurveTo(-hw * 0.38, yTop + h * 0.19, -hw * 0.80, yTop + h * 0.50, -hw * 0.97, yTop + h * 0.86);
    ctx.strokeStyle = rgb(pal.frost, 0.16 + 0.05 * mood.e);
    ctx.lineWidth = Math.max(1.4, h * 0.03);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(topW * 1.5, yTop + h * 0.06);
    ctx.bezierCurveTo(hw * 0.38, yTop + h * 0.19, hw * 0.80, yTop + h * 0.50, hw * 0.97, yTop + h * 0.86);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(edgePts[0].x, edgePts[0].y);
    for (let j = 0; j < LOBES; j++) {
      const p0 = edgePts[j], p1 = edgePts[j + 1];
      ctx.quadraticCurveTo((p0.x + p1.x) / 2, Math.max(p0.y, p1.y) + lobeBulge, p1.x, p1.y);
    }
    ctx.strokeStyle = rgb(pal.frost, 0.20 + 0.06 * mood.lighting * 0.5 + 0.07 * mood.e);
    ctx.lineWidth = Math.max(1.6, h * 0.032);
    ctx.stroke();
    ctx.strokeStyle = rgb(pal.ivory, 0.30);
    ctx.lineWidth = Math.max(0.8, h * 0.012);
    ctx.stroke();

    for (const nd of needles) {
      ctx.beginPath();
      ctx.moveTo(nd.x1, nd.y1);
      ctx.lineTo(nd.x2, nd.y2);
      ctx.strokeStyle = rgb(nd.warm ? pal.treeRim : pal.frost, nd.a);
      ctx.lineWidth = Math.max(0.8, h * 0.014);
      ctx.stroke();
    }
    ctx.restore();
    ctx.restore();
  }

  function drawGarland(sc, ctx, tierTfs, t, mood, pulses) {
    const { Ht } = sc;
    const { pal } = mood;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const sw of sc.swags) {
      const tf = tierTfs[sw.tier];
      const pts = sw.pts.map((b) => applyTierPoint(tf, b.x, b.y));
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length - 1; i++) {
        ctx.quadraticCurveTo(pts[i].x, pts[i].y, (pts[i].x + pts[i + 1].x) / 2, (pts[i].y + pts[i + 1].y) / 2);
      }
      ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
      ctx.strokeStyle = rgb(pal.gold, 0.20 + 0.10 * mood.lighting + 0.10 * pulses.bellEnv);
      ctx.lineWidth = Math.max(0.85, Ht * 0.0024);
      ctx.stroke();
    }
    ctx.restore();

    const states = sc.bulbs.map((b) => {
      const tf = tierTfs[b.tier];
      const p = applyTierPoint(tf, b.x, b.y);
      const zp = pulses.zones[b.zone].pulse;
      const wh = waveHit(b.level, pulses);
      const tw = 0.5 + 0.5 * Math.sin(t * (1.6 + b.phase * 0.35) + b.phase * 3.1);
      const lit = clamp(0.66 + 0.34 * Math.min(1.05, mood.lighting) + 0.16 * tw + 0.55 * wh * (0.6 + 1.2 * mood.energy) + 0.95 * zp, 0.35, 2.2);
      return { x: p.x, y: p.y, mat: BULB[b.mat], lit, zp, wh };
    });

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const s of states) {
      const gr = Ht * (0.020 + 0.014 * Math.min(1.8, s.lit));
      drawGlow(ctx, s.mat.glow, s.x, s.y, gr, clamp(0.26 + 0.22 * s.lit));
    }
    ctx.restore();

    for (const s of states) {
      const r = Ht * (0.0046 + 0.0022 * Math.min(1.7, s.lit)) * (1 + 0.32 * s.zp + 0.14 * s.wh);
      ctx.fillStyle = rgb(s.mat.core, clamp(0.80 + 0.15 * Math.min(1.2, s.lit)));
      ctx.beginPath();
      ctx.arc(s.x, s.y, r, 0, TAU);
      ctx.fill();
      if (s.lit > 1.25) {
        const l = r * (2.4 + 2.6 * s.zp + 1.4 * s.wh);
        ctx.strokeStyle = rgb(s.mat.core, clamp(0.22 + 0.38 * (s.lit - 1.0)));
        ctx.lineWidth = Math.max(0.9, Ht * 0.0022);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(s.x - l, s.y);
        ctx.lineTo(s.x + l, s.y);
        ctx.moveTo(s.x, s.y - l);
        ctx.lineTo(s.x, s.y + l);
        ctx.stroke();
      }
    }
  }

  function drawOneOrnament(ctx, o, cx, cy, r, swing, zp, wh, pal, mood) {
    const mat = BAUBLE[o.mat];
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(clamp(swing, -0.5, 0.5) * 0.55);

    const trace = () => {
      ctx.beginPath();
      if (o.shape === 'diamond') {
        ctx.moveTo(0, -r * 1.16);
        ctx.quadraticCurveTo(r * 0.28, -r * 0.72, r * 0.95, 0);
        ctx.quadraticCurveTo(r * 0.28, r * 0.72, 0, r * 1.12);
        ctx.quadraticCurveTo(-r * 0.28, r * 0.72, -r * 0.95, 0);
        ctx.quadraticCurveTo(-r * 0.28, -r * 0.72, 0, -r * 1.16);
        ctx.closePath();
      } else if (o.shape === 'drop') {
        ctx.moveTo(0, -r * 1.25);
        ctx.bezierCurveTo(r * 0.42, -r * 0.80, r * 1.02, -r * 0.05, r * 0.92, r * 0.42);
        ctx.bezierCurveTo(r * 0.80, r * 1.08, -r * 0.80, r * 1.08, -r * 0.92, r * 0.42);
        ctx.bezierCurveTo(-r * 1.02, -r * 0.05, -r * 0.42, -r * 0.80, 0, -r * 1.25);
        ctx.closePath();
      } else {
        ctx.arc(0, 0, r, 0, TAU);
      }
    };

    trace();
    const grad = ctx.createRadialGradient(-r * 0.36, -r * 0.42, r * 0.06, 0, 0, r * 1.18);
    grad.addColorStop(0, rgb(mat.hi));
    grad.addColorStop(0.34, rgb(mat.mid));
    grad.addColorStop(1, rgb(mat.lo));
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.save();
    trace();
    ctx.clip();
    const shade = ctx.createLinearGradient(-r * 0.6, -r * 0.6, r * 0.9, r * 0.9);
    shade.addColorStop(0, 'rgba(255,255,255,0)');
    shade.addColorStop(0.55, 'rgba(0,0,0,0.03)');
    shade.addColorStop(1, 'rgba(0,0,0,0.36)');
    ctx.fillStyle = shade;
    ctx.fillRect(-r * 1.4, -r * 1.4, r * 2.8, r * 2.8);

    ctx.strokeStyle = rgb(mat.hi, 0.32 + 0.25 * zp + 0.12 * wh);
    ctx.lineWidth = Math.max(0.9, r * 0.14);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.88, Math.PI * 0.12, Math.PI * 0.78);
    ctx.stroke();

    ctx.fillStyle = rgb([255, 255, 250], 0.72);
    ctx.beginPath();
    ctx.ellipse(-r * 0.34, -r * 0.40, r * 0.24, r * 0.15, -0.55, 0, TAU);
    ctx.fill();
    ctx.fillStyle = rgb([255, 255, 250], 0.50);
    ctx.beginPath();
    ctx.arc(-r * 0.50, -r * 0.16, r * 0.075, 0, TAU);
    ctx.fill();

    if (o.band) {
      ctx.strokeStyle = rgb(pal.gold, 0.72);
      ctx.lineWidth = Math.max(0.9, r * 0.13);
      ctx.beginPath();
      ctx.ellipse(0, r * 0.16, r * 0.86, r * 0.24, 0, 0, Math.PI);
      ctx.stroke();
    }
    ctx.restore();

    // little gold cap & ring
    ctx.fillStyle = rgb(pal.gold, 0.98);
    ctx.strokeStyle = rgb([80, 48, 14], 0.6);
    ctx.lineWidth = Math.max(0.6, r * 0.07);
    roundRectPath(ctx, -r * 0.28, -r * 1.17, r * 0.56, r * 0.36, r * 0.09);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = rgb(pal.gold, 0.9);
    ctx.lineWidth = Math.max(0.8, r * 0.10);
    ctx.beginPath();
    ctx.arc(0, -r * 1.24, r * 0.16, Math.PI, TAU);
    ctx.stroke();

    if (zp > 0.06) {
      ctx.strokeStyle = rgb(pal.ivory, clamp(zp * 0.65));
      ctx.lineWidth = Math.max(1, r * 0.10);
      ctx.beginPath();
      ctx.arc(0, 0, r * (1.18 + 0.25 * zp), 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawOrnaments(sc, ctx, tierTfs, t, mood, pulses) {
    const { Ht } = sc;
    const { pal } = mood;
    const energy = mood.energy;
    const dir = pulses.beatIdx % 2 === 0 ? 1 : -1;

    const items = sc.ornaments.map((o) => {
      const tf = tierTfs[o.tier];
      const base = applyTierPoint(tf, o.x, o.y);
      const att = applyTierPoint(tf, o.x, o.y - o.hang);
      const zp = pulses.zones[o.zone].pulse;
      const wh = waveHit(o.level, pulses);
      const swing = 0.14 * Math.sin(t * 1.5 + o.swing)
        + energy * dir * (pulses.beatEnv * 0.42 + pulses.accentEnv * 0.32)
        + zp * 0.45 * Math.sin(t * 10 + o.swing * 0.7);
      const amp = o.r * 2.2;
      const cx = base.x + swing * amp;
      const cy = base.y + Math.abs(swing) * amp * 0.10;
      const r = o.r * (1 + energy * 0.05 * wh + 0.15 * zp + 0.03 * pulses.accentEnv + 0.02 * pulses.beatEnv);
      return { o, att, cx, cy, r, zp, wh, swing };
    });

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const baseGlow = 0.56 + 0.44 * Math.min(1, mood.lighting);
    for (const it of items) {
      const gr = it.r * (3.4 + 1.8 * it.zp + 0.8 * it.wh);
      drawGlow(ctx, BAUBLE[it.o.mat].glow, it.cx, it.cy, gr,
        clamp(0.24 * baseGlow + 0.58 * it.zp + 0.22 * it.wh + 0.10 * mood.e));
    }
    ctx.restore();

    for (const it of items) {
      const { o, att, cx, cy, r, zp, wh, swing } = it;
      ctx.strokeStyle = rgb(pal.gold, 0.34 + 0.18 * mood.lighting + 0.25 * zp + 0.12 * wh);
      ctx.lineWidth = Math.max(0.8, Ht * 0.0022);
      ctx.beginPath();
      ctx.moveTo(att.x, att.y);
      ctx.quadraticCurveTo(att.x + (cx - att.x) * 0.35, att.y + (cy - r - att.y) * 0.65, cx, cy - r * 1.05);
      ctx.stroke();
      drawOneOrnament(ctx, o, cx, cy, r, swing, zp, wh, pal, mood);
    }
  }

  function drawZoneRings(sc, ctx, tierTfs, t, mood, pulses) {
    const { Ht } = sc;
    const { pal } = mood;
    ctx.save();
    ctx.lineCap = 'round';
    for (let z = 0; z < BELL_ZONES; z++) {
      const bz = pulses.zones[z];
      if (bz.idx < 0 || bz.age > 1.05) continue;
      const an = sc.zoneAnchors[z];
      const tf = tierTfs[an.tier];
      const p = applyTierPoint(tf, an.x, an.y);
      const q = clamp(bz.age / 1.05);
      ctx.strokeStyle = rgb(pal.ivory, (1 - q) * (1 - q) * 0.72 + 0.04);
      ctx.lineWidth = Math.max(1.4, Ht * 0.0038) * (1 - q * 0.65);
      ctx.beginPath();
      ctx.arc(p.x, p.y, Ht * (0.028 + q * 0.165), 0, TAU);
      ctx.stroke();

      ctx.strokeStyle = rgb(z % 2 === 0 ? pal.gold : pal.rose, (1 - q) * (1 - q) * 0.55);
      ctx.lineWidth = Math.max(1, Ht * 0.0028) * (1 - q * 0.6);
      ctx.beginPath();
      ctx.arc(p.x, p.y, Ht * (0.018 + q * 0.10), 0, TAU);
      ctx.stroke();

      if (q < 0.5) {
        const a0 = z * 0.9 + 0.3;
        const len = Ht * (0.03 + q * 0.10);
        ctx.strokeStyle = rgb(pal.ivory, (1 - q * 2) * 0.65);
        ctx.lineWidth = Math.max(1.1, Ht * 0.003);
        for (let k = 0; k < 8; k++) {
          const ang = a0 + k * TAU / 8;
          const r0 = Ht * 0.012 * (1 + q);
          const r1 = r0 + len;
          ctx.beginPath();
          ctx.moveTo(p.x + Math.cos(ang) * r0, p.y + Math.sin(ang) * r0);
          ctx.lineTo(p.x + Math.cos(ang) * r1, p.y + Math.sin(ang) * r1);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  function drawTreeSparkles(sc, ctx, tierTfs, t, mood, pulses) {
    const { pal } = mood;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const s of sc.sparkles) {
      const tf = tierTfs[s.tier];
      const p = applyTierPoint(tf, s.x, s.y);
      const zp = pulses.zones[s.zone].pulse;
      const wh = waveHit(s.level, pulses);
      const tw = 0.5 + 0.5 * Math.sin(t * s.speed + s.phase);
      const a = clamp((0.25 + 0.55 * tw) * (0.55 + 0.45 * mood.lighting) + 0.7 * zp + 0.45 * wh);
      const size = s.size * (1 + 0.9 * zp + 0.5 * wh + 0.25 * tw);
      const col = s.col === 'gold' ? pal.gold : s.col === 'rose' ? pal.rose : pal.ivory;
      drawFourPointStar(ctx, p.x, p.y, size * 2.2, size * 0.36, col, a);
    }
    ctx.restore();
  }

  function drawStarTopper(sc, ctx, t, mood, pulses) {
    const { Ht, topStarLocal } = sc;
    const { pal } = mood;
    const energy = mood.energy;
    const dir = pulses.beatIdx % 2 === 0 ? 1 : -1;
    const r = Ht * 0.046;
    const sca = 1 + energy * (pulses.beatEnv * 0.10 + pulses.accentEnv * 0.20) + mood.e * 0.04 * (0.6 + 0.4 * Math.sin(t * 1.8));
    const rot = Math.sin(t * (0.9 + 0.3 * mood.f)) * 0.10
      + energy * dir * (pulses.beatEnv * 0.16 + pulses.accentEnv * 0.22)
      + mood.e * 0.04 * Math.sin(t * 1.2);

    ctx.save();
    ctx.translate(0, topStarLocal);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const gr = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r * (4.2 + 0.8 * pulses.accentEnv));
    gr.addColorStop(0, rgb(pal.gold, 0.48 + 0.20 * pulses.accentEnv + 0.10 * mood.e));
    gr.addColorStop(0.35, rgb(pal.gold, 0.16 + 0.08 * pulses.accentEnv));
    gr.addColorStop(1, rgb(pal.gold, 0));
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.arc(0, 0, r * 5, 0, TAU);
    ctx.fill();
    ctx.restore();

    ctx.rotate(rot);
    ctx.scale(sca, sca);

    // rays
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const rayRot = t * (0.18 + 0.12 * mood.f) + mood.f * 0.4;
    const rayLen = r * (2.2 + 0.7 * pulses.beatEnv + 1.2 * pulses.accentEnv + 0.45 * mood.e);
    for (let i = 0; i < 8; i++) {
      const a = rayRot + i * Math.PI / 4;
      const long = i % 2 === 0;
      const L = rayLen * (long ? 1 : 0.58);
      const w = r * (long ? 0.13 : 0.09);
      ctx.save();
      ctx.rotate(a);
      const lg = ctx.createLinearGradient(r * 0.5, 0, L, 0);
      lg.addColorStop(0, rgb(pal.ivory, 0.85));
      lg.addColorStop(0.4, rgb(pal.gold, 0.45));
      lg.addColorStop(1, rgb(pal.gold, 0));
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.moveTo(r * 0.35, -w);
      ctx.lineTo(L, 0);
      ctx.lineTo(r * 0.35, w);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    for (let i = 0; i < 8; i++) {
      const a = rayRot + (i + 0.5) * Math.PI / 4;
      ctx.save();
      ctx.rotate(a);
      ctx.strokeStyle = rgb(pal.gold, 0.30 + 0.25 * pulses.accentEnv);
      ctx.lineWidth = Math.max(1, Ht * 0.0025);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(r * 0.9, 0);
      ctx.lineTo(rayLen * 0.42, 0);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    // five-pointed star
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const ang = -Math.PI / 2 + i * Math.PI / 5;
      const rad = i % 2 === 0 ? r : r * 0.43;
      const x = Math.cos(ang) * rad;
      const y = Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    const sg = ctx.createRadialGradient(-r * 0.2, -r * 0.25, 0, 0, 0, r * 1.05);
    sg.addColorStop(0, rgb([255, 252, 236]));
    sg.addColorStop(0.45, rgb([255, 229, 166]));
    sg.addColorStop(1, rgb([224, 151, 62]));
    ctx.fillStyle = sg;
    ctx.fill();
    ctx.strokeStyle = rgb(pal.ivory, 0.82);
    ctx.lineWidth = Math.max(1, r * 0.075);
    ctx.lineJoin = 'round';
    ctx.stroke();

    ctx.fillStyle = rgb([255, 255, 248], 0.95);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.16, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawTree(sc, ctx, t, mood, pulses) {
    const { Ht, floorY, cx, pal: _p } = sc;
    const { pal } = mood;
    const energy = mood.energy;
    const dir = pulses.beatIdx % 2 === 0 ? 1 : -1;

    const baseSway = (0.004 + 0.006 * mood.f) * Math.sin(t * (0.6 + 0.2 * mood.f)) * (1 - 0.45 * mood.e);
    const tilt = baseSway + energy * dir * (pulses.beatEnv * 0.022 + pulses.accentEnv * 0.030);
    const sx = 1 - energy * (pulses.beatEnv * 0.014 + pulses.accentEnv * 0.026) + mood.e * 0.004 * Math.sin(t * 1.6);
    const sy = 1 + energy * (pulses.beatEnv * 0.024 + pulses.accentEnv * 0.040) - mood.e * 0.003 * Math.sin(t * 1.6);
    const lift = energy * (pulses.beatEnv * 0.006 + pulses.accentEnv * 0.012) * Ht;

    ctx.save();
    ctx.translate(cx, floorY);
    ctx.translate(0, -lift);
    ctx.rotate(tilt);
    ctx.scale(sx, sy);

    // velvet tree skirt
    const skg = ctx.createRadialGradient(-Ht * 0.05, 0, 0, 0, Ht * 0.010, Ht * 0.29);
    skg.addColorStop(0, rgb([152, 30, 56], 0.95));
    skg.addColorStop(0.6, rgb([92, 14, 36], 0.95));
    skg.addColorStop(1, rgb([38, 6, 20], 0.95));
    ctx.fillStyle = skg;
    ctx.beginPath();
    ctx.ellipse(0, Ht * 0.010, Ht * 0.275, Ht * 0.034, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = rgb(pal.gold, 0.5 + 0.2 * mood.e);
    ctx.lineWidth = Math.max(1.2, Ht * 0.0034);
    ctx.beginPath();
    ctx.ellipse(0, Ht * 0.010, Ht * 0.258, Ht * 0.0295, 0, 0, TAU);
    ctx.stroke();

    // trunk
    const tw = Ht * 0.028;
    const trunkTop = sc.foliageBotLocal + Ht * 0.012;
    const tg = ctx.createLinearGradient(-tw, 0, tw, 0);
    tg.addColorStop(0, rgb([42, 25, 16]));
    tg.addColorStop(0.35, rgb([112, 72, 42]));
    tg.addColorStop(1, rgb([30, 17, 11]));
    ctx.fillStyle = tg;
    ctx.beginPath();
    ctx.moveTo(-tw * 0.78, trunkTop);
    ctx.lineTo(tw * 0.78, trunkTop);
    ctx.lineTo(tw, 2);
    ctx.lineTo(-tw, 2);
    ctx.closePath();
    ctx.fill();

    const tierTfs = computeTierTfs(sc, t, mood, pulses);
    for (let k = 0; k < N_TIERS; k++) {
      drawTier(ctx, sc.tiers[k], tierTfs[k], pal, mood);
    }
    drawGarland(sc, ctx, tierTfs, t, mood, pulses);
    drawOrnaments(sc, ctx, tierTfs, t, mood, pulses);
    drawZoneRings(sc, ctx, tierTfs, t, mood, pulses);
    drawTreeSparkles(sc, ctx, tierTfs, t, mood, pulses);
    drawStarTopper(sc, ctx, t, mood, pulses);

    ctx.restore();
  }

  /* ---- presents ---- */

  function drawGifts(sc, t, mood, pulses) {
    const { ctx, Ht, cx } = sc;
    const { pal } = mood;
    const energy = mood.energy;
    const dir = pulses.beatIdx % 2 === 0 ? 1 : -1;

    for (const g of sc.gifts) {
      const lag = cuePulseAt(BEATS, t - g.delay, mood.beatDecay).pulse;
      const kick = energy * (lag * g.bounce + pulses.accentEnv * 0.35 * g.bounce);
      const bounceY = kick * Ht * 0.012;
      const rot = energy * dir * lag * g.tilt + Math.sin(t * 1.4 + g.phase) * 0.008;
      const gx = cx + g.x * Ht;
      const restY = sc.giftBaseY + g.backOffset * Ht;
      const gy = restY - bounceY;
      const w = g.w * Ht, h = g.h * Ht;
      const lidH = Math.max(5, Ht * 0.022);

      ctx.save();
      ctx.fillStyle = 'rgba(2,7,15,0.34)';
      ctx.beginPath();
      ctx.ellipse(gx, restY + Ht * 0.004, w * 0.58, Ht * 0.018, 0, 0, TAU);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(rot);

      const boxG = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
      boxG.addColorStop(0, rgb(mixArr(g.box, [255, 255, 255], 0.18)));
      boxG.addColorStop(0.45, rgb(g.box));
      boxG.addColorStop(1, rgb(mixArr(g.box, [0, 0, 0], 0.42)));
      roundRectPath(ctx, -w / 2, -h, w, h, Math.max(2, Ht * 0.006));
      ctx.fillStyle = boxG;
      ctx.fill();

      const boxShade = ctx.createLinearGradient(0, -h, 0, 0);
      boxShade.addColorStop(0, 'rgba(255,255,255,0.10)');
      boxShade.addColorStop(0.5, 'rgba(0,0,0,0)');
      boxShade.addColorStop(1, 'rgba(0,0,0,0.28)');
      roundRectPath(ctx, -w / 2, -h, w, h, Math.max(2, Ht * 0.006));
      ctx.fillStyle = boxShade;
      ctx.fill();

      const rw = w * 0.16;
      const ribG = ctx.createLinearGradient(-rw / 2, 0, rw / 2, 0);
      ribG.addColorStop(0, rgb(mixArr(g.ribbon, [255, 255, 255], 0.35)));
      ribG.addColorStop(0.5, rgb(g.ribbon));
      ribG.addColorStop(1, rgb(mixArr(g.ribbon, [60, 30, 10], 0.32)));
      ctx.fillStyle = ribG;
      ctx.fillRect(-rw / 2, -h, rw, h);

      const lidY = -h - lidH * 0.72;
      const lidW = w * 1.08;
      const lidG = ctx.createLinearGradient(-lidW / 2, 0, lidW / 2, 0);
      lidG.addColorStop(0, rgb(mixArr(g.box, [255, 255, 255], 0.24)));
      lidG.addColorStop(0.5, rgb(mixArr(g.box, [255, 255, 255], 0.05)));
      lidG.addColorStop(1, rgb(mixArr(g.box, [0, 0, 0], 0.32)));
      roundRectPath(ctx, -lidW / 2, lidY, lidW, lidH, Math.max(2, Ht * 0.005));
      ctx.fillStyle = lidG;
      ctx.fill();
      ctx.fillStyle = ribG;
      ctx.fillRect(-rw / 2, lidY, rw, lidH);

      ctx.save();
      roundRectPath(ctx, -lidW / 2, lidY, lidW, lidH, Math.max(2, Ht * 0.005));
      ctx.clip();
      ctx.fillStyle = rgb(pal.snowHi, 0.34 + 0.15 * mood.e);
      ctx.beginPath();
      ctx.ellipse(-w * 0.12, lidY + lidH * 0.06, w * 0.40, lidH * 0.32, -0.08, 0, TAU);
      ctx.fill();
      ctx.restore();

      // ribbon bow
      const by = lidY;
      const brw = w * 0.20;
      const brh = Math.max(4, Ht * 0.017);
      ctx.fillStyle = rgb(g.ribbon);
      ctx.beginPath();
      ctx.moveTo(0, by);
      ctx.bezierCurveTo(-brw * 0.9, by - brh * 1.9, -brw * 1.9, by - brh * 0.3, -brw * 0.55, by + brh * 0.25);
      ctx.bezierCurveTo(-brw * 0.25, by + brh * 0.3, -brw * 0.05, by + brh * 0.05, 0, by);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, by);
      ctx.bezierCurveTo(brw * 0.9, by - brh * 1.9, brw * 1.9, by - brh * 0.3, brw * 0.55, by + brh * 0.25);
      ctx.bezierCurveTo(brw * 0.25, by + brh * 0.3, brw * 0.05, by + brh * 0.05, 0, by);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = rgb(mixArr(g.ribbon, [255, 255, 255], 0.3));
      ctx.beginPath();
      ctx.arc(0, by, Math.max(2.2, Ht * 0.0075), 0, TAU);
      ctx.fill();

      ctx.restore();
    }
  }

  function drawGroundSparkles(sc, t, mood, pulses) {
    const { ctx } = sc;
    const { pal } = mood;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const s of sc.groundSparkles) {
      const tw = 0.5 + 0.5 * Math.sin(t * s.speed + s.phase);
      const a = clamp((0.25 + 0.50 * tw) * (0.55 + 0.45 * mood.lighting) + 0.45 * pulses.beatEnv * s.beat);
      drawFourPointStar(ctx, s.x, s.y, s.size * (1 + 0.5 * tw), s.size * 0.30, s.warm ? pal.gold : pal.ivory, a);
    }
    ctx.restore();
  }

  function drawBokeh(sc, t, mood, pulses) {
    const { ctx } = sc;
    const cols = [[255, 198, 104], [255, 126, 148], [108, 236, 208], [255, 232, 186]];
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const b of sc.bokeh) {
      const x = b.x + Math.sin(t * b.speed * 0.55 + b.phase) * b.drift;
      const y = b.y + Math.cos(t * b.speed * 0.4 + b.phase * 1.7) * b.drift * 0.6;
      const a = b.alpha * (0.62 + 0.30 * Math.sin(t * b.speed + b.phase) + 0.35 * pulses.beatEnv + 0.15 * mood.e);
      drawGlow(ctx, cols[b.col], x, y, b.r, a);
    }
    ctx.restore();
  }

  function drawSectionEffects(sc, t, mood, pulses) {
    const { ctx, W, H, cx, haloCy, R } = sc;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    if (t >= SEC.faster) {
      const age = t - SEC.faster;
      if (age < 1.4) {
        for (let k = 0; k < 2; k++) {
          const q = (age - k * 0.12) / 1.22;
          if (q < 0 || q >= 1) continue;
          ctx.strokeStyle = `rgba(255,190,160,${((1 - q) * (1 - q) * 0.55).toFixed(3)})`;
          ctx.lineWidth = Math.max(1.2, 3.2 * (1 - q));
          ctx.beginPath();
          ctx.arc(cx, haloCy, R * (1.25 + q * 1.35), 0, TAU);
          ctx.stroke();
        }
        const fl = clamp(1 - age / 1.4);
        ctx.fillStyle = `rgba(255,150,120,${(fl * fl * 0.11).toFixed(3)})`;
        ctx.fillRect(0, 0, W, H);
      }
    }

    if (t >= SEC.ending) {
      const age = t - SEC.ending;
      if (age < 1.75) {
        for (let k = 0; k < 2; k++) {
          const q = (age - k * 0.16) / 1.48;
          if (q < 0 || q >= 1) continue;
          ctx.strokeStyle = `rgba(255,226,170,${((1 - q) * (1 - q) * 0.55).toFixed(3)})`;
          ctx.lineWidth = Math.max(1.2, 3.4 * (1 - q));
          ctx.beginPath();
          ctx.arc(cx, haloCy, R * (1.25 + q * 1.5), 0, TAU);
          ctx.stroke();
        }
        const fl = clamp(1 - age / 1.75);
        ctx.fillStyle = `rgba(255,214,140,${(fl * fl * 0.13).toFixed(3)})`;
        ctx.fillRect(0, 0, W, H);
      }
    }
    ctx.restore();
  }

  /* ------------------------------------------------------------------ */
  /*  7. Frame composition                                               */
  /* ------------------------------------------------------------------ */

  function drawScene(sc, t) {
    const ctx = sc.ctx;
    ctx.setTransform(sc.dpr, 0, 0, sc.dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, sc.W, sc.H);

    const tt = clamp(t, 0, DURATION);
    const mood = getMood(tt);
    const pulses = getPulses(tt, mood);

    drawSky(sc, mood);
    drawSkyStars(sc, tt, mood, pulses);
    drawAurora(sc, tt, mood, pulses);
    drawHalo(sc, tt, mood, pulses);
    drawHills(sc, tt, mood, pulses);
    drawSnow(sc, tt, mood, false);
    drawGroundBase(sc, tt, mood, pulses);
    drawTree(sc, ctx, tt, mood, pulses);
    drawGifts(sc, tt, mood, pulses);
    drawGroundSparkles(sc, tt, mood, pulses);
    drawBokeh(sc, tt, mood, pulses);
    drawSnow(sc, tt, mood, true);
    drawSectionEffects(sc, tt, mood, pulses);
  }

  /* ------------------------------------------------------------------ */
  /*  8. Transport, timeline & keyboard control                          */
  /* ------------------------------------------------------------------ */

  let scene = null;
  let rafId = 0;
  let displayedTime = 0;
  let currentActId = '';
  let lastAriaTenths = -1;
  let greetingShown = false;
  let isScrubbing = false;
  let pendingSeek = null;
  let resizeQueued = false;

  function formatTime(sec) {
    const tenths = Math.round(clamp(sec, 0, DURATION) * 10);
    const m = Math.floor(tenths / 600);
    const s = Math.floor((tenths % 600) / 10);
    const d = tenths % 10;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${d}`;
  }

  function syncAct(t) {
    const act = getAct(t);
    if (act.id === currentActId) return;
    currentActId = act.id;
    actChip.dataset.act = act.id;
    actNo.textContent = act.no;
    actName.textContent = act.name;
  }

  function syncGreeting(t) {
    const p = smoothstep(SEC.ending, SEC.ending + 0.65, t);
    if (p <= 0.001) {
      if (greetingShown || greeting.style.opacity !== '0') {
        greetingShown = false;
        greeting.style.opacity = '0';
        greeting.style.transform = 'translate(-50%, 14px) scale(0.955)';
        greeting.setAttribute('aria-hidden', 'true');
      }
      return;
    }
    if (!greetingShown) {
      greetingShown = true;
      greeting.setAttribute('aria-hidden', 'false');
    }
    greeting.style.opacity = p.toFixed(3);
    greeting.style.transform = `translate(-50%, ${((1 - p) * 14).toFixed(2)}px) scale(${(0.955 + 0.045 * p).toFixed(4)})`;
  }

  function syncTimeline(t) {
    const tt = clamp(t, 0, DURATION);
    const rounded = Math.round(tt * 100) / 100;
    if (!isScrubbing && Math.abs(Number(seek.value) - rounded) > 0.0005) {
      seek.value = String(rounded);
    }
    seek.style.setProperty('--p', `${(tt / DURATION * 100).toFixed(2)}%`);
    timeNow.textContent = formatTime(tt);
    const tenths = Math.round(tt * 10);
    if (tenths !== lastAriaTenths) {
      lastAriaTenths = tenths;
      seek.setAttribute('aria-valuetext', `${(tenths / 10).toFixed(1)} 秒`);
    }
  }

  function render(t) {
    const tt = clamp(t, 0, DURATION);
    displayedTime = tt;
    if (scene) drawScene(scene, tt);
    syncTimeline(tt);
    syncAct(tt);
    syncGreeting(tt);
  }

  function updatePlayButton() {
    const playing = !audio.paused && !audio.ended;
    const atEnd = !playing && audio.currentTime >= DURATION - 0.04;
    playBtn.classList.toggle('is-playing', playing);
    playBtn.classList.toggle('is-replay', atEnd);
    const label = playing ? '暂停' : atEnd ? '重播' : '播放';
    if (playLabel.textContent !== label) playLabel.textContent = label;
    playBtn.setAttribute('aria-label', playing ? '暂停' : atEnd ? '从头重播' : '播放');
    playBtn.setAttribute('aria-pressed', playing ? 'true' : 'false');
    consoleEl.classList.toggle('is-playing', playing);
  }

  function startLoop() {
    if (!rafId) rafId = requestAnimationFrame(frame);
  }

  function stopLoop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function frame() {
    rafId = 0;
    if (audio.paused || audio.ended) return;
    render(clamp(audio.currentTime, 0, DURATION));
    rafId = requestAnimationFrame(frame);
  }

  function seekTo(t) {
    const tt = clamp(t, 0, DURATION);
    if (audio.readyState >= 1) {
      try { audio.currentTime = tt; } catch (err) { /* audio not seekable yet */ }
      pendingSeek = null;
    } else {
      pendingSeek = tt;
    }
    render(tt);
    updatePlayButton();
  }

  function togglePlay() {
    if (!audio.paused && !audio.ended) {
      audio.pause();
      stopLoop();
      render(clamp(audio.currentTime, 0, DURATION));
      updatePlayButton();
      return;
    }
    const atEnd = audio.currentTime >= DURATION - 0.04 || displayedTime >= DURATION - 0.02;
    if (atEnd) {
      if (audio.readyState >= 1) {
        try { audio.currentTime = 0; } catch (err) { /* ignore */ }
        pendingSeek = null;
      } else {
        pendingSeek = 0;
      }
      render(0);
    }
    const promise = audio.play();
    if (promise && typeof promise.catch === 'function') {
      promise.catch(() => {
        stopLoop();
        updatePlayButton();
      });
    }
  }

  function buildCueRail() {
    const frag = document.createDocumentFragment();
    const accentKeys = new Set(ACCENTS.map((a) => a.toFixed(3)));
    const addCue = (cls, time) => {
      const el = document.createElement('i');
      el.className = `cue ${cls}`;
      el.style.left = `${(time / DURATION * 100).toFixed(3)}%`;
      frag.appendChild(el);
    };
    for (const b of BEATS) addCue(accentKeys.has(b.toFixed(3)) ? 'cue-accent' : 'cue-beat', b);
    for (const b of BELLS) addCue('cue-bell', b);
    addCue('cue-section', SEC.faster);
    addCue('cue-section', SEC.ending);
    cueRail.textContent = '';
    cueRail.appendChild(frag);
  }

  function resizeCanvas() {
    const rect = stage.getBoundingClientRect();
    const W = Math.max(240, Math.round(rect.width));
    const H = Math.max(260, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const liveT = audio.paused || audio.ended ? displayedTime : clamp(audio.currentTime, 0, DURATION);
    if (scene && scene.W === W && scene.H === H && scene.dpr === dpr) {
      render(liveT);
      return;
    }
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    scene = buildScene(canvas, W, H, dpr);
    render(liveT);
  }

  function scheduleResize() {
    if (resizeQueued) return;
    resizeQueued = true;
    requestAnimationFrame(() => {
      resizeQueued = false;
      resizeCanvas();
    });
  }

  /* ---- events ---- */

  playBtn.addEventListener('click', togglePlay);

  seek.addEventListener('input', () => {
    pendingSeek = null;
    seekTo(Number(seek.value));
  });

  seek.addEventListener('change', () => {
    seekTo(Number(seek.value));
  });

  seek.addEventListener('pointerdown', () => { isScrubbing = true; });
  const endScrub = () => {
    if (!isScrubbing) return;
    isScrubbing = false;
    render(clamp(Number(seek.value), 0, DURATION));
  };
  window.addEventListener('pointerup', endScrub);
  window.addEventListener('pointercancel', endScrub);

  seek.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    let dir = 0;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') dir = 1;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') dir = -1;
    if (!dir) return;
    e.preventDefault();
    const step = e.shiftKey ? 1 : 0.25;
    seekTo(clamp(Number(seek.value) + dir * step, 0, DURATION));
  });

  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const target = e.target;
    const tag = target && target.tagName ? target.tagName : '';
    const interactive = tag === 'BUTTON' || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (target && target.isContentEditable);
    if (interactive) return;
    const key = typeof e.key === 'string' ? e.key : '';
    if (e.code === 'Space' || key === ' ' || key === 'k' || key === 'K') {
      e.preventDefault();
      togglePlay();
    }
  });

  audio.addEventListener('play', () => {
    updatePlayButton();
    startLoop();
  });

  audio.addEventListener('playing', () => {
    updatePlayButton();
    startLoop();
  });

  audio.addEventListener('pause', () => {
    stopLoop();
    if (!audio.ended) render(clamp(audio.currentTime, 0, DURATION));
    updatePlayButton();
  });

  audio.addEventListener('ended', () => {
    stopLoop();
    render(DURATION);
    updatePlayButton();
  });

  audio.addEventListener('seeked', () => {
    if (audio.paused || audio.ended) {
      if (!isScrubbing) {
        const sv = Number(seek.value);
        const at = audio.currentTime;
        const t = Math.abs(sv - at) <= 0.08 ? sv : at;
        render(clamp(t, 0, DURATION));
      }
      updatePlayButton();
    } else {
      startLoop();
    }
  });

  audio.addEventListener('loadedmetadata', () => {
    if (pendingSeek !== null) {
      const target = pendingSeek;
      pendingSeek = null;
      try { audio.currentTime = target; } catch (err) { /* ignore */ }
    }
    updatePlayButton();
  });

  audio.addEventListener('error', () => {
    updatePlayButton();
  });

  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(scheduleResize);
    ro.observe(stage);
  }
  window.addEventListener('resize', scheduleResize);
  window.addEventListener('orientationchange', scheduleResize);

  /* ---- boot ---- */

  seek.min = '0';
  seek.max = String(DURATION);
  seek.step = '0.01';
  seek.value = '0';
  timeTotal.textContent = formatTime(DURATION);
  buildCueRail();
  syncAct(0);
  render(0);
  updatePlayButton();
  resizeCanvas();
})();
