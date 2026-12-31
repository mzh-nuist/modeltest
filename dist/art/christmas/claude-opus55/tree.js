(() => {
  'use strict';

  /* ================= 音乐制作时间表（与 cue-sheet.json 相同） ================= */
  const CUES = {
    duration: 19,
    beats: [0.4, 1.06, 1.72, 2.38, 3.04, 3.7, 4.36, 5.02, 5.68, 6.34, 7.0, 7.66,
      8.4, 8.88, 9.36, 9.84, 10.32, 10.8, 11.28, 11.76, 12.24, 12.72, 13.2, 13.68,
      14.16, 14.64, 15.12, 15.6, 16.08, 16.56],
    accents: [0.4, 3.04, 5.68, 8.4, 10.32, 12.24, 14.16, 16.08],
    bells: [1.39, 2.71, 4.03, 5.35, 6.67, 7.99, 9.12, 10.08, 11.04, 12.0, 12.96, 13.92, 14.88, 15.84, 16.8],
    sections: { opening: 0, faster: 8.4, ending: 17.35 }
  };
  const BEATS = CUES.beats, ACC = CUES.accents, BELLS = CUES.bells;
  const T_FAST = CUES.sections.faster, T_END = CUES.sections.ending;
  const RISER0 = 7.66; // 序段最后一拍：灯光向上冲向星星
  const ACCENT_BEAT = BEATS.map((b) => ACC.some((a) => Math.abs(a - b) < 0.02));
  let DUR = CUES.duration;

  /* ================= 小工具 ================= */
  const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, u) => a + (b - a) * u;
  const smooth = (u) => { u = clamp(u); return u * u * (3 - 2 * u); };
  const easeOutCubic = (u) => 1 - Math.pow(1 - clamp(u), 3);
  const easeOutBack = (u) => { u = clamp(u); const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2); };
  const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const mix3 = (a, b, u) => [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];
  const rgba = (c, al) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${al === undefined ? 1 : al})`;
  function lastIdx(arr, t) {
    let lo = 0, hi = arr.length - 1, ans = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (arr[m] <= t) { ans = m; lo = m + 1; } else hi = m - 1; }
    return ans;
  }

  /* ================= 音乐状态：画面的唯一输入 ================= */
  function state(t) {
    const bi = lastIdx(BEATS, t), ai = lastIdx(ACC, t), li = lastIdx(BELLS, t);
    const bdt = bi < 0 ? 1e9 : t - BEATS[bi];
    const adt = ai < 0 ? 1e9 : t - ACC[ai];
    const ldt = li < 0 ? 1e9 : t - BELLS[li];
    return {
      t, bi, ai, li, bdt, adt, ldt,
      sec: t < T_FAST ? 0 : t < T_END ? 1 : 2,
      beatAcc: bi >= 0 && ACCENT_BEAT[bi],
      beatE: Math.exp(-bdt * 6),
      accE: Math.exp(-adt * 5),
      fastMix: smooth((t - T_FAST) / 0.8),
      endMix: smooth((t - T_END) / 1.0),
      fastFlash: t >= T_FAST ? Math.exp(-(t - T_FAST) * 4) : 0,
      endFlash: t >= T_END ? Math.exp(-(t - T_END) * 3) : 0,
      build: clamp(t / T_FAST),
      lit: clamp((t - 0.4) / 7.0)
    };
  }

  /* ================= 场景几何（世界坐标 1000 × 1250） ================= */
  const W = 1000, H = 1250, CX = 500, BASE_Y = 1118, STAR_Y = 192;
  const TIERS = [
    { top: 640, bot: 1010, w: 410 },
    { top: 530, bot: 890, w: 345 },
    { top: 430, bot: 770, w: 285 },
    { top: 340, bot: 650, w: 225 },
    { top: 268, bot: 535, w: 165 },
    { top: 212, bot: 420, w: 110 }
  ];
  const halfW = (k, y) => { const T = TIERS[k]; return T.w * clamp((y - T.top) / (T.bot - T.top)); };
  const bandOf = (k) => ({
    top: k < TIERS.length - 1 ? TIERS[k + 1].bot + 16 : TIERS[k].top + 62,
    bot: TIERS[k].bot - 8
  });

  const rng = mulberry32(20261225);
  const PAL = ['255,72,96', '255,206,72', '84,200,255', '125,255,150', '255,128,232'];
  const PAL_ON = PAL.map((p) => `rgb(${p})`);
  const PAL_OFF = PAL.map((p) => { const c = p.split(',').map(Number); return `rgb(${(c[0] * 0.38) | 0},${(c[1] * 0.38) | 0},${(c[2] * 0.38) | 0})`; });

  // 金色铃铛挂饰（铃声 cue 依次敲响，自下而上之字形）
  const BELL_POS = [
    { x: 282, y: 925 }, { x: 694, y: 805 }, { x: 350, y: 688 }, { x: 622, y: 570 }, { x: 432, y: 455 }
  ];

  const LIGHTS = [], STRANDS = [], BEADS = [];
  TIERS.forEach((T, k) => {
    const band = bandOf(k);
    const yA = band.top + 18, yB = band.bot - 12;
    const leftHigh = k % 2 === 0;
    const yL = leftHigh ? yA : yB, yR = leftHigh ? yB : yA;
    const xL = CX - halfW(k, yL) * 0.84, xR = CX + halfW(k, yR) * 0.84;
    const sag = 10 + 16 * (T.w / 410);
    const pt = (u) => ({ x: lerp(xL, xR, u), y: lerp(yL, yR, u) + Math.sin(Math.PI * u) * sag });
    const pts = [];
    for (let i = 0; i <= 40; i++) pts.push(pt(i / 40));
    STRANDS.push(pts);
    const len = Math.hypot(xR - xL, yR - yL) + sag;
    const n = Math.max(4, Math.round(len / 30));
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n;
      const p = pt(u);
      const idx = LIGHTS.length;
      LIGHTS.push({
        x: p.x, y: p.y + 6, k, u, idx,
        c: idx % PAL.length,
        on: BEATS[2 * k] + u * 0.42, // 序段：每个重拍/偶数拍点亮一圈，自下而上
        h: clamp((BASE_Y - p.y) / (BASE_Y - STAR_Y)),
        ph: rng() * 6.283
      });
    }
    // 交叉的金色珠串
    const bxL = CX - halfW(k, yR) * 0.8, bxR = CX + halfW(k, yL) * 0.8;
    const nb = Math.max(6, Math.round(Math.hypot(bxR - bxL, yL - yR) / 11));
    for (let i = 0; i <= nb; i++) {
      const u = i / nb;
      BEADS.push({ x: lerp(bxL, bxR, u), y: lerp(yR, yL, u) + Math.sin(Math.PI * u) * 9 });
    }
  });

  const BAUBLE_COLS = [
    ['#ff7a8a', '#c8182f', '#4d0010'],
    ['#fff0b0', '#dca630', '#5e3d06'],
    ['#b5dcff', '#2f6fd0', '#0a2050'],
    ['#ffffff', '#b9c4d4', '#46505f'],
    ['#efb8ff', '#8d3fd1', '#2f0c50']
  ];
  const BAUBLES = [];
  TIERS.forEach((T, k) => {
    const band = bandOf(k);
    const want = Math.max(1, Math.round(T.w / 68));
    let got = 0, tries = 0;
    while (got < want && tries < 500) {
      tries++;
      const y = lerp(band.top + 10, band.bot - 4, rng());
      const x = CX + (rng() * 2 - 1) * halfW(k, y) * 0.78;
      const r = 12 + rng() * 7;
      if (BAUBLES.some((b) => Math.hypot(b.x - x, b.y - y) < b.r + r + 20)) continue;
      if (BELL_POS.some((p) => Math.hypot(p.x - x, p.y + 22 - y) < 46)) continue;
      if (LIGHTS.some((L) => Math.hypot(L.x - x, L.y - y) < r + 9)) continue;
      BAUBLES.push({ x, y, r, c: BAUBLES.length % BAUBLE_COLS.length });
      got++;
    }
  });

  const MICRO = [];
  for (let i = 0; i < 54; i++) {
    const k = Math.min(TIERS.length - 1, Math.floor(Math.pow(rng(), 1.3) * TIERS.length));
    const band = bandOf(k);
    const y = lerp(band.top, band.bot, rng());
    MICRO.push({ x: CX + (rng() * 2 - 1) * halfW(k, y) * 0.8, y, ph: rng() * 6.283 });
  }

  const SKY = [];
  for (let i = 0; i < 170; i++) SKY.push({ fx: rng(), fy: rng(), r: 0.8 + rng() * 1.9, ph: rng() * 6.283, sp: 0.8 + rng() * 2.4, h: rng() });
  const FLAKES = [];
  for (let i = 0; i < 150; i++) {
    const front = i < 24;
    FLAKES.push({
      fx: rng(), fy: rng(), front,
      r: front ? 2.6 + rng() * 3 : 0.9 + rng() * 2.1,
      sp: front ? 70 + rng() * 50 : 30 + rng() * 45,
      dr: 6 + rng() * 18, ph: rng() * 6.283
    });
  }
  const PINES = [];
  for (let i = 0; i < 48; i++) PINES.push({ x: -420 + rng() * 1840, h: 30 + rng() * 44, w: 11 + rng() * 10 });
  const GLINTS = [];
  for (let i = 0; i < 36; i++) GLINTS.push({ fx: rng(), fy: rng() });
  const HOUSES = [{ x: -170, s: 1 }, { x: 58, s: 0.9 }, { x: 940, s: 0.85 }, { x: 1170, s: 1 }];
  const GIFTS = [
    { x: 318, w: 92, h: 70, c: ['#f0566a', '#9a1426'], r: '#ffd54a' },
    { x: 410, w: 62, h: 50, c: ['#5c9cf0', '#1a4a99'], r: '#ffffff' },
    { x: 612, w: 74, h: 58, c: ['#ffe07a', '#c48d1c'], r: '#d0283d' },
    { x: 700, w: 100, h: 82, c: ['#3cc27c', '#14653b'], r: '#ffe27a' }
  ];
  const GIFT_Y = 1162;

  const farHill = (x) => 905 + Math.sin(x * 0.0042 + 1.3) * 32 + Math.sin(x * 0.013) * 12;
  const nearHill = (x) => 1000 + Math.sin(x * 0.0036 + 4) * 22 + Math.sin(x * 0.01 + 1) * 8;
  const groundY = (x) => 1098 - 28 * Math.pow((x - 500) / 520, 2);

  /* ================= DOM ================= */
  const $ = (s) => document.querySelector(s);
  const music = $('#music'), playBtn = $('#play'), replayBtn = $('#replay'), seek = $('#seek'), stage = $('#stage');
  const timeOut = $('#time'), sectionOut = $('#section');
  let canvas = $('#scene');
  if (!canvas) { canvas = document.createElement('canvas'); canvas.id = 'scene'; stage.prepend(canvas); }
  const ctx = canvas.getContext('2d');
  const cuesCanvas = $('#cues');
  const cctx = cuesCanvas ? cuesCanvas.getContext('2d') : null;

  /* ================= 光晕贴图 ================= */
  function makeGlow(rgb) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.16, `rgba(${rgb},0.95)`);
    gr.addColorStop(0.45, `rgba(${rgb},0.32)`);
    gr.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    return c;
  }
  const GLOW = PAL.map(makeGlow);
  const GLOW_W = makeGlow('255,255,255');
  const GLOW_WARM = makeGlow('255,222,160');
  const GLOW_GOLD = makeGlow('255,200,90');

  function sparkle4(c, x, y, r, a) {
    c.globalAlpha = Math.min(1, a);
    c.beginPath();
    c.moveTo(x, y - r);
    c.quadraticCurveTo(x, y, x + r, y);
    c.quadraticCurveTo(x, y, x, y + r);
    c.quadraticCurveTo(x, y, x - r, y);
    c.quadraticCurveTo(x, y, x, y - r);
    c.closePath();
    c.fillStyle = '#fff';
    c.fill();
    const g = r * 0.9;
    c.drawImage(GLOW_W, x - g, y - g, g * 2, g * 2);
    c.globalAlpha = 1;
  }

  /* ================= 树身（静态部分预渲染） ================= */
  const TB = { x: 60, y: 150, w: 880, h: 990 };
  const treeCanvas = document.createElement('canvas');
  let treeScale = 0;

  function tierPath(c, T) {
    const n = Math.max(4, Math.round(T.w / 48));
    const seg = (2 * T.w) / n;
    const hgt = T.bot - T.top;
    c.beginPath();
    c.moveTo(CX, T.top);
    c.quadraticCurveTo(CX + T.w * 0.45, T.top + hgt * 0.55, CX + T.w, T.bot);
    for (let i = 0; i < n; i++) {
      const x0 = CX + T.w - i * seg, x1 = x0 - seg;
      c.quadraticCurveTo((x0 + x1) / 2, T.bot + 26, x1, T.bot);
    }
    c.quadraticCurveTo(CX - T.w * 0.45, T.top + hgt * 0.55, CX, T.top);
    c.closePath();
  }

  function scallopSnow(c, T, dy, width, color) {
    const n = Math.max(4, Math.round(T.w / 48));
    const seg = (2 * T.w) / n;
    c.beginPath();
    for (let i = 0; i < n; i++) {
      const x0 = CX - T.w + i * seg, x1 = x0 + seg;
      c.moveTo(x0 + 5, T.bot - 1 + dy);
      c.quadraticCurveTo((x0 + x1) / 2, T.bot + 22 + dy, x1 - 5, T.bot - 1 + dy);
    }
    c.strokeStyle = color;
    c.lineWidth = width;
    c.lineCap = 'round';
    c.stroke();
  }

  function drawBauble(c, b) {
    const col = BAUBLE_COLS[b.c];
    c.fillStyle = '#d8b450';
    c.fillRect(b.x - 4, b.y - b.r - 5, 8, 7);
    c.beginPath();
    c.arc(b.x, b.y - b.r - 7, 3, 0, Math.PI * 2);
    c.strokeStyle = '#c9a240';
    c.lineWidth = 1.5;
    c.stroke();
    const g = c.createRadialGradient(b.x - b.r * 0.35, b.y - b.r * 0.4, b.r * 0.08, b.x, b.y, b.r * 1.15);
    g.addColorStop(0, col[0]);
    g.addColorStop(0.5, col[1]);
    g.addColorStop(1, col[2]);
    c.beginPath();
    c.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    c.fillStyle = g;
    c.fill();
    if (b.c % 2 === 0) {
      c.beginPath();
      c.ellipse(b.x, b.y, b.r * 0.98, b.r * 0.28, 0, 0, Math.PI * 2);
      c.strokeStyle = 'rgba(255,236,180,0.55)';
      c.lineWidth = 2;
      c.stroke();
    }
    c.beginPath();
    c.ellipse(b.x - b.r * 0.38, b.y - b.r * 0.42, b.r * 0.22, b.r * 0.13, -0.6, 0, Math.PI * 2);
    c.fillStyle = 'rgba(255,255,255,0.75)';
    c.fill();
  }

  function buildTree(s) {
    treeScale = s;
    treeCanvas.width = Math.max(1, Math.ceil(TB.w * s));
    treeCanvas.height = Math.max(1, Math.ceil(TB.h * s));
    const c = treeCanvas.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, treeCanvas.width, treeCanvas.height);
    c.setTransform(s, 0, 0, s, -TB.x * s, -TB.y * s);
    const r = mulberry32(777);

    // 树干
    const tg = c.createLinearGradient(CX - 30, 0, CX + 30, 0);
    tg.addColorStop(0, '#3a2213'); tg.addColorStop(0.5, '#7a4b28'); tg.addColorStop(1, '#3a2213');
    c.fillStyle = tg;
    c.fillRect(CX - 30, 960, 60, 110);

    // 花盆
    c.beginPath();
    c.moveTo(CX - 74, 1058); c.lineTo(CX + 74, 1058); c.lineTo(CX + 56, BASE_Y); c.lineTo(CX - 56, BASE_Y);
    c.closePath();
    const pg = c.createLinearGradient(CX - 74, 0, CX + 74, 0);
    pg.addColorStop(0, '#6e0c18'); pg.addColorStop(0.45, '#d8393f'); pg.addColorStop(1, '#6e0c18');
    c.fillStyle = pg;
    c.fill();
    c.save();
    c.clip();
    c.fillStyle = '#e8bb4c';
    c.fillRect(CX - 80, 1078, 160, 9);
    c.fillStyle = 'rgba(255,240,200,0.5)';
    c.fillRect(CX - 80, 1078, 160, 2);
    c.restore();
    const rg = c.createLinearGradient(0, 1046, 0, 1062);
    rg.addColorStop(0, '#e04a50'); rg.addColorStop(1, '#8e1320');
    c.fillStyle = rg;
    c.fillRect(CX - 82, 1046, 164, 16);
    c.fillStyle = 'rgba(240,248,255,0.92)';
    c.beginPath();
    c.ellipse(CX - 40, 1047, 30, 5, 0, 0, Math.PI * 2);
    c.ellipse(CX + 30, 1047, 38, 5, 0, 0, Math.PI * 2);
    c.fill();

    // 六层枝叶
    for (let k = 0; k < TIERS.length; k++) {
      const T = TIERS[k];
      c.save();
      if (k > 0) { c.shadowColor = 'rgba(0,12,6,0.6)'; c.shadowBlur = 22 * s; c.shadowOffsetY = 12 * s; }
      tierPath(c, T);
      const g = c.createLinearGradient(CX - T.w, T.top, CX + T.w, T.bot);
      g.addColorStop(0, '#093620'); g.addColorStop(0.45, '#165d38'); g.addColorStop(1, '#2e9152');
      c.fillStyle = g;
      c.fill();
      c.restore();

      c.save();
      tierPath(c, T);
      c.clip();
      const vg = c.createLinearGradient(0, T.top, 0, T.bot + 16);
      vg.addColorStop(0, 'rgba(140,220,150,0.12)');
      vg.addColorStop(0.65, 'rgba(0,0,0,0)');
      vg.addColorStop(1, 'rgba(0,18,8,0.4)');
      c.fillStyle = vg;
      c.fillRect(CX - T.w - 10, T.top, 2 * T.w + 20, T.bot - T.top + 32);
      const n = Math.round(T.w * 1.5);
      c.lineCap = 'round';
      for (let i = 0; i < n; i++) {
        const y = lerp(T.top + 6, T.bot + 12, Math.sqrt(r()));
        const hw = halfW(k, y) + 6;
        const x = CX + (r() * 2 - 1) * hw;
        const side = x < CX ? -1 : 1;
        const len = 8 + r() * 15;
        const lightT = 0.62 - 0.28 * (x - CX) / T.w;
        if (r() > lightT) c.strokeStyle = `rgba(120,200,128,${0.22 + 0.3 * r()})`;
        else c.strokeStyle = `rgba(3,28,15,${0.3 + 0.35 * r()})`;
        c.lineWidth = 1.5 + r() * 1.5;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + side * len * 0.75, y + len * 0.65);
        c.stroke();
      }
      c.restore();
      scallopSnow(c, T, 1.5, 8, 'rgba(150,180,210,0.9)');
      scallopSnow(c, T, -0.5, 4.5, 'rgba(244,250,255,0.97)');
    }

    // 金珠串
    for (const b of BEADS) {
      c.beginPath();
      c.arc(b.x, b.y, 2.7, 0, Math.PI * 2);
      c.fillStyle = '#e2b84e';
      c.fill();
      c.fillStyle = 'rgba(255,250,220,0.85)';
      c.fillRect(b.x - 1.2, b.y - 1.6, 1.3, 1.3);
    }
    // 灯串电线
    c.strokeStyle = 'rgba(16,26,18,0.92)';
    c.lineWidth = 2.2;
    for (const pts of STRANDS) {
      c.beginPath();
      pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
      c.stroke();
    }
    c.fillStyle = '#1b2a1e';
    for (const L of LIGHTS) c.fillRect(L.x - 2, L.y - 9, 4, 5);
    // 彩球
    for (const b of BAUBLES) drawBauble(c, b);
  }

  /* ================= 画面绘制 ================= */
  let curScale = 1;

  const SKY_OP = [[5, 11, 30], [22, 44, 78]];
  const SKY_FA = [[12, 6, 42], [46, 36, 108]];
  const SKY_EN = [[22, 12, 40], [92, 56, 86]];

  function drawSky(S, V) {
    const top = mix3(mix3(SKY_OP[0], SKY_FA[0], S.fastMix), SKY_EN[0], S.endMix);
    const bot = mix3(mix3(SKY_OP[1], SKY_FA[1], S.fastMix), SKY_EN[1], S.endMix);
    const g = ctx.createLinearGradient(0, V.y0, 0, 1050);
    g.addColorStop(0, rgba(top));
    g.addColorStop(1, rgba(bot));
    ctx.fillStyle = g;
    ctx.fillRect(V.x0, V.y0, V.x1 - V.x0, V.y1 - V.y0);
  }

  function drawSkyStars(S, V) {
    ctx.fillStyle = '#fff';
    for (const st of SKY) {
      const vis = clamp((0.42 + S.build * 0.7 - st.h) * 5);
      if (vis <= 0) continue;
      const x = V.x0 + st.fx * (V.x1 - V.x0);
      const y = V.y0 + st.fy * (860 - V.y0);
      const tw = 0.55 + 0.45 * Math.sin(S.t * st.sp + st.ph);
      ctx.globalAlpha = clamp(vis * tw * (0.65 + 0.35 * S.accE));
      ctx.beginPath();
      ctx.arc(x, y, st.r * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawMoon(S) {
    const x = 842, y = 128, r = 36;
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.35 + 0.15 * S.accE;
    ctx.drawImage(GLOW_WARM, x - 150, y - 150, 300, 300);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    const g = ctx.createRadialGradient(x - 10, y - 10, 4, x, y, r);
    g.addColorStop(0, '#fffbea'); g.addColorStop(1, '#efdcae');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(190,170,130,0.35)';
    ctx.beginPath(); ctx.arc(x + 10, y + 6, 7, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x - 12, y + 14, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x - 4, y - 14, 5, 0, Math.PI * 2); ctx.fill();
  }

  function drawAurora(S, V) {
    const a = 0.5 * S.fastMix * (1 - 0.35 * S.endMix) + 0.3 * S.accE * S.fastMix;
    if (a < 0.01) return;
    const cols = ['61,255,176', '77,195,255', '215,125,255'];
    ctx.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 3; k++) {
      const base = 250 + k * 75;
      const g = ctx.createLinearGradient(0, base - 110, 0, base + 150);
      g.addColorStop(0, `rgba(${cols[k]},0)`);
      g.addColorStop(0.35, `rgba(${cols[k]},${0.34 * a})`);
      g.addColorStop(1, `rgba(${cols[k]},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      const step = 24;
      const amp = 42 + 14 * S.beatE;
      let first = true;
      for (let x = V.x0 - step; x <= V.x1 + step; x += step) {
        const y = base - 60 + Math.sin(x * 0.005 + S.t * 0.9 + k * 2.1) * amp + Math.sin(x * 0.012 - S.t * 1.4 + k) * 16;
        if (first) { ctx.moveTo(x, y); first = false; } else ctx.lineTo(x, y);
      }
      for (let x = V.x1 + step; x >= V.x0 - step; x -= step) {
        ctx.lineTo(x, base + 120 + Math.sin(x * 0.007 + S.t * 0.6 + k) * 30);
      }
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawHouse(hs, S) {
    const by = nearHill(hs.x) + 8;
    ctx.save();
    ctx.translate(hs.x, by);
    ctx.scale(hs.s, hs.s);
    ctx.fillStyle = '#1b2947';
    ctx.fillRect(-32, -44, 64, 44);
    ctx.fillStyle = '#2b1c2f';
    ctx.fillRect(14, -76, 9, 20);
    ctx.beginPath(); ctx.moveTo(-40, -42); ctx.lineTo(0, -74); ctx.lineTo(40, -42); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#e8f1ff'; ctx.lineWidth = 6; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(-41, -41); ctx.lineTo(0, -74); ctx.lineTo(41, -41); ctx.stroke();
    const wl = 0.7 + 0.3 * S.accE;
    ctx.fillStyle = `rgba(255,205,110,${wl})`;
    ctx.fillRect(-22, -32, 14, 14);
    ctx.fillRect(8, -32, 14, 14);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.4 * wl;
    ctx.drawImage(GLOW_WARM, -48, -64, 96, 64);
    ctx.restore();
  }

  function drawHills(S, V) {
    ctx.fillStyle = rgba(mix3([14, 30, 58], [30, 24, 72], S.fastMix));
    ctx.beginPath();
    ctx.moveTo(V.x0, V.y1);
    for (let x = V.x0; x <= V.x1 + 20; x += 20) ctx.lineTo(x, farHill(x));
    ctx.lineTo(V.x1 + 20, V.y1);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = rgba(mix3([8, 20, 40], [18, 14, 50], S.fastMix));
    for (const p of PINES) {
      if (p.x < V.x0 - 40 || p.x > V.x1 + 40) continue;
      const by = farHill(p.x) + 6;
      ctx.beginPath();
      ctx.moveTo(p.x - p.w, by);
      ctx.lineTo(p.x, by - p.h);
      ctx.lineTo(p.x + p.w, by);
      ctx.closePath();
      ctx.fill();
    }
    const ng = ctx.createLinearGradient(0, 960, 0, 1100);
    ng.addColorStop(0, rgba(mix3([110, 135, 175], [120, 112, 175], S.fastMix)));
    ng.addColorStop(1, rgba(mix3([60, 80, 120], [70, 62, 120], S.fastMix)));
    ctx.fillStyle = ng;
    ctx.beginPath();
    ctx.moveTo(V.x0, V.y1);
    for (let x = V.x0; x <= V.x1 + 20; x += 20) ctx.lineTo(x, nearHill(x));
    ctx.lineTo(V.x1 + 20, V.y1);
    ctx.closePath();
    ctx.fill();
    for (const hs of HOUSES) if (hs.x > V.x0 - 60 && hs.x < V.x1 + 60) drawHouse(hs, S);
  }

  function drawAccentRings(S) {
    for (let i = 0; i < ACC.length; i++) {
      const d = S.t - ACC[i];
      if (d < 0 || d > 1.1) continue;
      const big = ACC[i] >= T_FAST ? 1 : 0.6;
      const f = 1 - d / 1.1;
      ctx.beginPath();
      ctx.arc(CX, STAR_Y, 50 + d * 640 * big, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255,236,190,${0.45 * f * big})`;
      ctx.lineWidth = 9 * f;
      ctx.stroke();
    }
  }

  function snowTime(t) {
    return Math.min(t, T_FAST) * 0.8 + clamp(t - T_FAST, 0, T_END - T_FAST) * 1.9 + Math.max(0, t - T_END) * 0.55;
  }

  function drawSnow(S, V, front) {
    const st = snowTime(S.t);
    const span = V.y1 - V.y0 + 40;
    ctx.fillStyle = '#fff';
    for (const f of FLAKES) {
      if (f.front !== front) continue;
      const y = V.y0 - 20 + ((f.fy * span + f.sp * st) % span);
      const x = V.x0 + f.fx * (V.x1 - V.x0) + Math.sin(st * 0.9 + f.ph) * f.dr;
      ctx.globalAlpha = front ? 0.8 : 0.3 + f.r * 0.17;
      ctx.beginPath();
      ctx.arc(x, y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawGround(S, V) {
    ctx.beginPath();
    ctx.moveTo(V.x0, V.y1 + 10);
    for (let x = V.x0; x <= V.x1 + 20; x += 20) ctx.lineTo(x, groundY(x));
    ctx.lineTo(V.x1 + 20, V.y1 + 10);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, 1030, 0, Math.max(V.y1, 1250));
    g.addColorStop(0, '#eaf3ff');
    g.addColorStop(0.35, '#c2d4ec');
    g.addColorStop(1, '#7a8fb6');
    ctx.fillStyle = g;
    ctx.fill();

    // 树下灯光池
    const col = S.t >= T_FAST && S.t < T_END ? PAL[(S.ai < 0 ? 0 : S.ai) % PAL.length] : '255,214,150';
    const poolA = 0.08 + 0.2 * S.lit + 0.2 * S.beatE * S.fastMix + 0.2 * S.endMix;
    ctx.save();
    ctx.translate(CX, 1112);
    ctx.scale(1, 0.3);
    const pg = ctx.createRadialGradient(0, 0, 0, 0, 0, 400);
    pg.addColorStop(0, `rgba(${col},${clamp(poolA)})`);
    pg.addColorStop(1, `rgba(${col},0)`);
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = pg;
    ctx.fillRect(-400, -400, 800, 800);
    ctx.restore();

    // 雪地闪光：序段跟铃声，中段跟拍子
    ctx.globalCompositeOperation = 'lighter';
    for (let j = 0; j < GLINTS.length; j++) {
      let a = 0;
      if (S.t < T_FAST) { if (S.li >= 0 && hash(j * 2.1 + S.li * 5.7) > 0.7) a = Math.exp(-S.ldt * 4); }
      else if (S.t < T_END) { if (hash(j * 5.3 + S.bi * 2.9) > 0.68) a = Math.exp(-S.bdt * 6); }
      else a = 0.5 * S.endMix * (0.5 + 0.5 * Math.sin(S.t * 9 + j));
      if (a < 0.04) continue;
      const x = V.x0 + GLINTS[j].fx * (V.x1 - V.x0);
      const gy = groundY(x);
      const y = gy + 12 + GLINTS[j].fy * Math.max(20, Math.min(V.y1, 1250) - gy - 20);
      sparkle4(ctx, x, y, 5, a);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  /* ---------- 树的舞步：完全由重拍/弱拍/段落决定 ---------- */
  function swayAmp(time) {
    if (time < T_FAST) return 0.006 + 0.014 * clamp(time / T_FAST);
    if (time < T_END) return 0.05;
    return 0;
  }
  function treePose(S) {
    let skew = 0, sq = 0, hop = 0, st = 0;
    if (S.bi >= 0) {
      const dir = S.bi % 2 === 0 ? 1 : -1;
      const cur = swayAmp(BEATS[S.bi]);
      const prev = S.bi > 0 ? swayAmp(BEATS[S.bi - 1]) : 0;
      skew = lerp(-dir * prev, dir * cur, easeOutBack(clamp(S.bdt / 0.24)));
      if (S.bi === BEATS.length - 1) skew *= 1 - smooth((S.bdt - 0.3) / 0.7);
      const base = BEATS[S.bi] < T_FAST ? 0.016 + 0.014 * S.build : 0.04;
      const amp = base * (S.beatAcc ? 1.8 : 1);
      if (S.beatAcc && BEATS[S.bi] >= T_FAST) {
        const F = 0.34; // 中段重拍：整棵树跳起
        if (S.bdt < F) { hop = 36 * Math.sin(Math.PI * S.bdt / F); sq = -0.035 * Math.sin(Math.PI * S.bdt / F); }
        else { const d = S.bdt - F; sq = amp * Math.exp(-d * 8) * Math.cos(d * 17); }
      } else {
        sq = amp * Math.exp(-S.bdt * 7) * Math.cos(S.bdt * 16);
      }
    }
    if (S.t >= T_END) { const d = S.t - T_END; st = 0.075 * Math.exp(-d * 2.4) * Math.sin(d * 9); }
    return { sx: 1 + sq * 0.6, sy: 1 - sq + st, skew, hop };
  }

  function bellFlash(x, y, S) {
    let f = 0;
    for (let i = S.li; i >= 0 && i >= S.li - 1; i--) {
      const dt = S.t - BELLS[i];
      if (dt < 0 || dt > 1.4) continue;
      const p = BELL_POS[i % BELL_POS.length];
      const d = Math.hypot(x - p.x, y - (p.y + 22));
      const near = d < 180 ? Math.exp(-dt * 3.5) * (1 - d / 180) : 0;
      const ring = Math.exp(-Math.pow((d - dt * 380) / 32, 2)) * Math.exp(-dt * 2.2);
      f = Math.max(f, near * 1.2, ring * 0.9);
    }
    return f;
  }

  function lightState(L, S) {
    const t = S.t;
    let lv = 0.12, wh = 0, wm = 0, ci = L.c;
    if (t >= L.on) {
      const since = t - L.on;
      const pop = since < 0.3 ? 1 - since / 0.3 : 0;
      if (t < T_FAST) {
        lv = 0.5 + 0.32 * S.beatE * (S.beatAcc ? 1.5 : 1) + 0.7 * pop;
        wh = 0.5 * pop;
        if (t > RISER0) {
          const w = (t - RISER0) / (T_FAST - RISER0) * 1.2 - 0.1;
          const g = Math.exp(-Math.pow((L.h - w) * 6, 2));
          lv += 0.8 * g;
          wh = Math.max(wh, 0.6 * g);
        }
      } else {
        ci = (L.c + (S.ai < 0 ? 0 : S.ai)) % PAL.length;
        const active = ((L.idx + S.bi) % 2) === 0;
        lv = active ? 0.45 + 0.6 * Math.exp(-S.bdt * 3.2) : 0.2;
        if (t >= T_END) {
          const cas = clamp((t - T_END - (1 - L.h) * 0.55) / 0.2);
          wm = cas;
          lv = lerp(lv, 0.95, cas) + (cas > 0 && cas < 1 ? 0.6 : 0) + 0.12 * cas * Math.sin(t * 9 + L.ph);
        }
      }
      lv += 0.55 * S.accE;
      wh = Math.max(wh, 0.65 * S.accE);
    }
    const bf = bellFlash(L.x, L.y, S);
    if (bf > 0.01) { lv = Math.max(lv, 0.3 + bf * 1.1); wh = Math.max(wh, bf * 0.85); }
    return [lv, wh, wm, ci];
  }

  function drawLights(S) {
    const st = LIGHTS.map((L) => lightState(L, S));
    for (let i = 0; i < LIGHTS.length; i++) {
      const L = LIGHTS[i], s = st[i];
      ctx.beginPath();
      ctx.ellipse(L.x, L.y, 3.8, 5.2, 0, 0, Math.PI * 2);
      ctx.fillStyle = s[0] > 0.3 ? (s[2] > 0.5 || s[1] > 0.5 ? '#fff6dc' : PAL_ON[s[3]]) : PAL_OFF[s[3]];
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < LIGHTS.length; i++) {
      const L = LIGHTS[i];
      const lv = st[i][0], wh = st[i][1], wm = st[i][2], ci = st[i][3];
      if (lv < 0.02) continue;
      const a = Math.min(1, lv);
      const size = 18 + 26 * Math.min(1.6, lv);
      const x = L.x - size / 2, y = L.y - size / 2;
      const colA = a * (1 - wm) * (1 - wh);
      if (colA > 0.01) { ctx.globalAlpha = colA; ctx.drawImage(GLOW[ci], x, y, size, size); }
      if (wm > 0.01) { ctx.globalAlpha = a * wm * (1 - wh * 0.5); ctx.drawImage(GLOW_WARM, x, y, size, size); }
      if (wh > 0.01) { ctx.globalAlpha = a * wh; ctx.drawImage(GLOW_W, x, y, size, size); }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawMicro(S) {
    ctx.globalCompositeOperation = 'lighter';
    for (let j = 0; j < MICRO.length; j++) {
      const m = MICRO[j];
      let a = 0;
      if (S.t < T_FAST) {
        if (S.li >= 0 && hash(j * 1.7 + S.li * 11.3) > 0.6) a = 0.8 * Math.exp(-S.ldt * 3);
        a = Math.max(a, 0.15 * S.build);
      } else if (S.t < T_END) {
        if (hash(j * 3.1 + S.bi * 7.7) > 0.6) a = Math.exp(-S.bdt * 5);
      } else {
        a = 0.35 + 0.35 * Math.sin(S.t * 8 + m.ph);
      }
      if (a < 0.03) continue;
      const sz = 6 + 10 * a;
      ctx.globalAlpha = Math.min(1, a);
      ctx.drawImage(GLOW_W, m.x - sz, m.y - sz, sz * 2, sz * 2);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawBaubleGlints(S) {
    ctx.globalCompositeOperation = 'lighter';
    for (let j = 0; j < BAUBLES.length; j++) {
      const b = BAUBLES[j];
      let g = 0;
      if (S.t < T_FAST) g = 0.75 * S.accE;
      else if (S.bi >= 0 && (j + S.bi) % 3 === 0) g = Math.exp(-S.bdt * 5);
      if (S.t >= T_END) g = Math.max(g * 0.5, 0.45 * S.endMix * (0.6 + 0.4 * Math.sin(S.t * 7 + j)));
      if (g > 0.03) sparkle4(ctx, b.x - b.r * 0.35, b.y - b.r * 0.4, 6 + 14 * g, g);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawBell(p, ang, glow) {
    ctx.save();
    ctx.translate(p.x, p.y);
    if (glow > 0.01) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.min(1, glow);
      ctx.drawImage(GLOW_GOLD, -46, -18, 92, 92);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.moveTo(0, 6);
    ctx.bezierCurveTo(-15, 6, -13, 26, -20, 37);
    ctx.quadraticCurveTo(0, 44, 20, 37);
    ctx.bezierCurveTo(13, 26, 15, 6, 0, 6);
    ctx.closePath();
    const g = ctx.createLinearGradient(-20, 0, 20, 0);
    g.addColorStop(0, '#7a4e0e'); g.addColorStop(0.35, '#ffe38f'); g.addColorStop(0.6, '#f0b93c'); g.addColorStop(1, '#8a5a12');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(80,50,5,0.6)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0, 37.5, 20, 4.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#b07d1e';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-ang * 16, 42, 4.2, 0, Math.PI * 2);
    ctx.fillStyle = '#6b4508';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-7, 21, 2.5, 9, 0.2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,240,0.6)';
    ctx.fill();
    ctx.rotate(-ang);
    // 蝴蝶结
    ctx.fillStyle = '#d4213a';
    ctx.beginPath(); ctx.ellipse(-9, -2, 9, 5.5, -0.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(9, -2, 9, 5.5, 0.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-2, 1); ctx.lineTo(-9, 12); ctx.lineTo(-4, 11); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(2, 1); ctx.lineTo(9, 12); ctx.lineTo(4, 11); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.arc(0, 0, 4, 0, Math.PI * 2); ctx.fillStyle = '#9e1328'; ctx.fill();
    ctx.restore();
  }

  function drawBells(S) {
    for (let j = 0; j < BELL_POS.length; j++) {
      let best = -1;
      for (let i = j; i < BELLS.length; i += BELL_POS.length) if (BELLS[i] <= S.t) best = i;
      let ang = 0, glow = 0;
      if (best >= 0) {
        const dt = S.t - BELLS[best];
        ang = 0.6 * Math.exp(-dt * 3.2) * Math.sin(dt * 16);
        glow = 0.95 * Math.exp(-dt * 3);
      }
      if (S.t >= T_END) glow = Math.max(glow, 0.35 * S.endMix);
      drawBell(BELL_POS[j], ang, glow);
    }
  }

  function drawBellFx(S) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < BELLS.length; i++) {
      const dt = S.t - BELLS[i];
      if (dt < 0 || dt > 1.6) continue;
      const p = BELL_POS[i % BELL_POS.length];
      const cx = p.x, cy = p.y + 26;
      ctx.globalCompositeOperation = 'lighter';
      for (let w = 0; w < 2; w++) {
        const d = dt - w * 0.12;
        if (d < 0 || d > 0.9) continue;
        const f = 1 - d / 0.9;
        ctx.beginPath();
        ctx.arc(cx, cy, 22 + d * 230, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255,220,130,${0.55 * f})`;
        ctx.lineWidth = 3 * f + 0.5;
        ctx.stroke();
      }
      if (dt < 1.0) {
        for (let m = 0; m < 12; m++) {
          const a = (m / 12) * Math.PI * 2 + hash(i * 31 + m) * 0.5;
          const sp = 120 + 110 * hash(i * 17 + m * 3);
          const x = cx + Math.cos(a) * sp * dt;
          const y = cy + Math.sin(a) * sp * dt + 180 * dt * dt;
          const al = 1 - dt;
          const sz = (9 + 8 * hash(m + i)) * al + 1;
          ctx.globalAlpha = al;
          ctx.drawImage(GLOW_GOLD, x - sz, y - sz, sz * 2, sz * 2);
        }
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      const na = smooth(dt / 0.08) * (1 - dt / 1.6);
      ctx.globalAlpha = clamp(na);
      ctx.fillStyle = '#fff1b8';
      ctx.font = '600 34px "Segoe UI Symbol", Georgia, serif';
      ctx.fillText(i % 2 ? '♫' : '♪', cx + 30 + Math.sin(dt * 5) * 8, cy - 26 - dt * 80);
      ctx.globalAlpha = 1;
    }
  }

  function starLevel(S) {
    if (S.t < T_FAST) {
      let l = 0.32 + 0.18 * S.build + 0.45 * S.accE;
      if (S.t > RISER0) l += 0.35 * smooth((S.t - RISER0) / (T_FAST - RISER0));
      return Math.min(l, 1);
    }
    return 1;
  }

  function drawStar(S) {
    const lvl = starLevel(S);
    const beatP = S.sec >= 1 ? S.beatE : S.beatE * 0.4;
    const scale = 1 + 0.12 * beatP + 0.35 * S.fastFlash + 0.4 * S.endFlash;
    const spin = ((S.ai < 0 ? 0 : S.ai) + easeOutBack(clamp(S.adt / 0.6)) - 1) * (Math.PI * 2 / 5);
    const rayRot = ((S.bi < 0 ? 0 : S.bi) + easeOutCubic(clamp(S.bdt / 0.3))) * (Math.PI / 30);
    ctx.save();
    ctx.translate(CX, STAR_Y);
    ctx.globalCompositeOperation = 'lighter';
    const hr = (70 + 120 * lvl) * scale;
    ctx.globalAlpha = 0.55 * lvl + 0.2;
    ctx.drawImage(GLOW_WARM, -hr, -hr, hr * 2, hr * 2);
    ctx.globalAlpha = 1;
    ctx.save();
    ctx.rotate(rayRot);
    const rl = (40 + 170 * lvl * lvl) * (1 + 0.6 * S.fastFlash + 0.8 * S.endFlash + 0.3 * S.accE);
    for (let i = 0; i < 12; i++) {
      ctx.rotate(Math.PI / 6);
      const L = rl * (i % 2 ? 0.55 : 1);
      const g = ctx.createLinearGradient(0, 0, 0, -L);
      g.addColorStop(0, `rgba(255,236,170,${0.55 * lvl})`);
      g.addColorStop(1, 'rgba(255,236,170,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-4.5, 0); ctx.lineTo(0, -L); ctx.lineTo(4.5, 0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    ctx.globalCompositeOperation = 'source-over';
    ctx.rotate(spin);
    ctx.scale(scale, scale);
    const R = 46, r = 19, pts = [];
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r : R;
      pts.push([Math.cos(a) * rr, Math.sin(a) * rr]);
    }
    for (let i = 0; i < 10; i++) {
      const a = pts[i], b = pts[(i + 1) % 10];
      ctx.beginPath();
      ctx.moveTo(0, 0); ctx.lineTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
      ctx.closePath();
      ctx.fillStyle = i % 2 ? '#f6c23e' : '#fff1a6';
      ctx.fill();
    }
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.closePath();
    ctx.strokeStyle = '#b8780f';
    ctx.lineWidth = 2;
    ctx.stroke();
    if (lvl < 1) { ctx.fillStyle = `rgba(60,35,0,${(1 - lvl) * 0.55})`; ctx.fill(); }
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = lvl;
    ctx.drawImage(GLOW_W, -24, -24, 48, 48);
    ctx.restore();
  }

  function drawTree(S) {
    const P = treePose(S);
    // 地面阴影随跳跃缩小
    const k = 1 - P.hop / 90;
    ctx.beginPath();
    ctx.ellipse(CX, BASE_Y + 4, 190 * k, 16 * k, 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(20,30,60,${0.32 * k})`;
    ctx.fill();

    ctx.save();
    ctx.translate(CX, BASE_Y - P.hop);
    ctx.transform(P.sx, 0, -P.skew * P.sy, P.sy, 0, 0);
    ctx.translate(-CX, -BASE_Y);
    ctx.drawImage(treeCanvas, TB.x, TB.y, treeCanvas.width / treeScale, treeCanvas.height / treeScale);
    drawMicro(S);
    drawBaubleGlints(S);
    drawLights(S);
    drawBells(S);
    drawBellFx(S);
    drawStar(S);
    ctx.restore();
  }

  function drawGift(G, g, S) {
    let hop = 0, sq = 0;
    if (S.ai >= 0 && ACC[S.ai] >= T_FAST && S.ai % 4 === g && S.adt < 0.42) hop = 46 * Math.sin(Math.PI * S.adt / 0.42);
    if (S.sec >= 1 && S.bi >= 0) sq = 0.07 * Math.exp(-S.bdt * 9) * (S.sec === 1 ? 1 : 0.4);
    else if (S.sec === 0 && S.ai >= 0 && S.ai % 4 === g) sq = 0.08 * Math.exp(-S.adt * 6) * Math.cos(S.adt * 18);
    const ks = 1 - hop / 120;
    ctx.beginPath();
    ctx.ellipse(G.x, GIFT_Y + 2, G.w * 0.62 * ks, 7 * ks, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(30,40,70,0.3)';
    ctx.fill();
    ctx.save();
    ctx.translate(G.x, GIFT_Y - hop);
    ctx.scale(1 + sq * 0.8, 1 - sq);
    const w = G.w, h = G.h;
    const bg = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
    bg.addColorStop(0, G.c[1]); bg.addColorStop(0.4, G.c[0]); bg.addColorStop(1, G.c[1]);
    ctx.fillStyle = bg;
    ctx.fillRect(-w / 2, -h, w, h);
    ctx.fillStyle = G.c[0];
    ctx.fillRect(-w / 2 - 5, -h - 13, w + 10, 15);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(-w / 2, -h + 2, w, 5);
    ctx.fillStyle = G.r;
    ctx.fillRect(-6, -h - 13, 12, h + 13);
    ctx.fillRect(-w / 2, -h * 0.5 - 5, w, 10);
    ctx.beginPath(); ctx.ellipse(-11, -h - 19, 12, 7, -0.45, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(11, -h - 19, 12, 7, 0.45, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(0, -h - 15, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(-w / 2 + 4, -h + 8, 6, h - 14);
    ctx.restore();
  }

  function drawGifts(S) { GIFTS.forEach((G, g) => drawGift(G, g, S)); }

  function drawPuff(S) {
    if (S.ai < 0 || ACC[S.ai] < T_FAST) return;
    const p = (S.adt - 0.34) / 0.7;
    if (p <= 0 || p >= 1) return;
    ctx.fillStyle = '#ffffff';
    for (let m = 0; m < 16; m++) {
      const side = m % 2 ? 1 : -1;
      const h1 = hash(m * 5 + S.ai), h2 = hash(m * 9 + S.ai * 3);
      const x = CX + side * (60 + 170 * h1 * easeOutCubic(p));
      const y = BASE_Y - 4 - 50 * h2 * Math.sin(Math.PI * p);
      ctx.globalAlpha = 0.85 * (1 - p);
      ctx.beginPath();
      ctx.arc(x, y, 3 + 4 * h2 * (1 - p * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawGlitter(S) {
    if (S.t < T_END) return;
    const q = S.t - T_END;
    ctx.globalCompositeOperation = 'lighter';
    for (let m = 0; m < 36; m++) {
      const vx = (hash(m * 3.3) - 0.5) * 560, vy = -120 - 220 * hash(m * 7.1);
      const x = CX + vx * q, y = STAR_Y + vy * q + 260 * q * q;
      const a = clamp(1 - q / 1.7) * (0.6 + 0.4 * Math.sin(q * 14 + m));
      if (a <= 0.02) continue;
      sparkle4(ctx, x, y, 5 + 6 * hash(m), a);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawShootingStar(S) {
    const p = (S.t - T_END - 0.15) / 1.1;
    if (p <= 0 || p >= 1) return;
    const x0 = 110, y0 = 170, x1 = 370, y1 = 330;
    const e = easeOutCubic(p);
    const hx = lerp(x0, x1, e), hy = lerp(y0, y1, e);
    const dl = Math.hypot(x1 - x0, y1 - y0), dx = (x1 - x0) / dl, dy = (y1 - y0) / dl;
    const tl = 160 * (1 - p * 0.4);
    const a = Math.sin(Math.PI * p);
    const g = ctx.createLinearGradient(hx - dx * tl, hy - dy * tl, hx, hy);
    g.addColorStop(0, 'rgba(255,250,220,0)');
    g.addColorStop(1, `rgba(255,250,220,${a})`);
    ctx.strokeStyle = g;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(hx - dx * tl, hy - dy * tl);
    ctx.lineTo(hx, hy);
    ctx.stroke();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = a;
    ctx.drawImage(GLOW_W, hx - 16, hy - 16, 32, 32);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawGreeting(S) {
    const a = 0.55 + 0.45 * S.endMix;
    const bump = S.t >= T_END ? Math.sin(Math.PI * clamp((S.t - T_END) / 0.6)) : 0;
    const sc = 1 + 0.06 * bump + 0.04 * S.endMix;
    ctx.save();
    ctx.translate(CX, 64);
    ctx.scale(sc, sc);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'italic 700 62px Georgia, "Times New Roman", serif';
    const g = ctx.createLinearGradient(-250, 0, 250, 0);
    g.addColorStop(0, '#e2b047');
    if (S.t >= T_END) {
      const p = clamp((S.t - T_END) / 1.3) * 1.2 - 0.1;
      g.addColorStop(clamp(p - 0.12), '#f0c25a');
      g.addColorStop(clamp(p), '#ffffff');
      g.addColorStop(clamp(p + 0.12), '#f0c25a');
    }
    g.addColorStop(1, '#ffe7a0');
    ctx.globalAlpha = a;
    ctx.shadowColor = 'rgba(255,190,80,0.75)';
    ctx.shadowBlur = (8 + 22 * S.endMix) * curScale;
    ctx.fillStyle = g;
    ctx.fillText('Merry Christmas', 0, 0);
    ctx.shadowBlur = 0;
    ctx.font = '600 25px system-ui, "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = 'rgba(255,242,215,0.92)';
    ctx.fillText('圣 诞 快 乐', 0, 47);
    ctx.restore();
  }

  function drawOverlay(S, cw, ch) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const R = Math.max(cw, ch);
    const g = ctx.createRadialGradient(cw / 2, ch * 0.52, R * 0.25, cw / 2, ch * 0.52, R * 0.8);
    g.addColorStop(0, 'rgba(0,0,12,0)');
    g.addColorStop(1, `rgba(0,0,12,${0.55 - 0.15 * S.fastMix - 0.1 * S.endMix})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, cw, ch);
    const dim = 0.18 * (1 - S.build);
    if (dim > 0.005) { ctx.fillStyle = `rgba(2,4,16,${dim})`; ctx.fillRect(0, 0, cw, ch); }
    if (S.fastFlash > 0.01) { ctx.fillStyle = `rgba(255,245,215,${0.38 * S.fastFlash})`; ctx.fillRect(0, 0, cw, ch); }
    if (S.endFlash > 0.01) { ctx.fillStyle = `rgba(255,214,150,${0.42 * S.endFlash})`; ctx.fillRect(0, 0, cw, ch); }
    if (S.sec === 1 && S.accE > 0.01) { ctx.fillStyle = `rgba(255,255,255,${0.07 * S.accE})`; ctx.fillRect(0, 0, cw, ch); }
  }

  function render(t) {
    const S = state(t);
    const cw = canvas.width, ch = canvas.height;
    const s = Math.min(cw / W, ch / H);
    curScale = s;
    if (Math.abs(s - treeScale) > 1e-4) buildTree(s);
    const ox = (cw - W * s) / 2, oy = (ch - H * s) / 2;
    const V = { x0: -ox / s, x1: (cw - ox) / s, y0: -oy / s, y1: (ch - oy) / s };
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.setTransform(s, 0, 0, s, ox, oy);
    drawSky(S, V);
    drawSkyStars(S, V);
    drawMoon(S);
    drawAurora(S, V);
    drawHills(S, V);
    drawAccentRings(S);
    drawSnow(S, V, false);
    drawGround(S, V);
    drawTree(S);
    drawGifts(S);
    drawPuff(S);
    drawGlitter(S);
    drawShootingStar(S);
    drawGreeting(S);
    drawSnow(S, V, true);
    drawOverlay(S, cw, ch);
  }

  /* ================= 控制区时间轴 ================= */
  let dprCur = 1;
  function drawCueBar(t) {
    if (!cctx) return;
    const w = cuesCanvas.width, h = cuesCanvas.height, d = dprCur;
    cctx.setTransform(1, 0, 0, 1, 0, 0);
    cctx.clearRect(0, 0, w, h);
    cctx.setTransform(d, 0, 0, d, 0, 0);
    const cw = w / d, chh = h / d, pad = 9;
    const X = (v) => pad + clamp(v / DUR) * (cw - pad * 2);
    const secs = [
      [0, T_FAST, 'rgba(90,150,255,0.2)', '铺陈'],
      [T_FAST, T_END, 'rgba(255,100,170,0.22)', '加速'],
      [T_END, DUR, 'rgba(255,205,90,0.28)', '收束']
    ];
    cctx.font = '10px system-ui, sans-serif';
    cctx.textBaseline = 'top';
    for (const sct of secs) {
      cctx.fillStyle = sct[2];
      cctx.fillRect(X(sct[0]), 0, X(sct[1]) - X(sct[0]), chh);
      cctx.fillStyle = 'rgba(255,255,255,0.6)';
      cctx.fillText(sct[3], X(sct[0]) + 3, 1);
    }
    cctx.fillStyle = 'rgba(255,255,255,0.08)';
    cctx.fillRect(X(0), 0, X(t) - X(0), chh);
    for (let i = 0; i < BEATS.length; i++) {
      const b = BEATS[i], acc = ACCENT_BEAT[i], hot = t >= b && t - b < 0.2;
      cctx.fillStyle = hot ? '#ffffff' : acc ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.42)';
      const hh = acc ? 15 : 8, ww = acc ? 2.5 : 1.5;
      cctx.fillRect(X(b) - ww / 2, chh - hh - 2, ww, hh);
    }
    for (const b of BELLS) {
      const hot = t >= b && t - b < 0.3;
      cctx.beginPath();
      cctx.arc(X(b), chh * 0.5, hot ? 4 : 2.6, 0, Math.PI * 2);
      cctx.fillStyle = hot ? '#fff3b0' : '#ffc94a';
      cctx.fill();
    }
    cctx.fillStyle = '#ffd96a';
    cctx.fillRect(X(t) - 1, 0, 2, chh);
  }

  /* ================= 尺寸 ================= */
  let dirty = true;
  function resize() {
    dprCur = Math.min(window.devicePixelRatio || 1, 2);
    const r = stage.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width * dprCur)), h = Math.max(1, Math.round(r.height * dprCur));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    if (cuesCanvas) {
      const cr = cuesCanvas.getBoundingClientRect();
      cuesCanvas.width = Math.max(1, Math.round(cr.width * dprCur));
      cuesCanvas.height = Math.max(1, Math.round(cr.height * dprCur));
    }
    dirty = true;
  }

  /* ================= 播放时钟：以 <audio> 为准 ================= */
  let pausedTime = 0, freeRun = false, freeStart = 0, lastCT = -1, lastStamp = 0, dragging = false;
  const nowMs = () => performance.now();
  const isPlaying = () => freeRun || (!music.paused && !music.ended);

  function getTime() {
    if (freeRun) {
      const t = (nowMs() - freeStart) / 1000;
      if (t >= DUR) { freeRun = false; pausedTime = DUR; return DUR; }
      return t;
    }
    if (!music.paused && !music.ended) {
      const ct = music.currentTime, n = nowMs();
      if (ct !== lastCT) { lastCT = ct; lastStamp = n; return Math.min(ct, DUR); }
      return Math.min(ct + (n - lastStamp) / 1000, ct + 0.25, DUR);
    }
    return pausedTime;
  }

  function setAudioTime(v) {
    try { music.currentTime = v; } catch (e) { /* 元数据未就绪时忽略 */ }
    lastCT = -1;
  }

  function startFree() {
    freeRun = true;
    freeStart = nowMs() - pausedTime * 1000;
    syncButton();
  }

  function startPlay() {
    if (pausedTime >= DUR - 0.05) pausedTime = 0;
    setAudioTime(pausedTime);
    let p;
    try { p = music.play(); } catch (e) { startFree(); return; }
    if (p && typeof p.catch === 'function') {
      p.catch((err) => {
        if (err && err.name === 'AbortError') return;
        if (!isPlaying()) startFree(); // 音频无法播放时，画面仍按同一时间轴演出
      });
    }
    dirty = true;
    syncButton();
  }

  function pausePlay() {
    if (freeRun) { pausedTime = getTime(); freeRun = false; }
    else { music.pause(); pausedTime = Math.min(music.currentTime, DUR); }
    dirty = true;
    syncButton();
  }

  function seekTo(v) {
    v = clamp(Number(v) || 0, 0, DUR);
    pausedTime = v;
    if (freeRun) freeStart = nowMs() - v * 1000;
    setAudioTime(v);
    if (String(seek.value) !== String(v)) seek.value = v;
    renderFrame(v); // 拖动后立即画出该时刻
  }

  const SEC_NAMES = ['序 · 逐步铺陈', '中段 · 加速起舞', '尾声 · 收束'];
  let lastSec = -1, lastBtn = '';
  function syncButton() {
    const playing = isPlaying();
    const atEnd = !playing && pausedTime >= DUR - 0.05;
    const key = playing ? 'p' : atEnd ? 'e' : 's';
    if (key === lastBtn) return;
    lastBtn = key;
    playBtn.textContent = playing ? '❚❚ 暂停' : atEnd ? '↺ 再放一次' : '▶ 播放';
    playBtn.setAttribute('aria-label', playing ? '暂停' : atEnd ? '从头播放' : '播放');
    playBtn.classList.toggle('is-playing', playing);
  }

  function updateUI(t) {
    if (timeOut) timeOut.textContent = `${t.toFixed(2).padStart(5, '0')} / ${DUR.toFixed(2)} s`;
    const s = t < T_FAST ? 0 : t < T_END ? 1 : 2;
    if (s !== lastSec) {
      lastSec = s;
      if (sectionOut) { sectionOut.textContent = SEC_NAMES[s]; sectionOut.setAttribute('data-sec', String(s)); }
    }
    if (!dragging) seek.value = String(Math.round(t * 100) / 100);
    seek.setAttribute('aria-valuetext', `${t.toFixed(1)} 秒，${SEC_NAMES[s]}`);
    syncButton();
  }

  let lastDrawn = -1;
  function renderFrame(t) {
    render(t);
    drawCueBar(t);
    updateUI(t);
    lastDrawn = t;
    dirty = false;
  }

  function loop() {
    const t = getTime();
    if (isPlaying() || dirty || t !== lastDrawn) renderFrame(t);
    requestAnimationFrame(loop);
  }

  /* ================= 事件 ================= */
  playBtn.addEventListener('click', () => { if (isPlaying()) pausePlay(); else startPlay(); });
  if (replayBtn) {
    replayBtn.addEventListener('click', () => {
      pausedTime = 0;
      if (freeRun) freeStart = nowMs();
      setAudioTime(0);
      if (!isPlaying()) startPlay();
      renderFrame(0);
    });
  }
  seek.addEventListener('input', () => seekTo(seek.value));
  seek.addEventListener('change', () => seekTo(seek.value));
  seek.addEventListener('pointerdown', () => { dragging = true; });
  window.addEventListener('pointerup', () => { dragging = false; });
  window.addEventListener('pointercancel', () => { dragging = false; });

  if (cuesCanvas) {
    const fromX = (e) => {
      const r = cuesCanvas.getBoundingClientRect();
      const pad = 9;
      return clamp((e.clientX - r.left - pad) / Math.max(1, r.width - pad * 2)) * DUR;
    };
    let cueDrag = false;
    cuesCanvas.addEventListener('pointerdown', (e) => {
      cueDrag = true;
      try { cuesCanvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      seekTo(fromX(e));
    });
    cuesCanvas.addEventListener('pointermove', (e) => { if (cueDrag) seekTo(fromX(e)); });
    cuesCanvas.addEventListener('pointerup', () => { cueDrag = false; });
    cuesCanvas.addEventListener('pointercancel', () => { cueDrag = false; });
  }

  music.addEventListener('pause', () => {
    if (!freeRun) pausedTime = Math.min(music.currentTime, DUR);
    dirty = true;
    syncButton();
  });
  music.addEventListener('play', () => { freeRun = false; lastCT = -1; syncButton(); });
  music.addEventListener('playing', () => { lastCT = -1; syncButton(); });
  music.addEventListener('ended', () => { pausedTime = DUR; dirty = true; syncButton(); });
  music.addEventListener('seeking', () => { lastCT = -1; });
  music.addEventListener('loadedmetadata', () => {
    if (isFinite(music.duration) && music.duration > 1) {
      DUR = music.duration;
      seek.max = String(DUR);
    }
    if (music.paused && Math.abs(music.currentTime - pausedTime) > 0.03) setAudioTime(pausedTime);
    dirty = true;
  });

  document.addEventListener('keydown', (e) => {
    const tag = e.target && e.target.tagName ? e.target.tagName : '';
    if (tag === 'INPUT' || tag === 'BUTTON' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.key === ' ' || e.code === 'Space' || e.key === 'k' || e.key === 'K') { e.preventDefault(); playBtn.click(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); seekTo(getTime() + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); seekTo(getTime() - 1); }
    else if (e.key === 'Home') { e.preventDefault(); seekTo(0); }
    else if (e.key === 'End') { e.preventDefault(); seekTo(DUR); }
  });

  if (typeof ResizeObserver === 'function') new ResizeObserver(resize).observe(stage);
  window.addEventListener('resize', resize);

  resize();
  renderFrame(0);
  for (const control of [playBtn, replayBtn, seek]) control.disabled = false;
  requestAnimationFrame(loop);
})();
