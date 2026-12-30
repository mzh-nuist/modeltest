'use strict';

const CUES = {
  duration: 19,
  beats: [0.4, 1.06, 1.72, 2.38, 3.04, 3.7, 4.36, 5.02, 5.68, 6.34, 7, 7.66,
    8.4, 8.88, 9.36, 9.84, 10.32, 10.8, 11.28, 11.76, 12.24, 12.72, 13.2,
    13.68, 14.16, 14.64, 15.12, 15.6, 16.08, 16.56],
  accents: [0.4, 3.04, 5.68, 8.4, 10.32, 12.24, 14.16, 16.08],
  bells: [1.39, 2.71, 4.03, 5.35, 6.67, 7.99, 9.12, 10.08, 11.04, 12, 12.96,
    13.92, 14.88, 15.84, 16.8],
  sections: { opening: 0, faster: 8.4, ending: 17.35 }
};
const DUR = CUES.duration;
const T_FAST = CUES.sections.faster;
const T_END = CUES.sections.ending;

const music = document.querySelector('#music');
const playBtn = document.querySelector('#play');
const seek = document.querySelector('#seek');
const stage = document.querySelector('#stage');
const timeEl = document.querySelector('#time');
const sectionEl = document.querySelector('#section');

const canvas = document.createElement('canvas');
stage.appendChild(canvas);
const ctx = canvas.getContext('2d');

let cw = 1, ch = 1, dpr = 1;
function resize() {
  const r = stage.getBoundingClientRect();
  cw = Math.max(1, r.width);
  ch = Math.max(1, r.height);
  dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(cw * dpr);
  canvas.height = Math.round(ch * dpr);
}
if (window.ResizeObserver) new ResizeObserver(resize).observe(stage);
window.addEventListener('resize', resize);
resize();

/* ---------- deterministic helpers ---------- */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, u) => a + (b - a) * u;
function smooth(a, b, t) {
  const u = clamp((t - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
}
function rnd(i, k) {
  const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return x - Math.floor(x);
}
function pulseEnv(t, times, decay, attack) {
  let last = -1;
  for (let i = times.length - 1; i >= 0; i--) {
    if (times[i] <= t) { last = times[i]; break; }
  }
  if (last < 0) return 0;
  const dt = t - last;
  return Math.min(1, dt / attack) * Math.exp(-dt * decay);
}
// integral of a section-dependent rate, so motion stays a pure function of t
function phase(t, w0, w1, w2) {
  return w0 * Math.min(t, T_FAST)
    + w1 * clamp(t - T_FAST, 0, T_END - T_FAST)
    + w2 * Math.max(0, t - T_END);
}
function mix3(c0, c1, c2, w0, w1, w2) {
  return [
    c0[0] * w0 + c1[0] * w1 + c2[0] * w2,
    c0[1] * w0 + c1[1] * w1 + c2[1] * w2,
    c0[2] * w0 + c1[2] * w1 + c2[2] * w2
  ];
}
const rgb = (c, a) => a === undefined
  ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`
  : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

/* ---------- scene geometry (design space: x -500..500, y 0..1000) ---------- */
const LAYERS = [
  { top: 150, bot: 320, hw: 120 },
  { top: 240, bot: 430, hw: 185 },
  { top: 350, bot: 545, hw: 255 },
  { top: 465, bot: 665, hw: 330 },
  { top: 585, bot: 800, hw: 410 }
];
const LIGHTS = [];
LAYERS.forEach((L, li) => {
  const n = 5 + 2 * li;
  const a = L.hw * 0.8, y0 = L.bot - 46;
  for (let k = 0; k < n; k++) {
    const u = (k + 0.5) / n;
    LIGHTS.push({
      x: -a + 2 * a * u,
      y: y0 + 26 * Math.sin(Math.PI * u),
      hue: [0, 45, 120, 190, 285, 330][LIGHTS.length % 6],
      ph: LIGHTS.length * 1.7,
      bells: []
    });
  }
});
CUES.bells.forEach((b, k) => LIGHTS[(k * 7) % LIGHTS.length].bells.push(b));

const BAUBLES = [
  [-40, 255, 12, '#d94f4f'], [55, 292, 13, '#e8b64c'],
  [-95, 398, 14, '#5aa7d6'], [32, 418, 12, '#d94f4f'], [120, 472, 13, '#e8b64c'],
  [-160, 522, 15, '#c05ad1'], [-40, 562, 13, '#5aa7d6'], [92, 602, 14, '#d94f4f'],
  [-230, 652, 15, '#e8b64c'], [0, 682, 14, '#c05ad1'], [182, 702, 15, '#5aa7d6'],
  [-120, 742, 15, '#d94f4f'], [262, 762, 15, '#e8b64c'], [-300, 772, 14, '#5aa7d6']
];
const GIFTS = [
  { x: -235, y: 810, w: 110, h: 76, body: '#c0392b', ribbon: '#f1c40f', k: 1 },
  { x: 105, y: 826, w: 88, h: 58, body: '#1f7a6d', ribbon: '#e8e0c8', k: 0.7 },
  { x: 225, y: 842, w: 58, h: 42, body: '#7d4fa0', ribbon: '#ffd989', k: 0.85 }
];

/* ---------- drawing ---------- */
function drawFrame(t) {
  t = clamp(t, 0, DUR);
  const s1 = smooth(T_FAST - 0.3, T_FAST + 0.3, t);
  const s2 = smooth(T_END - 0.3, T_END + 0.3, t);
  const w0 = 1 - s1, w1 = s1 * (1 - s2), w2 = s2;

  const beat = pulseEnv(t, CUES.beats, 4.5, 0.04);
  const accent = pulseEnv(t, CUES.accents, 2.6, 0.03);
  const swayPh = phase(t, 1.6, 3.2, 1.0);
  const twkPh = phase(t, 2.2, 5.0, 1.6);
  const fall = phase(t, 60, 130, 45);

  const skyTop = mix3([11, 29, 58], [26, 16, 56], [7, 18, 38], w0, w1, w2);
  const skyBot = mix3([27, 58, 92], [58, 32, 80], [20, 38, 62], w0, w1, w2);
  const rim = mix3([255, 217, 137], [255, 120, 200], [150, 210, 255], w0, w1, w2);

  const s = Math.min(cw / 1000, ch / 1000);
  const ox = cw / 2, oy = (ch - 1000 * s) / 2;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cw, ch);
  ctx.translate(ox, oy);
  ctx.scale(s, s);

  // sky
  const sky = ctx.createLinearGradient(0, -400, 0, 900);
  sky.addColorStop(0, rgb(skyTop));
  sky.addColorStop(1, rgb(skyBot));
  ctx.fillStyle = sky;
  ctx.fillRect(-3000, -2000, 6000, 5000);

  // stars
  for (let i = 0; i < 70; i++) {
    const x = rnd(i, 11) * 3000 - 1500;
    const y = rnd(i, 12) * 850 - 180;
    const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(twkPh * 0.7 + i * 2.3));
    ctx.fillStyle = `rgba(230,240,255,${(0.25 + 0.55 * rnd(i, 13)) * tw})`;
    ctx.beginPath();
    ctx.arc(x, y, 0.8 + 1.6 * rnd(i, 14), 0, 6.2832);
    ctx.fill();
  }

  // moon
  const moonGlow = ctx.createRadialGradient(330, 150, 10, 330, 150, 130);
  moonGlow.addColorStop(0, 'rgba(245,236,200,0.35)');
  moonGlow.addColorStop(1, 'rgba(245,236,200,0)');
  ctx.fillStyle = moonGlow;
  ctx.fillRect(180, 0, 300, 300);
  ctx.fillStyle = '#f5ecc8';
  ctx.beginPath(); ctx.arc(330, 150, 46, 0, 6.2832); ctx.fill();
  const moonSky = mix3(skyTop, skyBot, skyBot, 0.58, 0.42, 0);
  ctx.fillStyle = rgb(moonSky);
  ctx.beginPath(); ctx.arc(346, 140, 40, 0, 6.2832); ctx.fill();

  // aurora ribbons in the faster section
  if (w1 > 0.01) {
    for (let band = 0; band < 2; band++) {
      ctx.beginPath();
      for (let x = -900; x <= 900; x += 45) {
        const y = 150 + band * 90 + 55 * Math.sin(x * 0.004 + swayPh * 0.35 + band * 2);
        x === -900 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      for (let x = 900; x >= -900; x -= 45) {
        const y = 210 + band * 90 + 55 * Math.sin(x * 0.004 + swayPh * 0.35 + band * 2);
        ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fillStyle = band === 0
        ? `rgba(140,90,220,${0.12 * w1})`
        : `rgba(70,200,170,${0.10 * w1})`;
      ctx.fill();
    }
  }

  // snowy hills + ground
  ctx.fillStyle = '#c3d2e4';
  ctx.beginPath(); ctx.ellipse(-520, 884, 720, 95, 0, 0, 6.2832); ctx.fill();
  ctx.beginPath(); ctx.ellipse(620, 884, 820, 115, 0, 0, 6.2832); ctx.fill();
  const ground = ctx.createLinearGradient(0, 880, 0, 1200);
  ground.addColorStop(0, '#e6eef8');
  ground.addColorStop(1, '#aebfd6');
  ctx.fillStyle = ground;
  ctx.fillRect(-3000, 882, 6000, 2200);
  for (let i = 0; i < 40; i++) {
    const x = rnd(i, 21) * 1500 - 750;
    const y = 895 + rnd(i, 22) * 100;
    const a = 0.5 + 0.5 * Math.sin(twkPh * 1.5 + i * 2.9);
    ctx.fillStyle = `rgba(255,255,255,${0.5 * a})`;
    ctx.beginPath(); ctx.arc(x, y, 1.6, 0, 6.2832); ctx.fill();
  }

  // tree shadow
  ctx.fillStyle = 'rgba(30,50,80,0.28)';
  ctx.beginPath(); ctx.ellipse(0, 884, 310, 26, 0, 0, 6.2832); ctx.fill();

  // gifts (bounce on accents)
  GIFTS.forEach((g, i) => {
    const dy = -10 * accent * g.k;
    const x = g.x, y = g.y + dy;
    ctx.fillStyle = g.body;
    ctx.fillRect(x, y, g.w, g.h);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(x, y + g.h * 0.7, g.w, g.h * 0.3);
    ctx.fillStyle = g.ribbon;
    ctx.fillRect(x + g.w / 2 - 6, y, 12, g.h);
    ctx.fillRect(x, y + 10, g.w, 9);
    ctx.beginPath();
    ctx.ellipse(x + g.w / 2 - 12, y - 6, 12, 7, -0.4, 0, 6.2832);
    ctx.ellipse(x + g.w / 2 + 12, y - 6, 12, 7, 0.4, 0, 6.2832);
    ctx.fill();
  });

  // ---- the tree (sway + pulse around its base) ----
  ctx.save();
  ctx.translate(0, 862);
  ctx.rotate(0.02 * Math.sin(swayPh) * (0.6 + 0.9 * w1) + 0.008 * accent * Math.sin(t * 18));
  const sc = 1 + 0.016 * beat + 0.03 * accent;
  ctx.scale(sc, sc);
  ctx.translate(0, -862);

  // trunk
  const trunk = ctx.createLinearGradient(-38, 0, 38, 0);
  trunk.addColorStop(0, '#5a3a22');
  trunk.addColorStop(0.5, '#7a5230');
  trunk.addColorStop(1, '#4a2e1a');
  ctx.fillStyle = trunk;
  ctx.fillRect(-38, 780, 76, 92);

  const greenTop = mix3([47, 125, 79], [38, 118, 96], [40, 105, 82], w0, w1, w2);
  const greenBot = mix3([16, 56, 36], [14, 48, 44], [13, 44, 38], w0, w1, w2);

  LAYERS.forEach((L) => {
    const { top, bot, hw } = L;
    const mid = (top + bot) / 2 + 20;
    const grad = ctx.createLinearGradient(0, top, 0, bot);
    grad.addColorStop(0, rgb(greenTop));
    grad.addColorStop(1, rgb(greenBot));
    ctx.beginPath();
    ctx.moveTo(0, top);
    ctx.quadraticCurveTo(hw * 0.62, mid, hw, bot - 10);
    const n = 6, step = (2 * hw) / n;
    for (let i = 0; i < n; i++) {
      const x1 = hw - step * i, x2 = hw - step * (i + 1);
      ctx.quadraticCurveTo((x1 + x2) / 2, bot + 16, x2, bot - 10);
    }
    ctx.quadraticCurveTo(-hw * 0.62, mid, 0, top);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // branch texture
    ctx.strokeStyle = 'rgba(0,20,10,0.22)';
    ctx.lineWidth = 3;
    for (let k = 1; k <= 3; k++) {
      const f = k / 4;
      for (const dir of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(0, top + (bot - top) * f * 0.7);
        ctx.quadraticCurveTo(dir * hw * f * 0.5, top + (bot - top) * (f * 0.7 + 0.15),
          dir * hw * f * 0.85, bot - 14);
        ctx.stroke();
      }
    }

    // snow on the scalloped edge
    ctx.beginPath();
    ctx.moveTo(hw, bot - 10);
    for (let i = 0; i < n; i++) {
      const x1 = hw - step * i, x2 = hw - step * (i + 1);
      ctx.quadraticCurveTo((x1 + x2) / 2, bot + 16, x2, bot - 10);
    }
    ctx.strokeStyle = 'rgba(235,245,255,0.85)';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.stroke();

    // section-tinted rim light on the right edge
    ctx.beginPath();
    ctx.moveTo(0, top);
    ctx.quadraticCurveTo(hw * 0.62, mid, hw, bot - 10);
    ctx.strokeStyle = rgb(rim, 0.28 + 0.3 * w1 + 0.2 * accent);
    ctx.lineWidth = 4;
    ctx.stroke();
  });

  // garland wires
  ctx.strokeStyle = 'rgba(10,25,18,0.5)';
  ctx.lineWidth = 2.5;
  LAYERS.forEach((L, li) => {
    const pts = LIGHTS.filter((_, j) => {
      let start = 0;
      for (let k = 0; k < li; k++) start += 5 + 2 * k;
      return j >= start && j < start + 5 + 2 * li;
    });
    ctx.beginPath();
    ctx.moveTo(-L.hw * 0.82, L.bot - 50);
    pts.forEach(p => ctx.lineTo(p.x, p.y));
    ctx.lineTo(L.hw * 0.82, L.bot - 50);
    ctx.stroke();
  });

  // baubles
  BAUBLES.forEach(([x, y, r, col], i) => {
    const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.15, x, y, r);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.25, col);
    g.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill();
    ctx.fillStyle = '#d9b45c';
    ctx.fillRect(x - 3, y - r - 5, 6, 6);
    const glint = 0.3 + 0.7 * accent;
    ctx.fillStyle = `rgba(255,255,255,${0.5 * glint})`;
    ctx.beginPath(); ctx.arc(x - r * 0.35, y - r * 0.4, r * 0.22, 0, 6.2832); ctx.fill();
  });

  // fairy lights: twinkle always, bells make their assigned light flare
  LIGHTS.forEach((p, j) => {
    let bell = 0, bellAge = 99;
    for (const b of p.bells) {
      if (b <= t) {
        const dt = t - b;
        const e = Math.min(1, dt / 0.02) * Math.exp(-dt * 3.2);
        if (e > bell) { bell = e; bellAge = dt; }
      }
    }
    const tw = 0.5 + 0.5 * Math.sin(twkPh + p.ph);
    const hue = lerp(46, p.hue, w1);
    const sat = lerp(90, 40, w2);
    const lig = lerp(58, 82, w2) + 18 * bell;
    const glowR = 13 + 7 * tw + 26 * bell + 5 * beat;
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, glowR);
    g.addColorStop(0, `hsla(${hue},${sat}%,${lig}%,${0.85 + 0.15 * bell})`);
    g.addColorStop(1, `hsla(${hue},${sat}%,${lig}%,0)`);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(p.x, p.y, glowR, 0, 6.2832); ctx.fill();
    ctx.fillStyle = `hsl(${hue},${sat}%,${Math.min(92, lig + 12)}%)`;
    ctx.beginPath(); ctx.arc(p.x, p.y, 4.5 + 2.5 * bell, 0, 6.2832); ctx.fill();

    if (bell > 0.04) {
      ctx.strokeStyle = `hsla(${hue},95%,85%,${bell})`;
      ctx.lineWidth = 2;
      for (let k = 0; k < 6; k++) {
        const a = k * Math.PI / 3 + p.ph;
        const r1 = 8 + 26 * bellAge * 3, r2 = r1 + 12 * bell;
        ctx.beginPath();
        ctx.moveTo(p.x + Math.cos(a) * r1, p.y + Math.sin(a) * r1);
        ctx.lineTo(p.x + Math.cos(a) * r2, p.y + Math.sin(a) * r2);
        ctx.stroke();
      }
      ctx.strokeStyle = `hsla(${hue},95%,85%,${0.6 * bell})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 10 + bellAge * 90, 0, 6.2832);
      ctx.stroke();
    }
  });

  // star on top
  const starGlow = 55 + 35 * accent + 30 * w2 + 10 * beat;
  const sg = ctx.createRadialGradient(0, 128, 4, 0, 128, starGlow);
  sg.addColorStop(0, `rgba(255,225,140,${0.75 + 0.25 * accent})`);
  sg.addColorStop(1, 'rgba(255,225,140,0)');
  ctx.fillStyle = sg;
  ctx.beginPath(); ctx.arc(0, 128, starGlow, 0, 6.2832); ctx.fill();
  ctx.save();
  ctx.translate(0, 128);
  ctx.rotate(0.25 * Math.sin(swayPh * 0.5) + 0.15 * accent);
  const R = 34 * (1 + 0.12 * accent + 0.08 * w2), r = 14;
  ctx.beginPath();
  for (let k = 0; k < 10; k++) {
    const a = -Math.PI / 2 + k * Math.PI / 5;
    const rr = k % 2 === 0 ? R : r;
    k === 0 ? ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr)
      : ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  const starFill = ctx.createLinearGradient(0, -R, 0, R);
  starFill.addColorStop(0, '#fff3c4');
  starFill.addColorStop(1, '#e8a53c');
  ctx.fillStyle = starFill;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  ctx.restore(); // end tree transform

  // snow (deterministic positions from t)
  for (let i = 0; i < 130; i++) {
    const speed = 0.7 + 0.6 * rnd(i, 3);
    const y = -200 + ((rnd(i, 6) * 1400 + fall * speed) % 1400);
    const x = rnd(i, 1) * 3000 - 1500 + (20 + 40 * rnd(i, 4)) * Math.sin(t * 0.8 + rnd(i, 5) * 6.28);
    ctx.fillStyle = `rgba(240,248,255,${0.35 + 0.5 * rnd(i, 7)})`;
    ctx.beginPath();
    ctx.arc(x, y, 1.5 + 3 * rnd(i, 2), 0, 6.2832);
    ctx.fill();
  }

  // closing greeting on the snow
  const greet = smooth(17.5, 18.3, t);
  if (greet > 0.01) {
    ctx.fillStyle = `rgba(43,74,111,${greet})`;
    ctx.font = '600 46px Georgia, "Times New Roman", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Merry Christmas · 圣诞快乐', 0, 952);
  }
}

/* ---------- playback / timeline ---------- */
let scrubbing = false;
seek.addEventListener('pointerdown', () => { scrubbing = true; });
window.addEventListener('pointerup', () => { scrubbing = false; });

playBtn.addEventListener('click', () => {
  if (!music.paused) {
    music.pause();
  } else {
    if (music.ended || music.currentTime >= DUR - 0.05) music.currentTime = 0;
    const p = music.play();
    if (p && p.catch) p.catch(() => {});
  }
});
seek.addEventListener('input', () => {
  const v = Number(seek.value);
  music.currentTime = v;
  drawFrame(v); // immediate repaint at the scrubbed moment, even while paused
});

const SECTION_LABELS = [
  [T_FAST, '序曲 · Opening'],
  [T_END, '欢腾 · Faster'],
  [Infinity, '尾声 · Ending']
];
let lastLabel = '';
function updateHud(t) {
  if (!scrubbing) seek.value = t;
  timeEl.textContent = t.toFixed(1) + ' / ' + DUR.toFixed(1) + ' s';
  playBtn.textContent = music.paused
    ? (music.ended || t >= DUR - 0.05 ? '重播' : '播放')
    : '暂停';
  const label = SECTION_LABELS.find(([end]) => t < end)[1];
  if (label !== lastLabel) {
    lastLabel = label;
    sectionEl.textContent = label;
  }
}

function loop() {
  const t = music.currentTime || 0;
  drawFrame(t);
  updateHud(t);
  requestAnimationFrame(loop);
}
drawFrame(0);
updateHud(0);
requestAnimationFrame(loop);
