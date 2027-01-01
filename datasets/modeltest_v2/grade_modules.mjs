import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const [task, source] = process.argv.slice(2);
const limits = {save: [6, 4, 4], pedal: [4, 3, 3]};
assert.ok(Object.hasOwn(limits, task) && source, 'usage: node grade_modules.mjs save|pedal <submission.mjs>');
const labels = ['基础', '变更', '深水区'];
const checks = [];

async function check(stage, points, label, probe) {
  try {
    await probe();
    checks.push({stage, points, label, earned: points});
  } catch (error) {
    if (transportFailure) throw transportFailure;
    checks.push({stage, points, label, earned: 0, reason: String(error.message).split('\n')[0].slice(0, 160)});
  }
}

class Store {
  constructor(data) {
    this.state = {revision: 0, data: structuredClone(data)};
    this.fault = null;
  }

  async read() {
    return structuredClone(this.state);
  }

  async commit(revision, data) {
    if (revision !== this.state.revision) return false;
    const fault = this.fault;
    this.fault = null;
    if (fault === 'before') throw Error('write interrupted before commit');
    this.state = {revision: revision + 1, data: structuredClone(data)};
    if (fault === 'after') throw Error('commit acknowledged late');
    return true;
  }
}

const v1 = {version: 1, coins: 10, levels: ['roof', 'yard', 'roof']};
const v2 = {version: 2, coins: 10, stars: {roof: 3}};
const v3 = {version: 3, coins: 10, stars: {roof: 3}, applied: []};
const purchase = {id: 'roof-up', level: 'roof', spend: 6, addStars: 2};
const purchased = {version: 3, coins: 4, stars: {roof: 5}, applied: ['roof-up']};

async function save(open) {
  await check(0, 2, 'V1 去重并保留金币', async () => {
    const store = new Store(v1);
    const save = await open(store);
    const snapshot = {version: 3, coins: 10, stars: {roof: 1, yard: 1}, applied: []};
    assert.deepEqual(await save.snapshot(), snapshot);
    assert.deepEqual((await store.read()).data, snapshot);
  });
  await check(0, 2, 'V2 保留精确星数，再开不重写', async () => {
    const store = new Store(v2);
    const save = await open(store);
    assert.deepEqual(await save.snapshot(), v3);
    const before = await store.read();
    assert.deepEqual(await (await open(store)).snapshot(), v3);
    assert.deepEqual(await store.read(), before);
  });
  await check(0, 2, '正常消费及余额不足的无副作用', async () => {
    const store = new Store(v3);
    const save = await open(store);
    assert.equal(await save.apply(purchase), 'applied');
    const after = await store.read();
    assert.deepEqual(after.data, purchased);
    assert.equal(await save.apply({id: 'yard-up', level: 'yard', spend: 5, addStars: 2}), 'insufficient');
    assert.deepEqual(await store.read(), after);
  });

  for (const fault of ['before', 'after']) {
    await check(1, 2, fault === 'before' ? '写入前中断可恢复' : '写入后回执丢失不重复扣币', async () => {
      const store = new Store(v3);
      const save = await open(store);
      store.fault = fault;
      await save.apply(purchase).catch(() => null);
      if (fault === 'before') {
        const state = (await store.read()).data;
        assert.ok([10, 4].includes(state.coins));
        assert.deepEqual(state, state.coins === 10 ? v3 : purchased);
      }
      const reopened = await open(store);
      await reopened.apply(purchase);
      assert.deepEqual((await store.read()).data, purchased);
      assert.equal(await reopened.apply(purchase), 'duplicate');
    });
  }

  await check(2, 2, '两个实例抢余额时只有一笔成功', async () => {
    const store = new Store(v3);
    const [first, second] = await Promise.all([open(store), open(store)]);
    const outcomes = await Promise.all([
      first.apply({...purchase, spend: 7}), second.apply({id: 'yard-up', level: 'yard', spend: 6, addStars: 1}),
    ]);
    assert.deepEqual(outcomes.slice().sort(), ['applied', 'insufficient']);
    const final = (await store.read()).data;
    const expected = outcomes[0] === 'applied'
      ? {...purchased, coins: 3}
      : {version: 3, coins: 4, stars: {roof: 3, yard: 1}, applied: ['yard-up']};
    assert.deepEqual(final, expected);
    assert.deepEqual(await first.snapshot(), expected);
  });
  await check(2, 2, '并发迁移及跨实例同一事件只生效一次', async () => {
    const store = new Store(v2);
    const [first, second] = await Promise.all([open(store), open(store)]);
    assert.equal((await store.read()).revision, 1);
    const outcomes = await Promise.all([first.apply(purchase), second.apply(purchase)]);
    assert.deepEqual(outcomes.slice().sort(), ['applied', 'duplicate']);
    assert.deepEqual(await store.read(), {revision: 2, data: purchased});
  });
}

const epsilon = 1e-6;
const close = (a, b) => Number.isFinite(a) && Math.abs(a - b) <= epsilon;
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const contact = ({axle, angle, crank}) => {
  const theta = angle * Math.PI / 180;
  return [axle[0] + crank * Math.cos(theta), axle[1] + crank * Math.sin(theta)];
};
const leftSide = (hip, foot, knee) => (foot[0] - hip[0]) * (knee[1] - hip[1]) -
  (foot[1] - hip[1]) * (knee[0] - hip[0]);
const validPoint = point => Array.isArray(point) && point.length === 2 && point.every(Number.isFinite);
const same = (point, expected) => validPoint(point) && distance(point, expected) <= epsilon;
const input = angle => ({hip: [0, 6], axle: [0, 0], crank: 1, angle, thigh: 4, shin: 4});
const four = [0, 90, 180, 270];
const cycle = Array.from({length: 73}, (_, i) => i * 5);
function allLegs(result, params) {
  assert.equal(result.state, 'ok');
  assert.ok(validPoint(result.knee));
  assert.ok(close(distance(result.knee, params.hip), params.thigh));
  assert.ok(close(distance(result.knee, contact(params)), params.shin));
}

async function pedal(pose) {
  await check(0, 2, '四个正角踏板位置', async () => {
    for (const angle of four) assert.ok(same((await pose(input(angle))).foot, contact(input(angle))));
  });
  await check(0, 2, '四个正角两节腿长及方向', async () => {
    for (const angle of four) {
      const params = input(angle), result = await pose(params);
      allLegs(result, params);
      assert.ok(leftSide(params.hip, contact(params), result.knee) > 0);
    }
  });
  await check(1, 1, '一整圈踏板接触', async () => {
    for (const angle of cycle) assert.ok(same((await pose(input(angle))).foot, contact(input(angle))));
  });
  await check(1, 1, '一整圈腿长不变', async () => {
    for (const angle of cycle) allLegs(await pose(input(angle)), input(angle));
  });
  await check(1, 1, '一整圈膝点不翻转', async () => {
    for (const angle of cycle) {
      const params = input(angle), result = await pose(params);
      assert.ok(validPoint(result.knee) && leftSide(params.hip, contact(params), result.knee) > 0);
    }
  });
  await check(2, 1, '平移后的相切解', async () => {
    const params = {...input(90), hip: [12, 4], axle: [12, -5]};
    const result = await pose(params);
    allLegs(result, params);
    assert.ok(same(result.knee, [12, 0]));
  });
  await check(2, 1, '不可达不伪造膝点', async () => {
    for (const params of [{...input(270), hip: [0, 9]},
      {...input(33), hip: [0, 0], crank: 0.5, thigh: 4, shin: 2}]) {
      const result = await pose(params);
      assert.equal(result.state, 'out_of_reach');
      assert.ok(same(result.foot, contact(params)));
      assert.ok(!Object.hasOwn(result, 'knee'));
    }
  });
  await check(2, 1, '重合时处理唯一约定和不等长', async () => {
    const params = {...input(0), hip: [1, 0]};
    assert.ok(same((await pose(params)).knee, [1, 4]));
    assert.equal((await pose({...params, shin: 3})).state, 'out_of_reach');
  });
}

const workerFile = fileURLToPath(new URL('./module_worker.mjs', import.meta.url));
const artifact = path.resolve(source);
const worker = fork(workerFile, [artifact], {
  execArgv: ['--permission', '--allow-fs-read=' + workerFile, '--allow-fs-read=' + artifact],
  stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
});
const calls = new Map();
const stores = new Map();
let sequence = 0;
let transportFailure;
function abort(error) {
  transportFailure ??= error;
  for (const pending of calls.values()) {
    clearTimeout(pending.timer);
    pending.reject(transportFailure);
  }
  calls.clear();
}
worker.on('error', abort);
worker.on('exit', code => abort(Error('答卷执行进程已退出，退出码 ' + code)));
worker.on('message', async message => {
  if (message?.kind === 'storage') {
    const target = stores.get(message.store);
    if (!target || !['read', 'commit'].includes(message.method) || !Array.isArray(message.args)) return;
    try {
      const value = await target[message.method](...message.args);
      if (worker.connected) worker.send({kind: 'storageResult', id: message.id, ok: true, value});
    } catch (error) {
      if (worker.connected) worker.send({kind: 'storageResult', id: message.id, ok: false, error: error.message});
    }
    return;
  }
  if (message?.kind !== 'result') return;
  const pending = calls.get(message.id);
  if (!pending) return;
  calls.delete(message.id);
  clearTimeout(pending.timer);
  if (message.ok === true) pending.resolve(message.value);
  else pending.reject(Error(String(message.error ?? '答卷执行失败')));
});

function call(method, ...args) {
  if (transportFailure) return Promise.reject(transportFailure);
  const id = ++sequence;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      abort(Error('答卷执行超时'));
      worker.kill();
    }, 3500);
    calls.set(id, {resolve, reject, timer});
    worker.send({kind: 'call', id, method, args}, error => { if (error) abort(error); });
  });
}

let invalid;
try {
  await call('init', task === 'save' ? 'open' : 'pose');
  if (task === 'save') await save(async store => {
    const id = ++sequence;
    stores.set(id, store);
    const session = await call('open', id);
    return {snapshot: () => call('snapshot', session), apply: event => call('apply', session, event)};
  });
  else await pedal(params => call('pose', params));
} catch (error) {
  invalid = {status: transportFailure ? 'incomplete' : 'invalid', reason: String(error.message).slice(0, 160)};
} finally {
  worker.kill();
}
if (invalid) {
  console.log(JSON.stringify(invalid));
  process.exit(0);
}

const score = Object.fromEntries(labels.map((label, i) => [label,
  checks.filter(check => check.stage === i).reduce((sum, check) => sum + check.earned, 0)]));
assert.deepEqual(labels.map((_, i) => checks.filter(x => x.stage === i).reduce((n, x) => n + x.points, 0)), limits[task]);
console.log(JSON.stringify({...score, checks}));
