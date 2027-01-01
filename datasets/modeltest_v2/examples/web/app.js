const PHASE = '边界'; // Offline fixture switch, independent from the grader.
const duration = 12000;
const records = new Map();
const play = document.querySelector('#play');
const seek = document.querySelector('#seek');
const clock = document.querySelector('#time');
const caption = document.querySelector('#caption');
let current = 0;
let running = false;
let at;
let generation = 0;

function draw() {
  const active = [...records.values()].filter(cue => !cue.deleted && cue.start <= current && current < cue.end)
    .sort((a, b) => b.priority - a.priority || (a.id < b.id ? -1 : Number(a.id > b.id)))[0];
  const text = active?.text ?? '无字幕';
  if (caption.textContent !== text) caption.textContent = text;
  seek.value = current;
  clock.textContent = Math.round(current);
  play.textContent = running ? '暂停' : '播放';
}

function advance(now, run) {
  if (!running || run !== generation) return;
  current = Math.min(duration, current + now - at);
  at = now;
  if (current === duration) running = false;
  draw();
  if (running) requestAnimationFrame(time => advance(time, run));
}

function inputTime(value) {
  const ms = Number(value);
  if (Number.isFinite(ms)) current = Math.max(0, Math.min(duration, ms));
  at = performance.now();
  draw();
}
function stop() {
  running = false;
  generation++;
}
window.setTime = inputTime;
window.applyUpdate = record => {
  if (PHASE === '基础') inputTime(0);
  const previousRev = PHASE === '变更'
    ? Math.max(-1, ...[...records.values()].map(row => row.rev))
    : (records.get(record.id)?.rev ?? -1);
  if (PHASE === '基础' || record.rev > previousRev) records.set(record.id, {...record});
  draw();
};
window.loadCues = rows => {
  stop();
  records.clear();
  current = 0;
  for (const row of rows) records.set(row.id, {...row});
  draw();
};
play.addEventListener('click', () => {
  if (running) stop();
  else {
    if (current === duration) current = 0;
    running = true;
    at = performance.now();
    const run = ++generation;
    requestAnimationFrame(time => advance(time, run));
  }
  draw();
});
document.querySelector('#reset').addEventListener('click', () => { stop(); inputTime(0); });
seek.addEventListener('input', () => inputTime(seek.value));
if (PHASE !== '边界') window.addEventListener('resize', () => inputTime(0));
draw();
