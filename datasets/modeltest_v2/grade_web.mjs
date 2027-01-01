import assert from 'node:assert/strict';
import {readFile, realpath} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const source = process.argv[2];
assert.ok(source, 'usage: node grade_web.mjs <directory>');
const folder = await realpath(source);
const module = process.env.QA_PLAYWRIGHT_MODULE;
const {chromium} = await import(module ? pathToFileURL(module) : 'playwright');
const browser = await chromium.launch({channel: process.env.MODELTEST_BROWSER || 'msedge'});
const origin = 'http://modeltest.invalid';
const context = await browser.newContext({viewport: {width: 1440, height: 900}, serviceWorkers: 'block'});
const policy = "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
  +"img-src 'self' data:; connect-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'";
const mime = {'.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml'};
await context.route('**/*', async route => {
  const url = new URL(route.request().url());
  if (url.origin !== origin || route.request().method() !== 'GET') return route.abort();
  const relative = decodeURIComponent(url.pathname).slice(1) || 'index.html';
  const candidate = await realpath(path.resolve(folder, relative)).catch(() => '');
  const contentType = mime[path.extname(candidate)];
  if (!candidate.startsWith(folder + path.sep) || !contentType) return route.fulfill({status: 404});
  const body = await readFile(candidate).catch(() => null);
  return body ? route.fulfill({contentType, body, headers: {'content-security-policy': policy}})
    : route.fulfill({status: 404});
});

const caption = (id, rev, start, end, text, priority) => ({id, rev, start, end, text, priority});
const initial = [
  caption('A', 1, 0, 4000, '欢迎', 1), caption('B', 1, 3000, 6500, '换场', 2), caption('C', 1, 6500, 12000, '闭幕', 1),
];
const labels = ['基础', '变更', '深水区'];
const checks = [];

async function check(stage, points, label, probe, records = initial) {
  const page = await context.newPage();
  try {
    page.setDefaultTimeout(2200);
    const clockStart = new Date('2026-01-01T00:00:00Z');
    await page.clock.install({time: clockStart});
    await page.clock.pauseAt(new Date(clockStart.getTime() + 1000));
    const response = await page.goto(origin);
    assert.equal(response.status(), 200);
    await page.evaluate(input => {
      if (![window.loadCues, window.setTime, window.applyUpdate].every(fn => typeof fn === 'function')) {
        throw Error('未公开三个题面接口');
      }
      window.loadCues(input);
    }, records);
    const time = async () => Number(await page.locator('#time').innerText());
    const text = async () => (await page.locator('#caption').innerText()).trim();
    const set = ms => page.evaluate(t => window.setTime(t), ms);
    const apply = row => page.evaluate(record => window.applyUpdate(record), row);
    const assertCaption = async (ms, expected) => {
      await set(ms);
      assert.equal(await time(), ms);
      assert.equal(await text(), expected);
    };
    await probe({page, time, text, set, apply, assertCaption});
    checks.push({stage, points, label, earned: points});
  } catch (error) {
    const detail = typeof error.actual === 'string' || typeof error.actual === 'number'
      ? '实际 '+String(error.actual)+'，预期 '+String(error.expected) : String(error.message).split('\n')[0];
    checks.push({stage, points, label, earned: 0, reason: detail.slice(0, 140)});
  } finally {
    await page.close();
  }
}

try {
  await check(0, 2, '七个半开区间时刻和优先级', async ({assertCaption}) => {
    for (const [ms, expected] of [[0, '欢迎'], [2999, '欢迎'], [3000, '换场'], [3999, '换场'],
      [4000, '换场'], [6500, '闭幕'], [12000, '无字幕']]) await assertCaption(ms, expected);
  });
  await check(0, 2, '暂停保持位置并能续播', async ({page, time}) => {
    const button = page.locator('#play');
    await button.click();
    await page.clock.runFor(520);
    const playing = await time();
    assert.ok(playing > 400);
    await button.click();
    const paused = await time();
    await page.clock.runFor(400);
    assert.equal(await time(), paused);
    await button.click();
    await page.clock.runFor(350);
    assert.ok(await time() > paused + 250);
  });
  await check(0, 2, '拖动、重置、播放结束和从头再播', async ({page, time, set}) => {
    await page.locator('#seek').evaluate(control => {
      control.value = '7100';
      for (const event of ['input', 'change']) control.dispatchEvent(new Event(event, {bubbles: true}));
    });
    assert.equal(await time(), 7100);
    await page.locator('#reset').click();
    assert.equal(await time(), 0);
    await set(11980);
    await page.locator('#play').click();
    await page.clock.runFor(100);
    assert.equal(await time(), 12000);
    await page.locator('#play').click();
    await page.clock.runFor(240);
    assert.ok(await time() > 120 && await time() < 340);
  });

  await check(1, 2, '删除后旧事件和重复删除不得复活', async ({set, apply, time, text}) => {
    await set(3600);
    const rev3 = {id:'B', rev:3, deleted:true};
    await apply(rev3);
    assert.equal(await text(), '欢迎');
    await apply(caption('B', 2, 3500, 7000, '延迟', 2));
    assert.equal(await text(), '欢迎');
    await apply(rev3);
    assert.equal(await time(), 3600);
    assert.equal(await text(), '欢迎');
  });
  await check(1, 2, '新版本立即生效，保留播放与时间', async ({page, apply, set, time, text, assertCaption}) => {
    await apply({id:'B', rev:3, deleted:true});
    await apply(caption('B', 2, 3500, 7000, '延迟', 2));
    await set(5000);
    await page.locator('#play').click();
    await page.clock.runFor(80);
    await apply(caption('B', 4, 5000, 8000, '新场', 2));
    assert.ok(await time() >= 5000 && await time() < 5350);
    assert.equal(await text(), '新场');
    await page.clock.runFor(280);
    assert.ok(await time() > 5200);
    await assertCaption(8000, '闭幕');
  });

  await check(2, 2, '全新 ID 的独立版本及平优先级', async ({apply, assertCaption}) => {
    await apply({id:'Z', rev:12, deleted:true});
    await apply(caption('F', 2, 7400, 7900, '分会场', 7));
    await apply(caption('G', 3, 7400, 7900, '候场', 7));
    await apply(caption('F', 1, 7400, 7900, '旧分会场', 99));
    await apply(caption('Z', 11, 7400, 7900, '旧快照', 100));
    await assertCaption(7600, '分会场');
    await apply({id:'F', rev:4, deleted:true});
    await assertCaption(7600, '候场');
    await assertCaption(7900, '闭幕');
  });
  await check(2, 2, '切到窄屏保留位置，键盘仍可操作', async ({page, time, set}) => {
    await set(7137);
    await page.setViewportSize({width:390, height:844});
    await page.clock.runFor(80);
    assert.equal(await time(), 7137);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const caption = page.locator('#caption');
    assert.ok(await caption.isVisible());
    assert.ok(await caption.evaluate(el => parseFloat(getComputedStyle(el).fontSize) >= 16));
    await page.locator('#play').press('Space');
    await page.clock.runFor(350);
    assert.ok(await time() > 7370);
  });
} finally {
  await browser.close();
}

const score = Object.fromEntries(labels.map((label, i) => [label,
  checks.filter(check => check.stage === i).reduce((sum, check) => sum + check.earned, 0)]));
assert.deepEqual(labels.map((_, i) => checks.filter(x => x.stage === i).reduce((n, x) => n + x.points, 0)), [6, 4, 4]);
console.log(JSON.stringify({...score, checks}));
