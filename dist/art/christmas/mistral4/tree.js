/* 圣诞树的十九秒 —— 画面完全是音乐时间 t 的函数，暂停即静止，拖动即跳到对应帧 */
(() => {
'use strict';

if (!CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    this.moveTo(x + r, y);
    this.arcTo(x + w, y, x + w, y + h, r);
    this.arcTo(x + w, y + h, x, y + h, r);
    this.arcTo(x, y + h, x, y, r);
    this.arcTo(x, y, x + w, y, r);
    this.closePath();
    return this;
  };
}

const music = document.querySelector('#music');
const playBtn = document.querySelector('#play');
const seek = document.querySelector('#seek');
const timeLabel = document.querySelector('#time');
const stage = document.querySelector('#stage');

/* 制作时间表（与同目录 cue-sheet.json 一致，内嵌以避免 file:// 下 fetch 失败） */
const CUE = {
  duration: 19,
  beats: [0.4,1.06,1.72,2.38,3.04,3.7,4.36,5.02,5.68,6.34,7.0,7.66,8.4,8.88,9.36,9.84,10.32,10.8,11.28,11.76,12.24,12.72,13.2,13.68,14.16,14.64,15.12,15.6,16.08,16.56],
  accents: [0.4,3.04,5.68,8.4,10.32,12.24,14.16,16.08],
  bells: [1.39,2.71,4.03,5.35,6.67,7.99,9.12,10.08,11.04,12.0,12.96,13.92,14.88,15.84,16.8],
  sections: { opening: 0, faster: 8.4, ending: 17.35 }
};
const SECTION_NAMES = ['序曲 · 慢慢铺陈', '中段 · 节奏加快', '尾声 · 渐渐收束'];
const SECTION_STARTS = [CUE.sections.opening, CUE.sections.faster, CUE.sections.ending];

/* ---------- 画布 ---------- */
const canvas = document.createElement('canvas');
canvas.id = 'scene';
stage.appendChild(canvas);
const ctx = canvas.getContext('2d');
let W = 0, H = 0;

function resize() {
  const r = stage.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = Math.max(1, Math.round(r.width * dpr));
  H = Math.max(1, Math.round(r.height * dpr));
  canvas.width = W;
  canvas.height = H;
}
new ResizeObserver(resize).observe(stage);
resize();

/* ---------- 工具 ---------- */
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20261225);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, u) => a + (b - a) * u;
function smooth(a, b, x) {
  const u = clamp((x - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
}
/* 单侧脉冲：事件发生后按 tau 衰减，贴着重拍/铃声的起拍走 */
function hit(t, times, tau) {
  let s = 0;
  for (let i = 0; i < times.length; i++) {
    const dt = t - times[i];
    if (dt >= 0) s += Math.exp(-dt / tau);
  }
  return Math.min(1, s);
}
function hexRgb(h) {
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
}
function mixHex(a, b, u) {
  const A = hexRgb(a), B = hexRgb(b);
  return 'rgb(' + Math.round(lerp(A[0], B[0], u)) + ',' + Math.round(lerp(A[1], B[1], u)) + ',' + Math.round(lerp(A[2], B[2], u)) + ')';
}

/* 三段的配色，按时间做交叉淡化，段落切换可见 */
const PAL = {
  opening: { skyTop: '#0c1f30', skyBot: '#16394b', hillFar: '#27495c', hillNear: '#b7cbdd', pine: '#122b38', treeDark: '#0c3823', treeLight: '#1e6d42', trunk: '#5a3a24' },
  faster:  { skyTop: '#081426', skyBot: '#1d4066', hillFar: '#2f5a74', hillNear: '#d3e4f4', pine: '#14344a', treeDark: '#0d4030', treeLight: '#27915a', trunk: '#6a452c' },
  ending:  { skyTop: '#1c1234', skyBot: '#40264f', hillFar: '#4c3a60', hillNear: '#e3d3e2', pine: '#2c2140', treeDark: '#0e2f2c', treeLight: '#1c5c46', trunk: '#4c3322' }
};
function palette(t) {
  const S = CUE.sections;
  const wEnd = smooth(S.ending, S.ending + 1.3, t);
  const wFast = smooth(S.faster - 1.0, S.faster, t) * (1 - wEnd);
  const wOpen = 1 - wFast - wEnd;
  const out = {};
  for (const k in PAL.opening) {
    const c0 = PAL.opening[k], c1 = PAL.faster[k], c2 = PAL.ending[k];
    // 先混 opening/faster，再与 ending 混
    const mid = [0, 1, 2].map(i => {
      const A = hexRgb(c0), B = hexRgb(c1);
      return lerp(A[i], B[i], wFast / Math.max(1e-6, wOpen + wFast));
    });
    const E = hexRgb(c2);
    out[k] = 'rgb(' + Math.round(lerp(mid[0], E[0], wEnd)) + ',' + Math.round(lerp(mid[1], E[1], wEnd)) + ',' + Math.round(lerp(mid[2], E[2], wEnd)) + ')';
  }
  out.w = [wOpen, wFast, wEnd];
  return out;
}

/* 段落能量：开头铺陈 0.35→1，中段升到 1.55，尾声收到 0.5 */
function energy(t) {
  const S = CUE.sections;
  if (t < S.faster) return 0.35 + 0.65 * smooth(0.2, 5.0, t);
  if (t < S.ending) return 1.0 + 0.55 * smooth(S.faster, 12.5, t);
  return 1.55 - 1.05 * smooth(S.ending, CUE.duration, t);
}
function beatTau(t) {
  if (t < CUE.sections.faster) return 0.17;
  if (t < CUE.sections.ending) return 0.11;
  return 0.26;
}

/* ---------- 预渲染的辉光 sprite（不依赖外部图片） ---------- */
function glowSprite(color) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  rg.addColorStop(0, 'rgba(255,255,255,0.95)');
  rg.addColorStop(0.28, color);
  rg.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = rg;
  g.fillRect(0, 0, 64, 64);
  return c;
}
function baubleSprite(color) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(24, 22, 4, 32, 34, 34);
  rg.addColorStop(0, '#ffffff');
  rg.addColorStop(0.25, color);
  rg.addColorStop(1, 'rgba(0,0,0,0.55)');
  g.fillStyle = rg;
  g.beginPath(); g.arc(32, 32, 30, 0, 7); g.fill();
  return c;
}
const BULB_COLORS = ['#ff5964', '#ffd166', '#7bf1a8', '#63c7ff', '#c792ff', '#ff9e5e'];
const bulbSprites = BULB_COLORS.map(glowSprite);
const ORN_COLORS = ['#e5484d', '#ffd166', '#4ea8ff', '#b57bee', '#ff8a5c'];
const ornSprites = ORN_COLORS.map(baubleSprite);
const starSprite = glowSprite('#ffd166');
const moonSprite = glowSprite('#f4f0dc');

/* ---------- 静态结构数据（与缩放无关） ---------- */
const TIERS = 5;
const bulbs = [];   // {k, row, f, ci, phase, bell}
for (let k = 0; k < TIERS; k++) {
  const rows = k === TIERS - 1 ? 1 : 2;
  for (let row = 0; row < rows; row++) {
    const n = 8 - k;
    for (let j = 0; j < n; j++) {
      bulbs.push({
        k, row, f: (j + 0.5) / n,
        ci: (k * 3 + row * 2 + j) % BULB_COLORS.length,
        phase: rand() * 6.283,
        bell: Math.floor(rand() * CUE.bells.length)
      });
    }
  }
}
const ornaments = []; // {k, side, fx, fy, ci, phase, len}
for (let k = 0; k < TIERS - 1; k++) {
  const count = k < 2 ? 2 : 1;
  for (let i = 0; i < count; i++) {
    ornaments.push({
      k, side: rand() > 0.5 ? 1 : -1, fx: 0.35 + rand() * 0.4, fy: 0.35 + rand() * 0.4,
      ci: Math.floor(rand() * ORN_COLORS.length),
      phase: rand() * 6.283, len: 0.16 + rand() * 0.1
    });
  }
}
const stars = [];
for (let i = 0; i < 70; i++) stars.push({ x: rand(), y: rand() * 0.55, r: 0.5 + rand() * 1.3, ph: rand() * 6.283, sp: 0.6 + rand() * 1.8 });
const snows = [];
for (let i = 0; i < 130; i++) snows.push({ x: rand(), y: rand(), sp: 0.018 + rand() * 0.045, r: 0.8 + rand() * 2.0, ph: rand() * 6.283, amp: 0.4 + rand() * 0.8, front: rand() > 0.42 });
const pines = [];
for (let i = 0; i < 9; i++) pines.push({ x: 0.04 + i * 0.115 + (rand() - 0.5) * 0.05, h: 0.10 + rand() * 0.09, w: 0.05 + rand() * 0.03 });

/* ---------- 主渲染：纯 t 的函数 ---------- */
function render(t) {
  if (!ctx) return;
  const S = CUE.sections;
  const dur = CUE.duration;
  const pal = palette(t);
  const E = energy(t);
  const beat = hit(t, CUE.beats, beatTau(t));
  const accent = hit(t, CUE.accents, 0.32);
  const bellP = CUE.bells.map(b => (t >= b ? Math.exp(-(t - b) / 0.24) : 0));
  const bellNow = Math.max.apply(null, bellP.concat([0]));

  const s = Math.min(W / 920, H / 720);
  const cx = W / 2;
  const baseY = H * 0.905;

  /* 天空 */
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, pal.skyTop);
  sky.addColorStop(1, pal.skyBot);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  /* 星星（时间驱动的微闪） */
  for (const st of stars) {
    const a = 0.25 + 0.6 * Math.abs(Math.sin(t * st.sp + st.ph));
    ctx.globalAlpha = a;
    ctx.fillStyle = '#eaf2ff';
    ctx.fillRect(st.x * W, st.y * H, st.r * s * 1.6, st.r * s * 1.6);
  }
  ctx.globalAlpha = 1;

  /* 月亮 */
  const mx = W * 0.83, my = H * 0.15, mr = H * 0.052;
  ctx.globalAlpha = 0.9;
  ctx.drawImage(moonSprite, mx - mr * 4, my - mr * 4, mr * 8, mr * 8);
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#f4f0dc';
  ctx.beginPath(); ctx.arc(mx, my, mr, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(180,170,140,0.5)';
  ctx.beginPath(); ctx.arc(mx - mr * 0.3, my - mr * 0.2, mr * 0.22, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(mx + mr * 0.25, my + mr * 0.3, mr * 0.15, 0, 7); ctx.fill();

  /* 远山与远处松树剪影 */
  ctx.fillStyle = pal.hillFar;
  ctx.beginPath();
  ctx.moveTo(0, H * 0.88);
  ctx.quadraticCurveTo(W * 0.25, H * 0.80, W * 0.5, H * 0.87);
  ctx.quadraticCurveTo(W * 0.75, H * 0.93, W, H * 0.85);
  ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
  ctx.fillStyle = pal.pine;
  for (const p of pines) {
    const px = p.x * W, ph = p.h * H, pw = p.w * W;
    ctx.beginPath();
    ctx.moveTo(px, H * 0.885 - ph);
    ctx.lineTo(px - pw / 2, H * 0.885);
    ctx.lineTo(px + pw / 2, H * 0.885);
    ctx.closePath(); ctx.fill();
  }

  /* 后层雪（树后） */
  drawSnow(t, s, E, false);

  /* 近地雪坡 */
  ctx.fillStyle = pal.hillNear;
  ctx.beginPath();
  ctx.moveTo(0, H * 0.93);
  ctx.quadraticCurveTo(W * 0.3, H * 0.885, W * 0.62, H * 0.925);
  ctx.quadraticCurveTo(W * 0.85, H * 0.955, W, H * 0.92);
  ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();

  /* ---------- 圣诞树（整体随重拍摇摆） ---------- */
  const theta = (beat * 0.030 + Math.sin(t * 1.1) * 0.010) * (0.4 + 0.6 * E) + accent * 0.014;
  const trunkH = 62 * s, trunkW = 30 * s;
  const tierH = 88 * s;
  const tierBase = [], tierApex = [], tierHalf = [];
  for (let k = 0; k < TIERS; k++) {
    tierBase[k] = -trunkH - k * tierH * 0.76;
    tierApex[k] = tierBase[k] - tierH * 1.18;
    tierHalf[k] = (170 - k * 30) * s;
  }
  const treeTop = tierApex[TIERS - 1];
  const lightLevel = (0.55 + 0.45 * smooth(0, 5, t)) * (1 - 0.30 * pal.w[2]);

  ctx.save();
  ctx.translate(cx, baseY);
  ctx.rotate(theta);
  const sc = 1 + accent * 0.012;
  ctx.scale(sc, sc);

  /* 树干 */
  ctx.fillStyle = pal.trunk;
  ctx.beginPath();
  ctx.roundRect(-trunkW / 2, -trunkH - 4 * s, trunkW, trunkH + 6 * s, 6 * s);
  ctx.fill();

  /* 层叠树冠 */
  for (let k = 0; k < TIERS; k++) {
    const g = ctx.createLinearGradient(-tierHalf[k], 0, tierHalf[k], 0);
    g.addColorStop(0, pal.treeDark);
    g.addColorStop(1, pal.treeLight);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, tierApex[k]);
    ctx.quadraticCurveTo(-tierHalf[k] * 0.72, (tierApex[k] + tierBase[k]) / 2, -tierHalf[k], tierBase[k]);
    ctx.quadraticCurveTo(-tierHalf[k] * 0.5, tierBase[k] + 12 * s, 0, tierBase[k] + 8 * s);
    ctx.quadraticCurveTo(tierHalf[k] * 0.5, tierBase[k] + 12 * s, tierHalf[k], tierBase[k]);
    ctx.quadraticCurveTo(tierHalf[k] * 0.72, (tierApex[k] + tierBase[k]) / 2, 0, tierApex[k]);
    ctx.closePath(); ctx.fill();
  }

  /* 彩灯花环：亮度 = 基础呼吸 + 重拍波 + 对应高音铃的闪光 */
  for (const b of bulbs) {
    const k = b.k;
    const frac = [0.42, 0.78][b.row] || 0.55;
    const y = tierBase[k] - (tierBase[k] - tierApex[k]) * frac;
    const hw = tierHalf[k] * (y - tierApex[k]) / (tierBase[k] - tierApex[k]) * 0.92;
    const x = (b.f * 2 - 1) * hw;
    const sag = Math.sin(Math.PI * b.f) * 9 * s + Math.sin(t * 2.2 + k * 1.3 + b.f * 6) * 2.4 * s * (0.3 + 0.7 * E / 1.55);
    const yy = y + sag;
    const shimmer = 0.75 + 0.25 * Math.sin(t * 7 + b.phase);
    let bright = lightLevel * (0.38 + 0.30 * shimmer) + 0.28 * beat + 1.25 * bellP[b.bell];
    bright = clamp(bright, 0, 1.9);
    const r = Math.max(2.0, (4.4 - k * 0.45) * s);
    const size = r * (4.5 + bright * 3.2);
    ctx.globalAlpha = clamp(bright, 0, 1);
    ctx.drawImage(bulbSprites[b.ci], x - size / 2, yy - size / 2, size, size);
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(255,255,255,' + clamp(0.25 + bright * 0.5, 0, 1) + ')';
    ctx.beginPath(); ctx.arc(x, yy, r * 0.55, 0, 7); ctx.fill();
  }

  /* 挂饰：重拍时摆动（钟摆衰减），铃声时泛光 */
  let lastBeat = 0;
  for (const bt of CUE.beats) { if (bt <= t) lastBeat = bt; else break; }
  const dtB = t - lastBeat;
  const swing = 0.30 * Math.exp(-dtB / 0.42) * Math.sin(dtB * 10);
  for (const o of ornaments) {
    const k = o.k;
    const ax = o.side * tierHalf[k] * o.fx;
    const ay = tierBase[k] - (tierBase[k] - tierApex[k]) * o.fy;
    const len = o.len * tierH;
    const ang = theta * 1.4 + swing * E * (o.side > 0 ? 1 : -0.8) + Math.sin(t * 1.3 + o.phase) * 0.03;
    const bx = ax + Math.sin(ang) * len;
    const by = ay - Math.cos(ang) * len;
    ctx.strokeStyle = 'rgba(230,230,220,0.75)';
    ctx.lineWidth = Math.max(1, s);
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    const br = (9 - k) * s;
    const flash = Math.max(bellP[(o.ci + Math.floor(o.phase * 10)) % CUE.bells.length], beat * 0.5);
    ctx.globalAlpha = clamp(0.55 + flash * 0.45, 0, 1);
    ctx.drawImage(ornSprites[o.ci], bx - br, by - br, br * 2, br * 2);
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath(); ctx.arc(bx - br * 0.3, by - br * 0.35, br * 0.22, 0, 7); ctx.fill();
  }

  /* 树顶之星：缓慢旋转，重拍与铃声时放光，尾声最亮 */
  const sx = 0, sy = treeTop - 20 * s;
  const starR = 24 * s;
  const glow = 1 + accent * 0.7 + bellNow * (0.5 + 0.9 * pal.w[2]);
  const gs = starR * 5.2 * glow;
  ctx.globalAlpha = clamp(0.55 + 0.45 * glow / 2.4, 0, 1);
  ctx.drawImage(starSprite, sx - gs / 2, sy - gs / 2, gs, gs);
  ctx.globalAlpha = 1;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(t * 0.7);
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? starR : starR * 0.45;
    const a = -Math.PI / 2 + i * Math.PI / 5;
    ctx[i === 0 ? 'moveTo' : 'lineTo'](Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath(); ctx.fill();
  ctx.restore();

  ctx.restore();

  /* 礼物盒 */
  drawGift(cx - 78 * s, baseY - 6 * s, 40 * s, '#c94f5d', beat, s);
  drawGift(cx + 46 * s, baseY - 4 * s, 32 * s, '#3f7fbf', beat, s);

  /* 前层雪 */
  drawSnow(t, s, E, true);

  /* ---------- 段落字幕（切换时淡入淡出） ---------- */
  for (let i = 0; i < SECTION_STARTS.length; i++) {
    const st = SECTION_STARTS[i];
    if (t >= st && t < st + 2.8) {
      const u = t - st;
      const a = smooth(0, 0.35, u) * (1 - smooth(2.0, 2.8, u));
      ctx.globalAlpha = a * 0.92;
      ctx.fillStyle = '#ffe9b8';
      ctx.font = '600 ' + Math.round(24 * s + 8) + 'px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(SECTION_NAMES[i], cx, H * 0.075);
      ctx.globalAlpha = 1;
    }
  }

  /* 进度细条（与音乐同一时间轴） */
  const bx0 = W * 0.06, bx1 = W * 0.94, byy = H * 0.968;
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(bx0, byy, bx1 - bx0, 4 * Math.max(1, s * 0.9));
  const pg = ctx.createLinearGradient(bx0, 0, bx1, 0);
  pg.addColorStop(0, '#ffd166'); pg.addColorStop(1, '#ff8a5c');
  ctx.fillStyle = pg;
  ctx.fillRect(bx0, byy, (bx1 - bx0) * clamp(t / dur, 0, 1), 4 * Math.max(1, s * 0.9));

  /* 暗角，铃声时轻微收紧 */
  const vg = ctx.createRadialGradient(cx, H * 0.55, H * 0.35, cx, H * 0.55, H * 0.95);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,' + (0.30 + 0.12 * bellNow) + ')');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);

  function drawSnow(tt, ss, EE, frontOnly) {
    const normE = clamp((EE - 0.35) / 1.2, 0, 1);
    const wind = (10 + 26 * normE) * ss;
    ctx.fillStyle = '#ffffff';
    for (const f of snows) {
      if (f.front !== frontOnly) continue;
      const speedScale = 0.35 + 0.65 * (0.35 + 0.65 * normE);
      const y = ((f.y * (H + 60) + tt * f.sp * H * speedScale) % (H + 60)) - 30;
      const x = f.x * W + Math.sin(tt * 0.8 + f.ph) * f.amp * wind;
      ctx.globalAlpha = (frontOnly ? 0.75 : 0.4) * (0.4 + 0.6 * f.r / 3);
      ctx.beginPath(); ctx.arc(x, y, f.r * ss * 1.4, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawGift(gx, gy, size, color, bt, ss) {
    ctx.fillStyle = color;
    ctx.fillRect(gx - size / 2, gy - size, size, size);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(gx - size * 0.09, gy - size, size * 0.18, size);
    ctx.fillRect(gx - size / 2, gy - size * 0.55, size, size * 0.16);
    ctx.globalAlpha = 0.25 + 0.55 * bt;
    ctx.drawImage(starSprite, gx - size * 0.9, gy - size * 1.9, size * 1.8, size * 1.8);
    ctx.globalAlpha = 1;
  }
}

/* ---------- 控制 ---------- */
let dragging = false;
let duration = CUE.duration;

function fmt(v) { return (v || 0).toFixed(1); }
function updateTimeLabel(t) {
  timeLabel.textContent = fmt(t) + ' / ' + fmt(duration) + ' 秒';
}

playBtn.addEventListener('click', async () => {
  if (music.paused) {
    if (music.ended) music.currentTime = 0;
    try { await music.play(); } catch (e) { /* 自动播放策略拦截时保持静止画面 */ }
  } else {
    music.pause();
  }
});
music.addEventListener('play', () => { playBtn.textContent = '暂停'; });
music.addEventListener('pause', () => { playBtn.textContent = '播放'; });
music.addEventListener('ended', () => {
  playBtn.textContent = '重播';
  music.currentTime = 0;
  seek.value = 0;
  updateTimeLabel(0);
  render(0);
});
music.addEventListener('loadedmetadata', () => {
  if (isFinite(music.duration) && music.duration > 0) {
    duration = music.duration;
    seek.max = String(duration);
  }
  updateTimeLabel(music.currentTime || 0);
});

seek.addEventListener('pointerdown', () => { dragging = true; });
window.addEventListener('pointerup', () => { dragging = false; });
seek.addEventListener('keydown', () => { dragging = true; });
seek.addEventListener('keyup', () => { dragging = false; });
seek.addEventListener('input', () => {
  const v = Number(seek.value);
  music.currentTime = v;
  updateTimeLabel(v);
  render(v); /* 拖动时立即画出那个时刻，无需播放 */
});
music.addEventListener('timeupdate', () => {
  if (!dragging) seek.value = String(music.currentTime);
  updateTimeLabel(music.currentTime);
});

/* 渲染循环：始终用 audio 当前时间画，暂停时停在原地，未播放时停在 0 秒的完整构图 */
function frame() {
  render(music.currentTime || 0);
  requestAnimationFrame(frame);
}
resize();
render(0);
updateTimeLabel(0);
requestAnimationFrame(frame);
})();
