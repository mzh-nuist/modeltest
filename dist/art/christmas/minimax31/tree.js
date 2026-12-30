/* =========================================================================
   圣诞树的十九秒 —— 音乐驱动的圣诞贺卡
   画面是「音乐时间 t」的纯函数：所有动作都由 cue-sheet.json 的
   重拍 / 弱拍 / 铃声 / 段落推导，不存在与音乐无关的循环动画。
   ========================================================================= */
(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (a, b, x) => { const k = clamp((x - a) / (b - a || 1e-6), 0, 1); return k * k * (3 - 2 * k); };
  const rgb = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
  const mixRGB = (c1, c2, c3, m) => [
    c1[0] * m.o + c2[0] * m.f + c3[0] * m.e,
    c1[1] * m.o + c2[1] * m.f + c3[1] * m.e,
    c1[2] * m.o + c2[2] * m.f + c3[2] * m.e,
  ];
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const cubic = (a, b, c, d, u) => {
    const m = 1 - u;
    return m * m * m * a + 3 * m * m * u * b + 3 * m * u * u * c + u * u * u * d;
  };

  /* ---------------------------------------------------------------- cue */
  const CUE = {
    duration: 19,
    beats: [0.4, 1.06, 1.72, 2.38, 3.04, 3.7, 4.36, 5.02, 5.68, 6.34, 7.0, 7.66, 8.4,
            8.88, 9.36, 9.84, 10.32, 10.8, 11.28, 11.76, 12.24, 12.72, 13.2, 13.68,
            14.16, 14.64, 15.12, 15.6, 16.08, 16.56],
    accents: [0.4, 3.04, 5.68, 8.4, 10.32, 12.24, 14.16, 16.08],
    bells: [1.39, 2.71, 4.03, 5.35, 6.67, 7.99, 9.12, 10.08, 11.04, 12.0, 12.96,
            13.92, 14.88, 15.84, 16.8],
    sections: { opening: 0, faster: 8.4, ending: 17.35 },
  };
  let ACCENT = new Set(CUE.accents.map(v => +v.toFixed(3)));

  /* --------------------------------------------------------------- dom */
  const stage = document.getElementById('stage');
  const canvas = document.getElementById('canvas');
  const ctx = canvas.getContext('2d');
  const audio = document.getElementById('music');
  const playBtn = document.getElementById('play');
  const seek = document.getElementById('seek');
  const clock = document.getElementById('clock');
  const sectionEl = document.getElementById('section');
  const beatsEl = document.getElementById('beats');
  const greetEl = document.getElementById('greet');

  /* --------------------------------------------------------- music clock */
  let t = 0;              // 绘制所用的音乐时间
  let playing = false;
  let dragging = false;
  let lastWall = 0;

  const SEG = {
    // 段落内的速度常数：雪与极光用「分段积分时钟」保证跨段落连续
    snow: [{ start: 0, speed: 0.30 }, { start: CUE.sections.faster, speed: 0.78 }, { start: CUE.sections.ending, speed: 0.26 }],
    aurora: [{ start: 0, speed: 0.42 }, { start: CUE.sections.faster, speed: 1.15 }, { start: CUE.sections.ending, speed: 0.30 }],
    spark: [{ start: 0, speed: 0.25 }, { start: CUE.sections.faster, speed: 1.00 }, { start: CUE.sections.ending, speed: 0.35 }],
  };
  function segClock(time, segs) {
    let acc = 0;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      const next = i + 1 < segs.length ? segs[i + 1].start : Infinity;
      const end = Math.min(time, next);
      if (end > s.start) acc += (end - s.start) * s.speed;
      if (time <= next) break;
    }
    return acc;
  }

  /* --------------------------------------------------------- cue helpers */
  function sectionMix(time) {
    const s = CUE.sections;
    const o = 1 - smoothstep(s.faster - 0.45, s.faster + 0.45, time);
    const e = smoothstep(s.ending - 0.55, s.ending + 0.55, time);
    return { o, f: Math.max(0, 1 - o - e), e };
  }
  function beatAt(time) {
    const B = CUE.beats;
    let i = -1;
    for (let k = 0; k < B.length; k++) { if (B[k] <= time + 1e-6) i = k; else break; }
    if (i < 0) return { i: -1, since: 99, phase: 0, pos: 0, accent: false };
    const prev = i > 0 ? B[i - 1] : B[i] - 0.66;
    const next = B[i + 1] !== undefined ? B[i + 1] : B[i] + (B[i] - prev);
    const since = time - B[i];
    return {
      i, since,
      phase: clamp(since / (next - B[i]), 0, 1),
      pos: i + clamp(since / (next - B[i]), 0, 1),
      accent: ACCENT.has(+B[i].toFixed(3)),
    };
  }
  function bellAt(time) {
    const BELL = CUE.bells;
    let i = -1;
    for (let k = 0; k < BELL.length; k++) { if (BELL[k] <= time + 1e-6) i = k; else break; }
    if (i < 0) return { i: -1, since: time, env: 0, idx: -1 };
    const since = time - BELL[i];
    return { i, since, env: Math.exp(-since / 0.5), idx: i };
  }

  /* ------------------------------------------------------------- layout */
  let L = null;
  let treeLayer = null;

  function halfWidthAt(tr, v) {
    const h = tr.bottomY - tr.apexY;
    const targetY = tr.apexY + h * v;
    let bu = 0, bd = 1e9;
    for (let i = 0; i <= 30; i++) {
      const u = i / 30;
      const y = cubic(tr.apexY, tr.apexY + h * 0.40, tr.apexY + h * 0.74, tr.bottomY, u);
      const d = Math.abs(y - targetY);
      if (d < bd) { bd = d; bu = u; }
    }
    return cubic(0, tr.halfW * 0.42, tr.halfW * 0.92, tr.halfW, bu);
  }

  function buildLayout(w, h, dpr) {
    const groundY = h * 0.895;                 // 雪地线
    const treeH = Math.min(h * 0.70, w * 0.92);
    const baseY = groundY;
    const cx = w * 0.5;
    const maxW = Math.min(treeH * 0.42, w * 0.455);
    const N = 4;
    const tierH = treeH * 0.285, step = treeH * 0.215, toothBase = treeH * 0.075;
    const topY = groundY - (3 * step + tierH + toothBase);   // 最低的枝尖正好落在雪线上

    const tiers = [];
    for (let k = 0; k < N; k++) {
      const apexY = topY + k * step;
      const bottomY = apexY + tierH;
      const halfW = maxW * (k + 1) / N * 0.97;
      const teeth = 6 + k * 2;
      const tooth = toothBase * (0.85 + 0.3 * ((k * 29) % 6) / 6);
      tiers.push({ k, apexY, bottomY, halfW, teeth, tooth });
    }

    // 彩灯：每层枝条下沿的锯齿边
    const pal = [[255, 92, 92], [255, 198, 84], [122, 220, 255], [255, 146, 224], [176, 255, 156], [255, 244, 210]];
    const bulbs = [];
    let bi = 0;
    for (const tr of tiers) {
      for (let j = 0; j <= tr.teeth; j++) {
        const x = cx - tr.halfW + 2 * tr.halfW * (j / tr.teeth);
        const tip = (j % 2 === 1);
        const y = tip ? tr.bottomY + tr.tooth * 0.82 : tr.bottomY - tr.tooth * 0.05;
        bulbs.push({ x, y, i: bi++, c: pal[bi % pal.length], ph: bi * 0.83 });
      }
    }

    // 挂饰球
    const rnd = mulberry32(20261230);
    const oc = ['#e8453c', '#f7c948', '#4fc3f7', '#ff8bd0', '#a3e564', '#f5f7fa', '#ff7a45'];
    const orn = [];
    for (let i = 0; i < 20; i++) {
      const tr = tiers[Math.floor(rnd() * tiers.length)];
      const v = 0.16 + rnd() * 0.66;
      const y = tr.apexY + (tr.bottomY - tr.apexY) * v;
      const hw = halfWidthAt(tr, v);
      const x = cx + (rnd() * 2 - 1) * hw * 0.72;
      orn.push({ i, x, y, r: treeH * 0.019 * (0.8 + 0.55 * rnd()), c: oc[i % oc.length], ph: rnd() * TAU });
    }

    // 星星 / 雪花 / 星屑
    const srnd = mulberry32(4242);
    const stars = [];
    for (let i = 0; i < 130; i++) {
      stars.push({
        x: srnd() * w, y: srnd() * h * 0.82, r: 0.5 + srnd() * 1.5,
        ph: srnd() * TAU, sp: 0.5 + srnd() * 2.2, a: 0.25 + srnd() * 0.75,
      });
    }
    const frnd = mulberry32(991);
    const flakes = [];
    for (let i = 0; i < 110; i++) {
      const near = i % 3 === 0;
      flakes.push({
        x: frnd() * w, y: frnd() * h, r: near ? 1.7 + frnd() * 1.9 : 0.7 + frnd() * 1.1,
        sp: (near ? 0.20 : 0.10) * (0.7 + frnd() * 0.7), ph: frnd() * TAU,
        sw: 6 + frnd() * 22, near, a: 0.35 + frnd() * 0.6,
      });
    }
    const prnd = mulberry32(77);
    const sparks = [];
    for (let i = 0; i < 46; i++) {
      sparks.push({ x: cx + (prnd() * 2 - 1) * maxW * 1.05, ph: prnd(), sp: 0.5 + prnd() * 0.9, r: 0.8 + prnd() * 1.7 });
    }

    // 远处的几棵小杉树，制造纵深
    const drnd = mulberry32(31337);
    const far = [];
    for (let i = 0; i < 9; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const x = clamp(cx + side * (w * (0.19 + drnd() * 0.27)) + (drnd() - 0.5) * w * 0.08, w * 0.03, w * 0.97);
      const hh = h * (0.06 + drnd() * 0.08);
      far.push({
        x, base: groundY - h * 0.012 * drnd(), hh,
        w: hh * (0.34 + drnd() * 0.16), ph: drnd() * TAU,
      });
    }

    return { w, h, dpr, treeH, baseY, groundY, cx, maxW, topY, tiers, bulbs, orn, stars, flakes, sparks, far };
  }

  /* ------------------------------------------------------- tree artwork */
  function tierPath(c, tr) {
    const { apexY, bottomY, halfW, teeth, tooth } = tr;
    const hh = bottomY - apexY;
    c.beginPath();
    c.moveTo(L.cx, apexY);
    c.bezierCurveTo(L.cx - halfW * 0.42, apexY + hh * 0.40, L.cx - halfW * 0.92, apexY + hh * 0.74, L.cx - halfW, bottomY - tooth * 0.12);
    for (let j = 0; j <= teeth; j++) {
      const x = L.cx - halfW + 2 * halfW * (j / teeth);
      const tip = (j % 2 === 1);
      const y = tip ? bottomY + tooth * (0.72 + 0.28 * ((j * 7) % 4) / 3) : bottomY;
      c.lineTo(x, y);
    }
    c.bezierCurveTo(L.cx + halfW * 0.92, apexY + hh * 0.74, L.cx + halfW * 0.42, apexY + hh * 0.40, L.cx, apexY);
    c.closePath();
  }

  function buildTreeLayer() {
    const cv = document.createElement('canvas');
    cv.width = Math.round(L.w * L.dpr);
    cv.height = Math.round(L.h * L.dpr);
    const c = cv.getContext('2d');
    c.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);

    // 树干
    const tw = L.treeH * 0.05;
    const tg = c.createLinearGradient(L.cx - tw, 0, L.cx + tw, 0);
    tg.addColorStop(0, '#4a3324');
    tg.addColorStop(0.45, '#6b4a30');
    tg.addColorStop(1, '#33231a');
    c.fillStyle = tg;
    c.fillRect(L.cx - tw, L.baseY - L.treeH * 0.035, tw * 2, L.treeH * 0.036);
    c.fillStyle = 'rgba(255,255,255,.5)';
    c.fillRect(L.cx - tw, L.baseY - L.treeH * 0.035, tw * 2, L.treeH * 0.007);

    L.tiers.forEach((tr) => {
      const hh = tr.bottomY - tr.apexY;
      const g = c.createLinearGradient(0, tr.apexY, 0, tr.bottomY + tr.tooth);
      g.addColorStop(0, '#57b06a');
      g.addColorStop(0.32, '#2d8148');
      g.addColorStop(0.72, '#17603a');
      g.addColorStop(1, '#0b3b25');
      c.fillStyle = g;
      tierPath(c, tr);
      c.fill();

      // 针叶质感
      c.save();
      tierPath(c, tr);
      c.clip();
      const rnd = mulberry32(1000 + tr.k * 137);
      c.lineCap = 'round';
      for (let i = 0; i < 320; i++) {
        const x = L.cx - tr.halfW + 2 * tr.halfW * rnd();
        const y = tr.apexY + (hh + tr.tooth) * rnd();
        const ang = Math.atan2(y - tr.apexY, x - L.cx);
        const len = 3 + rnd() * 8;
        c.strokeStyle = rnd() > 0.55
          ? `rgba(168,238,178,${0.05 + rnd() * 0.09})`
          : `rgba(4,42,24,${0.06 + rnd() * 0.12})`;
        c.lineWidth = 0.8 + rnd() * 1.1;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len * 0.7);
        c.stroke();
      }
      // 横向枝条暗纹
      for (let b = 0; b < 3; b++) {
        const v = 0.28 + b * 0.24;
        const y = tr.apexY + hh * v;
        const hw = halfWidthAt(tr, v);
        c.strokeStyle = 'rgba(3,32,20,.22)';
        c.lineWidth = L.treeH * 0.012;
        c.beginPath();
        c.moveTo(L.cx - hw * 0.95, y);
        c.quadraticCurveTo(L.cx, y + hh * 0.07, L.cx + hw * 0.95, y);
        c.stroke();
      }
      // 顶缘受光
      c.strokeStyle = 'rgba(190,255,205,.22)';
      c.lineWidth = 2.2;
      c.beginPath();
      c.moveTo(L.cx, tr.apexY + 1);
      c.bezierCurveTo(L.cx - tr.halfW * 0.42, tr.apexY + hh * 0.40, L.cx - tr.halfW * 0.92, tr.apexY + hh * 0.74, L.cx - tr.halfW, tr.bottomY - tr.tooth * 0.12);
      c.stroke();
      c.restore();

      // 枝尖积雪
      const srnd = mulberry32(500 + tr.k * 31);
      for (let j = 0; j <= tr.teeth; j++) {
        if (j % 2 !== 1) continue;
        const x = L.cx - tr.halfW + 2 * tr.halfW * (j / tr.teeth);
        const y = tr.bottomY + tr.tooth * (0.72 + 0.28 * ((j * 7) % 4) / 3);
        c.fillStyle = `rgba(232,244,255,${0.5 + srnd() * 0.4})`;
        c.beginPath();
        c.ellipse(x, y, tr.halfW * 0.055 * (0.7 + srnd() * 0.6), tr.tooth * 0.16, 0, 0, TAU);
        c.fill();
      }
    });

    // 树下的礼物盒
    const gifts = [
      { x: L.cx - L.treeH * 0.115, w: L.treeH * 0.105, h: L.treeH * 0.075, a: '#c9384a', b: '#e96a74', rb: '#ffd97a' },
      { x: L.cx + L.treeH * 0.095, w: L.treeH * 0.09, h: L.treeH * 0.062, a: '#2f8f5b', b: '#4cb87c', rb: '#ffe9a8' },
      { x: L.cx + L.treeH * 0.012, w: L.treeH * 0.115, h: L.treeH * 0.05, a: '#3a63c4', b: '#6589e2', rb: '#ffd97a' },
    ];
    for (const g of gifts) {
      const gy = L.baseY - g.h * 0.85;
      // 盒身
      const gg = c.createLinearGradient(g.x - g.w * 0.5, 0, g.x + g.w * 0.5, 0);
      gg.addColorStop(0, g.a);
      gg.addColorStop(0.42, g.b);
      gg.addColorStop(1, g.a);
      c.fillStyle = gg;
      c.fillRect(g.x - g.w * 0.5, gy, g.w, g.h);
      // 盒盖
      c.fillStyle = g.b;
      c.fillRect(g.x - g.w * 0.56, gy - g.h * 0.22, g.w * 1.12, g.h * 0.24);
      c.fillStyle = 'rgba(255,255,255,.22)';
      c.fillRect(g.x - g.w * 0.56, gy - g.h * 0.22, g.w * 1.12, g.h * 0.06);
      // 缎带
      c.fillStyle = g.rb;
      c.fillRect(g.x - g.w * 0.07, gy - g.h * 0.22, g.w * 0.14, g.h * 1.02);
      c.fillRect(g.x - g.w * 0.5, gy + g.h * 0.32, g.w, g.h * 0.16);
      // 蝴蝶结
      c.beginPath();
      c.ellipse(g.x - g.w * 0.13, gy - g.h * 0.34, g.w * 0.12, g.h * 0.14, -0.35, 0, TAU);
      c.ellipse(g.x + g.w * 0.13, gy - g.h * 0.34, g.w * 0.12, g.h * 0.14, 0.35, 0, TAU);
      c.fill();
      c.beginPath();
      c.arc(g.x, gy - g.h * 0.30, g.w * 0.055, 0, TAU);
      c.fill();
    }

    return cv;
  }

  /* ------------------------------------------------------------ drawing */
  function drawSky(m) {
    const { w, h } = L;
    const top = mixRGB([7, 13, 36], [11, 7, 40], [9, 11, 33], m);
    const mid = mixRGB([13, 30, 58], [38, 16, 70], [48, 26, 58], m);
    const bot = mixRGB([23, 50, 74], [78, 30, 92], [140, 70, 60], m);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, rgb(top, 1));
    g.addColorStop(0.55, rgb(mid, 1));
    g.addColorStop(1, rgb(bot, 1));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  function drawStars(time, m) {
    const { w, h } = L;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const boost = 0.7 + 0.55 * m.f + 0.3 * m.e;
    for (const s of L.stars) {
      const tw = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(time * s.sp + s.ph), 2);
      const a = s.a * tw * boost;
      if (a < 0.02) continue;
      ctx.fillStyle = `rgba(210,232,255,${a})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, TAU);
      ctx.fill();
      if (s.r > 1.5 && tw > 0.75) {
        ctx.fillStyle = `rgba(255,244,214,${a * 0.5})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r * 2.6, 0, TAU);
        ctx.fill();
      }
    }
    // 月亮
    const mx = w * 0.80, my = h * 0.13, mr = Math.min(w, h) * 0.045;
    const mg = ctx.createRadialGradient(mx, my, mr * 0.2, mx, my, mr * 6);
    mg.addColorStop(0, `rgba(255,246,220,${0.30 + 0.12 * m.e})`);
    mg.addColorStop(1, 'rgba(255,246,220,0)');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(mx, my, mr * 6, 0, TAU);
    ctx.fill();
    const disc = ctx.createRadialGradient(mx - mr * 0.3, my - mr * 0.3, mr * 0.1, mx, my, mr);
    disc.addColorStop(0, 'rgba(255,253,240,.95)');
    disc.addColorStop(1, 'rgba(226,232,255,.55)');
    ctx.fillStyle = disc;
    ctx.beginPath();
    ctx.arc(mx, my, mr, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawAurora(time, m) {
    const { w, h } = L;
    const ac = segClock(time, SEG.aurora);
    const c1 = mixRGB([56, 220, 178], [232, 84, 224], [255, 196, 118], m);
    const c2 = mixRGB([80, 150, 255], [140, 96, 255], [255, 150, 210], m);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let band = 0; band < 3; band++) {
      const baseY = h * (0.10 + band * 0.075);
      const amp = h * (0.035 + band * 0.012);
      const bandH = h * (0.10 + band * 0.03);
      const alpha = (0.16 + 0.16 * m.f + 0.12 * m.e) * (1 - band * 0.22);
      ctx.beginPath();
      for (let x = -20; x <= w + 20; x += 10) {
        const y = baseY + Math.sin(x * 0.0055 + ac * (1 + band * 0.3) + band * 2.1) * amp
                        + Math.sin(x * 0.013 - ac * 0.7 + band) * amp * 0.4;
        x === -20 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      for (let x = w + 20; x >= -20; x -= 10) {
        const y = baseY + Math.sin(x * 0.0055 + ac * (1 + band * 0.3) + band * 2.1) * amp
                        + Math.sin(x * 0.013 - ac * 0.7 + band) * amp * 0.4
                        + bandH * (0.75 + 0.25 * Math.sin(x * 0.004 + ac + band));
        ctx.lineTo(x, y);
      }
      ctx.closePath();
      const g = ctx.createLinearGradient(0, baseY - amp, 0, baseY + bandH + amp);
      g.addColorStop(0, rgb(band % 2 ? c2 : c1, 0));
      g.addColorStop(0.45, rgb(band % 2 ? c2 : c1, alpha));
      g.addColorStop(1, rgb(band % 2 ? c1 : c2, 0));
      ctx.fillStyle = g;
      ctx.fill();
    }
    ctx.restore();
  }

  function drawGround(m, pulse, lightLevel) {
    const { w, h, cx, baseY } = L;
    // 远处雪坡
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, h * 0.84);
    for (let x = 0; x <= w; x += w / 10) ctx.lineTo(x, h * 0.80 + Math.sin(x * 0.006 + 1.3) * h * 0.028);
    ctx.lineTo(w, h);
    ctx.closePath();
    const hg = ctx.createLinearGradient(0, h * 0.76, 0, h);
    hg.addColorStop(0, 'rgba(96,124,168,.55)');
    hg.addColorStop(1, 'rgba(40,58,92,.85)');
    ctx.fillStyle = hg;
    ctx.fill();
    ctx.restore();

    // 近处雪地
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, h * 0.90);
    for (let x = 0; x <= w; x += w / 14) ctx.lineTo(x, h * 0.895 + Math.sin(x * 0.008 + 0.4) * h * 0.018);
    ctx.lineTo(w, h);
    ctx.closePath();
    const sg = ctx.createLinearGradient(0, h * 0.86, 0, h);
    sg.addColorStop(0, 'rgba(214,232,255,.95)');
    sg.addColorStop(0.5, 'rgba(176,203,240,.95)');
    sg.addColorStop(1, 'rgba(120,150,200,.95)');
    ctx.fillStyle = sg;
    ctx.fill();

    // 树脚接触阴影
    ctx.save();
    ctx.fillStyle = 'rgba(18,32,58,.38)';
    ctx.beginPath();
    ctx.ellipse(cx, baseY - L.treeH * 0.006, L.treeH * 0.30, L.treeH * 0.042, 0, 0, TAU);
    ctx.fill();
    ctx.restore();

    // 树脚光晕
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const gr = L.treeH * (0.85 + 0.1 * pulse);
    const g = ctx.createRadialGradient(cx, baseY, 0, cx, baseY, gr);
    const warm = m.e;
    g.addColorStop(0, `rgba(${255},${200 + 40 * warm},${130},${0.30 * lightLevel})`);
    g.addColorStop(0.45, `rgba(${120},${180},${255},${0.10 * lightLevel})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx, baseY, gr, gr * 0.42, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawFarTrees(time, m, bell) {
    if (!L.far) return;
    ctx.save();
    for (const f of L.far) {
      for (let k = 0; k < 3; k++) {
        const q = k / 3;
        const yb = f.base - f.hh * q * 0.58;
        const yt = yb - f.hh * (0.44 - q * 0.08);
        const hw = f.w * (0.42 + q * 0.58);
        ctx.beginPath();
        ctx.moveTo(f.x, yt);
        ctx.lineTo(f.x + hw, yb);
        ctx.lineTo(f.x - hw, yb);
        ctx.closePath();
        ctx.fillStyle = `rgba(13,32,45,${0.88 - q * 0.06})`;
        ctx.fill();
        ctx.fillStyle = 'rgba(150,190,225,.10)';
        ctx.beginPath();
        ctx.moveTo(f.x, yt);
        ctx.lineTo(f.x + hw * 0.35, yb);
        ctx.lineTo(f.x - hw * 0.2, yb);
        ctx.closePath();
        ctx.fill();
      }
      // 远处的几点灯火
      const n = 4;
      for (let i = 0; i < n; i++) {
        const px = f.x + (i % 2 ? 1 : -1) * f.w * (0.18 + 0.22 * ((i * 3) % 3));
        const py = f.base - f.hh * (0.22 + 0.5 * (i / n));
        const tw = 0.45 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin(time * 1.6 + f.ph + i), 2);
        const a = (0.25 + 0.55 * m.f + 0.3 * m.e) * tw + bell.env * 0.3;
        ctx.fillStyle = `rgba(255,206,132,${Math.min(0.95, a)})`;
        ctx.beginPath();
        ctx.arc(px, py, Math.max(0.9, f.hh * 0.012), 0, TAU);
        ctx.fill();
        ctx.fillStyle = `rgba(255,190,120,${Math.min(0.5, a * 0.25)})`;
        ctx.beginPath();
        ctx.arc(px, py, Math.max(2.2, f.hh * 0.045), 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawBulbs(time, m, bell, beat) {
    const N = L.bulbs.length;
    const target = bell.idx >= 0 ? (bell.idx * 11) % N : -1;
    const flash = bell.env;
    const base = 0.22 + 0.28 * m.f + 0.16 * m.e;
    const gold = m.e;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    // 光晕
    for (const b of L.bulbs) {
      let lit = base + 0.16 * (0.5 + 0.5 * Math.sin(time * 2.0 + b.ph)) * (0.45 + m.f);
      lit += 0.07 * Math.exp(-beat.since / 0.16);
      if (target >= 0) {
        const d = Math.abs(b.i - target);
        lit += flash * Math.exp(-d / 1.6) * 0.85;
      }
      lit = clamp(lit, 0, 1.6);
      const col = [
        lerp(b.c[0], 255, gold), lerp(b.c[1], 214, gold), lerp(b.c[2], 150, gold),
      ];
      const r = L.treeH * 0.010;
      const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, r * 4.2);
      g.addColorStop(0, rgb(col, 0.55 * lit));
      g.addColorStop(0.35, rgb(col, 0.22 * lit));
      g.addColorStop(1, rgb(col, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(b.x, b.y, r * 4.2, 0, TAU);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    // 灯珠
    for (const b of L.bulbs) {
      let lit = base + 0.16 * (0.5 + 0.5 * Math.sin(time * 2.0 + b.ph)) * (0.45 + m.f);
      lit += 0.07 * Math.exp(-beat.since / 0.16);
      if (target >= 0) {
        const d = Math.abs(b.i - target);
        lit += flash * Math.exp(-d / 1.6) * 0.85;
      }
      lit = clamp(lit, 0, 1.4);
      const col = [
        lerp(b.c[0], 255, gold), lerp(b.c[1], 214, gold), lerp(b.c[2], 150, gold),
      ];
      const r = L.treeH * 0.0088 * (0.85 + 0.3 * lit);
      ctx.fillStyle = rgb(col, 0.35 + 0.6 * lit);
      ctx.beginPath();
      ctx.arc(b.x, b.y, r, 0, TAU);
      ctx.fill();
      ctx.fillStyle = `rgba(255,255,255,${0.35 + 0.45 * lit})`;
      ctx.beginPath();
      ctx.arc(b.x - r * 0.3, b.y - r * 0.3, r * 0.36, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawOrnaments(time, m, bell, beat) {
    const N = L.orn.length;
    const target = bell.idx >= 0 ? (bell.idx * 7 + 3) % N : -1;
    const flash = bell.env;
    for (const o of L.orn) {
      let lit = 0.35 + 0.4 * m.f + 0.25 * m.e;
      lit += 0.06 * Math.exp(-beat.since / 0.14);
      if (target >= 0 && o.i === target) lit += flash * 0.85;
      const bob = Math.sin(time * 1.5 + o.ph) * L.treeH * 0.004;
      const x = o.x, y = o.y + bob;
      const r = o.r;
      // 挂绳
      ctx.strokeStyle = 'rgba(240,240,230,.45)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(x, y - r * 1.1);
      ctx.lineTo(x, y - r * 2.2);
      ctx.stroke();
      // 金帽
      ctx.fillStyle = 'rgba(226,196,120,.9)';
      ctx.fillRect(x - r * 0.42, y - r * 1.35, r * 0.84, r * 0.45);
      // 球体
      const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r * 1.15);
      g.addColorStop(0, o.c);
      g.addColorStop(0.55, o.c);
      g.addColorStop(1, 'rgba(0,0,0,.55)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
      // 高光
      ctx.fillStyle = `rgba(255,255,255,${0.35 + 0.4 * lit})`;
      ctx.beginPath();
      ctx.ellipse(x - r * 0.34, y - r * 0.36, r * 0.26, r * 0.17, -0.6, 0, TAU);
      ctx.fill();
      // 铃光
      if (lit > 0.8) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const hg = ctx.createRadialGradient(x, y, 0, x, y, r * 3.4);
        hg.addColorStop(0, `rgba(255,236,180,${(lit - 0.8) * 0.5})`);
        hg.addColorStop(1, 'rgba(255,236,180,0)');
        ctx.fillStyle = hg;
        ctx.beginPath();
        ctx.arc(x, y, r * 3.4, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  function drawStar(time, m, beat) {
    const { cx, topY, treeH } = L;
    const x = cx, y = topY - treeH * 0.028;
    const base = treeH * 0.052;
    const pulse = Math.exp(-beat.since / 0.22) * (beat.accent ? 1 : 0.45);
    const r = base * (1 + 0.16 * pulse + 0.1 * m.e);
    const rot = Math.sin(time * 0.7) * 0.09 + beat.pos * 0.02;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    // 光晕
    ctx.globalCompositeOperation = 'lighter';
    const gl = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 5);
    const ga = 0.22 + 0.35 * pulse + 0.2 * m.e;
    gl.addColorStop(0, `rgba(255,240,196,${ga})`);
    gl.addColorStop(1, 'rgba(255,210,140,0)');
    ctx.fillStyle = gl;
    ctx.beginPath();
    ctx.arc(0, 0, r * 5, 0, TAU);
    ctx.fill();
    // 射线
    if (pulse > 0.05) {
      ctx.strokeStyle = `rgba(255,246,214,${pulse * 0.75})`;
      ctx.lineWidth = Math.max(1, r * 0.1);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + time * 0.25;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r * 1.3, Math.sin(a) * r * 1.3);
        ctx.lineTo(Math.cos(a) * r * (2.2 + pulse * 1.6), Math.sin(a) * r * (2.2 + pulse * 1.6));
        ctx.stroke();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    // 星体
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const rr = i % 2 === 0 ? r : r * 0.44;
      const px = Math.cos(a) * rr, py = Math.sin(a) * rr;
      i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
    }
    ctx.closePath();
    const g = ctx.createRadialGradient(-r * 0.25, -r * 0.3, r * 0.1, 0, 0, r);
    g.addColorStop(0, '#fffdf0');
    g.addColorStop(0.5, '#ffe08a');
    g.addColorStop(1, '#e5a33c');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,250,220,.85)';
    ctx.lineWidth = Math.max(0.8, r * 0.07);
    ctx.stroke();
    ctx.restore();
  }

  function drawSparks(time, m) {
    if (m.f < 0.02 && m.e < 0.02) return;
    const clockS = segClock(time, SEG.spark);
    const a = 0.35 * m.f + 0.45 * m.e;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const s of L.sparks) {
      const k = (clockS * s.sp + s.ph) % 1;
      const y = L.baseY - k * L.treeH * 1.15;
      const x = s.x + Math.sin(k * 6 + s.ph) * L.treeH * 0.03;
      const al = a * Math.sin(k * Math.PI) * 0.9;
      if (al <= 0.01) continue;
      const g = ctx.createRadialGradient(x, y, 0, x, y, s.r * 4);
      g.addColorStop(0, `rgba(255,236,190,${al})`);
      g.addColorStop(1, 'rgba(255,236,190,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, s.r * 4, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawSnow(time, m) {
    const { w, h } = L;
    const sc = segClock(time, SEG.snow);
    const density = 0.35 + 0.65 * m.f + 0.2 * m.e;
    ctx.save();
    for (const f of L.flakes) {
      const y = ((f.y + sc * f.sp * h) % h);
      const x = f.x + Math.sin(time * (0.5 + f.sp) + f.ph) * f.sw;
      const a = f.a * density * (f.near ? 0.9 : 0.55);
      if (a <= 0.02) continue;
      ctx.fillStyle = `rgba(238,246,255,${a})`;
      ctx.beginPath();
      ctx.arc(x, y, f.r, 0, TAU);
      ctx.fill();
      if (f.near) {
        ctx.fillStyle = `rgba(238,246,255,${a * 0.3})`;
        ctx.beginPath();
        ctx.arc(x, y, f.r * 2.4, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawVignette(m) {
    const { w, h } = L;
    const g = ctx.createRadialGradient(w * 0.5, h * 0.45, Math.min(w, h) * 0.25, w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, `rgba(0,0,0,${0.42 + 0.1 * m.e})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  /* ------------------------------------------------------------- frame */
  function draw(time) {
    const m = sectionMix(time);
    const beat = beatAt(time);
    const bell = bellAt(time);
    const beatPulse = Math.exp(-beat.since / 0.17);
    const accentPulse = beat.accent ? Math.exp(-beat.since / 0.34) : 0;

    ctx.clearRect(0, 0, L.w, L.h);
    drawSky(m);
    drawStars(time, m);
    drawAurora(time, m);

    const lightLevel = 0.45 + 0.55 * m.f + 0.35 * m.e;
    drawGround(m, beatPulse + accentPulse, lightLevel);
    drawFarTrees(time, m, bell);

    // 整棵树：重拍驱动伸缩与摆动
    const scale = 1 + (0.016 + 0.012 * m.f) * beatPulse + 0.026 * accentPulse;
    const swayAmp = (0.006 + 0.009 * m.f);
    const sway = swayAmp * Math.sin(Math.PI * beat.pos) + accentPulse * 0.006;

    ctx.save();
    ctx.translate(L.cx, L.baseY);
    ctx.rotate(sway);
    ctx.scale(scale, scale);
    ctx.translate(-L.cx, -L.baseY);   // 回到画布绝对坐标，内部绘制仍用绝对坐标

    ctx.drawImage(treeLayer, 0, 0, L.w, L.h);
    drawBulbs(time, m, bell, beat);
    drawOrnaments(time, m, bell, beat);
    drawStar(time, m, beat);
    ctx.restore();

    drawSparks(time, m);
    drawSnow(time, m);
    drawVignette(m);

    // 收束段：整体暖光
    if (m.e > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(L.cx, L.baseY - L.treeH * 0.45, 0, L.cx, L.baseY - L.treeH * 0.45, L.treeH * 1.5);
      g.addColorStop(0, `rgba(255,206,130,${0.16 * m.e})`);
      g.addColorStop(1, 'rgba(255,180,100,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, L.w, L.h);
      ctx.restore();
    }
  }

  /* --------------------------------------------------------------- ui */
  const SECTION_NAMES = { opening: '开场', faster: '加速', ending: '收束' };
  function sectionName(time) {
    const s = CUE.sections;
    if (time < s.faster) return SECTION_NAMES.opening;
    if (time < s.ending) return SECTION_NAMES.faster;
    return SECTION_NAMES.ending;
  }
  function buildBeatDots() {
    beatsEl.textContent = '';
    CUE.beats.forEach((b) => {
      const d = document.createElement('span');
      d.className = 'dot' + (ACCENT.has(+b.toFixed(3)) ? ' acc' : '');
      beatsEl.appendChild(d);
    });
    dots = Array.from(beatsEl.children);
  }
  let dots = [];
  let lastBeat = -2;
  let lastSeekValue = '';
  let lastDrawnT = -1;

  function updateUI(time) {
    if (!dragging) {
      const sv = String(Math.min(time, CUE.duration));
      if (sv !== lastSeekValue) { seek.value = sv; lastSeekValue = sv; }
    }
    const txt = time.toFixed(1) + ' / ' + CUE.duration.toFixed(1) + 's';
    if (clock.textContent !== txt) clock.textContent = txt;
    const sn = sectionName(time);
    if (sectionEl.textContent !== sn) sectionEl.textContent = sn;
    greetEl.classList.toggle('show', time >= CUE.sections.ending - 0.15);

    const bi = beatAt(time).i;
    if (bi !== lastBeat) {
      if (dots[lastBeat]) dots[lastBeat].classList.remove('on');
      if (dots[bi]) dots[bi].classList.add('on');
      lastBeat = bi;
    }
  }

  /* ------------------------------------------------------------- loop */
  function frame(now) {
    now /= 1000;
    if (playing) {
      const at = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
      if (lastWall === 0) {
        t = at;
      } else {
        const dt = Math.min(0.12, now - lastWall);
        t += dt * (audio.playbackRate || 1);
        const diff = at - t;
        if (Math.abs(diff) > 0.22) t = at;      // 大偏差直接对齐
        else t += diff * 0.08;                 // 小偏差缓慢贴合
      }
      if (t > CUE.duration) t = CUE.duration;
    }
    lastWall = now;
    // 画面是 t 的纯函数：暂停时 t 不变，画布保持静止
    if (playing || t !== lastDrawnT) { draw(t); lastDrawnT = t; }
    updateUI(t);
    requestAnimationFrame(frame);
  }

  /* ----------------------------------------------------------- events */
  function setAudioTime(v) {
    try {
      if (audio.readyState > 0) audio.currentTime = v;
    } catch (e) { /* 元数据未就绪时忽略 */ }
  }

  function setPlayLabel() {
    const ended = t >= CUE.duration - 0.03 && audio.paused;
    playBtn.textContent = playing ? '暂停' : (ended ? '重播' : '播放');
    playBtn.setAttribute('aria-pressed', playing ? 'true' : 'false');
  }

  async function toggle() {
    if (audio.paused) {
      if (t >= CUE.duration - 0.03 || (Number.isFinite(audio.currentTime) && audio.currentTime >= CUE.duration - 0.03)) {
        setAudioTime(0);          // 重播从零开始
        t = 0;
        lastWall = 0;
      }
      try { await audio.play(); } catch (e) { /* 等待用户手势 */ }
    } else {
      audio.pause();
    }
  }

  playBtn.addEventListener('click', toggle);
  audio.addEventListener('play', () => { playing = true; lastWall = 0; t = Number.isFinite(audio.currentTime) ? audio.currentTime : t; setPlayLabel(); });
  audio.addEventListener('pause', () => { playing = false; t = Number.isFinite(audio.currentTime) ? audio.currentTime : t; lastWall = 0; setPlayLabel(); });
  audio.addEventListener('ended', () => { playing = false; t = CUE.duration; lastWall = 0; draw(t); setPlayLabel(); });
  audio.addEventListener('loadedmetadata', () => {
    // 时间轴以 cue-sheet 为准；音频若略有出入则仍以秒为单位对齐
    seek.max = String(CUE.duration);
  });

  seek.addEventListener('pointerdown', () => { dragging = true; });
  seek.addEventListener('input', () => {
    const v = Number(seek.value);
    t = v;
    setAudioTime(v);
    lastWall = 0;
    draw(t);          // 立刻画出该时刻的画面
    updateUI(t);
  });
  const endDrag = () => { dragging = false; };
  seek.addEventListener('pointerup', endDrag);
  seek.addEventListener('pointercancel', endDrag);
  seek.addEventListener('change', endDrag);
  seek.addEventListener('blur', endDrag);
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);

  // 键盘：方向键以 0.25 秒 / PageUp 2 秒跳转，Home/End 跳到首尾
  seek.addEventListener('keydown', (e) => {
    const v = Number(seek.value);
    let nv = null;
    switch (e.key) {
      case 'ArrowLeft': case 'ArrowDown': nv = v - 0.25; break;
      case 'ArrowRight': case 'ArrowUp': nv = v + 0.25; break;
      case 'PageDown': nv = v - 2; break;
      case 'PageUp': nv = v + 2; break;
      case 'Home': nv = 0; break;
      case 'End': nv = CUE.duration; break;
      default: return;
    }
    e.preventDefault();
    nv = clamp(nv, 0, CUE.duration);
    seek.value = String(nv);
    t = nv;
    setAudioTime(nv);
    lastWall = 0;
    draw(t);
    updateUI(t);
  });

  document.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && (e.target === document.body || e.target === document.documentElement)) {
      e.preventDefault();
      toggle();
    }
  });

  /* ----------------------------------------------------------- resize */
  function resize() {
    const w = Math.max(240, stage.clientWidth || Math.round(stage.getBoundingClientRect().width));
    const h = Math.max(260, stage.clientHeight || Math.round(stage.getBoundingClientRect().height));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    L = buildLayout(w, h, dpr);
    treeLayer = buildTreeLayer();
    draw(t);
  }

  if (window.ResizeObserver) new ResizeObserver(() => resize()).observe(stage);
  window.addEventListener('resize', resize);

  /* ------------------------------------------------------------- boot */
  buildBeatDots();
  resize();
  setPlayLabel();
  updateUI(0);
  requestAnimationFrame(frame);

  // 若通过 http(s) 提供页面，则用真实的 cue-sheet.json 覆盖内置时间表
  if (location.protocol !== 'file:') {
    fetch('data:application/json,%7B%0A%20%20%22duration%22%3A%2019%2C%0A%20%20%22beats%22%3A%20%5B%0A%20%20%20%200.4%2C%0A%20%20%20%201.06%2C%0A%20%20%20%201.72%2C%0A%20%20%20%202.38%2C%0A%20%20%20%203.04%2C%0A%20%20%20%203.7%2C%0A%20%20%20%204.36%2C%0A%20%20%20%205.02%2C%0A%20%20%20%205.68%2C%0A%20%20%20%206.34%2C%0A%20%20%20%207.0%2C%0A%20%20%20%207.66%2C%0A%20%20%20%208.4%2C%0A%20%20%20%208.88%2C%0A%20%20%20%209.36%2C%0A%20%20%20%209.84%2C%0A%20%20%20%2010.32%2C%0A%20%20%20%2010.8%2C%0A%20%20%20%2011.28%2C%0A%20%20%20%2011.76%2C%0A%20%20%20%2012.24%2C%0A%20%20%20%2012.72%2C%0A%20%20%20%2013.2%2C%0A%20%20%20%2013.68%2C%0A%20%20%20%2014.16%2C%0A%20%20%20%2014.64%2C%0A%20%20%20%2015.12%2C%0A%20%20%20%2015.6%2C%0A%20%20%20%2016.08%2C%0A%20%20%20%2016.56%0A%20%20%5D%2C%0A%20%20%22accents%22%3A%20%5B%0A%20%20%20%200.4%2C%0A%20%20%20%203.04%2C%0A%20%20%20%205.68%2C%0A%20%20%20%208.4%2C%0A%20%20%20%2010.32%2C%0A%20%20%20%2012.24%2C%0A%20%20%20%2014.16%2C%0A%20%20%20%2016.08%0A%20%20%5D%2C%0A%20%20%22bells%22%3A%20%5B%0A%20%20%20%201.39%2C%0A%20%20%20%202.71%2C%0A%20%20%20%204.03%2C%0A%20%20%20%205.35%2C%0A%20%20%20%206.67%2C%0A%20%20%20%207.99%2C%0A%20%20%20%209.12%2C%0A%20%20%20%2010.08%2C%0A%20%20%20%2011.04%2C%0A%20%20%20%2012.0%2C%0A%20%20%20%2012.96%2C%0A%20%20%20%2013.92%2C%0A%20%20%20%2014.88%2C%0A%20%20%20%2015.84%2C%0A%20%20%20%2016.8%0A%20%20%5D%2C%0A%20%20%22sections%22%3A%20%7B%0A%20%20%20%20%22opening%22%3A%200%2C%0A%20%20%20%20%22faster%22%3A%208.4%2C%0A%20%20%20%20%22ending%22%3A%2017.35%0A%20%20%7D%0A%7D%0A')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        if (Array.isArray(d.beats) && d.beats.length) CUE.beats = d.beats.map(Number);
        if (Array.isArray(d.accents)) CUE.accents = d.accents.map(Number);
        if (Array.isArray(d.bells)) CUE.bells = d.bells.map(Number);
        if (d.sections) CUE.sections = { ...CUE.sections, ...d.sections };
        if (typeof d.duration === 'number' && d.duration > 0) {
          CUE.duration = d.duration;
          seek.max = String(CUE.duration);
        }
        ACCENT = new Set(CUE.accents.map((v) => +v.toFixed(3)));
        SEG.snow[1].start = CUE.sections.faster;
        SEG.snow[2].start = CUE.sections.ending;
        SEG.aurora[1].start = CUE.sections.faster;
        SEG.aurora[2].start = CUE.sections.ending;
        SEG.spark[1].start = CUE.sections.faster;
        SEG.spark[2].start = CUE.sections.ending;
        buildBeatDots();
        draw(t);
      })
      .catch(() => {});
  }
})();
