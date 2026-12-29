/* 圣诞树的十九秒
 * 画面是音频时间 t 的纯函数：render(t) 不保存任何动画状态，
 * 所以暂停、拖动、重播都能立刻得到那一刻的准确画面。 */
'use strict';

const music = document.querySelector('#music');
const play = document.querySelector('#play');
const replay = document.querySelector('#replay');
const seek = document.querySelector('#seek');
const clockLabel = document.querySelector('#clock');
const stage = document.querySelector('#stage');

/* ───────── 音乐时间表（与 cue-sheet.json 一致） ───────── */
const BEATS = [0.4, 1.06, 1.72, 2.38, 3.04, 3.7, 4.36, 5.02, 5.68, 6.34, 7.0, 7.66,
  8.4, 8.88, 9.36, 9.84, 10.32, 10.8, 11.28, 11.76, 12.24, 12.72, 13.2, 13.68,
  14.16, 14.64, 15.12, 15.6, 16.08, 16.56];
const ACCENTS = [0.4, 3.04, 5.68, 8.4, 10.32, 12.24, 14.16, 16.08];
const BELLS = [1.39, 2.71, 4.03, 5.35, 6.67, 7.99, 9.12, 10.08, 11.04, 12.0, 12.96, 13.92, 14.88, 15.84, 16.8];
const FAST = 8.4;
const END = 17.35;
let duration = 19;

/* 每一声铃点亮哪几只金铃：前段自下而上爬音阶，快段成对呼应，最后一声全部齐鸣 */
const RINGS = [[0], [1], [2], [3], [4], [5], [0, 1], [2, 3], [4, 5], [6, 7], [8, 3], [0, 4], [1, 5], [6, 2],
  [0, 1, 2, 3, 4, 5, 6, 7, 8]];

/* ───────── 小工具 ───────── */
const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, p) => a + (b - a) * p;
const smooth = p => { p = clamp(p); return p * p * (3 - 2 * p); };
const env = (dt, k) => (dt < 0 || !isFinite(dt)) ? 0 : Math.exp(-dt * k);

function lastIndex(list, t) {
  let i = -1;
  while (i + 1 < list.length && list[i + 1] <= t + 1e-4) i++;
  return i;
}
function since(list, t) {
  const i = lastIndex(list, t);
  return i < 0 ? Infinity : Math.max(0, t - list[i]);
}
function random(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
function mix(colors, weights) {
  const out = [0, 0, 0];
  colors.forEach((hex, i) => {
    const n = parseInt(hex.slice(1), 16);
    out[0] += (n >> 16) * weights[i];
    out[1] += ((n >> 8) & 255) * weights[i];
    out[2] += (n & 255) * weights[i];
  });
  return `rgb(${out.map(Math.round).join(',')})`;
}

/* ───────── 画布 ───────── */
const canvas = document.createElement('canvas');
canvas.setAttribute('role', 'img');
canvas.setAttribute('aria-label', '雪夜里随音乐跳舞的圣诞树');
stage.appendChild(canvas);
const ctx = canvas.getContext('2d');

/* 世界坐标：树的中轴 x=300，地面 y=640。安全取景框 500 × 710 */
const CX = 300;
const GROUND = 640;
let cw = 600, ch = 700, dpr = 1, scale = 1, ox = 0, oy = 0;

const TIERS = [
  { a: 420, b: 600, w: 215, n: 9 },
  { a: 355, b: 525, w: 188, n: 8 },
  { a: 295, b: 450, w: 160, n: 7 },
  { a: 240, b: 375, w: 130, n: 6 },
  { a: 190, b: 302, w: 100, n: 5 },
  { a: 142, b: 234, w: 70, n: 4 }
];
const ORNAMENTS = [
  [[132, 582, 13, 0], [226, 551, 11, 1], [338, 549, 12, 2], [468, 581, 13, 1], [270, 599, 10, 3], [374, 598, 10, 0]],
  [[160, 510, 11, 2], [264, 478, 11, 0], [364, 493, 12, 3], [439, 508, 10, 0], [310, 522, 9, 1]],
  [[188, 434, 11, 1], [299, 407, 11, 3], [395, 430, 11, 2], [262, 440, 8, 0]],
  [[221, 357, 10, 0], [314, 332, 10, 1], [380, 360, 9, 3]],
  [[246, 283, 9, 2], [332, 271, 9, 0]],
  [[284, 204, 8, 1]]
];
/* [层, x, y] */
const BELL_SPOTS = [[0, 185, 554], [1, 405, 473], [2, 224, 400], [3, 360, 334], [4, 281, 253], [5, 320, 194],
  [0, 417, 550], [1, 213, 474], [2, 350, 397]];

const GARLANDS = TIERS.map((tier, i) => {
  const h = tier.b - tier.a;
  const y = tier.b - h * 0.2;
  const half = tier.w * (i === 0 ? 0.64 : 0.61);
  const tilt = (i % 2 ? 1 : -1) * 6;
  const p0 = [CX - half, y + tilt], p1 = [CX, y + h * 0.29], p2 = [CX + half, y - tilt];
  const count = Math.max(5, Math.round(half * 2 / 24));
  const bulbs = [];
  for (let j = 0; j < count; j++) {
    const p = (j + 0.5) / count, q = 1 - p;
    bulbs.push([
      q * q * p0[0] + 2 * q * p * p1[0] + p * p * p2[0],
      q * q * p0[1] + 2 * q * p * p1[1] + p * p * p2[1] + 3
    ]);
  }
  return { p0, p1, p2, bulbs };
});

/* ───────── 预渲染素材 ───────── */
function offscreen(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
}

const glowCache = {};
function glowSprite(color) {
  if (glowCache[color]) return glowCache[color];
  const c = offscreen(96, 96), g = c.getContext('2d');
  const grad = g.createRadialGradient(48, 48, 0, 48, 48, 48);
  grad.addColorStop(0, color);
  grad.addColorStop(0.18, color + 'bb');
  grad.addColorStop(0.5, color + '33');
  grad.addColorStop(1, color + '00');
  g.fillStyle = grad;
  g.fillRect(0, 0, 96, 96);
  return (glowCache[color] = c);
}
function glow(x, y, r, color, alpha) {
  if (alpha <= 0.005 || r <= 0) return;
  const oldAlpha = ctx.globalAlpha, oldOp = ctx.globalCompositeOperation;
  ctx.globalAlpha = oldAlpha * clamp(alpha);
  ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(glowSprite(color), x - r, y - r, r * 2, r * 2);
  ctx.globalAlpha = oldAlpha;
  ctx.globalCompositeOperation = oldOp;
}

const ORNAMENT_SPRITES = [
  ['#ff8d82', '#d5273b', '#640b20'],
  ['#fff0a8', '#efac25', '#80470a'],
  ['#c9f6ff', '#3aa9d4', '#0c446b'],
  ['#ffd0e8', '#d65a9b', '#671c55']
].map(([light, mid, dark]) => {
  const c = offscreen(96, 112), g = c.getContext('2d');
  const grad = g.createRadialGradient(34, 46, 3, 48, 64, 46);
  grad.addColorStop(0, light);
  grad.addColorStop(0.45, mid);
  grad.addColorStop(1, dark);
  g.fillStyle = grad;
  g.beginPath(); g.arc(48, 64, 42, 0, TAU); g.fill();
  g.strokeStyle = '#ffffff55'; g.lineWidth = 5;
  g.beginPath(); g.ellipse(48, 68, 41, 13, -0.15, 0.1, Math.PI - 0.1); g.stroke();
  g.fillStyle = '#ffffffd0';
  g.beginPath(); g.ellipse(32, 47, 12, 8, -0.7, 0, TAU); g.fill();
  g.fillStyle = '#d9a93f';
  g.fillRect(37, 13, 22, 13);
  g.strokeStyle = '#f7d989'; g.lineWidth = 5;
  g.beginPath(); g.arc(48, 11, 7, 0, TAU); g.stroke();
  return c;
});

let tierSprites = [];
function buildTier(index, res) {
  const { a, b, w, n } = TIERS[index];
  const h = b - a;
  const x0 = CX - w - 24, y0 = a - 16, bw = w * 2 + 48, bh = h + 56;
  const c = offscreen(bw * res, bh * res), g = c.getContext('2d');
  g.scale(res, res);
  g.translate(-x0, -y0);
  const rnd = random(100 + index * 17);
  const edgeY = x => b - 6 + 15 * (1 - ((x - CX) / w) ** 2);
  const tips = [];
  for (let j = 0; j <= n; j++) {
    const x = CX - w + 2 * w * j / n;
    tips.push([x, edgeY(x) + (j % 2 ? 3 : -1)]);
  }
  const left = [[CX, a], [CX - w * 0.27, a + h * 0.72], tips[0]];
  const right = [tips[n], [CX + w * 0.27, a + h * 0.72], [CX, a]];
  const arches = [];
  for (let j = 0; j < n; j++) {
    const p = tips[j], q = tips[j + 1];
    arches.push([p, [(p[0] + q[0]) / 2 + (CX - (p[0] + q[0]) / 2) * 0.04, Math.min(p[1], q[1]) - 15], q]);
  }
  const outline = new Path2D();
  outline.moveTo(CX, a);
  outline.quadraticCurveTo(...left[1], ...left[2]);
  arches.forEach(s => outline.quadraticCurveTo(...s[1], ...s[2]));
  outline.quadraticCurveTo(...right[1], ...right[2]);
  outline.closePath();

  const fill = g.createLinearGradient(0, a, 0, b + 10);
  fill.addColorStop(0, '#2e8260');
  fill.addColorStop(0.5, '#196047');
  fill.addColorStop(1, '#0e4535');
  g.save();
  g.shadowColor = '#00100bbb';
  g.shadowBlur = 14 * res;
  g.shadowOffsetY = 7 * res;
  g.fillStyle = fill;
  g.fill(outline);
  g.restore();

  const needle = (x, y, angle, len, color, width) => {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
    g.stroke();
  };
  g.lineCap = 'round';
  g.save();
  g.clip(outline);
  const palette = ['#0b3b2d', '#14503b', '#237052', '#348a62', '#56a877'];
  const amount = Math.round(w * h / 17);
  for (let k = 0; k < amount; k++) {
    const x = CX + (rnd() * 2 - 1) * w, y = a + rnd() * (h + 20);
    const lean = (x - CX) / w;
    const angle = Math.atan2(1, lean * 2.4) + (rnd() - 0.5) * 1.1;
    const depth = (y - a) / h;
    const tone = clamp(Math.floor(rnd() * 4 + depth * 1.3 - 0.3), 0, 4);
    needle(x, y, angle, 6 + rnd() * 8, palette[tone], 0.8 + rnd() * 0.9);
  }
  /* 枝条骨架，让每一层有分枝的层次 */
  tips.forEach((tip, j) => {
    const sx = CX + (tip[0] - CX) * 0.12, sy = a + h * 0.3;
    const mx = lerp(sx, tip[0], 0.45), my = lerp(sy, tip[1], 0.72);
    g.strokeStyle = '#72bc8a66';
    g.lineWidth = 1.8;
    g.beginPath(); g.moveTo(sx, sy); g.quadraticCurveTo(mx, my, tip[0], tip[1] - 2); g.stroke();
    for (let k = 2; k < 12; k++) {
      const p = k / 12, q = 1 - p;
      const x = q * q * sx + 2 * q * p * mx + p * p * tip[0];
      const y = q * q * sy + 2 * q * p * my + p * p * tip[1];
      const dir = j < n / 2 ? Math.PI * 0.72 : Math.PI * 0.28;
      needle(x, y, dir - 0.75, 9, '#5aa97855', 1.1);
      needle(x, y, dir + 0.75, 9, '#2f805a88', 1.1);
    }
  });
  g.restore();

  /* 毛茸茸的针叶边缘 */
  const fringe = (curve, count, baseAngle) => {
    const [p0, p1, p2] = curve;
    for (let k = 0; k <= count; k++) {
      const p = k / count, q = 1 - p;
      const x = q * q * p0[0] + 2 * q * p * p1[0] + p * p * p2[0];
      const y = q * q * p0[1] + 2 * q * p * p1[1] + p * p * p2[1];
      needle(x, y, baseAngle + (rnd() - 0.5) * 1.3, 4 + rnd() * 8,
        ['#1b6148', '#2b7b57', '#469768'][Math.floor(rnd() * 3)], 1.3);
    }
  };
  fringe(left, Math.round(h * 0.75), Math.PI * 0.82);
  fringe(right, Math.round(h * 0.75), Math.PI * 0.18);
  arches.forEach(s => fringe(s, Math.round(w * 2 / n * 0.7), Math.PI / 2));

  /* 积雪：枝梢上的雪团与霜点 */
  g.shadowColor = '#bfe4ff';
  g.shadowBlur = 3 * res;
  tips.forEach((tip, j) => {
    const dir = j < n / 2 ? 1 : -1;
    const len = 13 + rnd() * 10;
    g.fillStyle = '#eaf7ffe0';
    g.beginPath();
    g.moveTo(tip[0] - dir * 2, tip[1] - 2);
    g.quadraticCurveTo(tip[0] + dir * len * 0.3, tip[1] - 11, tip[0] + dir * len, tip[1] - 9);
    g.quadraticCurveTo(tip[0] + dir * len * 0.55, tip[1] - 3, tip[0] + dir * len * 0.35, tip[1] - 4);
    g.quadraticCurveTo(tip[0] + dir * 3, tip[1] + 2, tip[0] - dir * 2, tip[1] - 2);
    g.fill();
  });
  g.shadowBlur = 0;
  for (let k = 0; k < w * 0.7; k++) {
    const x = CX + (rnd() * 2 - 1) * w * 0.85;
    const y = edgeY(x) - 8 - rnd() * h * 0.45;
    if (g.isPointInPath(outline, (x - x0) * res, (y - y0) * res)) {
      g.fillStyle = `rgba(222,243,255,${0.18 + rnd() * 0.4})`;
      g.beginPath(); g.arc(x, y, 0.6 + rnd() * 1.1, 0, TAU); g.fill();
    }
  }
  return { c, x0, y0, bw, bh };
}

/* 固定的随机布景 */
const rndScene = random(2026);
const SKY_STARS = Array.from({ length: 110 }, () => [rndScene(), rndScene() * 0.72, 0.5 + rndScene() * 1.3, rndScene() * TAU]);
const FLAKES = Array.from({ length: 170 }, () => [rndScene(), rndScene(), 0.7 + rndScene() ** 2 * 2.6, 0.4 + rndScene() * 0.8, rndScene() * TAU]);
const PINES = [];
for (let x = -760; x < 1360; x += 30 + rndScene() * 36) {
  PINES.push([x, 612 + rndScene() * 24, 30 + rndScene() * (Math.abs(x - CX) < 200 ? 34 : 70)]);
}

/* ───────── 编舞：由 t 得到整棵树的姿态 ───────── */
const SWAY_KEYS = [[0, 0],
  ...BEATS.map((b, i) => {
    let amp = b < FAST ? 0.42 + 0.3 * b / FAST : 1;
    if (ACCENTS.includes(b)) amp *= 1.22;
    return [b, (i % 2 ? 1 : -1) * amp];
  }),
  [END, 0], [30, 0]];

function swayAt(t) {
  let k = 0;
  while (k < SWAY_KEYS.length - 2 && SWAY_KEYS[k + 1][0] <= t) k++;
  const [t0, v0] = SWAY_KEYS[k], [t1, v1] = SWAY_KEYS[k + 1];
  const d = Math.min((t1 - t0) * 0.82, 0.6);
  let v = lerp(v0, v1, smooth((t - (t1 - d)) / d));
  if (k > 0) { /* 落在拍点后的惯性回弹 */
    const dt = t - t0;
    v += Math.sign(v0 - SWAY_KEYS[k - 1][1]) * env(dt, 9) * Math.sin(dt * 22) * 0.16;
  }
  return v;
}

function poseAt(t) {
  let hop = 0, squash = 0;
  const flare = [0, 0, 0, 0, 0, 0];
  BEATS.forEach(b => {
    const accent = ACCENTS.includes(b), fast = b >= FAST;
    const height = fast ? (accent ? 30 : 11) : (accent ? 17 : 0);
    const air = fast ? 0.3 : 0.34;
    /* 起跳在拍前，落地正好在拍点上 */
    if (t > b - air && t < b) hop = Math.max(hop, height * Math.sin(Math.PI * (t - b + air) / air));
    const dt = t - b;
    if (dt >= 0 && dt < 1.2) {
      const power = fast ? (accent ? 0.095 : 0.055) : (accent ? 0.072 : 0.036);
      squash += power * env(dt, 10) * Math.cos(dt * 20);
      for (let i = 0; i < 6; i++) {
        const d = dt - i * 0.032; /* 枝叶自下而上依次扬起 */
        if (d >= 0) flare[i] += power * 11 * env(d, 8) * Math.min(1, 0.45 + d * 14);
      }
    }
  });
  const wE = smooth((t - END) / 0.55);
  const wF = smooth((t - FAST + 0.04) / 0.22) * (1 - wE);
  return {
    t, hop, flare, wF, wE, wO: 1 - wF - wE,
    sway: swayAt(t),
    sx: 1 + squash * 0.75 - hop / 1100,
    sy: 1 - squash + hop / 650,
    beat: lastIndex(BEATS, t),
    beatE: env(since(BEATS, t), 7),
    accDt: since(ACCENTS, t),
    accE: env(since(ACCENTS, t), 4.5),
    bellE: env(since(BELLS, t), 5)
  };
}

const bendAt = (pose, y) => pose.sway * 31 * clamp((GROUND - y) / 500, 0, 1.2) ** 1.5;

function tierMatrix(pose, i) {
  const { a, b } = TIERS[i];
  const offB = bendAt(pose, b), k = (bendAt(pose, a) - offB) / (b - a);
  const fx = 1 + pose.flare[i] * 0.075, fy = 1 - pose.flare[i] * 0.07;
  const tilt = pose.sway * 0.028 * (i % 2 ? 0.7 : 1);
  return [fx, tilt, -k, fy, CX * (1 - fx) + offB + k * b, b * (1 - fy) - tilt * CX];
}
function worldPoint(pose, i, x, y) {
  const m = tierMatrix(pose, i);
  const px = m[0] * x + m[2] * y + m[4], py = m[1] * x + m[3] * y + m[5];
  return [CX + (px - CX) * pose.sx, GROUND - pose.hop + (py - GROUND) * pose.sy];
}

/* 某只金铃距最近一次敲响过了多久 */
function ringAge(bell, t) {
  for (let i = BELLS.length - 1; i >= 0; i--) {
    if (BELLS[i] <= t + 1e-4 && RINGS[i].includes(bell)) return Math.max(0, t - BELLS[i]);
  }
  return Infinity;
}

/* ───────── 背景 ───────── */
function drawSky(p) {
  const weights = [p.wO, p.wF, p.wE];
  const grad = ctx.createLinearGradient(0, 0, 0, ch);
  grad.addColorStop(0, mix(['#040b1f', '#14062f', '#160a2c'], weights));
  grad.addColorStop(0.55, mix(['#0d2443', '#2b1a68', '#481d4e'], weights));
  grad.addColorStop(1, mix(['#2d5674', '#11737a', '#a85c58'], weights));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, cw, ch);

  if (p.wF > 0.01) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    [['52,255,180', 0.18], ['130,100,255', 0.3], ['255,80,170', 0.09]].forEach(([rgb, at], r) => {
      const base = ch * at, tall = ch * 0.2;
      const wave = x => Math.sin(x * 0.012 / Math.max(0.6, cw / 700) + p.t * 1.5 + r * 2.1) * ch * 0.04
        + Math.sin(x * 0.029 - p.t * 2.1 + r) * ch * 0.014;
      for (let x = 0; x < cw; x += 7) {
        const y = base + wave(x);
        const strength = (0.12 + 0.13 * p.beatE) * p.wF * (0.65 + 0.35 * Math.sin(x * 0.07 + r * 3 + p.t * 3));
        const g = ctx.createLinearGradient(0, y - tall * 0.4, 0, y + tall * 0.6);
        g.addColorStop(0, `rgba(${rgb},0)`);
        g.addColorStop(0.55, `rgba(${rgb},${strength})`);
        g.addColorStop(1, `rgba(${rgb},0)`);
        ctx.fillStyle = g;
        ctx.fillRect(x, y - tall * 0.4, 7, tall);
      }
    });
    ctx.restore();
  }

  const bellIdx = lastIndex(BELLS, p.t);
  ctx.fillStyle = '#fff';
  SKY_STARS.forEach(([x, y, r, ph], i) => {
    const ring = bellIdx >= 0 && i % 7 === bellIdx % 7 ? p.bellE : 0;
    ctx.globalAlpha = clamp(0.4 + 0.25 * Math.sin(p.t * 2.4 + ph) + ring);
    ctx.beginPath(); ctx.arc(x * cw, y * ch, r * (0.8 + ring), 0, TAU); ctx.fill();
    if (ring > 0.05) glow(x * cw, y * ch, 12 * ring + 3, '#bfe6ff', ring);
  });
  ctx.globalAlpha = 1;

  /* 追光：仅快板段，随身体摆向左右扫动 */
  if (p.wF > 0.01) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    [[0, 1, '255,210,120'], [cw, -1, '110,220,255']].forEach(([x, side, rgb]) => {
      const tx = cw / 2 + p.sway * side * cw * 0.2, ty = ch * 0.12;
      const g = ctx.createLinearGradient(x, ch, tx, ty);
      g.addColorStop(0, `rgba(${rgb},${(0.17 + 0.13 * p.beatE) * p.wF})`);
      g.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x, ch);
      ctx.lineTo(tx - cw * 0.11, ty);
      ctx.lineTo(tx + cw * 0.11, ty);
      ctx.fill();
    });
    ctx.restore();
  }
}

function drawMoon(p) {
  const x = 500, y = 92;
  glow(x, y, 75 + 8 * p.bellE, '#b9d6ff', 0.3 + 0.12 * p.bellE);
  ctx.fillStyle = '#fff3c9';
  ctx.beginPath();
  ctx.arc(x, y, 25, -Math.PI * 0.42, Math.PI * 0.92);
  ctx.bezierCurveTo(x - 6, y + 10, x + 10, y - 5, x + 25 * Math.cos(-Math.PI * 0.42), y + 25 * Math.sin(-Math.PI * 0.42));
  ctx.fill();
}

function burst(x, y, dt, radius, color, count) {
  if (dt < 0 || dt > 1.35) return;
  const r = radius * (1 - Math.exp(-dt * 4.2));
  const alpha = clamp(1 - dt / 1.35);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  for (let k = 0; k < count; k++) {
    const angle = k / count * TAU, reach = r * (k % 2 ? 0.66 : 1);
    const px = x + Math.cos(angle) * reach, py = y + Math.sin(angle) * reach + dt * dt * 24;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 2.2 * alpha;
    ctx.beginPath();
    ctx.moveTo(px - Math.cos(angle) * 13 * alpha, py - Math.sin(angle) * 13 * alpha);
    ctx.lineTo(px, py);
    ctx.stroke();
    glow(px, py, 6, color, alpha);
  }
  ctx.globalAlpha = 1;
  glow(x, y, radius * 1.3, color, env(dt, 7) * 0.7);
  ctx.restore();
}

function drawSkyEvents(p) {
  /* 序章：重拍划过流星 */
  [[3.04, 70, 110, 1], [5.68, 530, 190, -1]].forEach(([at, x, y, dir]) => {
    const dt = p.t - at;
    if (dt < 0 || dt > 0.9) return;
    const hx = x + dir * dt * 190, hy = y + dt * 62;
    const g = ctx.createLinearGradient(hx - dir * 90, hy - 30, hx, hy);
    g.addColorStop(0, '#ffffff00');
    g.addColorStop(1, '#ffffff');
    ctx.strokeStyle = g;
    ctx.globalAlpha = 1 - dt / 0.9;
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(hx - dir * 90, hy - 30); ctx.lineTo(hx, hy); ctx.stroke();
    ctx.globalAlpha = 1;
    glow(hx, hy, 16, '#e8f4ff', 1 - dt / 0.9);
  });
  /* 快板：每个重拍一朵烟花 */
  [[8.4, 108, 196, '#ffd166'], [8.4, 492, 214, '#ff7b9c'], [10.32, 492, 200, '#72f1c4'],
    [12.24, 105, 225, '#8fc8ff'], [14.16, 485, 185, '#ff8fd0'], [14.16, 120, 130, '#ffe28a'],
    [16.08, 105, 180, '#8dffd2'], [16.08, 495, 230, '#ffcf6e'],
    [END, 105, 210, '#ffd989'], [END, 495, 210, '#ffd989']
  ].forEach(([at, x, y, color]) => burst(x, y, p.t - at, 72, color, 28));
}

function drawLandscape(p) {
  ctx.fillStyle = mix(['#193b5a', '#213b68', '#57345a'], [p.wO, p.wF, p.wE]);
  ctx.beginPath();
  ctx.moveTo(-1000, 1400);
  ctx.lineTo(-1000, 590);
  for (let x = -1000; x < 1600; x += 260) ctx.quadraticCurveTo(x + 130, 520 + ((x / 260) & 1) * 45, x + 260, 590);
  ctx.lineTo(1600, 1400);
  ctx.fill();

  ctx.fillStyle = mix(['#0c2a3f', '#111f45', '#2d1c3c'], [p.wO, p.wF, p.wE]);
  PINES.forEach(([x, y, h]) => {
    ctx.beginPath();
    for (let k = 0; k < 3; k++) {
      const top = y - h + k * h * 0.22, bottom = y - h * 0.45 + k * h * 0.25, half = h * (0.18 + k * 0.07);
      ctx.moveTo(x, top);
      ctx.lineTo(x + half, bottom);
      ctx.lineTo(x - half, bottom);
    }
    ctx.fill();
  });

  /* 小屋：窗灯跟着铃声眨眼 */
  ctx.fillStyle = '#4a2a35';
  ctx.fillRect(58, 599, 54, 40);
  ctx.fillStyle = '#e9f4ff';
  ctx.beginPath(); ctx.moveTo(49, 603); ctx.lineTo(85, 574); ctx.lineTo(121, 603); ctx.lineTo(114, 606); ctx.lineTo(85, 584); ctx.lineTo(56, 606); ctx.fill();
  ctx.fillStyle = '#4a2a35';
  ctx.beginPath(); ctx.moveTo(58, 604); ctx.lineTo(85, 583); ctx.lineTo(112, 604); ctx.fill();
  [[66, 611], [91, 611]].forEach(([x, y]) => {
    glow(x + 7, y + 7, 26, '#ffc45e', 0.4 + 0.5 * p.bellE);
    ctx.fillStyle = '#ffd47a';
    ctx.fillRect(x, y, 14, 14);
    ctx.strokeStyle = '#6b3a2e';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x + 7, y); ctx.lineTo(x + 7, y + 14); ctx.moveTo(x, y + 7); ctx.lineTo(x + 14, y + 7); ctx.stroke();
  });
}

function drawGround(p) {
  const g = ctx.createLinearGradient(0, 630, 0, 740);
  g.addColorStop(0, '#e6f2ff');
  g.addColorStop(0.35, mix(['#a8c4e4', '#a6b6ec', '#d9bcd0'], [p.wO, p.wF, p.wE]));
  g.addColorStop(1, mix(['#35587f', '#2d3f7c', '#59365f'], [p.wO, p.wF, p.wE]));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-1000, 1500);
  ctx.lineTo(-1000, 646);
  ctx.quadraticCurveTo(-300, 620, 60, 642);
  ctx.quadraticCurveTo(300, 626, 540, 642);
  ctx.quadraticCurveTo(900, 622, 1600, 648);
  ctx.lineTo(1600, 1500);
  ctx.fill();

  /* 树下光池与影子 */
  ctx.save();
  ctx.translate(CX, 650);
  ctx.scale(1, 0.2);
  const tone = p.wF > 0.5 ? ['#ff6b8b', '#ffd34d', '#4fe0b0', '#58bfff', '#c88bff'][Math.max(0, p.beat) % 5] : '#ffc766';
  glow(0, 0, 270 + 40 * p.beatE, tone, 0.35 + 0.4 * p.beatE);
  ctx.fillStyle = `rgba(15,35,70,${0.45 - p.hop / 150})`;
  ctx.beginPath(); ctx.arc(0, 0, 135 - p.hop, 0, TAU); ctx.fill();
  ctx.restore();

  /* 重拍在雪地上荡开的光环 */
  BEATS.forEach(b => {
    const accent = ACCENTS.includes(b), dt = p.t - b, life = accent ? 0.85 : 0.45;
    if (dt < 0 || dt > life || (!accent && b < FAST)) return;
    const rx = 90 + dt * (accent ? 340 : 260);
    ctx.strokeStyle = accent ? '#ffd879' : '#d8f4ff';
    ctx.globalAlpha = (1 - dt / life) * (accent ? 0.95 : 0.6);
    ctx.lineWidth = accent ? 4 : 2;
    ctx.beginPath(); ctx.ellipse(CX, 652, rx, rx * 0.15, 0, 0, TAU); ctx.stroke();
    ctx.globalAlpha = 1;
  });
}

/* ───────── 树 ───────── */
function drawPot() {
  ctx.fillStyle = '#5b3424';
  ctx.fillRect(283, 582, 34, 30);
  const g = ctx.createLinearGradient(260, 0, 340, 0);
  g.addColorStop(0, '#6e1328');
  g.addColorStop(0.42, '#d83b4a');
  g.addColorStop(1, '#6c1028');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.moveTo(257, 608); ctx.lineTo(343, 608); ctx.lineTo(330, 650); ctx.quadraticCurveTo(300, 658, 270, 650); ctx.fill();
  ctx.fillStyle = '#f1c15a';
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(253, 605, 94, 11, 5) : ctx.rect(253, 605, 94, 11); ctx.fill();
  ctx.strokeStyle = '#f7d77f';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  for (let x = 268; x <= 332; x += 16) ctx.lineTo(x, ((x - 268) / 16) % 2 ? 627 : 638);
  ctx.stroke();
}

function bulbState(p, g, j, x, y) {
  let color = '#ffcf73', power = 0.4;
  const t = p.t;
  if (t >= END) {
    color = '#ffdf96';
    power = 0.92 + 0.14 * Math.sin(t * 7 + j * 1.7 + g) * env(t - END, 1);
  } else if (t >= FAST) {
    color = ['#ff5a6e', '#ffd34d', '#55eda5', '#55c6ff', '#d88bff'][(j + g + p.beat) % 5];
    power = ((j + p.beat) % 2 ? 0.55 : 0.9) + 0.4 * p.beatE;
  } else {
    /* 序章：每两拍点亮一圈，自下而上 */
    const onAt = BEATS[g * 2] + j * 0.022;
    if (t >= onAt) power = 0.66 + 0.55 * env(t - onAt, 3.5) + 0.3 * p.beatE * ((j + p.beat) % 2 ? 0.35 : 1);
  }
  /* 重拍：一道白金色光波从树根冲到树顶 */
  if (p.accDt < 0.65) {
    const front = 630 - p.accDt * 1000;
    const wave = Math.exp(-(((y - front) / 38) ** 2));
    if (wave > 0.35 && t >= FAST) color = '#fff4c8';
    power += wave * 0.75;
  }
  return { color, power };
}

function drawGarland(p, g, rings) {
  const { p0, p1, p2, bulbs } = GARLANDS[g];
  ctx.strokeStyle = '#d9bd7399';
  ctx.lineWidth = 1.3;
  ctx.beginPath(); ctx.moveTo(...p0); ctx.quadraticCurveTo(...p1, ...p2); ctx.stroke();
  bulbs.forEach(([x, y], j) => {
    let { color, power } = bulbState(p, g, j, x, y);
    /* 铃声只照亮铃铛附近的灯 */
    let local = 0;
    rings.forEach((age, b) => {
      if (age > 1) return;
      const [, bx, by] = BELL_SPOTS[b];
      local = Math.max(local, env(age, 4.5) * clamp(1 - Math.hypot(x - bx, y - by) / 82));
    });
    if (local > 0.08) { color = '#d9f6ff'; power += local * 1.2; }
    glow(x, y, 9 + power * 10, color, power * 0.85);
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.ellipse(x, y, 3.1 + local * 2, 4.2 + local * 2, 0, 0, TAU); ctx.fill();
    ctx.globalAlpha = clamp(power);
    ctx.fillStyle = '#fffdf0';
    ctx.beginPath(); ctx.arc(x, y - 0.8, 1.6, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
  });
}

function drawOrnaments(p, i) {
  ORNAMENTS[i].forEach(([x, y, r, c], k) => {
    const swing = -p.sway * 0.16 + Math.sin(p.t * 9 + k + i) * p.beatE * 0.12;
    ctx.save();
    ctx.translate(x, y - r * 1.25);
    ctx.rotate(swing);
    ctx.drawImage(ORNAMENT_SPRITES[c], -r, -r * 0.1, r * 2, r * 2.33);
    const glint = p.beat >= 0 && (k + i + p.beat) % 3 === 0 ? p.beatE : 0;
    if (glint > 0.03) glow(-r * 0.3, r * 0.95, r * 2, '#fff1c4', glint * 0.8);
    ctx.restore();
  });
}

function drawBell(x, y, age) {
  const ring = env(age, 3.2);
  if (ring > 0.02) glow(x, y + 2, 26 + 30 * ring, '#ffe9a0', ring);
  ctx.save();
  ctx.translate(x, y - 14);
  ctx.rotate(isFinite(age) ? Math.sin(age * 19) * ring * 0.72 : 0);
  const s = 1 + 0.42 * env(age, 5);
  ctx.scale(s, s);
  const g = ctx.createLinearGradient(-13, 0, 13, 0);
  g.addColorStop(0, '#b16d13');
  g.addColorStop(0.36, '#fff0a6');
  g.addColorStop(1, '#c27c16');
  ctx.fillStyle = '#ffe9a6';
  ctx.beginPath(); ctx.arc(0, 24, 3.6, 0, TAU); ctx.fill();
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-13, 22);
  ctx.quadraticCurveTo(-8, 17, -8, 11);
  ctx.bezierCurveTo(-8, 0, 8, 0, 8, 11);
  ctx.quadraticCurveTo(8, 17, 13, 22);
  ctx.quadraticCurveTo(0, 25, -13, 22);
  ctx.fill();
  ctx.fillStyle = '#d63446';
  ctx.beginPath();
  ctx.moveTo(0, 3); ctx.lineTo(-10, -2); ctx.lineTo(-9, 7); ctx.closePath();
  ctx.moveTo(0, 3); ctx.lineTo(10, -2); ctx.lineTo(9, 7); ctx.closePath();
  ctx.fill();
  ctx.beginPath(); ctx.arc(0, 3, 3, 0, TAU); ctx.fill();
  ctx.restore();
}

function starPath(x, y, outer, inner, points, turn) {
  ctx.beginPath();
  for (let k = 0; k < points * 2; k++) {
    const a = -Math.PI / 2 + turn + k * Math.PI / points, r = k % 2 ? inner : outer;
    ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  ctx.closePath();
}

function drawStar(p) {
  ctx.save();
  ctx.transform(...tierMatrix(p, 5));
  const x = CX, y = 136;
  const bloom = p.wE * (0.55 + 0.45 * env(p.t - END, 1.4));
  const pulse = 1 + 0.32 * p.accE + 0.12 * p.beatE + 0.2 * bloom;
  glow(x, y, 62 + 50 * p.accE + 110 * bloom, '#ffd36a', 0.6 + 0.3 * p.accE);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let k = 0; k < 12; k++) {
    const a = k / 12 * TAU + p.t * 0.22;
    const len = 30 + (k % 2 ? 8 : 22) + 48 * p.accE + 85 * bloom;
    const g = ctx.createLinearGradient(x, y, x + Math.cos(a) * len, y + Math.sin(a) * len);
    g.addColorStop(0, `rgba(255,232,160,${0.35 + 0.45 * Math.max(p.accE, bloom)})`);
    g.addColorStop(1, 'rgba(255,220,130,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a - 0.05) * len, y + Math.sin(a - 0.05) * len);
    ctx.lineTo(x + Math.cos(a + 0.05) * len, y + Math.sin(a + 0.05) * len);
    ctx.fill();
  }
  ctx.restore();
  const g = ctx.createLinearGradient(x - 25, y - 28, x + 22, y + 26);
  g.addColorStop(0, '#fffbe0');
  g.addColorStop(0.5, '#ffd35a');
  g.addColorStop(1, '#e89018');
  ctx.fillStyle = g;
  ctx.strokeStyle = '#fff3bd';
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  starPath(x, y, 29 * pulse, 12.5 * pulse, 5, p.sway * 0.18);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#fffdf0cc';
  starPath(x, y, 13 * pulse, 6 * pulse, 5, p.sway * 0.18);
  ctx.fill();
  ctx.restore();
}

/* 快板的螺旋光带：每个重拍从树根出发，下一个重拍抵达树顶 */
function drawComets(p, front) {
  const runs = [[8.4, 10.32], [10.32, 12.24], [12.24, 14.16], [14.16, 16.08], [16.08, END]];
  const run = runs.findIndex(([a, b]) => p.t >= a && p.t < b);
  if (run < 0) return;
  const [a, b] = runs[run];
  const head = (p.t - a) / (b - a);
  const strands = run < 2 ? 1 : 2;
  for (let s = 0; s < strands; s++) {
    for (let k = 34; k >= 0; k--) {
      const q = head - k * 0.007;
      if (q < 0) continue;
      const angle = q * TAU * 2.25 + s * Math.PI + run * 1.3;
      if ((Math.cos(angle) >= 0) !== front) continue;
      const y = 612 - q * 468;
      const x = CX + Math.sin(angle) * lerp(232, 16, q) + bendAt(p, y);
      const py = y + Math.cos(angle) * lerp(26, 4, q) - p.hop;
      const fade = (1 - k / 35) * (front ? 1 : 0.45);
      const color = s ? '#72e8ff' : '#ffe083';
      glow(x, py, 5 + 11 * fade, color, fade);
      if (k === 0) {
        glow(x, py, 30, color, fade);
        ctx.fillStyle = '#fffef0';
        starPath(x, py, 9 * (front ? 1 : 0.7), 3, 4, p.t * 5);
        ctx.fill();
      }
    }
  }
}

function drawTree(p) {
  const rings = BELL_SPOTS.map((_, b) => ringAge(b, p.t));
  ctx.save();
  ctx.translate(CX, GROUND - p.hop);
  ctx.scale(p.sx, p.sy);
  ctx.translate(-CX, -GROUND);
  drawPot();
  tierSprites.forEach((sprite, i) => {
    ctx.save();
    ctx.transform(...tierMatrix(p, i));
    ctx.drawImage(sprite.c, sprite.x0, sprite.y0, sprite.bw, sprite.bh);
    drawGarland(p, i, rings);
    drawOrnaments(p, i);
    BELL_SPOTS.forEach(([tier, x, y], b) => { if (tier === i) drawBell(x, y, rings[b]); });
    ctx.restore();
  });
  drawStar(p);
  ctx.restore();
}

/* ───────── 礼物、铃声特效、雪、文字 ───────── */
const GIFTS = [
  [118, 668, 54, 40, '#d63b4d', '#ffe09a'],
  [173, 677, 38, 30, '#23906f', '#f6f1dc'],
  [446, 670, 58, 46, '#3569b8', '#ffd36b'],
  [501, 678, 36, 30, '#c9518f', '#fff0d2'],
  [401, 681, 34, 24, '#e9a62f', '#b92f45']
];
function drawGifts(p) {
  GIFTS.forEach(([x, y, w, h, body, ribbon], i) => {
    /* 礼物比树晚一点弹起，形成呼应 */
    let jump = 0;
    BEATS.forEach((b, n) => {
      const accent = ACCENTS.includes(b), fast = b >= FAST;
      const dt = p.t - b - i * 0.028;
      if (dt <= 0 || dt >= 0.3) return;
      const height = accent ? (fast ? 21 : 10) : (n % 2 === i % 2 ? (fast ? 10 : 3) : 0);
      jump = Math.max(jump, height * Math.sin(Math.PI * dt / 0.3));
    });
    ctx.fillStyle = 'rgba(30,55,100,.28)';
    ctx.beginPath(); ctx.ellipse(x, y + 1, w * 0.65 - jump * 0.4, 5, 0, 0, TAU); ctx.fill();
    ctx.save();
    ctx.translate(x, y - jump);
    ctx.rotate((i % 2 ? 1 : -1) * jump * 0.006);
    ctx.fillStyle = body;
    ctx.fillRect(-w / 2, -h, w, h);
    ctx.fillStyle = '#0003';
    ctx.fillRect(w * 0.2, -h, w * 0.3, h);
    ctx.fillStyle = body;
    ctx.fillRect(-w / 2 - 3, -h - 3, w + 6, 9);
    ctx.fillStyle = ribbon;
    ctx.fillRect(-4, -h - 3, 8, h + 3);
    ctx.strokeStyle = ribbon;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(-8, -h - 8, 9, 4.5, 0.4, 0, TAU);
    ctx.moveTo(17, -h - 8);
    ctx.ellipse(8, -h - 8, 9, 4.5, -0.4, 0, TAU);
    ctx.stroke();
    ctx.restore();
  });
}

function drawNote(x, y, color) {
  ctx.fillStyle = ctx.strokeStyle = color;
  ctx.beginPath(); ctx.ellipse(x, y, 5.5, 4, -0.4, 0, TAU); ctx.fill();
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x + 4.6, y - 1); ctx.lineTo(x + 4.6, y - 20); ctx.quadraticCurveTo(x + 7, y - 13, x + 13, y - 10); ctx.stroke();
}

function drawBellEffects(p) {
  BELL_SPOTS.forEach(([tier, x, y], b) => {
    const age = ringAge(b, p.t);
    if (age > 1.1) return;
    const [wx, wy] = worldPoint(p, tier, x, y);
    const fade = clamp(1 - age / 1.1);
    const flash = env(age, 5);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = '#fff7cf';
    ctx.globalAlpha = clamp(flash * 1.2);
    starPath(wx, wy, 12 + 34 * flash, 2.2, 4, 0);
    ctx.fill();
    ctx.strokeStyle = '#bdefff';
    ctx.globalAlpha = fade * fade;
    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(wx, wy, 15 + age * 52, 0, TAU); ctx.stroke();
    ctx.globalAlpha = fade;
    for (let k = 0; k < 6; k++) {
      const a = k / 6 * TAU + b;
      const r = 14 + 34 * (1 - Math.exp(-age * 5));
      glow(wx + Math.cos(a) * r, wy + Math.sin(a) * r + age * age * 18, 7, '#fff0ae', fade);
    }
    ctx.restore();
    /* 音符向树外飘起 */
    const side = wx < CX ? -1 : 1;
    ctx.globalAlpha = fade * clamp(age * 12);
    drawNote(wx + side * (22 + age * 38) + Math.sin(age * 7) * 5, wy - 8 - age * 56, b % 2 ? '#c9f2ff' : '#ffe59a');
    ctx.globalAlpha = 1;
  });
}

/* 雪速随段落变化；对速度积分，拖动后雪花位置依旧准确 */
const snowTime = t => Math.min(t, FAST) + 2.6 * clamp(t - FAST, 0, END - FAST) + 0.55 * Math.max(0, t - END);

function drawSnow(p) {
  const T = snowTime(p.t);
  ctx.fillStyle = '#f4faff';
  FLAKES.forEach(([x, y, r, speed, ph]) => {
    const py = ((y + T * speed * 0.055) % 1) * (ch + 20) - 10;
    const px = ((x + Math.sin(T * 0.9 + ph) * 0.018 + p.wF * p.sway * 0.012 * r) % 1 + 1) % 1 * cw;
    ctx.globalAlpha = 0.25 + r * 0.2;
    ctx.beginPath(); ctx.arc(px, py, r * clamp(scale, 0.65, 1.2), 0, TAU); ctx.fill();
  });
  ctx.globalAlpha = 1;
}

function drawText(p) {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  /* 尾声贺词逐字亮起 */
  if (p.t >= END) {
    const serif = '"Songti SC","STSong","Noto Serif CJK SC","SimSun",serif';
    [...'圣诞快乐'].forEach((ch_, i) => {
      const q = clamp((p.t - END - i * 0.13) / 0.45);
      if (!q) return;
      const x = CX - 84 + i * 56, y = 72 + (1 - smooth(q)) * 18;
      ctx.globalAlpha = smooth(q);
      glow(x, y - 16, 44, '#ffbd5c', 0.45 * smooth(q));
      ctx.font = `700 45px ${serif}`;
      ctx.lineWidth = 5;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#4a1238';
      ctx.strokeText(ch_, x, y);
      ctx.fillStyle = '#ffedb5';
      ctx.fillText(ch_, x, y);
    });
    ctx.globalAlpha = smooth((p.t - END - 0.55) / 0.5);
    ctx.font = '600 13px system-ui,sans-serif';
    ctx.fillStyle = '#fff4d6';
    ctx.fillText('M E R R Y   C H R I S T M A S', CX, 96);
    ctx.globalAlpha = 1;
  }
  const section = p.t >= END ? 2 : p.t >= FAST ? 1 : 0;
  const start = [0, FAST, END][section];
  const enter = section ? smooth((p.t - start) / 0.3) : 1;
  ctx.globalAlpha = enter;
  ctx.font = '600 15px system-ui,sans-serif';
  ctx.fillStyle = '#fff';
  ctx.shadowColor = '#06102a';
  ctx.shadowBlur = 8;
  ctx.fillText(['✦ 序章 · 点灯 ✦', '✦ 快板 · 起舞 ✦', '✦ 尾声 · 祝福 ✦'][section], CX, 718 + (1 - enter) * 10);
  ctx.shadowBlur = 0;
  ctx.globalAlpha = 1;
}

function render(time) {
  const t = clamp(time, 0, duration);
  const p = poseAt(t);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawSky(p);

  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(scale, scale);
  drawMoon(p);
  drawSkyEvents(p);
  drawLandscape(p);
  drawGround(p);
  drawComets(p, false);
  drawTree(p);
  drawComets(p, true);
  drawGifts(p);
  drawBellEffects(p);
  ctx.restore();

  drawSnow(p);

  /* 段落转换的一次柔光 */
  const flash = 0.34 * env(t - FAST, 7) + 0.24 * env(t - END, 4);
  if (flash > 0.005) {
    ctx.fillStyle = `rgba(255,232,190,${flash})`;
    ctx.fillRect(0, 0, cw, ch);
  }

  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(scale, scale);
  drawText(p);
  ctx.restore();
}

function resize() {
  cw = stage.clientWidth || 600;
  ch = stage.clientHeight || 700;
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(cw * dpr);
  canvas.height = Math.round(ch * dpr);
  scale = Math.min(cw / 500, ch / 710);
  ox = cw / 2 - CX * scale;
  oy = (ch - 710 * scale) / 2 - 30 * scale;
  const res = clamp(scale * dpr * 1.1, 0.75, 2.6);
  tierSprites = TIERS.map((_, i) => buildTier(i, res));
  render(viewTime);
}

/* ───────── 播放控制 ───────── */
let viewTime = 0;       /* 当前画面所在的时刻 */
let pending = null;     /* 音频尚未能跳转时暂存的目标 */
let scrubbing = false;
let frame = 0;
let anchorMedia = 0, anchorWall = 0, lastMedia = -1;
let blobState = 0, resumeAfterLoad = false;

function syncUI() {
  if (!scrubbing) seek.value = viewTime.toFixed(2);
  seek.setAttribute('aria-valuetext', `${viewTime.toFixed(1)} 秒`);
  seek.style.setProperty('--done', `${clamp(viewTime / duration) * 100}%`);
  clockLabel.textContent = `${viewTime.toFixed(1)} / ${duration.toFixed(1)} 秒`;
  const label = !music.paused && !music.ended ? '暂停' : viewTime >= duration - 0.05 ? '重播' : '播放';
  if (play.textContent !== label) play.textContent = label;
}
function show(t) {
  viewTime = clamp(t, 0, duration);
  render(viewTime);
  syncUI();
}
function resetAnchor() {
  anchorMedia = music.currentTime;
  anchorWall = performance.now();
  lastMedia = -1;
}
/* 在音频时钟的两次更新之间做平滑插值，且绝不超前超过 0.08 秒 */
function mediaClock() {
  const media = music.currentTime, now = performance.now();
  let guess = anchorMedia + (now - anchorWall) / 1000 * music.playbackRate;
  if (media !== lastMedia) {
    lastMedia = media;
    if (Math.abs(guess - media) > 0.045) { anchorMedia = guess = media; anchorWall = now; }
  }
  return clamp(guess, media - 0.05, media + 0.08);
}
function tick() {
  if (music.paused || music.ended) return;
  if (pending === null && !music.seeking) show(mediaClock());
  frame = requestAnimationFrame(tick);
}

function canSeek(t) {
  const ranges = music.seekable;
  for (let i = 0; i < ranges.length; i++) {
    if (t >= ranges.start(i) - 0.05 && t <= ranges.end(i) + 0.05) return true;
  }
  return false;
}
/* 个别静态服务器不支持分段请求，导致音频无法跳转：此时把同一个 music.wav 整个读入内存 */
async function loadWholeFile() {
  if (blobState) return;
  blobState = 1;
  resumeAfterLoad = !music.paused;
  try {
    const response = await fetch('../music.wav');
    if (!response.ok) throw new Error(response.status);
    const url = URL.createObjectURL(await response.blob());
    blobState = 2;
    music.src = url;
    music.load();
  } catch (error) {
    blobState = 2;
    if (pending !== null) music.currentTime = pending;
    pending = null;
  }
}
function seekTo(t) {
  t = clamp(t, 0, duration);
  if (music.readyState < 1 || blobState === 1) {
    pending = t;
  } else if (t === 0 || blobState === 2 || canSeek(t)) {
    pending = null;
    music.currentTime = t;
    resetAnchor();
  } else {
    pending = t;
    loadWholeFile();
  }
  show(t);
}

function startPlayback() {
  const attempt = music.play();
  if (attempt) attempt.catch(() => syncUI());
}
play.addEventListener('click', () => {
  if (!music.paused && !music.ended) { music.pause(); return; }
  if (music.ended || viewTime >= duration - 0.05) seekTo(0);
  startPlayback();
});
replay.addEventListener('click', () => {
  seekTo(0);
  startPlayback();
});

seek.addEventListener('pointerdown', () => { scrubbing = true; });
['pointerup', 'pointercancel', 'change', 'blur'].forEach(type =>
  seek.addEventListener(type, () => { scrubbing = false; syncUI(); }));
window.addEventListener('pointerup', () => { scrubbing = false; });
seek.addEventListener('input', () => seekTo(Number(seek.value)));
seek.addEventListener('keydown', event => {
  const step = { ArrowLeft: -0.5, ArrowDown: -0.5, ArrowRight: 0.5, ArrowUp: 0.5, PageDown: -2, PageUp: 2 }[event.key];
  if (!step) return;
  event.preventDefault();
  seekTo(viewTime + step);
});

music.addEventListener('loadedmetadata', () => {
  if (isFinite(music.duration) && music.duration > 0) {
    duration = music.duration;
    seek.max = duration.toFixed(2);
  }
  if (pending !== null) {
    const target = pending;
    seekTo(target);
  } else show(viewTime);
  if (resumeAfterLoad) { resumeAfterLoad = false; startPlayback(); }
});
music.addEventListener('play', () => { resetAnchor(); cancelAnimationFrame(frame); frame = requestAnimationFrame(tick); syncUI(); });
music.addEventListener('playing', resetAnchor);
music.addEventListener('pause', () => {
  cancelAnimationFrame(frame);
  if (pending === null && blobState !== 1) show(music.currentTime);
});
music.addEventListener('ended', () => { cancelAnimationFrame(frame); show(duration); });
['seeked', 'timeupdate'].forEach(type => music.addEventListener(type, () => {
  if (type === 'seeked') resetAnchor();
  if (music.paused && !music.ended && pending === null && blobState !== 1 && !scrubbing) show(music.currentTime);
}));

if (window.ResizeObserver) new ResizeObserver(() => {
  if (stage.clientWidth !== cw || stage.clientHeight !== ch) resize();
}).observe(stage);
window.addEventListener('resize', resize);
resize();
if (music.readyState >= 1) music.dispatchEvent(new Event('loadedmetadata'));
else syncUI();
