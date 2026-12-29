(() => {
  'use strict';

  // ---------- 音乐时间表（内联自 cue-sheet.json，单位：秒）----------
  const DURATION = 19;
  const BEATS = [0.4, 1.06, 1.72, 2.38, 3.04, 3.7, 4.36, 5.02, 5.68, 6.34, 7.0, 7.66, 8.4, 8.88, 9.36, 9.84, 10.32, 10.8, 11.28, 11.76, 12.24, 12.72, 13.2, 13.68, 14.16, 14.64, 15.12, 15.6, 16.08, 16.56];
  const ACCENTS = [0.4, 3.04, 5.68, 8.4, 10.32, 12.24, 14.16, 16.08];
  const BELLS = [1.39, 2.71, 4.03, 5.35, 6.67, 7.99, 9.12, 10.08, 11.04, 12.0, 12.96, 13.92, 14.88, 15.84, 16.8];
  const SECTIONS = { opening: 0, faster: 8.4, ending: 17.35 };

  // ---------- 小工具 ----------
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const lerp = (a, b, u) => a + (b - a) * u;
  const smooth = (a, b, x) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
  const mix = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
  const rgb = c => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
  function mulberry32(a) {
    return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  // 最近一次已发生事件的序号（没有则为 -1）
  function lastIndex(arr, t) {
    let lo = 0, hi = arr.length - 1, r = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (arr[m] <= t) { r = m; lo = m + 1; } else hi = m - 1; }
    return r;
  }
  // 事件后的指数衰减包络：事件刚发生时为 1
  function hit(list, t, decay) { const i = lastIndex(list, t); return i < 0 ? 0 : Math.exp(-(t - list[i]) * decay); }
  function bellHit(t) {
    const k = lastIndex(BELLS, t);
    if (k < 0) return null;
    const d = t - BELLS[k];
    return d > 1.2 ? null : { k, d, f: Math.exp(-d * 3) };
  }

  // ---------- 元素 ----------
  const stage = document.getElementById('stage');
  const music = document.getElementById('music');
  const playBtn = document.getElementById('play');
  const replayBtn = document.getElementById('replay');
  const seek = document.getElementById('seek');
  const timeOut = document.getElementById('time');
  const sectionOut = document.getElementById('section');
  const ruler = document.getElementById('ruler');

  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  stage.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  const rctx = ruler.getContext('2d');
  const RULER_H = 46;

  // 彩灯配色：铺陈段偏冷（月光感），加速段转为暖色多彩
  const PALETTE = {
    cool: [[214, 236, 255], [140, 190, 255], [255, 214, 130]],
    warm: [[255, 96, 96], [255, 196, 86], [120, 255, 170], [120, 170, 255], [255, 150, 210], [255, 240, 200]]
  };
  const sprites = new Map();
  function sprite(c) {
    const key = c.join(',');
    let s = sprites.get(key);
    if (!s) {
      s = document.createElement('canvas'); s.width = s.height = 64;
      const g = s.getContext('2d');
      const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, `rgba(${key},0.9)`); grad.addColorStop(0.25, `rgba(${key},0.45)`); grad.addColorStop(1, `rgba(${key},0)`);
      g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
      sprites.set(key, s);
    }
    return s;
  }

  let dpr = 1, W = 0, H = 0, geom = null;

  // ---------- 几何：树的轮廓、彩灯、挂饰、礼物、星星、雪（尺寸变化时重建）----------
  function buildGeometry() {
    const rnd = mulberry32(20261225);
    const g = { cx: W / 2, baseY: H * 0.88, treeH: Math.min(H * 0.62, W * 0.72), tiers: [], bulbs: [], baubles: [], gifts: [], stars: [], flakes: [] };
    g.halfW = g.treeH * 0.46;
    const nT = 6;
    for (let k = 0; k < nT; k++) {
      const bot = -g.treeH + g.treeH * 0.9 * (k + 1) / nT;
      const top = k === 0 ? -g.treeH : -g.treeH + g.treeH * 0.9 * k / nT - g.treeH * 0.1;
      const wB = g.halfW * (k + 1) / nT;
      const wT = k === 0 ? 0 : g.halfW * k / nT * 0.45;
      // 底边锯齿：枝梢下垂、枝间上收
      const teeth = 9 + k * 3, step = 2 * wB / teeth, edge = [];
      for (let j = 0; j <= teeth; j++) {
        const x = -wB + step * j + (j > 0 && j < teeth ? (rnd() - 0.5) * step * 0.3 : 0);
        const droop = g.treeH * (0.012 + 0.02 * rnd()) * (0.6 + 0.6 * (k + 1) / nT);
        edge.push([x, bot + droop]);
        if (j < teeth) edge.push([x + step * 0.5 + (rnd() - 0.5) * step * 0.2, bot - droop * 0.5]);
      }
      const midY = lerp(bot, top, 0.5);
      const path = new Path2D();
      path.moveTo(edge[0][0], edge[0][1]);
      path.quadraticCurveTo(-wB * 0.25, midY, -wT, top);
      path.lineTo(wT, top);
      path.quadraticCurveTo(wB * 0.25, midY, edge[edge.length - 1][0], edge[edge.length - 1][1]);
      for (let j = edge.length - 2; j >= 1; j--) path.lineTo(edge[j][0], edge[j][1]);
      path.closePath();
      // 枝梢上的积雪带
      const snow = new Path2D();
      snow.moveTo(edge[0][0], edge[0][1]);
      for (const e of edge) snow.lineTo(e[0], e[1]);
      for (let j = edge.length - 1; j >= 0; j--) snow.lineTo(edge[j][0], edge[j][1] - g.treeH * (0.012 + 0.02 * rnd()));
      snow.closePath();
      // 松针：枝梢向上挑亮的、枝间向下的暗纹
      const light = new Path2D(), dark = new Path2D();
      edge.forEach((e, j) => {
        if (j % 2 === 0) { const len = g.treeH * (0.02 + 0.03 * rnd()); light.moveTo(e[0], e[1]); light.lineTo(e[0] + (rnd() - 0.5) * len, e[1] - len); }
        else { const len = g.treeH * (0.015 + 0.02 * rnd()); dark.moveTo(e[0], e[1]); dark.lineTo(e[0] + (rnd() - 0.5) * len, e[1] + len); }
      });
      g.tiers.push({ bot, top, wB, path, snow, light, dark });
    }
    // 彩灯沿螺旋绕树，靠近背面的小而暗
    const nB = 44;
    for (let i = 0; i < nB; i++) {
      const u = i / (nB - 1);
      const y = -g.treeH * 0.93 + u * g.treeH * 0.78;
      const wAt = g.halfW * ((y + g.treeH) / g.treeH) / 0.9 * 0.95;
      const a = u * 3.4 * TAU + 0.7;
      const front = Math.sin(a);
      g.bulbs.push({ x: Math.cos(a) * wAt * 0.9, y, s: 0.7 + 0.45 * (front + 1) / 2, back: front < 0 });
    }
    for (let i = 0; i < 10; i++) {
      const u = (i + 0.5) / 10;
      const y = -g.treeH * 0.82 + u * g.treeH * 0.66;
      const wAt = g.halfW * ((y + g.treeH) / g.treeH) / 0.9;
      g.baubles.push({ x: (i % 2 ? 1 : -1) * wAt * (0.35 + 0.45 * rnd()), y, r: g.treeH * 0.02, col: (i * 5 + 1) % 6, len: g.treeH * 0.035 });
    }
    const giftCols = [[200, 60, 60], [60, 110, 200], [230, 180, 70], [70, 160, 100]];
    [[-0.78, 0.13, 0.11], [-1.12, 0.1, 0.085], [0.8, 0.12, 0.1], [1.14, 0.09, 0.075]].forEach((f, i) => {
      g.gifts.push({ x: f[0] * g.halfW, w: f[1] * g.treeH, h: f[2] * g.treeH, col: giftCols[i], delay: i });
    });
    for (let i = 0; i < 90; i++) g.stars.push({ x: rnd(), y: rnd() * 0.55, r: 0.4 + rnd() * 1.3, ph: rnd() * TAU });
    for (let i = 0; i < 160; i++) g.flakes.push({ x: rnd(), y: rnd(), v: 0.04 + rnd() * 0.09, r: 0.8 + rnd() * 2.2, ph: rnd() * TAU, a: 0.4 + rnd() * 0.5 });
    geom = g;
  }

  // ---------- 由音乐时间推出的运动参数 ----------
  function scene(t) {
    const i = lastIndex(BEATS, t);
    let phi, period;
    if (i < 0) { period = BEATS[0]; phi = clamp(t / period, 0, 1); }
    else { period = (i + 1 < BEATS.length ? BEATS[i + 1] : BEATS[i] + 0.48) - BEATS[i]; phi = (t - BEATS[i]) / period; }
    const ai = lastIndex(ACCENTS, t);
    return {
      i, phi, period,
      fast: smooth(SECTIONS.faster - 0.1, SECTIONS.faster + 0.4, t),
      end: smooth(SECTIONS.ending, SECTIONS.ending + 1.0, t),
      damp: t < SECTIONS.ending ? 1 : Math.exp(-(t - SECTIONS.ending) * 2.4),
      beat: i < 0 ? 0 : Math.exp(-(t - BEATS[i]) * 7),
      accent: hit(ACCENTS, t, 4.5),
      sinceAccent: ai < 0 ? 9 : t - ACCENTS[ai],
      anticipate: i < 0 ? smooth(0, 0.4, t) : 0
    };
  }
  // 整树摆动：每拍换一次方向，拍点处回正，拍中倾到最大
  function swayAt(t, S) {
    const i = lastIndex(BEATS, t);
    if (i < 0) return 0;
    const nx = i + 1 < BEATS.length ? BEATS[i + 1] : BEATS[i] + 0.48;
    return lerp(0.04, 0.075, S.fast) * S.damp * Math.sin(Math.PI * (i + (t - BEATS[i]) / (nx - BEATS[i])));
  }
  // 拍点压扁回弹
  function squashAt(t, S) {
    return (0.025 + 0.03 * S.fast) * S.damp * hit(BEATS, t, 7) + 0.045 * hit(ACCENTS, t, 4.5);
  }

  // ---------- 绘制：画面完全由时刻 t 决定 ----------
  function draw(t) {
    const g = geom;
    if (!g) return;
    const S = scene(t);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;

    // 夜空：铺陈偏青蓝，加速转紫，收束回到安静的深蓝
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, rgb(mix(mix([10, 22, 38], [20, 16, 51], S.fast), [11, 26, 42], S.end)));
    sky.addColorStop(1, rgb(mix(mix([29, 59, 82], [58, 33, 72], S.fast), [32, 57, 79], S.end)));
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = '#e6eeff';
    for (const s of g.stars) {
      ctx.globalAlpha = (0.3 + 0.5 * (0.5 + 0.5 * Math.sin(t * 1.4 + s.ph))) * (1 - 0.35 * S.fast);
      ctx.beginPath(); ctx.arc(s.x * W, s.y * H, s.r, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 月亮
    const mr = Math.min(W, H) * 0.055, mx = W * 0.84, my = H * 0.16;
    const mg = ctx.createRadialGradient(mx, my, mr * 0.6, mx, my, mr * 3.2);
    mg.addColorStop(0, 'rgba(255,244,214,0.45)'); mg.addColorStop(1, 'rgba(255,244,214,0)');
    ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(mx, my, mr * 3.2, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff6dc'; ctx.beginPath(); ctx.arc(mx, my, mr, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(214,196,160,0.35)';
    ctx.beginPath(); ctx.arc(mx - mr * 0.3, my - mr * 0.2, mr * 0.18, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(mx + mr * 0.25, my + mr * 0.3, mr * 0.12, 0, TAU); ctx.fill();

    const aurora = S.fast * (1 - S.end);
    if (aurora > 0.01) drawAurora(S, aurora);

    drawGround();

    // 重拍：一圈光从树底沿雪地荡开
    for (let k = lastIndex(ACCENTS, t); k >= 0 && t - ACCENTS[k] < 1.3; k--) {
      const d = t - ACCENTS[k], r = g.halfW * (0.6 + d * 2.2);
      ctx.strokeStyle = `rgba(255,222,150,${(1 - d / 1.3) * 0.55 * (1 - 0.6 * S.end)})`;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(g.cx, g.baseY + 4, r, r * 0.22, 0, 0, TAU); ctx.stroke();
    }

    // 树下光晕：随节拍呼吸
    const gc = mix([255, 214, 130], [255, 170, 110], S.fast).map(v => v | 0).join(',');
    const ga = Math.min(1, 0.25 + 0.35 * S.beat + 0.3 * S.accent + 0.35 * S.end);
    const rg = ctx.createRadialGradient(g.cx, g.baseY, 0, g.cx, g.baseY, g.halfW * 1.9);
    rg.addColorStop(0, `rgba(${gc},${ga})`); rg.addColorStop(1, `rgba(${gc},0)`);
    ctx.fillStyle = rg;
    ctx.beginPath(); ctx.ellipse(g.cx, g.baseY, g.halfW * 1.9, g.halfW * 0.55, 0, 0, TAU); ctx.fill();

    drawGifts(S);
    drawTree(t, S);
    drawSnow(t, S);
    if (S.end > 0) drawGreeting(S.end);

    const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.45, W / 2, H / 2, Math.max(W, H) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  }

  function drawAurora(S, a) {
    const ph = (Math.max(0, S.i) + S.phi) * 0.9;
    const cols = ['90,255,190', '150,120,255', '255,120,220'];
    for (let k = 0; k < 3; k++) {
      const base = H * (0.1 + 0.09 * k), amp = H * (0.05 + 0.015 * k) + 8 * S.beat;
      ctx.beginPath(); ctx.moveTo(0, 0);
      for (let x = 0; x <= W + 12; x += 12) {
        const u = x / W;
        ctx.lineTo(x, base + Math.sin(u * 4 + k * 2 + ph) * amp + Math.sin(u * 9 + k + ph * 0.5) * amp * 0.4);
      }
      ctx.lineTo(W, 0); ctx.closePath();
      const gr = ctx.createLinearGradient(0, 0, 0, base + amp);
      gr.addColorStop(0, `rgba(${cols[k]},0)`); gr.addColorStop(1, `rgba(${cols[k]},${0.32 * a})`);
      ctx.fillStyle = gr; ctx.fill();
    }
  }

  function drawGround() {
    const g = geom, y = g.baseY;
    ctx.fillStyle = '#c4d4e8';
    ctx.beginPath(); ctx.moveTo(0, y);
    ctx.quadraticCurveTo(W * 0.25, y - H * 0.06, W * 0.5, y - H * 0.01);
    ctx.quadraticCurveTo(W * 0.75, y + H * 0.03, W, y - H * 0.05);
    ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
    const gg = ctx.createLinearGradient(0, y, 0, H);
    gg.addColorStop(0, '#eef4fb'); gg.addColorStop(1, '#cfdcee');
    ctx.fillStyle = gg;
    ctx.beginPath(); ctx.moveTo(0, y + H * 0.03);
    ctx.quadraticCurveTo(W * 0.3, y - H * 0.02, W * 0.6, y + H * 0.025);
    ctx.quadraticCurveTo(W * 0.8, y + H * 0.055, W, y + H * 0.015);
    ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(60,80,120,0.28)';
    ctx.beginPath(); ctx.ellipse(g.cx + 6, y + 6, g.halfW * 0.95, g.halfW * 0.16, 0, 0, TAU); ctx.fill();
  }

  // 礼物在重拍上依次小跳
  function drawGifts(S) {
    const g = geom;
    for (const f of g.gifts) {
      const u = clamp(S.sinceAccent * 2.2 - f.delay * 0.12, 0, 1);
      const hop = -g.treeH * 0.05 * Math.sin(Math.PI * u) * Math.exp(-S.sinceAccent * 1.6) * S.damp;
      const x = f.x - f.w / 2, y = g.baseY + 2 + hop - f.h, w = f.w, h = f.h, c = f.col;
      const bg = ctx.createLinearGradient(x, y, x + w, y);
      bg.addColorStop(0, rgb(mix(c, [0, 0, 0], 0.25))); bg.addColorStop(1, rgb(c));
      ctx.fillStyle = bg; ctx.fillRect(x, y, w, h);
      ctx.fillStyle = 'rgba(255,246,220,0.9)';
      ctx.fillRect(x + w * 0.42, y, w * 0.16, h); ctx.fillRect(x, y + h * 0.42, w, h * 0.16);
      ctx.beginPath(); ctx.ellipse(x + w * 0.36, y - h * 0.08, w * 0.14, h * 0.09, -0.5, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.ellipse(x + w * 0.64, y - h * 0.08, w * 0.14, h * 0.09, 0.5, 0, TAU); ctx.fill();
    }
  }

  function drawTree(t, S) {
    const g = geom, nT = g.tiers.length;
    const sq = squashAt(t, S), sw = swayAt(t, S);
    const ant = 1 + 0.012 * S.anticipate;                 // 第一拍之前的轻微蓄力
    ctx.save();
    ctx.translate(g.cx, g.baseY - g.treeH * 0.02 * S.accent * S.damp);
    ctx.rotate(sw);
    ctx.scale((1 + sq * 0.6) * ant, (1 - sq) * ant);

    const tw = g.treeH * 0.075;
    const tg = ctx.createLinearGradient(-tw / 2, 0, tw / 2, 0);
    tg.addColorStop(0, '#5a3a22'); tg.addColorStop(0.5, '#7b5233'); tg.addColorStop(1, '#4a2f1c');
    ctx.fillStyle = tg; ctx.fillRect(-tw / 2, -g.treeH * 0.12, tw, g.treeH * 0.12 + 2);

    // 从下往上叠枝，上层压住下层顶端；越高的层对拍点的反应越滞后一点，形成甩动
    for (let k = nT - 1; k >= 0; k--) {
      const tr = g.tiers[k], lag = (nT - k) * 0.03;
      const ex = squashAt(t - lag, S) - sq;
      const er = swayAt(t - lag, S) - sw;
      ctx.save();
      ctx.translate(0, tr.bot); ctx.rotate(er * 0.5); ctx.scale(1 + ex * 0.4, 1 - ex); ctx.translate(0, -tr.bot);
      const fg = ctx.createLinearGradient(0, tr.top, 0, tr.bot + g.treeH * 0.04);
      fg.addColorStop(0, rgb(mix([70, 160, 95], [84, 165, 90], S.fast)));
      fg.addColorStop(1, rgb(mix([24, 86, 50], [36, 96, 52], S.fast)));
      ctx.fillStyle = fg; ctx.fill(tr.path);
      ctx.save(); ctx.clip(tr.path);
      const hg = ctx.createLinearGradient(-tr.wB, 0, 0, 0);
      hg.addColorStop(0, 'rgba(220,240,255,0.22)'); hg.addColorStop(1, 'rgba(220,240,255,0)');
      ctx.fillStyle = hg; ctx.fillRect(-tr.wB, tr.top, tr.wB, tr.bot - tr.top + g.treeH * 0.06);
      ctx.restore();
      ctx.lineWidth = 1; ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(150,220,170,0.55)'; ctx.stroke(tr.light);
      ctx.strokeStyle = 'rgba(10,50,30,0.5)'; ctx.stroke(tr.dark);
      ctx.fillStyle = 'rgba(236,245,255,0.7)'; ctx.fill(tr.snow);
      ctx.restore();
    }

    drawBulbs(t, S, true);
    drawBulbs(t, S, false);
    drawSparks(t);
    drawBaubles(t, S);
    drawStar(t, S);
    ctx.restore();
  }

  // 彩灯：基础亮度跟节拍呼吸；铃声让一小段灯从下往上次第亮起
  function drawBulbs(t, S, back) {
    const g = geom, n = g.bulbs.length;
    const b = bellHit(t);
    const c = b ? b.k / (BELLS.length - 1) * (n - 1) : -99;
    for (let i = 0; i < n; i++) {
      const p = g.bulbs[i];
      if (p.back !== back) continue;
      let bright = 0.75 + 0.25 * S.beat + 0.4 * S.accent + 0.8 * S.end;
      if (b) { const dd = Math.abs(i - c); if (dd < 5) bright += (1 - dd / 5) * 2.2 * b.f; }
      const cool = PALETTE.cool[i % 3], warm = PALETTE.warm[(i * 5 + 2) % 6];
      const R = g.treeH * 0.075 * p.s * (0.55 + 0.45 * Math.min(bright, 3));
      const a = (back ? 0.4 : 1) * Math.min(1, 0.3 + 0.3 * bright);
      ctx.globalAlpha = a * (1 - S.fast);
      ctx.drawImage(sprite(cool), p.x - R, p.y - R, 2 * R, 2 * R);
      ctx.globalAlpha = a * S.fast;
      ctx.drawImage(sprite(warm), p.x - R, p.y - R, 2 * R, 2 * R);
      ctx.globalAlpha = back ? 0.7 : 1;
      ctx.fillStyle = rgb(mix(mix(cool, warm, S.fast), [255, 255, 255], 0.6));
      ctx.beginPath(); ctx.arc(p.x, p.y, 2.3 * p.s * (0.9 + 0.15 * Math.min(bright, 3)), 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // 铃声：被点亮的灯向外迸出几点金色火星
  function drawSparks(t) {
    const g = geom, b = bellHit(t);
    if (!b || b.d > 1.1) return;
    const p = g.bulbs[Math.round(b.k / (BELLS.length - 1) * (g.bulbs.length - 1))];
    const R = g.treeH * 0.02;
    ctx.fillStyle = '#fff8e0';
    for (let j = 0; j < 7; j++) {
      const ang = j * TAU / 7 + b.k * 0.9;
      const dist = b.d * g.treeH * (0.14 + 0.05 * ((j + b.k) % 3));
      const x = p.x + Math.cos(ang) * dist, y = p.y + Math.sin(ang) * dist;
      ctx.globalAlpha = b.f * 0.9;
      ctx.drawImage(sprite([255, 230, 160]), x - R, y - R, 2 * R, 2 * R);
      ctx.beginPath(); ctx.arc(x, y, 1.4, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // 彩球挂饰：滞后于树身摆动，像真的挂在枝上
  function drawBaubles(t, S) {
    const g = geom, a = -swayAt(t - 0.07, S) * 2.6;
    for (const o of g.baubles) {
      const x = o.x + Math.sin(a) * o.len * 1.6, y = o.y + (1 - Math.cos(a)) * o.len, r = o.r;
      const col = mix(PALETTE.cool[o.col % 3], PALETTE.warm[o.col], S.fast);
      const bg = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
      bg.addColorStop(0, rgb(mix(col, [255, 255, 255], 0.7)));
      bg.addColorStop(0.5, rgb(col));
      bg.addColorStop(1, rgb(mix(col, [0, 0, 0], 0.5)));
      ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
      ctx.fillStyle = '#d9b35a'; ctx.fillRect(x - r * 0.3, y - r - r * 0.35, r * 0.6, r * 0.4);
    }
  }

  // 树顶星：重拍放大、光芒变长；铃声让它闪烁；收束时最亮
  function drawStar(t, S) {
    const g = geom, y = -g.treeH * 1.06, b = bellHit(t);
    const flare = Math.max(S.accent, b ? b.f * 0.8 : 0);
    const sc = 1 + 0.12 * S.beat + 0.3 * flare + 0.35 * S.end;
    const R = g.treeH * 0.2 * sc;
    ctx.globalAlpha = 0.95;
    ctx.drawImage(sprite([255, 214, 130]), -R, y - R, 2 * R, 2 * R);
    ctx.globalAlpha = 1;

    ctx.save(); ctx.translate(0, y); ctx.rotate((Math.max(0, S.i) + S.phi) * 0.35);
    ctx.fillStyle = `rgba(255,240,200,${0.45 + 0.55 * flare})`;
    const L = g.treeH * (0.16 + 0.14 * flare + 0.1 * S.end), w = Math.max(1.2, g.treeH * 0.008);
    for (let j = 0; j < 4; j++) {
      const an = j * Math.PI / 4, ca = Math.cos(an), sa = Math.sin(an), px = -sa * w, py = ca * w;
      ctx.beginPath(); ctx.moveTo(ca * L, sa * L); ctx.lineTo(px, py); ctx.lineTo(-ca * L, -sa * L); ctx.lineTo(-px, -py); ctx.closePath(); ctx.fill();
    }
    ctx.restore();

    ctx.save(); ctx.translate(0, y); ctx.rotate(-Math.PI / 2 + swayAt(t - 0.09, S) * 2);
    const r1 = g.treeH * 0.055 * sc, r2 = r1 * 0.45;
    ctx.beginPath();
    for (let j = 0; j < 10; j++) {
      const an = j * Math.PI / 5, rr = j % 2 ? r2 : r1;
      j ? ctx.lineTo(Math.cos(an) * rr, Math.sin(an) * rr) : ctx.moveTo(rr, 0);
    }
    ctx.closePath();
    const sg = ctx.createLinearGradient(0, -r1, 0, r1);
    sg.addColorStop(0, '#fff4c2'); sg.addColorStop(1, '#f2b53a');
    ctx.fillStyle = sg; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.restore();
  }

  // 雪随时间下落；加速段更密更快，收束时渐歇
  function drawSnow(t, S) {
    const g = geom;
    const active = Math.round(lerp(lerp(70, 160, S.fast), 100, S.end));
    const speed = 1 + 0.6 * S.fast;
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < active; i++) {
      const f = g.flakes[i];
      const y = ((f.y * H + t * f.v * H * speed) % (H + 20) + H + 20) % (H + 20) - 10;
      const x = (f.x * W + Math.sin(t * 0.8 + f.ph) * 10 + W) % W;
      ctx.globalAlpha = f.a;
      ctx.beginPath(); ctx.arc(x, y, f.r, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // 收束：祝福语淡入
  function drawGreeting(a) {
    const fs = Math.round(Math.min(W, H) * 0.085);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(255,220,140,0.9)'; ctx.shadowBlur = 18;
    ctx.fillStyle = '#fff4d6';
    ctx.font = `600 ${fs}px "PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans SC",system-ui,sans-serif`;
    ctx.fillText('圣诞快乐', W / 2, H * 0.1);
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255,240,210,0.85)';
    ctx.font = `500 ${Math.round(fs * 0.38)}px system-ui,sans-serif`;
    ctx.fillText('MERRY CHRISTMAS', W / 2, H * 0.1 + fs * 0.8);
    ctx.restore();
  }

  // ---------- 进度标尺：段落、重拍、节拍、铃声与播放头 ----------
  function drawRuler(t) {
    const w = ruler.width / dpr, h = RULER_H;
    rctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    rctx.clearRect(0, 0, w, h);
    const X = s => s / DURATION * w;
    const secs = [[SECTIONS.opening, SECTIONS.faster, '铺陈', 'rgba(140,190,255,'], [SECTIONS.faster, SECTIONS.ending, '加速', 'rgba(255,196,86,'], [SECTIONS.ending, DURATION, '收束', 'rgba(255,150,210,']];
    rctx.font = '11px system-ui, sans-serif'; rctx.textAlign = 'center'; rctx.textBaseline = 'middle';
    for (const [a, b, name, col] of secs) {
      rctx.fillStyle = col + '0.25)'; rctx.fillRect(X(a), 32, X(b) - X(a), 12);
      rctx.fillStyle = 'rgba(255,255,255,0.85)'; rctx.fillText(name, (X(a) + X(b)) / 2, 24);
    }
    rctx.fillStyle = 'rgba(255,255,255,0.2)'; rctx.fillRect(0, 32, X(t), 12);
    rctx.fillStyle = 'rgba(255,230,160,0.95)';
    for (const b of BELLS) { rctx.beginPath(); rctx.arc(X(b), 7, 2.2, 0, TAU); rctx.fill(); }
    rctx.fillStyle = 'rgba(255,255,255,0.5)';
    for (const b of BEATS) rctx.fillRect(X(b) - 0.5, 28, 1, 4);
    rctx.fillStyle = '#ffffff';
    for (const a of ACCENTS) rctx.fillRect(X(a) - 1, 22, 2, 10);
    rctx.fillStyle = '#ffd989';
    rctx.fillRect(X(t) - 1, 0, 2, h);
    rctx.beginPath(); rctx.moveTo(X(t) - 5, 0); rctx.lineTo(X(t) + 5, 0); rctx.lineTo(X(t), 7); rctx.closePath(); rctx.fill();
  }

  // ---------- 播放时钟：播放时以音频 currentTime 为准，用 performance.now 平滑 ----------
  let playing = false, audioFailed = false, dragging = false;
  let currentT = 0, anchorPerf = 0, anchorT = 0, seekTarget = null, rafId = 0;

  function render(t) {
    currentT = t;
    draw(t);
    if (!dragging) seek.value = t.toFixed(2);
    timeOut.textContent = `${t.toFixed(1)} / ${DURATION.toFixed(1)} 秒`;
    seek.setAttribute('aria-valuetext', `${t.toFixed(1)} 秒，共 ${DURATION} 秒`);
    const name = t < SECTIONS.faster ? '铺陈' : t < SECTIONS.ending ? '加速' : '收束';
    if (sectionOut.textContent !== name) sectionOut.textContent = name;
    drawRuler(t);
  }

  function setLabel(on) {
    playBtn.textContent = on ? '暂停' : currentT >= DURATION - 0.05 ? '重播' : '播放';
    playBtn.setAttribute('aria-label', playBtn.textContent);
    playBtn.classList.toggle('is-playing', on);
  }

  function frame() {
    if (!playing) return;
    let t = seekTarget ?? anchorT + (performance.now() - anchorPerf) / 1000;
    if (!audioFailed && seekTarget === null && music.readyState >= 1) {
      const mt = music.currentTime;
      if (Math.abs(mt - t) > 0.06) { anchorT = mt; anchorPerf = performance.now(); t = mt; }
    }
    if (t >= DURATION) {
      if (audioFailed) { render(DURATION); playing = false; setLabel(false); return; }
      t = DURATION;
    }
    render(t);
    rafId = requestAnimationFrame(frame);
  }

  function startClock() {
    playing = true;
    anchorPerf = performance.now();
    anchorT = seekTarget ?? currentT;
    seekTarget = null;
    setLabel(true);
    cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(frame);
  }

  function seekTo(v) {
    v = clamp(v, 0, DURATION);
    if (audioFailed) seekTarget = null;
    else { seekTarget = v; music.currentTime = v; }
    render(v);                                   // 拖动后立刻画出该时刻
  }

  async function togglePlay() {
    if (playing) { music.pause(); return; }
    const atEnd = currentT >= DURATION - 0.05;   // 播完后再按播放即从零开始
    if (audioFailed) { if (atEnd) render(0); startClock(); return; }
    if (atEnd) seekTo(0);
    try { await music.play(); } catch (e) { /* 被自动播放策略拦截：保持暂停，等待下一次操作 */ }
  }

  music.addEventListener('playing', startClock);
  music.addEventListener('pause', () => {
    playing = false;
    cancelAnimationFrame(rafId);
    render(seekTarget ?? (music.ended ? DURATION : music.currentTime));
    setLabel(false);
  });
  music.addEventListener('ended', () => { playing = false; cancelAnimationFrame(rafId); render(DURATION); setLabel(false); });
  music.addEventListener('seeked', () => {
    if (seekTarget !== null && Math.abs(music.currentTime - seekTarget) > 0.05) return;   // 还有更新的目标在排队
    seekTarget = null;
    if (playing) { anchorT = music.currentTime; anchorPerf = performance.now(); }
    else render(music.currentTime);
  });
  music.addEventListener('error', () => { audioFailed = true; });

  playBtn.addEventListener('click', togglePlay);
  replayBtn.addEventListener('click', () => { seekTo(0); if (!playing) togglePlay(); });
  seek.addEventListener('input', () => seekTo(Number(seek.value)));
  seek.addEventListener('pointerdown', () => { dragging = true; });
  window.addEventListener('pointerup', () => { dragging = false; });
  window.addEventListener('pointercancel', () => { dragging = false; });
  stage.addEventListener('click', togglePlay);
  document.addEventListener('keydown', e => {
    if (e.code !== 'Space') return;
    const tag = e.target.tagName;
    if (tag === 'BUTTON' || tag === 'INPUT') return;   // 控件自己处理空格
    e.preventDefault();
    togglePlay();
  });

  // ---------- 尺寸与启动 ----------
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(1, Math.round(stage.clientWidth));
    H = Math.max(1, Math.round(stage.clientHeight));
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    const rw = Math.max(1, Math.round(ruler.clientWidth));
    ruler.width = Math.round(rw * dpr); ruler.height = Math.round(RULER_H * dpr);
    buildGeometry();
    render(currentT);
  }

  seek.max = String(DURATION);
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(resize).observe(stage);
  window.addEventListener('resize', resize);
  resize();
})();
