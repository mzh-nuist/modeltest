(() => {
  'use strict';

  // 与 cue-sheet.json 严格一致的音乐时间表（离线 file:// 亦零延迟立即可用）
  const CUE_SHEET = {
    duration: 19,
    beats: [
      0.4, 1.06, 1.72, 2.38, 3.04, 3.7, 4.36, 5.02, 5.68, 6.34, 7.0, 7.66,
      8.4, 8.88, 9.36, 9.84, 10.32, 10.8, 11.28, 11.76, 12.24, 12.72, 13.2,
      13.68, 14.16, 14.64, 15.12, 15.6, 16.08, 16.56
    ],
    accents: [0.4, 3.04, 5.68, 8.4, 10.32, 12.24, 14.16, 16.08],
    bells: [
      1.39, 2.71, 4.03, 5.35, 6.67, 7.99,
      9.12, 10.08, 11.04, 12.0, 12.96, 13.92, 14.88, 15.84, 16.8
    ],
    sections: {
      opening: 0,
      faster: 8.4,
      ending: 17.35
    }
  };

  const DURATION = CUE_SHEET.duration;
  const SEC_FASTER = CUE_SHEET.sections.faster;
  const SEC_ENDING = CUE_SHEET.sections.ending;

  // DOM 引用
  const card = document.querySelector('.card');
  const stage = document.querySelector('#stage');
  const canvas = document.querySelector('#scene');
  const ctx = canvas.getContext('2d');
  const music = document.querySelector('#music');
  const playBtn = document.querySelector('#play');
  const playIcon = playBtn.querySelector('.btn-icon');
  const playText = playBtn.querySelector('.btn-text');
  const replayBtn = document.querySelector('#replay');
  const muteBtn = document.querySelector('#mute');
  const seek = document.querySelector('#seek');
  const timeNowEl = document.querySelector('#time-now');
  const timeTotalEl = document.querySelector('#time-total');
  const sectionPill = document.querySelector('#section-pill');
  const cueMarksEl = document.querySelector('#cue-marks');

  // 渲染与播放状态
  let currentTime = 0;
  let rafId = null;
  let isSeeking = false;
  let pendingAudioSeek = null;
  let viewWidth = 640;
  let viewHeight = 480;
  let dpr = 1;

  // 确定性伪随机数生成器（Mulberry32）
  function createRng(seed) {
    let a = seed >>> 0;
    return () => {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(edge0, edge1, x) {
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function mixRgb(c1, c2, t) {
    const r = Math.round(lerp(c1[0], c2[0], t));
    const g = Math.round(lerp(c1[1], c2[1], t));
    const b = Math.round(lerp(c1[2], c2[2], t));
    return `rgb(${r}, ${g}, ${b})`;
  }

  // 快速起音 + 指数衰减包络
  function impulse(t, eventTime, attack, decay) {
    const dt = t - eventTime;
    if (dt < -attack || dt > decay * 6) return 0;
    if (dt < 0) return smoothstep(-attack, 0, dt);
    return Math.exp(-dt / decay);
  }

  // 兼容圆角矩形绘制
  function drawRoundRect(x, y, w, h, r) {
    const rr = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  // =========================================================================
  // 1. 静态场景拓扑生成（完全确定性，不随帧重新随机）
  // =========================================================================
  const rng = createRng(20261225);

  // 6 层圣诞树几何参数（逻辑坐标系：以树底居中 (0, 0) 为锚点，向上为负 y）
  // 树干底部在 y = 0，树顶大星在 y = -372
  const TREE_TIERS = [
    { index: 0, baseY: -56, topY: -146, halfW: 158, topHalfW: 54, lobes: 9, droop: 18, phaseLag: 0.0 },
    { index: 1, baseY: -116, topY: -200, halfW: 134, topHalfW: 44, lobes: 8, droop: 16, phaseLag: 0.14 },
    { index: 2, baseY: -170, topY: -248, halfW: 112, topHalfW: 36, lobes: 7, droop: 14, phaseLag: 0.28 },
    { index: 3, baseY: -220, topY: -292, halfW: 88, topHalfW: 28, lobes: 6, droop: 12, phaseLag: 0.42 },
    { index: 4, baseY: -266, topY: -330, halfW: 64, topHalfW: 18, lobes: 5, droop: 10, phaseLag: 0.56 },
    { index: 5, baseY: -306, topY: -362, halfW: 40, topHalfW: 3, lobes: 4, droop: 8, phaseLag: 0.72 }
  ];

  // 为每一层生成细腻的松针笔触与覆雪高光点
  const TIER_DETAILS = TREE_TIERS.map((tier) => {
    const needles = [];
    const count = 24 + (5 - tier.index) * 8;
    for (let i = 0; i < count; i++) {
      const v = 0.12 + rng() * 0.84; // 0=顶, 1=底
      const maxX = lerp(tier.topHalfW, tier.halfW, v) * 0.88;
      const u = (rng() * 2 - 1) * maxX;
      const y = lerp(tier.topY, tier.baseY, v) + Math.sin((u / (maxX + 1)) * Math.PI) * 5;
      const len = 7 + rng() * 8;
      const angle = (u >= 0 ? 1 : -1) * (0.45 + rng() * 0.55) + Math.PI * 0.5;
      const shade = rng();
      needles.push({ x: u, y, len, angle, shade });
    }
    return { needles };
  });

  // 8 枚高音金色铃铛（分布在不同树层左右，与 15 次 bell 精准配对编舞）
  const BELL_ORNAMENTS = [
    { tier: 0, x: -102, y: -68, scale: 1.04 },
    { tier: 0, x: 96, y: -72, scale: 1.04 },
    { tier: 1, x: -84, y: -126, scale: 0.98 },
    { tier: 1, x: 80, y: -130, scale: 0.98 },
    { tier: 2, x: -64, y: -180, scale: 0.92 },
    { tier: 2, x: 62, y: -184, scale: 0.92 },
    { tier: 3, x: -42, y: -230, scale: 0.86 },
    { tier: 4, x: 34, y: -274, scale: 0.82 }
  ];

  // 15 次高音铃声到铃铛的优雅编舞映射（序幕自下而上依次点亮，中段左右交错飞跃）
  const BELL_CHOREO = [0, 1, 2, 3, 4, 5, 6, 7, 1, 4, 3, 6, 2, 5, 7];

  // 26 颗吹制玻璃彩球（红宝石、香槟金、琥珀橘、冰晶蓝）
  const BAUBLE_PALETTE = [
    { main: '#e23a46', light: '#ff9ca3', dark: '#73111c' }, // 红宝石
    { main: '#f4c15a', light: '#fff2be', dark: '#8d5b10' }, // 香槟金
    { main: '#4ec6e4', light: '#ccf6ff', dark: '#155972' }, // 冰蓝
    { main: '#f2784b', light: '#ffd1b8', dark: '#852e12' }  // 暖琥珀
  ];

  const BAUBLES = [
    { tier: 0, x: -126, y: -56, r: 9.2, color: 0, phase: 0.2 },
    { tier: 0, x: -56, y: -74, r: 9.6, color: 1, phase: 1.1 },
    { tier: 0, x: 8, y: -62, r: 8.8, color: 2, phase: 2.3 },
    { tier: 0, x: 60, y: -78, r: 9.4, color: 0, phase: 0.7 },
    { tier: 0, x: 124, y: -58, r: 9.0, color: 3, phase: 1.9 },

    { tier: 1, x: -102, y: -116, r: 8.6, color: 1, phase: 2.8 },
    { tier: 1, x: -38, y: -134, r: 8.8, color: 0, phase: 0.4 },
    { tier: 1, x: 26, y: -124, r: 8.5, color: 3, phase: 1.5 },
    { tier: 1, x: 100, y: -118, r: 8.6, color: 2, phase: 2.6 },

    { tier: 2, x: -82, y: -172, r: 8.0, color: 2, phase: 0.9 },
    { tier: 2, x: -20, y: -186, r: 8.2, color: 1, phase: 2.1 },
    { tier: 2, x: 40, y: -176, r: 7.8, color: 0, phase: 1.2 },
    { tier: 2, x: 80, y: -170, r: 7.8, color: 1, phase: 3.0 },

    { tier: 3, x: -58, y: -222, r: 7.4, color: 0, phase: 1.7 },
    { tier: 3, x: 4, y: -234, r: 7.6, color: 2, phase: 0.3 },
    { tier: 3, x: 54, y: -224, r: 7.4, color: 3, phase: 2.4 },

    { tier: 4, x: -34, y: -268, r: 6.8, color: 1, phase: 0.8 },
    { tier: 4, x: 14, y: -280, r: 6.8, color: 0, phase: 2.0 },
    { tier: 5, x: -12, y: -316, r: 6.0, color: 1, phase: 1.4 },
    { tier: 5, x: 16, y: -310, r: 5.8, color: 2, phase: 2.9 }
  ];

  // 5 条垂坠丝带珠链（按树层斜挂）
  const GARLANDS = [
    { tier: 0, x1: -136, y1: -66, cx: -6, cy: -34, x2: 122, y2: -98, beads: 22 },
    { tier: 1, x1: -110, y1: -134, cx: 4, cy: -98, x2: 112, y2: -124, beads: 19 },
    { tier: 2, x1: -90, y1: -176, cx: -4, cy: -152, x2: 86, y2: -198, beads: 16 },
    { tier: 3, x1: -72, y1: -234, cx: 2, cy: -206, x2: 66, y2: -224, beads: 13 },
    { tier: 4, x1: -48, y1: -274, cx: 0, cy: -252, x2: 44, y2: -288, beads: 10 }
  ];

  // 56 颗仙女小彩灯（分布于 6 层，归属就近铃铛以响应高音铃声级联点亮）
  const LIGHT_COLORS = [
    [255, 232, 162], // 暖香槟金
    [255, 134, 128], // 暖珊瑚红
    [138, 235, 255], // 冰雪青蓝
    [255, 202, 108], // 琥珀金
    [178, 255, 204]  // 极光薄荷
  ];

  const FAIRY_LIGHTS = [];
  TREE_TIERS.forEach((tier) => {
    const count = 13 - tier.index * 1.5;
    for (let i = 0; i < Math.floor(count); i++) {
      const frac = (i + 0.5) / Math.floor(count);
      const row = i % 2 === 0 ? 0.36 : 0.72;
      const maxW = lerp(tier.topHalfW, tier.halfW, row) * 0.9;
      const x = lerp(-maxW, maxW, frac) + (rng() - 0.5) * 10;
      const y = lerp(tier.topY, tier.baseY, row) + Math.sin(frac * Math.PI) * 9;

      // 找到最近的铃铛编号，用于高音铃声的局部联动闪烁
      let nearestBell = 0;
      let bestDist = Infinity;
      BELL_ORNAMENTS.forEach((b, idx) => {
        const d = Math.hypot(b.x - x, b.y - y);
        if (d < bestDist) {
          bestDist = d;
          nearestBell = idx;
        }
      });

      FAIRY_LIGHTS.push({
        tier: tier.index,
        x,
        y,
        colorIdx: (i + tier.index) % LIGHT_COLORS.length,
        phase: rng() * Math.PI * 2,
        nearestBell,
        bellDist: bestDist,
        r: 2.8 + rng() * 1.3
      });
    }
  });

  // 5 个树下圣诞礼物盒
  const GIFTS = [
    { x: -112, y: 12, w: 46, h: 36, body: '#c9333f', dark: '#8d1d27', ribbon: '#f8d482', side: -1, group: 0 },
    { x: -64, y: 18, w: 36, h: 28, body: '#1f6c5a', dark: '#114539', ribbon: '#ffe29c', side: -1, group: 1 },
    { x: -12, y: 21, w: 42, h: 30, body: '#e5a94c', dark: '#a9701e', ribbon: '#c72c3a', side: 0, group: 0 },
    { x: 56, y: 18, w: 48, h: 38, body: '#234a78', dark: '#152e4f', ribbon: '#f7d58b', side: 1, group: 1 },
    { x: 110, y: 12, w: 34, h: 27, body: '#b83c54', dark: '#771d31', ribbon: '#d9f5ff', side: 1, group: 0 }
  ];

  // 夜空星群（归一化坐标）
  const STARS = Array.from({ length: 78 }, () => ({
    nx: rng(),
    ny: rng() * 0.68,
    r: 0.7 + rng() * 1.6,
    phase: rng() * Math.PI * 2,
    speed: 1.4 + rng() * 2.4,
    warm: rng() > 0.68
  }));

  // 远景散景光斑（Faster 段明亮浮现，随重拍呼吸）
  const BOKEH = Array.from({ length: 24 }, () => ({
    nx: rng(),
    ny: 0.12 + rng() * 0.68,
    r: 12 + rng() * 26,
    hue: rng() > 0.45 ? 'gold' : rng() > 0.5 ? 'cyan' : 'rose',
    phase: rng() * Math.PI * 2
  }));

  // 96 片层次飘雪（完全确定性轨迹，随段落加速与减速）
  const SNOWFLAKES = Array.from({ length: 96 }, (_, i) => {
    const depth = i < 36 ? 0 : i < 72 ? 1 : 2; // 0远 1中 2近
    return {
      x0: rng(),
      y0: rng(),
      depth,
      r: depth === 0 ? 1.0 + rng() * 1.0 : depth === 1 ? 1.7 + rng() * 1.4 : 2.6 + rng() * 1.9,
      speed: depth === 0 ? 0.028 + rng() * 0.015 : depth === 1 ? 0.048 + rng() * 0.022 : 0.072 + rng() * 0.03,
      swayAmp: 0.008 + rng() * 0.018,
      swayFreq: 0.7 + rng() * 1.2,
      phase: rng() * Math.PI * 2,
      alpha: depth === 0 ? 0.36 : depth === 1 ? 0.62 : 0.86
    };
  });

  // 远景松林剪影（归一化 x）
  const DISTANT_PINES = Array.from({ length: 22 }, (_, i) => ({
    nx: (i + 0.35 + (rng() - 0.5) * 0.45) / 22,
    h: 18 + rng() * 34,
    w: 11 + rng() * 14
  }));

  // =========================================================================
  // 2. 真正的音乐时间轴分析器：全部从 t (秒) 确定性推导
  // =========================================================================

  // 分段连续积分的雪花时间进度（确保速度变化平滑、跳转完全确定）
  function snowTimeline(t) {
    // 0..8.4 速度 0.85；8.4..17.35 速度 1.85；17.35..19 速度 0.52
    if (t <= SEC_FASTER) {
      return 0.85 * t;
    }
    const p1 = 0.85 * SEC_FASTER;
    if (t <= SEC_ENDING) {
      return p1 + 1.85 * (t - SEC_FASTER);
    }
    const p2 = p1 + 1.85 * (SEC_ENDING - SEC_FASTER);
    return p2 + 0.52 * (t - SEC_ENDING);
  }

  // 根据 cue-sheet.json 的 beats 数组计算精确连续的浮点拍号 beatPos(t)
  function getBeatPosition(t) {
    const beats = CUE_SHEET.beats;
    const first = beats[0]; // 0.40
    const last = beats[beats.length - 1]; // 16.56

    if (t < first) {
      // 0.0 -> 0.4 柔和过渡到第 0 拍
      return (t - first) / 0.66;
    }
    if (t >= last) {
      // 16.56 之后按尾拍间隔延展，17.35 后由阻尼因子收束
      return (beats.length - 1) + (t - last) / 0.48;
    }
    // 二分查找区间
    let lo = 0;
    let hi = beats.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (beats[mid] <= t) lo = mid;
      else hi = mid;
    }
    const span = beats[hi] - beats[lo];
    return lo + (t - beats[lo]) / span;
  }

  // 汇总时刻 t 的全部音乐驱动状态
  function analyzeMusicAt(t) {
    const tc = clamp(t, 0, DURATION);

    // 1. 段落权重（带有清晰但顺滑的过渡）
    const fasterIn = smoothstep(SEC_FASTER - 0.14, SEC_FASTER + 0.24, tc);
    const endingIn = smoothstep(SEC_ENDING - 0.18, SEC_ENDING + 0.32, tc);
    const fasterW = fasterIn * (1 - endingIn);
    const endingW = endingIn;
    const openingW = 1 - fasterIn;

    const sectionName =
      tc < SEC_FASTER ? 'opening' :
      tc < SEC_ENDING ? 'faster' : 'ending';

    // 2. 节拍律动（beats）
    const beatPos = getBeatPosition(tc);
    // 计算离最近已发生 beat 的弹性脉冲
    let beatHit = 0;
    let latestBeatIdx = -1;
    for (let i = 0; i < CUE_SHEET.beats.length; i++) {
      const bt = CUE_SHEET.beats[i];
      if (tc >= bt - 0.03) latestBeatIdx = i;
      const e = impulse(tc, bt, 0.028, tc < SEC_FASTER ? 0.24 : 0.17);
      if (e > beatHit) beatHit = e;
    }

    // 3. 重拍驱动（accents）——整棵树大动作与礼物跳跃的核心引擎
    let accentHit = 0;
    let accentShock = 0;
    let accentDir = 1;
    let accentCount = 0;
    let activeAccentProgress = -1;

    for (let i = 0; i < CUE_SHEET.accents.length; i++) {
      const at = CUE_SHEET.accents[i];
      if (tc >= at) accentCount = i + 1;
      const e = impulse(tc, at, 0.035, tc < SEC_FASTER ? 0.42 : 0.32);
      if (e > accentHit) {
        accentHit = e;
        accentDir = i % 2 === 0 ? 1 : -1;
      }
      const dt = tc - at;
      if (dt >= 0 && dt < 0.85) {
        const p = dt / 0.85;
        if (activeAccentProgress < 0 || p < activeAccentProgress) {
          activeAccentProgress = p;
        }
        accentShock = Math.max(accentShock, (1 - p) * (1 - p));
      }
    }

    // 4. 高音铃声（bells）——驱动局部铃铛晃动、星芒与邻近灯饰
    const bellStates = BELL_ORNAMENTS.map(() => ({
      energy: 0,
      shake: 0,
      ringProgress: -1,
      sparkle: 0
    }));
    let totalBellEnergy = 0;

    for (let i = 0; i < CUE_SHEET.bells.length; i++) {
      const bt = CUE_SHEET.bells[i];
      const dt = tc - bt;
      if (dt >= -0.02 && dt <= 1.05) {
        const ornamentIdx = BELL_CHOREO[i % BELL_CHOREO.length];
        const energy = impulse(tc, bt, 0.02, 0.38);
        const shake = dt >= 0 ? Math.sin(dt * 42) * Math.exp(-dt * 4.2) : 0;
        const ringP = dt >= 0 && dt <= 0.78 ? dt / 0.78 : -1;
        const st = bellStates[ornamentIdx];
        if (energy > st.energy) {
          st.energy = energy;
          st.shake = shake;
          st.sparkle = Math.max(st.sparkle, energy);
        }
        if (ringP >= 0 && (st.ringProgress < 0 || ringP < st.ringProgress)) {
          st.ringProgress = ringP;
        }
        totalBellEnergy = Math.max(totalBellEnergy, energy);
      }
    }

    // 5. 序幕逐层点亮曲线（t=0 时保持完整优雅的初始辉光，0.4 -> 7.66 逐层绽放至炽亮）
    // 每一层 tier (0..5) 的点亮比例 [0.38 .. 1.0]
    const tierGlow = TREE_TIERS.map((tier) => {
      if (tc >= SEC_FASTER) return 1.0;
      const revealStart = 0.25 + tier.index * 1.15;
      const reveal = smoothstep(revealStart, revealStart + 1.35, tc);
      return lerp(0.42, 1.0, reveal);
    });

    // 6. 尾声收束光辉（17.35s 处庄重绽放后柔和定格）
    const finaleHit = impulse(tc, SEC_ENDING, 0.08, 0.75);
    const finaleHold = smoothstep(SEC_ENDING, SEC_ENDING + 0.65, tc);

    // 7. 整棵树的舞蹈运动学（sway 摆动、squash 弹跳、twist 拧转）
    // 开场前 0..0.4 静止待机；尾声 17.0..17.6 平滑回正定格
    const danceActive =
      smoothstep(0.18, 0.55, tc) * (1 - smoothstep(SEC_ENDING - 0.35, SEC_ENDING + 0.35, tc));

    // 主摆动幅度：Opening 舒缓华尔兹，Faster 欢快大幅跃动
    const swayAmp = lerp(0.055, 0.135, fasterW) * danceActive;
    // 用连续拍号驱动左右对称摇摆（每两拍一个完整周期，绝不跳相）
    const baseSway = Math.sin(beatPos * Math.PI * 0.5) * swayAmp;
    // 重拍附加一个利落的瞬时推力倾斜
    const accentSway = accentHit * accentDir * lerp(0.04, 0.075, fasterW) * danceActive;
    const treeSway = baseSway + accentSway;

    // 整树弹跳压缩与伸展（Squash & Stretch）
    // 弱拍轻弹，重拍大弹性跃动，尾声 17.35 庄重向上舒展
    const beatSquash = beatHit * lerp(0.016, 0.036, fasterW) * danceActive;
    const accentSquash = accentHit * lerp(0.035, 0.068, fasterW) * danceActive;
    const treeStretchY = 1 + (beatSquash + accentSquash) * 0.72 + finaleHit * 0.036;
    const treeSquashX = 1 - (beatSquash + accentSquash) * 0.45 - finaleHit * 0.018;
    const treeLift = (beatHit * lerp(1.5, 4.5, fasterW) + accentHit * lerp(3.5, 9.5, fasterW)) * danceActive + finaleHit * 4;

    // 树顶大星的旋转与能量
    const starEnergy =
      lerp(0.48, 0.88, smoothstep(0.3, 7.8, tc)) * openingW +
      (0.95 + accentHit * 0.45 + beatHit * 0.15) * fasterW +
      (1.12 + finaleHit * 0.38) * endingW;

    const starRotation =
      (tc * 0.25 + fasterW * Math.sin(beatPos * Math.PI) * 0.18 + accentHit * accentDir * 0.28) *
      (1 - endingW * 0.72);

    return {
      t: tc,
      sectionName,
      openingW,
      fasterW,
      endingW,
      beatPos,
      beatHit,
      latestBeatIdx,
      accentHit,
      accentShock,
      accentDir,
      accentCount,
      activeAccentProgress,
      bellStates,
      totalBellEnergy,
      tierGlow,
      finaleHit,
      finaleHold,
      danceActive,
      treeSway,
      treeStretchY,
      treeSquashX,
      treeLift,
      starEnergy,
      starRotation,
      snowT: snowTimeline(tc)
    };
  }

  // 计算圣诞树某一层局部点在舞动后的实际坐标（含自下而上相位延迟与弹性缩放）
  function transformTreePoint(tierIdx, lx, ly, state) {
    const tier = TREE_TIERS[tierIdx];
    // 越高层，摇摆延迟与弯曲幅度越明显（柔韧树梢感）
    const heightRatio = clamp(-ly / 370, 0, 1);
    const lagSway =
      Math.sin((state.beatPos - tier.phaseLag) * Math.PI * 0.5) *
      lerp(0.055, 0.138, state.fasterW) *
      state.danceActive +
      state.accentHit * state.accentDir * lerp(0.038, 0.075, state.fasterW) * state.danceActive;

    // 弯曲弧度：底部近乎固定，中上部优雅甩动
    const bend = lagSway * (0.25 + 1.25 * heightRatio * heightRatio);
    const bendX = -ly * Math.sin(bend) * 0.92;

    // 重拍带来的层间俏皮波浪扩胸
    const tierPulse =
      1 +
      state.accentHit * (0.025 + 0.035 * Math.sin(tierIdx * 0.9 + state.beatPos)) * state.danceActive +
      state.beatHit * 0.015 * state.danceActive;

    const sx = lx * state.treeSquashX * tierPulse;
    const sy = ly * state.treeStretchY;

    // 围绕树基微旋
    const cos = Math.cos(bend * 0.35);
    const sin = Math.sin(bend * 0.35);
    const rx = sx * cos - sy * sin + bendX;
    const ry = sx * sin + sy * cos - state.treeLift * (0.3 + 0.7 * heightRatio);

    return { x: rx, y: ry, bend };
  }

  // =========================================================================
  // 3. 高完成度 Canvas 2D 艺术渲染管线
  // =========================================================================

  function drawSkyAndAurora(w, h, state) {
    // 段落色温明确变化：Opening 深松午夜蓝 -> Faster 皇家极光蓝紫 -> Ending 暖金圣夜蓝
    const topOpening = [6, 18, 30];
    const topFaster = [12, 23, 49];
    const topEnding = [18, 26, 44];

    const midOpening = [13, 38, 52];
    const midFaster = [25, 42, 74];
    const midEnding = [42, 40, 54];

    const botOpening = [20, 52, 64];
    const botFaster = [46, 54, 82];
    const botEnding = [68, 55, 52];

    const topC = [
      topOpening[0] * state.openingW + topFaster[0] * state.fasterW + topEnding[0] * state.endingW,
      topOpening[1] * state.openingW + topFaster[1] * state.fasterW + topEnding[1] * state.endingW,
      topOpening[2] * state.openingW + topFaster[2] * state.fasterW + topEnding[2] * state.endingW
    ];
    const midC = [
      midOpening[0] * state.openingW + midFaster[0] * state.fasterW + midEnding[0] * state.endingW,
      midOpening[1] * state.openingW + midFaster[1] * state.fasterW + midEnding[1] * state.endingW,
      midOpening[2] * state.openingW + midFaster[2] * state.fasterW + midEnding[2] * state.endingW
    ];
    const botC = [
      botOpening[0] * state.openingW + botFaster[0] * state.fasterW + botEnding[0] * state.endingW,
      botOpening[1] * state.openingW + botFaster[1] * state.fasterW + botEnding[1] * state.endingW,
      botOpening[2] * state.openingW + botFaster[2] * state.fasterW + botEnding[2] * state.endingW
    ];

    const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
    skyGrad.addColorStop(0, mixRgb(topC, topC, 0));
    skyGrad.addColorStop(0.55, mixRgb(midC, midC, 0));
    skyGrad.addColorStop(1, mixRgb(botC, botC, 0));
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, h);

    // 静谧星空（随音乐与铃声微闪）
    for (let i = 0; i < STARS.length; i++) {
      const s = STARS[i];
      const twinkle = 0.45 + 0.55 * Math.sin(state.t * s.speed + s.phase);
      const boost = 1 + state.totalBellEnergy * 0.4 + state.endingW * 0.25;
      const alpha = clamp(twinkle * 0.78 * boost, 0.15, 0.96);
      const sx = s.nx * w;
      const sy = s.ny * h;
      ctx.fillStyle = s.warm
        ? `rgba(255, 236, 186, ${alpha})`
        : `rgba(218, 240, 255, ${alpha})`;
      ctx.beginPath();
      ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 优雅弯月（右上夜空，不遮挡树）
    const moonX = w * 0.84;
    const moonY = h * 0.14;
    const moonR = Math.min(w, h) * 0.042;
    ctx.save();
    const moonGlow = ctx.createRadialGradient(moonX, moonY, moonR * 0.3, moonX, moonY, moonR * 3.4);
    moonGlow.addColorStop(0, `rgba(255, 244, 210, ${0.26 + state.endingW * 0.16})`);
    moonGlow.addColorStop(1, 'rgba(255, 244, 210, 0)');
    ctx.fillStyle = moonGlow;
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonR * 3.4, 0, Math.PI * 2);
    ctx.fill();

    // 弦月本体
    ctx.fillStyle = '#fff3cf';
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = mixRgb(topC, midC, 0.28);
    ctx.beginPath();
    ctx.arc(moonX - moonR * 0.38, moonY - moonR * 0.18, moonR * 0.88, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Faster 段落专属流光极光丝带（8.4s 一眼可见的段落切换）
    if (state.fasterW > 0.02) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const auroraAlpha = state.fasterW * (0.28 + state.accentHit * 0.18);
      for (let band = 0; band < 3; band++) {
        ctx.beginPath();
        const baseY = h * (0.16 + band * 0.09);
        ctx.moveTo(0, baseY);
        const steps = 18;
        for (let i = 0; i <= steps; i++) {
          const x = (i / steps) * w;
          const wave =
            Math.sin(i * 0.55 + state.t * (1.3 + band * 0.35) + band * 1.9) * (18 + state.beatHit * 10) +
            Math.cos(i * 0.32 - state.t * 0.85) * 14;
          ctx.lineTo(x, baseY + wave);
        }
        ctx.lineTo(w, baseY + h * 0.2);
        ctx.lineTo(0, baseY + h * 0.2);
        ctx.closePath();

        const aGrad = ctx.createLinearGradient(0, baseY - 24, 0, baseY + h * 0.18);
        if (band === 0) {
          aGrad.addColorStop(0, 'rgba(66, 232, 186, 0)');
          aGrad.addColorStop(0.35, `rgba(74, 232, 188, ${auroraAlpha})`);
          aGrad.addColorStop(1, 'rgba(74, 232, 188, 0)');
        } else if (band === 1) {
          aGrad.addColorStop(0, 'rgba(255, 198, 108, 0)');
          aGrad.addColorStop(0.38, `rgba(255, 196, 112, ${auroraAlpha * 0.82})`);
          aGrad.addColorStop(1, 'rgba(255, 196, 112, 0)');
        } else {
          aGrad.addColorStop(0, 'rgba(130, 178, 255, 0)');
          aGrad.addColorStop(0.4, `rgba(134, 184, 255, ${auroraAlpha * 0.72})`);
          aGrad.addColorStop(1, 'rgba(134, 184, 255, 0)');
        }
        ctx.fillStyle = aGrad;
        ctx.fill();
      }
      ctx.restore();
    }

    // 远景散景光斑（Opening 隐约，Faster 热烈呼吸，Ending 温暖流金）
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const bokehBase = lerp(0.08, 0.34, state.fasterW) + state.endingW * 0.24;
    for (let i = 0; i < BOKEH.length; i++) {
      const b = BOKEH[i];
      const pulse = 0.72 + 0.28 * Math.sin(state.t * 2.1 + b.phase) + state.accentHit * 0.35;
      const alpha = bokehBase * pulse;
      if (alpha < 0.02) continue;
      const bx = b.nx * w;
      const by = b.ny * h;
      const br = b.r * (0.9 + state.beatHit * 0.14);
      const col =
        b.hue === 'gold'
          ? `rgba(255, 214, 128, ${alpha})`
          : b.hue === 'cyan'
          ? `rgba(128, 224, 245, ${alpha * 0.82})`
          : `rgba(255, 146, 146, ${alpha * 0.75})`;
      const g = ctx.createRadialGradient(bx, by, 0, bx, by, br);
      g.addColorStop(0, col);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawLandscape(w, h, groundY, cx, scale, state) {
    // 远山剪影
    ctx.save();
    ctx.fillStyle = state.endingW > 0.3 ? 'rgba(22, 34, 48, 0.75)' : 'rgba(10, 26, 38, 0.82)';
    ctx.beginPath();
    ctx.moveTo(0, groundY + 10);
    ctx.quadraticCurveTo(w * 0.18, groundY - 56 * scale, w * 0.38, groundY - 12 * scale);
    ctx.quadraticCurveTo(w * 0.62, groundY - 68 * scale, w * 0.84, groundY - 18 * scale);
    ctx.quadraticCurveTo(w * 0.94, groundY - 36 * scale, w, groundY - 8 * scale);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // 远景松林剪影（避开中心主树）
    ctx.fillStyle = 'rgba(7, 21, 31, 0.9)';
    for (let i = 0; i < DISTANT_PINES.length; i++) {
      const p = DISTANT_PINES[i];
      const px = p.nx * w;
      if (Math.abs(px - cx) < 130 * scale) continue;
      const py = groundY - 2;
      const ph = p.h * scale;
      const pw = p.w * scale;
      ctx.beginPath();
      ctx.moveTo(px, py - ph);
      ctx.lineTo(px - pw, py);
      ctx.lineTo(px + pw, py);
      ctx.closePath();
      ctx.fill();
    }

    // 前景起伏白雪大地
    const snowGrad = ctx.createLinearGradient(0, groundY - 26 * scale, 0, h);
    snowGrad.addColorStop(0, '#d9eaf4');
    snowGrad.addColorStop(0.32, '#aac6d8');
    snowGrad.addColorStop(1, '#58788f');
    ctx.fillStyle = snowGrad;
    ctx.beginPath();
    ctx.moveTo(0, groundY + 4 * scale);
    ctx.quadraticCurveTo(w * 0.28, groundY - 18 * scale, cx, groundY - 8 * scale);
    ctx.quadraticCurveTo(w * 0.74, groundY - 16 * scale, w, groundY + 6 * scale);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // 雪地柔和的树下暖色反光（随灯光与重拍同步亮起）
    const glowStrength =
      0.24 +
      state.tierGlow[0] * 0.16 +
      state.fasterW * 0.18 +
      state.accentHit * 0.22 +
      state.endingW * 0.26;

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const refGrad = ctx.createRadialGradient(
      cx,
      groundY + 14 * scale,
      10 * scale,
      cx,
      groundY + 14 * scale,
      210 * scale
    );
    refGrad.addColorStop(0, `rgba(255, 214, 132, ${clamp(glowStrength, 0, 0.82)})`);
    refGrad.addColorStop(0.55, `rgba(255, 178, 92, ${clamp(glowStrength * 0.35, 0, 0.4)})`);
    refGrad.addColorStop(1, 'rgba(255, 180, 90, 0)');
    ctx.fillStyle = refGrad;
    ctx.beginPath();
    ctx.ellipse(cx, groundY + 14 * scale, 210 * scale, 48 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 重拍低音扩散雪地光环
    if (state.activeAccentProgress >= 0) {
      const p = state.activeAccentProgress;
      const rX = (70 + p * 175) * scale;
      const rY = (16 + p * 36) * scale;
      const alpha = (1 - p) * (0.45 + state.fasterW * 0.3);
      ctx.strokeStyle = `rgba(255, 228, 156, ${alpha})`;
      ctx.lineWidth = (2.8 - p * 1.8) * scale;
      ctx.beginPath();
      ctx.ellipse(cx, groundY + 14 * scale, rX, rY, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawTreeAura(cx, baseY, scale, state) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';

    // 树后圣夜光晕（Opening 温润，Faster 璀璨，Ending 化作暖金圣光）
    const auraRadius = (230 + state.fasterW * 48 + state.endingW * 95 + state.accentHit * 36) * scale;
    const auraAlpha = 0.16 + state.fasterW * 0.16 + state.endingW * 0.28 + state.accentHit * 0.14;
    const ay = baseY - 210 * scale;

    const g = ctx.createRadialGradient(cx, ay, 18 * scale, cx, ay, auraRadius);
    if (state.endingW > 0.2) {
      g.addColorStop(0, `rgba(255, 232, 165, ${auraAlpha * 1.25})`);
      g.addColorStop(0.45, `rgba(255, 194, 108, ${auraAlpha * 0.55})`);
      g.addColorStop(1, 'rgba(255, 180, 90, 0)');
    } else if (state.fasterW > 0.2) {
      g.addColorStop(0, `rgba(255, 226, 154, ${auraAlpha})`);
      g.addColorStop(0.5, `rgba(104, 214, 218, ${auraAlpha * 0.42})`);
      g.addColorStop(1, 'rgba(90, 190, 210, 0)');
    } else {
      g.addColorStop(0, `rgba(246, 218, 156, ${auraAlpha})`);
      g.addColorStop(0.55, `rgba(92, 178, 196, ${auraAlpha * 0.3})`);
      g.addColorStop(1, 'rgba(80, 160, 180, 0)');
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, ay, auraRadius, 0, Math.PI * 2);
    ctx.fill();

    // Ending 段落专属：柔和金色光束从树顶放射
    if (state.endingW > 0.04) {
      const topPos = transformTreePoint(5, 0, -372, state);
      const sx = cx + topPos.x * scale;
      const sy = baseY + topPos.y * scale;
      const rayCount = 12;
      for (let i = 0; i < rayCount; i++) {
        const ang = (i / rayCount) * Math.PI * 2 + state.t * 0.08;
        const rayLen = (200 + (i % 2) * 70) * scale * state.endingW;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(ang);
        const rg = ctx.createLinearGradient(0, 0, rayLen, 0);
        rg.addColorStop(0, `rgba(255, 240, 192, ${0.22 * state.endingW})`);
        rg.addColorStop(1, 'rgba(255, 240, 192, 0)');
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.moveTo(0, -4 * scale);
        ctx.lineTo(rayLen, -18 * scale);
        ctx.lineTo(rayLen, 18 * scale);
        ctx.lineTo(0, 4 * scale);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    ctx.restore();
  }

  function drawTrunkAndSkirt(cx, baseY, scale, state) {
    ctx.save();
    ctx.translate(cx, baseY);
    ctx.scale(scale, scale);

    // 树下投影
    ctx.fillStyle = 'rgba(14, 34, 48, 0.38)';
    ctx.beginPath();
    ctx.ellipse(0, 15, 136, 26, 0, 0, Math.PI * 2);
    ctx.fill();

    // 红色金边圣诞树裙
    const skirtGrad = ctx.createRadialGradient(0, 6, 12, 0, 10, 96);
    skirtGrad.addColorStop(0, '#a62634');
    skirtGrad.addColorStop(0.75, '#7c1824');
    skirtGrad.addColorStop(1, '#58101a');
    ctx.fillStyle = skirtGrad;
    ctx.beginPath();
    ctx.ellipse(0, 10, 88, 19, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(248, 212, 130, 0.72)';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // 木质树干（随底层轻微倾斜）
    const topP = transformTreePoint(0, 0, -64, state);
    const trunkWBottom = 22 * state.treeSquashX;
    const trunkWTop = 15 * state.treeSquashX;

    const trunkGrad = ctx.createLinearGradient(-trunkWBottom, 0, trunkWBottom, 0);
    trunkGrad.addColorStop(0, '#3e2114');
    trunkGrad.addColorStop(0.45, '#6b3b23');
    trunkGrad.addColorStop(0.8, '#532c19');
    trunkGrad.addColorStop(1, '#2f180e');
    ctx.fillStyle = trunkGrad;
    ctx.beginPath();
    ctx.moveTo(-trunkWBottom, 10);
    ctx.lineTo(trunkWBottom, 10);
    ctx.lineTo(topP.x + trunkWTop, topP.y);
    ctx.lineTo(topP.x - trunkWTop, topP.y);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  function drawGifts(cx, baseY, scale, state) {
    ctx.save();
    ctx.translate(cx, baseY);
    ctx.scale(scale, scale);

    for (let i = 0; i < GIFTS.length; i++) {
      const g = GIFTS[i];
      // 礼物盒在重拍上交替欢快弹跳（Faster 段落跳得更明显）
      const activeGroup = state.accentCount % 2 === g.group;
      const bounceBoost = activeGroup ? 1.0 : 0.45;
      const jump =
        (state.accentHit * lerp(4, 15, state.fasterW) * bounceBoost +
          state.beatHit * lerp(0.8, 3.2, state.fasterW)) *
        state.danceActive;
      const tilt =
        g.side *
        (state.accentHit * lerp(0.04, 0.13, state.fasterW) * bounceBoost) *
        state.danceActive;
      const sqX = 1 - jump * 0.008;
      const sqY = 1 + jump * 0.011;

      ctx.save();
      // 阴影留在地面
      ctx.fillStyle = 'rgba(14, 34, 48, 0.3)';
      ctx.beginPath();
      ctx.ellipse(g.x, g.y + 4, g.w * 0.56 * (1 - jump * 0.012), 6, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.translate(g.x, g.y - jump);
      ctx.rotate(tilt);
      ctx.scale(sqX, sqY);

      const hw = g.w / 2;
      // 礼盒主体
      const boxGrad = ctx.createLinearGradient(-hw, -g.h, hw, 0);
      boxGrad.addColorStop(0, g.body);
      boxGrad.addColorStop(1, g.dark);
      ctx.fillStyle = boxGrad;
      drawRoundRect(-hw, -g.h, g.w, g.h, 3);
      ctx.fill();

      // 礼盒盖
      ctx.fillStyle = g.body;
      drawRoundRect(-hw - 2, -g.h - 4, g.w + 4, 8, 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
      ctx.fillRect(-hw, -g.h + 4, g.w, 2.5);

      // 十字丝带
      ctx.fillStyle = g.ribbon;
      ctx.fillRect(-4, -g.h - 4, 8, g.h + 4);
      ctx.fillRect(-hw, -g.h * 0.52, g.w, 6);

      // 蝴蝶结
      ctx.strokeStyle = g.ribbon;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(-6, -g.h - 8, 6.5, 4, -0.35, 0, Math.PI * 2);
      ctx.ellipse(6, -g.h - 8, 6.5, 4, 0.35, 0, Math.PI * 2);
      ctx.stroke();

      ctx.restore();
    }

    ctx.restore();
  }

  // 绘制单层蓬松松枝（带波浪裙边、层间阴影、松针纹理、覆雪边）
  function drawTreeTier(tier, state) {
    const segs = tier.lobes * 2;
    const pts = [];

    // 底部波浪松枝轮廓点
    for (let i = 0; i <= segs; i++) {
      const u = i / segs; // 0..1 左到右
      const lx = lerp(-tier.halfW, tier.halfW, u);
      const arch = Math.sin(u * Math.PI) * tier.droop;
      const scallop = i % 2 === 0 ? 7 : -6;
      const ly = tier.baseY + arch + scallop;
      pts.push(transformTreePoint(tier.index, lx, ly, state));
    }

    const topLeft = transformTreePoint(tier.index, -tier.topHalfW, tier.topY, state);
    const topRight = transformTreePoint(tier.index, tier.topHalfW, tier.topY, state);
    const topMid = transformTreePoint(tier.index, 0, tier.topY - (tier.index === 5 ? 10 : 4), state);

    // 1. 底层投影与深绿松针厚度
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(topLeft.x, topLeft.y + 4);
    ctx.quadraticCurveTo(topMid.x, topMid.y + 4, topRight.x, topRight.y + 4);
    for (let i = pts.length - 1; i >= 0; i--) {
      ctx.lineTo(pts[i].x, pts[i].y + 6);
    }
    ctx.closePath();
    ctx.fillStyle = 'rgba(4, 22, 18, 0.85)';
    ctx.fill();

    // 2. 主体松冠（森林松绿立体渐变，受灯光暖意微调）
    ctx.beginPath();
    ctx.moveTo(topLeft.x, topLeft.y);
    ctx.quadraticCurveTo(topMid.x, topMid.y, topRight.x, topRight.y);
    for (let i = pts.length - 1; i >= 0; i--) {
      if (i === pts.length - 1) {
        ctx.lineTo(pts[i].x, pts[i].y);
      } else {
        const next = pts[i + 1];
        const mx = (pts[i].x + next.x) * 0.5;
        const my = (pts[i].y + next.y) * 0.5;
        ctx.quadraticCurveTo(next.x, next.y, mx, my);
      }
    }
    ctx.lineTo(pts[0].x, pts[0].y);
    ctx.closePath();

    const grad = ctx.createLinearGradient(topMid.x - tier.halfW * 0.5, topMid.y, topMid.x + tier.halfW * 0.55, pts[Math.floor(segs / 2)].y);
    const warmBoost = state.tierGlow[tier.index] * 0.16 + state.endingW * 0.12;
    grad.addColorStop(0, mixRgb([32, 108, 78], [58, 134, 88], warmBoost));
    grad.addColorStop(0.45, mixRgb([19, 82, 60], [34, 106, 72], warmBoost));
    grad.addColorStop(1, '#0b382a');
    ctx.fillStyle = grad;
    ctx.fill();

    // 3. 细腻松针簇笔触
    const detail = TIER_DETAILS[tier.index];
    ctx.lineWidth = 1.4;
    ctx.lineCap = 'round';
    for (let i = 0; i < detail.needles.length; i++) {
      const n = detail.needles[i];
      const p = transformTreePoint(tier.index, n.x, n.y, state);
      const dx = Math.cos(n.angle + p.bend * 0.4) * n.len;
      const dy = Math.sin(n.angle + p.bend * 0.4) * n.len;
      ctx.strokeStyle =
        n.shade > 0.55
          ? 'rgba(72, 158, 114, 0.34)'
          : 'rgba(6, 36, 26, 0.42)';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + dx, p.y + dy);
      ctx.stroke();
    }

    // 4. 枝梢轻雪月光边
    ctx.strokeStyle = `rgba(222, 242, 252, ${0.46 + state.endingW * 0.18})`;
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    for (let i = 0; i < pts.length - 1; i += 2) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y - 1);
      ctx.quadraticCurveTo((p0.x + p1.x) * 0.5, (p0.y + p1.y) * 0.5 - 3, p1.x, p1.y - 1);
      ctx.stroke();
    }

    ctx.restore();
  }

  // 绘制垂坠流光金丝带
  function drawGarlands(state) {
    for (let gIdx = 0; gIdx < GARLANDS.length; gIdx++) {
      const g = GARLANDS[gIdx];
      const p1 = transformTreePoint(g.tier, g.x1, g.y1, state);
      const pc = transformTreePoint(g.tier, g.cx, g.cy, state);
      const p2 = transformTreePoint(g.tier, g.x2, g.y2, state);
      const reveal = state.tierGlow[g.tier];

      // 丝带金线本体
      ctx.save();
      ctx.strokeStyle = `rgba(246, 206, 122, ${0.38 + reveal * 0.46})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.quadraticCurveTo(pc.x, pc.y, p2.x, p2.y);
      ctx.stroke();

      // 丝带上流动的金珠（速度随段落显著变化）
      const flowSpeed = lerp(0.28, 0.95, state.fasterW) * (1 - state.endingW * 0.6);
      const flowOffset = (state.t * flowSpeed + gIdx * 0.23) % 1;

      for (let i = 0; i < g.beads; i++) {
        const u = i / (g.beads - 1);
        const inv = 1 - u;
        const bx = inv * inv * p1.x + 2 * inv * u * pc.x + u * u * p2.x;
        const by = inv * inv * p1.y + 2 * inv * u * pc.y + u * u * p2.y;

        // 流光高亮点沿着丝带滑行
        const dist = Math.min(Math.abs(u - flowOffset), 1 - Math.abs(u - flowOffset));
        const shimmer = Math.exp(-dist * dist * 42);
        const br = 2.0 + shimmer * (1.5 + state.fasterW * 0.9);
        const alpha = clamp(0.45 + reveal * 0.4 + shimmer * 0.55, 0, 1);

        ctx.fillStyle = shimmer > 0.35
          ? `rgba(255, 249, 218, ${alpha})`
          : `rgba(246, 204, 114, ${alpha})`;
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // 绘制吹制玻璃彩球（带惯性微晃与高光）
  function drawBaubles(state) {
    for (let i = 0; i < BAUBLES.length; i++) {
      const b = BAUBLES[i];
      const pal = BAUBLE_PALETTE[b.color];
      const p = transformTreePoint(b.tier, b.x, b.y, state);
      const reveal = state.tierGlow[b.tier];

      // 彩球悬挂惯性钟摆微晃
      const swing =
        (-p.bend * 1.6 + Math.sin(state.beatPos * Math.PI + b.phase) * 0.08 * state.danceActive) * 8;
      const bx = p.x + swing;
      const by = p.y + b.r * 0.55;

      ctx.save();
      // 金属小挂扣
      ctx.fillStyle = '#e7be6b';
      ctx.fillRect(bx - 2.2, by - b.r - 2.5, 4.4, 3.2);

      // 球体径向立体渐变
      const grad = ctx.createRadialGradient(
        bx - b.r * 0.32,
        by - b.r * 0.34,
        b.r * 0.12,
        bx,
        by,
        b.r
      );
      grad.addColorStop(0, pal.light);
      grad.addColorStop(0.42, pal.main);
      grad.addColorStop(1, pal.dark);

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(bx, by, b.r, 0, Math.PI * 2);
      ctx.fill();

      // 玻璃高光月牙
      ctx.fillStyle = `rgba(255, 255, 255, ${0.42 + reveal * 0.25})`;
      ctx.beginPath();
      ctx.ellipse(bx - b.r * 0.32, by - b.r * 0.32, b.r * 0.26, b.r * 0.15, -0.65, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  // 绘制串联仙女小彩灯（受序幕逐层点灯、节拍呼吸、以及高音铃声局部级联驱动）
  function drawFairyLights(state) {
    ctx.save();
    for (let i = 0; i < FAIRY_LIGHTS.length; i++) {
      const f = FAIRY_LIGHTS[i];
      const p = transformTreePoint(f.tier, f.x, f.y, state);
      const reveal = state.tierGlow[f.tier];
      const bellSt = state.bellStates[f.nearestBell];

      // 距离刚敲响的高音铃铛越近，局部灯饰越强烈闪烁！
      const proximity = clamp(1 - f.bellDist / 120, 0, 1);
      const bellBoost = bellSt.energy * proximity * 1.28;

      // 重拍触发的自下而上金色光波（把重拍的整树能量可视化传导到每层灯串）
      let accentWave = 0;
      if (state.activeAccentProgress >= 0) {
        const tierFrac = f.tier / 5;
        const wavePos = state.activeAccentProgress * 1.35;
        const dWave = Math.abs(tierFrac - wavePos);
        accentWave = Math.exp(-dWave * dWave * 18) * (1 - state.activeAccentProgress) * 0.72;
      }

      // Faster 段落启用彩色波浪跑马灯
      const chase =
        state.fasterW > 0.05
          ? (0.5 + 0.5 * Math.sin(state.beatPos * Math.PI * 1.5 - f.tier * 0.9 + f.phase)) * state.fasterW
          : 0;

      const twinkle = 0.72 + 0.28 * Math.sin(state.t * 3.4 + f.phase);
      const intensity = clamp(
        reveal * (0.48 + twinkle * 0.28) +
          chase * 0.42 +
          bellBoost +
          accentWave +
          state.endingW * 0.45 +
          state.accentHit * 0.14,
        0.22,
        1.55
      );

      // Opening 偏暖金，Faster 全彩绚丽，Ending 回归圣洁暖金；高音铃声瞬间闪耀星白金
      const baseRgb = LIGHT_COLORS[f.colorIdx];
      const warmGold = [255, 232, 166];
      const colorMix = state.fasterW * 0.9 * (1 - clamp(bellBoost, 0, 0.7));
      const r = Math.round(lerp(warmGold[0], baseRgb[0], colorMix));
      const g = Math.round(lerp(warmGold[1], baseRgb[1], colorMix));
      const b = Math.round(lerp(warmGold[2], baseRgb[2], colorMix));

      const haloR = f.r * (2.6 + intensity * 2.25);
      const glow = ctx.createRadialGradient(p.x, p.y, 0.5, p.x, p.y, haloR);
      glow.addColorStop(0, `rgba(255, 252, 235, ${clamp(intensity * 0.85, 0, 0.98)})`);
      glow.addColorStop(0.35, `rgba(${r}, ${g}, ${b}, ${clamp(intensity * 0.55, 0, 0.82)})`);
      glow.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);

      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(p.x, p.y, haloR, 0, Math.PI * 2);
      ctx.fill();

      // 灯芯亮核
      ctx.fillStyle = `rgba(255, 253, 240, ${clamp(intensity, 0.4, 1)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, f.r * (0.72 + bellBoost * 0.38), 0, Math.PI * 2);
      ctx.fill();

      // 高音铃声激活邻近灯珠时，绽放精致小十字星芒
      if (bellBoost > 0.28) {
        drawFourPointStar(
          p.x,
          p.y,
          f.r * (2.4 + bellBoost * 2.6),
          f.r * 0.35,
          `rgba(255, 252, 224, ${clamp(bellBoost, 0, 0.95)})`
        );
      }
    }
    ctx.restore();
  }

  // 绘制 8 枚金色高音铃铛 + 专属高音铃声特效（清脆摇晃 + 扩散金色音波光环 + 十字星芒 + 溅射星火）
  function drawBellOrnaments(state) {
    for (let i = 0; i < BELL_ORNAMENTS.length; i++) {
      const b = BELL_ORNAMENTS[i];
      const st = state.bellStates[i];
      const p = transformTreePoint(b.tier, b.x, b.y, state);

      const swingAngle = -p.bend * 0.8 + st.shake * 0.58;
      const pulseScale = b.scale * (1 + st.energy * 0.28);

      ctx.save();
      ctx.translate(p.x, p.y);

      // 1. 扩散金色音波光环（高音铃声敲响的直观视觉签名）
      if (st.ringProgress >= 0) {
        const rp = st.ringProgress;
        const ringR = 10 + rp * 44;
        const ringAlpha = (1 - rp) * (1 - rp) * 0.92;
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.strokeStyle = `rgba(255, 238, 174, ${ringAlpha})`;
        ctx.lineWidth = 2.6 * (1 - rp * 0.65);
        ctx.beginPath();
        ctx.arc(0, 7, ringR, 0, Math.PI * 2);
        ctx.stroke();

        // 第二圈细微回声环
        if (rp > 0.14) {
          const rp2 = (rp - 0.14) / 0.86;
          ctx.strokeStyle = `rgba(194, 245, 255, ${(1 - rp2) * 0.55})`;
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.arc(0, 7, 6 + rp2 * 30, 0, Math.PI * 2);
          ctx.stroke();
        }

        // 6 颗飞溅星尘粒子（确定性辐射轨迹）
        for (let k = 0; k < 6; k++) {
          const ang = (k / 6) * Math.PI * 2 + i * 0.6;
          const dist = 8 + rp * 34;
          const px = Math.cos(ang) * dist;
          const py = 6 + Math.sin(ang) * dist + rp * rp * 9;
          ctx.fillStyle = `rgba(255, 246, 200, ${(1 - rp) * 0.95})`;
          ctx.beginPath();
          ctx.arc(px, py, 2.2 * (1 - rp * 0.5), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 2. 铃铛本体（绕顶部挂环摇摆）
      ctx.save();
      ctx.rotate(swingAngle);
      ctx.scale(pulseScale, pulseScale);

      // 激活时的外光晕
      if (st.energy > 0.05) {
        const bg = ctx.createRadialGradient(0, 8, 2, 0, 8, 28);
        bg.addColorStop(0, `rgba(255, 248, 205, ${st.energy * 0.88})`);
        bg.addColorStop(1, 'rgba(255, 215, 110, 0)');
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.arc(0, 8, 28, 0, Math.PI * 2);
        ctx.fill();
      }

      // 铃铛铜金渐变外形
      const bellGrad = ctx.createLinearGradient(-9, 0, 9, 14);
      bellGrad.addColorStop(0, '#fff2bc');
      bellGrad.addColorStop(0.45, '#f2be54');
      bellGrad.addColorStop(1, '#9d6612');
      ctx.fillStyle = bellGrad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(6.5, 0.5, 7.2, 8.5, 10.5, 12.8);
      ctx.quadraticCurveTo(0, 15.2, -10.5, 12.8);
      ctx.bezierCurveTo(-7.2, 8.5, -6.5, 0.5, 0, 0);
      ctx.closePath();
      ctx.fill();

      // 铃舌
      ctx.fillStyle = '#ffeeb0';
      ctx.beginPath();
      ctx.arc(st.shake * 3.5, 14.2, 2.3, 0, Math.PI * 2);
      ctx.fill();

      // 顶部红色小丝结
      ctx.fillStyle = '#d93845';
      ctx.beginPath();
      ctx.arc(0, 0.5, 2.4, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      // 3. 高音铃声十字星芒（Starburst）
      if (st.energy > 0.08) {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.translate(0, 6);
        const starLen = 14 + st.energy * 22;
        const alpha = clamp(st.energy * 1.1, 0, 1);
        drawFourPointStar(0, 0, starLen, starLen * 0.16, `rgba(255, 250, 224, ${alpha})`);
        ctx.rotate(Math.PI * 0.25);
        drawFourPointStar(0, 0, starLen * 0.58, starLen * 0.12, `rgba(255, 226, 138, ${alpha * 0.8})`);
        ctx.restore();
      }

      ctx.restore();
    }
  }

  function drawFourPointStar(x, y, outerR, innerR, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = (i * Math.PI) / 4;
      const px = x + Math.cos(a) * r;
      const py = y + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }

  // 绘制树顶八角伯利恒大星
  function drawTopperStar(state) {
    const pos = transformTreePoint(5, 0, -374, state);
    const energy = state.starEnergy;

    ctx.save();
    ctx.translate(pos.x, pos.y);

    // 1. 多层圣光外晕
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const haloR = 38 + energy * 34 + state.endingW * 26;
    const halo = ctx.createRadialGradient(0, 0, 4, 0, 0, haloR);
    halo.addColorStop(0, `rgba(255, 252, 232, ${clamp(0.65 * energy, 0, 0.98)})`);
    halo.addColorStop(0.32, `rgba(255, 224, 138, ${clamp(0.42 * energy, 0, 0.72)})`);
    halo.addColorStop(1, 'rgba(255, 198, 92, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, haloR, 0, Math.PI * 2);
    ctx.fill();

    // 十字长芒（随重拍和尾声绽放）
    const crossLen = 28 + energy * 24 + state.accentHit * 20 + state.endingW * 18;
    drawFourPointStar(0, 0, crossLen, 2.2, `rgba(255, 248, 214, ${clamp(0.45 * energy, 0, 0.92)})`);
    ctx.restore();

    // 2. 旋转八角金星本体
    ctx.rotate(state.starRotation);
    const s = 1 + state.accentHit * 0.16 + state.finaleHit * 0.14;
    ctx.scale(s, s);

    // 次四角
    ctx.save();
    ctx.rotate(Math.PI * 0.25);
    drawFourPointStar(0, 0, 17, 5.5, '#f2bc52');
    ctx.restore();

    // 主五角/四角星
    const starGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, 24);
    starGrad.addColorStop(0, '#fffef4');
    starGrad.addColorStop(0.45, '#ffe394');
    starGrad.addColorStop(1, '#dc9828');
    ctx.fillStyle = starGrad;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 23 : 9.2;
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    // 中心宝石高光
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  // 绘制前景确定性飘雪与重拍/尾声金色祈愿星尘
  function drawSnowAndSparkles(w, h, cx, baseY, scale, state) {
    ctx.save();

    // 1. 层次飘雪
    const windDrift = state.fasterW * 0.055;
    for (let i = 0; i < SNOWFLAKES.length; i++) {
      const f = SNOWFLAKES[i];
      const ny = (f.y0 + state.snowT * f.speed) % 1;
      const nx =
        (f.x0 +
          Math.sin(state.snowT * f.swayFreq + f.phase) * f.swayAmp +
          state.snowT * windDrift * (0.4 + f.depth * 0.4) +
          10) %
        1;
      const x = nx * w;
      const y = ny * h;

      ctx.fillStyle = `rgba(240, 249, 255, ${f.alpha})`;
      ctx.beginPath();
      ctx.arc(x, y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. 重拍爆发金色星尘 & 尾声缓慢升腾的祈愿光点
    ctx.globalCompositeOperation = 'screen';
    if (state.activeAccentProgress >= 0 && state.fasterW > 0.05) {
      const p = state.activeAccentProgress;
      const count = 18;
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + state.accentCount * 0.7;
        const dist = (38 + p * 185) * scale;
        const sx = cx + Math.cos(ang) * dist;
        const sy = baseY - 205 * scale + Math.sin(ang) * dist * 0.88 + p * p * 30 * scale;
        const alpha = (1 - p) * 0.88 * state.fasterW;
        ctx.fillStyle = `rgba(255, 236, 170, ${alpha})`;
        ctx.beginPath();
        ctx.arc(sx, sy, (2.6 - p * 1.4) * scale, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (state.endingW > 0.05) {
      const riseT = Math.max(0, state.t - SEC_ENDING);
      for (let i = 0; i < 24; i++) {
        const seedA = (i * 1.6180339) % 1;
        const seedB = (i * 2.7182818) % 1;
        const sx = cx + (seedA - 0.5) * 320 * scale + Math.sin(riseT * 2.2 + i) * 10 * scale;
        const sy = baseY - (20 + seedB * 330 + riseT * (38 + seedA * 32)) * scale;
        const alpha = state.endingW * (0.45 + 0.55 * Math.sin(state.t * 4 + i));
        ctx.fillStyle = `rgba(255, 238, 178, ${clamp(alpha, 0, 0.92)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, (1.6 + seedA * 2.0) * scale, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  // 尾声浮现的精致贺卡祝福语（严格位于树顶大星上方留白区，绝不重叠）
  function drawGreetingOverlay(w, baseY, scale, state) {
    if (state.endingW < 0.02) return;
    ctx.save();
    const alpha = state.endingW;
    const y = Math.max(24, baseY - 460 * scale);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fontSize = Math.round(clamp(28 * scale, 18, 32));
    ctx.font = `italic 700 ${fontSize}px Georgia, "Times New Roman", serif`;

    ctx.shadowColor = 'rgba(255, 214, 128, 0.65)';
    ctx.shadowBlur = 16;
    ctx.fillStyle = `rgba(255, 245, 212, ${alpha * 0.96})`;
    ctx.fillText('Merry Christmas', w * 0.5, y);

    ctx.shadowBlur = 0;
    const subSize = Math.round(clamp(12.5 * scale, 10, 14));
    ctx.font = `500 ${subSize}px system-ui, -apple-system, "PingFang SC", sans-serif`;
    ctx.fillStyle = `rgba(246, 224, 172, ${alpha * 0.84})`;
    ctx.fillText('愿冬夜星光常伴左右', w * 0.5, y + fontSize * 0.86);

    ctx.restore();
  }

  // 主渲染入口：纯函数式，给定任意时刻 t 立即画出该时刻完整画面
  function renderAt(t) {
    const state = analyzeMusicAt(t);
    const w = viewWidth;
    const h = viewHeight;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 响应式视口缩放：确保桌面宽屏与 390px 竖屏都能完整看到树、大星、礼物盒与顶部祝福语
    const scale = Math.min(w / 440, h / 540);
    const cx = w * 0.5;
    const baseY = h * 0.5 + 225 * scale;
    const groundY = baseY + 10 * scale;

    // 1. 夜空、星星、弯月、中段极光、散景
    drawSkyAndAurora(w, h, state);

    // 2. 远山、远景松林、雪地与暖色反光
    drawLandscape(w, h, groundY, cx, scale, state);

    // 3. 树后圣夜光晕与尾声放射光柱
    drawTreeAura(cx, baseY, scale, state);

    // 4. 树干与红金树裙
    drawTrunkAndSkirt(cx, baseY, scale, state);

    // 5. 圣诞树主体（自下而上分层，带丝带、彩球、彩灯、高音铃铛、树顶大星）
    ctx.save();
    ctx.translate(cx, baseY);
    ctx.scale(scale, scale);

    for (let i = 0; i < TREE_TIERS.length; i++) {
      drawTreeTier(TREE_TIERS[i], state);
    }
    drawGarlands(state);
    drawBaubles(state);
    drawFairyLights(state);
    drawBellOrnaments(state);
    drawTopperStar(state);
    ctx.restore();

    // 6. 树下伴舞的 5 个圣诞礼物盒
    drawGifts(cx, baseY, scale, state);

    // 7. 前景层次飘雪与星尘
    drawSnowAndSparkles(w, h, cx, baseY, scale, state);

    // 8. 尾声收束祝福语
    drawGreetingOverlay(w, baseY, scale, state);

    ctx.restore();

    // 同步 UI 文本、进度视觉与段落主题色
    syncUiForTime(state);
  }

  // =========================================================================
  // 4. UI 同步、刻度初始化与播放控制
  // =========================================================================

  function syncUiForTime(state) {
    const t = state.t;
    timeNowEl.textContent = t.toFixed(2).padStart(5, '0');
    const pct = (t / DURATION) * 100;
    seek.style.setProperty('--progress', `${pct.toFixed(3)}%`);

    if (!isSeeking) {
      seek.value = t.toFixed(2);
    }

    if (card.dataset.section !== state.sectionName) {
      card.dataset.section = state.sectionName;
      if (state.sectionName === 'opening') {
        sectionPill.textContent = '序幕 · 静夜点灯';
      } else if (state.sectionName === 'faster') {
        sectionPill.textContent = '中段 · 欢舞加速';
      } else {
        sectionPill.textContent = '尾声 · 璀璨收束';
      }
    }
  }

  function updatePlayButtonUi() {
    const ended = music.ended || currentTime >= DURATION - 0.02;
    if (!music.paused && !ended) {
      playIcon.textContent = '❚❚';
      playText.textContent = '暂停';
      playBtn.setAttribute('aria-label', '暂停音乐');
    } else if (ended) {
      playIcon.textContent = '↺';
      playText.textContent = '重播';
      playBtn.setAttribute('aria-label', '从零重播');
    } else {
      playIcon.textContent = '▶';
      playText.textContent = '播放';
      playBtn.setAttribute('aria-label', '播放音乐');
    }
  }

  function renderCueTicks() {
    cueMarksEl.innerHTML = '';
    // 重拍刻度
    for (let i = 0; i < CUE_SHEET.accents.length; i++) {
      const t = CUE_SHEET.accents[i];
      const el = document.createElement('span');
      el.className = 'cue-tick cue-tick-accent';
      el.style.left = `${(t / DURATION) * 100}%`;
      cueMarksEl.appendChild(el);
    }
    // 段落切换刻度（8.4s 与 17.35s）
    [SEC_FASTER, SEC_ENDING].forEach((t) => {
      const el = document.createElement('span');
      el.className = 'cue-tick cue-tick-section';
      el.style.left = `${(t / DURATION) * 100}%`;
      cueMarksEl.appendChild(el);
    });
  }

  function stopLoop() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function tickLoop() {
    if (music.paused || music.ended) {
      rafId = null;
      updatePlayButtonUi();
      return;
    }
    if (!isSeeking && !music.seeking) {
      currentTime = clamp(music.currentTime, 0, DURATION);
      renderAt(currentTime);
    }
    rafId = requestAnimationFrame(tickLoop);
  }

  function startLoop() {
    stopLoop();
    rafId = requestAnimationFrame(tickLoop);
  }

  function setAudioTimeSafe(t) {
    const clamped = clamp(t, 0, DURATION);
    if (music.readyState >= 1) {
      try {
        music.currentTime = clamped;
      } catch (_) {
        pendingAudioSeek = clamped;
      }
      pendingAudioSeek = null;
    } else {
      pendingAudioSeek = clamped;
    }
  }

  function seekTo(t) {
    currentTime = clamp(t, 0, DURATION);
    setAudioTimeSafe(currentTime);
    renderAt(currentTime);
    updatePlayButtonUi();
  }

  function startPlaybackFrom(fromZero) {
    if (fromZero) {
      currentTime = 0;
      setAudioTimeSafe(0);
      renderAt(0);
    } else if (pendingAudioSeek !== null) {
      setAudioTimeSafe(pendingAudioSeek);
    }
    const p = music.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        updatePlayButtonUi();
        startLoop();
      }).catch(() => {
        updatePlayButtonUi();
      });
    } else {
      updatePlayButtonUi();
      startLoop();
    }
  }

  // 事件绑定
  playBtn.addEventListener('click', () => {
    if (music.paused) {
      const atEnd = music.ended || currentTime >= DURATION - 0.02;
      startPlaybackFrom(atEnd);
    } else {
      music.pause();
      stopLoop();
      if (!music.seeking) {
        currentTime = clamp(music.currentTime, 0, DURATION);
      }
      renderAt(currentTime);
      updatePlayButtonUi();
    }
  });

  replayBtn.addEventListener('click', () => {
    startPlaybackFrom(true);
  });

  muteBtn.addEventListener('click', () => {
    music.muted = !music.muted;
    muteBtn.setAttribute('aria-pressed', String(music.muted));
    muteBtn.setAttribute('aria-label', music.muted ? '取消静音' : '静音');
  });

  seek.addEventListener('pointerdown', () => {
    isSeeking = true;
  });

  window.addEventListener('pointerup', () => {
    isSeeking = false;
  });

  window.addEventListener('pointercancel', () => {
    isSeeking = false;
  });

  seek.addEventListener('input', () => {
    const val = Number(seek.value);
    if (!Number.isNaN(val)) {
      seekTo(val);
    }
  });

  seek.addEventListener('change', () => {
    isSeeking = false;
    const val = Number(seek.value);
    if (!Number.isNaN(val)) {
      seekTo(val);
    }
  });

  music.addEventListener('loadedmetadata', () => {
    if (pendingAudioSeek !== null) {
      const target = pendingAudioSeek;
      pendingAudioSeek = null;
      try {
        music.currentTime = target;
      } catch (_) {
        // 忽略个别浏览器只读状态
      }
    }
  });

  music.addEventListener('play', () => {
    updatePlayButtonUi();
    startLoop();
  });

  music.addEventListener('pause', () => {
    stopLoop();
    if (!music.ended && pendingAudioSeek === null && !music.seeking) {
      currentTime = clamp(music.currentTime, 0, DURATION);
      renderAt(currentTime);
    }
    updatePlayButtonUi();
  });

  music.addEventListener('ended', () => {
    stopLoop();
    pendingAudioSeek = null;
    currentTime = DURATION;
    renderAt(DURATION);
    updatePlayButtonUi();
  });

  music.addEventListener('seeked', () => {
    if (!isSeeking && pendingAudioSeek === null) {
      currentTime = clamp(music.currentTime, 0, DURATION);
      renderAt(currentTime);
      updatePlayButtonUi();
    }
  });

  music.addEventListener('timeupdate', () => {
    if (!isSeeking && music.paused && pendingAudioSeek === null && !music.seeking) {
      const mt = clamp(music.currentTime, 0, DURATION);
      if (Math.abs(mt - currentTime) > 0.015) {
        currentTime = mt;
        renderAt(currentTime);
        updatePlayButtonUi();
      }
    }
  });

  // 键盘快捷键：非输入控件聚焦时按 Space 切换播放/暂停
  document.addEventListener('keydown', (e) => {
    if (e.code !== 'Space') return;
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === 'BUTTON' || tag === 'INPUT' || tag === 'TEXTAREA') return;
    e.preventDefault();
    playBtn.click();
  });

  // 画布自适应高清缩放（ResizeObserver + window resize 双保障）
  function resizeCanvas() {
    const rect = stage.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;
    viewWidth = rect.width;
    viewHeight = rect.height;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(viewWidth * dpr);
    canvas.height = Math.round(viewHeight * dpr);
    renderAt(currentTime);
  }

  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(resizeCanvas);
    ro.observe(stage);
  }
  window.addEventListener('resize', resizeCanvas);

  // 初始化
  timeTotalEl.textContent = DURATION.toFixed(2);
  seek.max = String(DURATION);
  renderCueTicks();
  resizeCanvas();
  updatePlayButtonUi();
  for (const control of [playBtn, replayBtn, muteBtn, seek]) control.disabled = false;
})();
