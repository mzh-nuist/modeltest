import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {mergeHighExpanded} from '../dist/high-expanded.js';
import {projectHighSuite} from '../dist/high-suite.js';
import {studioHome,studioArchive,studioWorks,studioRepairs,drawingCatalog} from '../dist/studio-home.js';
import {createPublishedDailyController} from '../dist/published-daily.js';
import {answerEffort,effortText} from '../dist/thinking-effort.js';
import {trafficRoute} from '../dist/traffic.js';
import {validateTrafficEvent} from '../worker/index.js';
const read=n=>JSON.parse(fs.readFileSync(new URL('../dist/data/'+n,import.meta.url),'utf8'));
const bank=read('checkup.json');
const load=()=>projectHighSuite(read('high-suite.json'),read('daily-measured.json'),read('completed-suite.json'),bank);
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

test('three columns expose real identities and results without guessing, voting or score mutation',()=>{
  const {data,book}=load(),before=JSON.stringify({data,book});
  const home=studioHome(data,book),works=studioWorks(data,book),repairs=studioRepairs(data,book,bank),scores=studioArchive(data,book);
  for(const label of ['榜单前三','短题实测','Agent 挑战'])assert.ok(home.includes(label));
  assert.match(home,/<section class="hero-leaders" aria-labelledby="hero-leaders-title">/);
  assert.match(works,/href="#checkup\/agent-challenge"[^>]*>圣诞树/);
  assert.doesNotMatch(works,/全部作品/);
  assert.equal((home.match(/class="work-card home-work-card"/g)||[]).length,2);
  assert.equal((works.match(/class="work-card"/g)||[]).length,10);
  for(const model of data.models)assert.ok(works.includes(model.name));
  for(const html of [home,works,repairs,scores])assert.doesNotMatch(html,/data-blind|猜猜|投票|先猜|data-suite-star|data-home-warmup|匿名选择/);
  for(const score of [77,80,63,90,72.5])assert.ok(scores.includes('<strong>'+score+'</strong>'));
  assert.equal(JSON.stringify({data,book}),before);
});

test('gallery preserves exact safe SVGs, never substitutes examples or executes model markup',()=>{
  const {data,book}=load(),catalog=drawingCatalog(data,book);
  assert.equal(catalog.zebra.length,5);assert.equal(catalog.visual.length,5);
  for(const entry of [...catalog.zebra,...catalog.visual]){
    const html=studioWorks(data,book,entry.task.id,entry.model.id);
    const encoded=html.match(/src="data:image\/svg\+xml;charset=utf-8,([^"]+)"/)[1].replaceAll('&#39;',"'");
    assert.equal(decodeURIComponent(encoded),entry.svg);
    assert.ok(html.includes(escape(entry.item.measurement.output)));
    assert.ok(html.includes(escape(entry.item.reason)));
  }
  const unsafe=structuredClone(book);
  unsafe.models[0].items[7].measurement.output='<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>';
  assert.equal(drawingCatalog(data,unsafe).zebra.length,4);
  unsafe.models[1].items[7].measurement.status='error';
  assert.equal(drawingCatalog(data,unsafe).zebra.length,3);
  assert.match(studioWorks(data,book,'zebra','missing'),/没有找到这幅作品/);
  assert.doesNotMatch(studioWorks(data,book,'zebra','<img src=x>'),/<img src=x>/);
});

test('repairs distinguishes missing pelican retries from published code repair tests',()=>{
  const {data,book}=load(),html=studioRepairs(data,book,bank);
  assert.equal((html.match(/class="work-card issue-card"/g)||[]).length,2);
  assert.equal((html.match(/class="edit-result"/g)||[]).length,5);
  assert.equal((html.match(/尚无返工答卷/g)||[]).length,1);
  assert.match(html,/id="repair-scenes"[^]*尚无返工答卷[^]*id="repair-edits"/);
  assert.match(html,/href="#checkup\/harness"[^>]*>代码修复实测/);
  assert.doesNotMatch(html,/还没有代码修/);
  assert.equal((html.match(/<mark>周六下午三点<\/mark>/g)||[]).length,5);
  assert.equal((html.match(/<mark>周日下午四点<\/mark>/g)||[]).length,5);
  const plain=html.replace(/<\/?mark>/g,'');
  for(const model of data.models)for(const output of model.report.runs[2].outputs)assert.ok(plain.includes('<p>'+escape(output)+'</p>'));
  assert.doesNotMatch(html,/修复成功率|修好了|返工成功|机器人/);
});

test('exhibits count only viewable originals and complete edit pairs, keeping historical evidence separate',()=>{
  const {data,book}=load(),history=structuredClone({data,book});
  book.models[0].items[7].measurement.status='error';
  const works=studioWorks(data,book,'visual');
  assert.match(works,/overview-surface exhibit-head/);
  assert.deepEqual([...works.matchAll(/<strong>(\d+)<\/strong> 幅/g)].map(m=>m[1]),['9','4','5']);
  assert.match(works,/href="#checkup\/works\/visual" aria-current="page"/);
  assert.equal((works.match(/class="work-card"/g)||[]).length,5);
  const detail=studioWorks(data,book,'visual',data.models[0].id);
  for(const model of [data.models[1],data.models.at(-1)])assert.ok(detail.includes('href="#checkup/works/visual/'+model.id+'"'));
  history.data.models[0].report.runs[2].outputs.pop();
  history.data.models[1].name='Retired & archived';
  book.models[0].items[5].score=1;
  const repairs=studioRepairs(data,book,bank,{history});
  assert.match(repairs,/data-repair-jump="repair-scenes">[^]*?<strong>3<\/strong> 幅/);
  assert.match(repairs,/data-repair-jump="repair-edits">[^]*?<strong>4<\/strong> 组/);
  const archive=repairs.split('id="repair-edits"')[1];
  assert.match(archive,/历史题目 · 不计入当前榜单/);
  assert.match(archive,/Retired &amp; archived/);
  assert.doesNotMatch(archive,/#checkup\/model\//);
  assert.equal((archive.match(/class="edit-result"/g)||[]).length,4);
});

test('controller supports all column routes and old play links show identified works',async()=>{
  const saved={fetch:globalThis.fetch,location:globalThis.location,storage:globalThis.localStorage};
  try{
    globalThis.location={hash:'#checkup'};globalThis.localStorage={getItem:()=>null};
    globalThis.fetch=async url=>{
      const path=url.replace('data/','').split('?')[0];
      const payload=fs.readFileSync(new URL('../dist/data/'+path,import.meta.url),'utf8');
      return {ok:true,text:async()=>payload,json:async()=>JSON.parse(payload)};
    };
    let done;const ready=new Promise(resolve=>done=resolve);
    let finishRepairs;const repairsReady=new Promise(resolve=>finishRepairs=resolve);
    const main={addEventListener(){},querySelectorAll:()=>[]};
    const controller=createPublishedDailyController({main,rerender:()=>{
      if(controller.render().includes('href="#checkup/season/boss-sokoban"'))done();
      if(globalThis.location.hash==='#checkup/repairs')finishRepairs(controller.render(['repairs']));
    }});
    controller.render();await ready;
    const homepage=controller.render();
    assert.match(homepage,/<h2 id="hero-leaders-title">榜单前三<\/h2>/);
    for(const title of ['短题实测','Agent 挑战'])assert.ok(homepage.includes('<h2>'+title+'</h2>'));
    assert.match(homepage,/href="#checkup\/season\/boss-sokoban"/);
    assert.match(homepage,/href="#checkup\/season\/gear-scam"/);
    assert.match(homepage,/href="#checkup\/agent-challenge\/grok"/);
    for(const route of [[],['results'],['works'],['works','visual'],['works','zebra','kimi-k3'],['play'],['checkout'],['compare']]){
      const html=controller.render(route);
      assert.ok(html.length>100);assert.doesNotMatch(html,/暂时没有读出来|data-blind|data-suite-star|先猜|data-home-warmup/);
    }
    assert.equal(controller.render(['play']),controller.render(['works']));
    const archive=controller.render(['history']);
    assert.match(archive,/href="#checkup\/history\/model\/kimi-k3"/);
    assert.doesNotMatch(archive,/href="#checkup\/model\//);
    assert.match(controller.render(['history','model','kimi-k3']),/默认档与当时的补测记录/);
    globalThis.location.hash='#checkup/model/grok47';
    const grok=controller.render(['model','grok47']);
    assert.equal((grok.match(/思考强度 High/g)||[]).length,9);
    assert.match(grok,/八题总分[\s\S]*?<strong>93\.9<\/strong>/);
    assert.match(grok,/id="answer-christmas"[\s\S]*?计入本榜 14\.6 \/ 15/);
    assert.match(grok,/id="answer-cache"[\s\S]*?计入本榜 15 \/ 15/);
    assert.match(grok,/id="answer-checkout"[\s\S]*?逐项复算 · 15 \/ 15/);
    assert.doesNotMatch(grok,/answer-reasoning|answer-edit|answer-receipt/);
    const mainBoard=controller.render(['results']);
    assert.match(mainBoard,/15 款已完成八题 · 1 款有部分成绩/);
    assert.match(mainBoard,/部分成绩[\s\S]*#checkup\/model\/minimax-m31-flash/);
    const compared=controller.render(['compare']);
    for(const [id,name] of [['gemini38-flash','Gemini 3.8 Flash'],['gpt61-terra','GPT‑6.1 Terra']]){
      const modelPath='#checkup/model/'+id, archivePath='#checkup/history/model/'+id;
      assert.ok(!homepage.includes(modelPath));
      assert.ok(!mainBoard.includes(modelPath));
      assert.ok(!compared.includes('data-model-id="'+id+'"'));
      assert.ok(!controller.render(['checkout']).includes(modelPath));
      assert.ok(archive.includes(archivePath));
      const details=controller.render(['history','model',id]);
      assert.match(details,/已评 7 \/ 8 题 · 已归档/);
      assert.match(details,/本题没有实测答卷/);
      assert.ok(!details.includes('对比模型'));
      assert.equal(controller.render(['model',id]),details);
      assert.match(controller.render(['compare',id,'grok47']),/所选模型已归档/);
      assert.ok(details.includes(name));
    }
    const models=await controller.searchModels();
    assert.equal(models.length,16);
    assert.ok(models.some(model=>model.id==='claude-opus55'));
    for(const name of ['圣诞树配乐','并发缓存','外卖算价'])assert.ok(mainBoard.includes(name+'<small>满分 15'));
    assert.doesNotMatch(mainBoard,/推理纠错|定点改字|账单整活/);
    assert.match(mainBoard,/href="#checkup\/agent-challenge\/grok"[^>]*aria-label="圣诞树配乐 14\.6 \/ 15分"/);
    assert.match(mainBoard,/href="#checkup\/agent-challenge\/cache\/grok47"[^>]*aria-label="并发缓存 15 \/ 15分"/);
    const kimi=controller.render(['model','kimi-k31-pro']);
    assert.match(kimi,/计入本榜 13\.8 \/ 15/);
    assert.match(kimi,/计入本榜 15 \/ 15/);
    assert.match(mainBoard,/href="#checkup\/agent-challenge\/kimi-pro"[^>]*aria-label="圣诞树配乐 13\.8 \/ 15分"/);
    assert.match(controller.render(['edit']),/旧版题目 · 历史答卷/);
    const minimax=controller.render(['model','minimax-m31-flash']);
    assert.match(minimax,/计入本榜 14 \/ 15/);
    assert.match(minimax,/计入本榜 15 \/ 15/);
    assert.match(minimax,/总分待定/);
    assert.match(minimax,/id="answer-checkout"[\s\S]*?当前接入无法核实 High/);
    assert.match(controller.render(['compare','qwen4-max','deepseek-v41-flash']),/八题总分相同/);
    assert.match(controller.render(['works']),/账单整活 · 辣椒炒肉到底几份/);
    assert.match(controller.render(['visual']),/5 \/ 10 分 · 部分达成/);
    const method=controller.render(['how']);
    assert.match(method,/第八题「外卖算价」/);
    assert.match(method,/href="#checkup\/agent-challenge\/christmas"/);
    for(const id of ['qwen38-max','gpt61-sol']){
      assert.match(controller.render(['model',id]),/没有找到这份答卷/);
      assert.doesNotMatch(controller.render(['compare']),new RegExp(id));
    }
    const current=mergeHighExpanded(load(),read('high-expanded.json'),bank);
    const pelican=controller.render(['works','visual']);
    assert.doesNotMatch(pelican,/claude-sonnet55/);
    for(const {model} of drawingCatalog(current.data,current.book).visual){
      assert.ok(pelican.includes(`href="#checkup/works/visual/${model.id==='claude-sonnet55'?'claude-sonnet56':model.id}"`));
    }
    globalThis.location.hash='#checkup/repairs';
    assert.match(controller.render(['repairs']),/正在读取鹈鹕返工答卷/);
    const repairs=await repairsReady;
    const summary=repairs.match(/<table>([\s\S]*?)<\/table>/)[1];
    const summaryOrder=[...summary.matchAll(/data-repair-jump="repair-model-([^"]+)"/g)].map(match=>match[1]);
    assert.deepEqual(summaryOrder,['gpt6-luna','mistral-large4','grok47','kimi-k3','glm53-flash']);
    assert.match(summary,/data-repair-jump="repair-model-grok47"[^]*?<strong>10<\/strong><\/td>[^]*?>修对了<[^]*?>未通过</);
    for(const modelId of summaryOrder)assert.ok(repairs.includes(`id="repair-model-${modelId}" tabindex="-1"`));
    const cards=repairs.split('data-repair-model=').slice(1);
    assert.equal(cards.length,5);
    assert.equal((repairs.match(/data-repair-view="before"/g)||[]).length,5);
    assert.equal((repairs.match(/data-repair-view="after"/g)||[]).length,5);
    assert.equal((repairs.match(/<dialog class="repair-viewer"/g)||[]).length,1);
    assert.equal(cards.filter(card=>card.includes('>修对了<')).length,3);
    const grokRepair=cards.find(card=>card.startsWith('"grok47"'));
    assert.match(grokRepair,/>修对了</);
    assert.match(grokRepair,/返工后<\/strong><span class="work-score"><strong>10<\/strong> \/ 10/);
    assert.match(grokRepair,/只输出 SVG<\/span>\s*<strong class="result-label fail">未通过/);
    assert.match(grokRepair,/按原合并规则会扣到 5 分/);
  }finally{globalThis.fetch=saved.fetch;globalThis.location=saved.location;globalThis.localStorage=saved.storage;}
});

test('effort labels preserve mixed settings and distinguish unknown from unmeasured',()=>{
  const items=[
    {score:2,measurement:{effort:'high',status:'success'}},
    {score:0,measurement:{effort:'low',status:'error'}},
    {score:null,measurement:{effort:'medium',status:'not_run'}},
    {score:1,measurement:{status:'success'}},
  ];
  assert.equal(effortText(...items.map(answerEffort)),'思考强度 High / Low / 未记录');
  assert.equal(effortText(answerEffort(items[2])),'思考强度 未实测');
});

test('direct entry to the results page does not wait for short challenges or the season',{timeout:2000},async()=>{
  const saved={fetch:globalThis.fetch,location:globalThis.location,storage:globalThis.localStorage};
  const requested=[];
  const detached=new Set(['short-challenges.json','short-challenge-results.json','playful-season.json']);
  try{
    globalThis.location={hash:'#checkup/results'};
    globalThis.localStorage={getItem:()=>null};
    globalThis.fetch=async url=>{
      const file=url.replace('data/','').split('?')[0];
      requested.push(file);
      if(detached.has(file))return new Promise(()=>{});
      const payload=fs.readFileSync(new URL('../dist/data/'+file,import.meta.url),'utf8');
      return {ok:true,text:async()=>payload,json:async()=>JSON.parse(payload)};
    };
    let done;
    const ready=new Promise(resolve=>done=resolve);
    const controller=createPublishedDailyController({main:{addEventListener(){}},rerender:()=>done()});
    controller.render(['results']);
    assert.deepEqual(requested.filter(file=>detached.has(file)),[]);
    assert.ok(requested.includes('daily-measured.json'));
    assert.ok(requested.includes('high-expanded.json'));
    await ready;
    const result=controller.render(['results']);
    assert.match(result,/studio-score-table/);
    assert.match(result,/<strong>82\.6<\/strong>/);
  }finally{globalThis.fetch=saved.fetch;globalThis.location=saved.location;globalThis.localStorage=saved.storage;}
});

test('new navigation contains three equal labels and analytics accepts only known column routes',()=>{
  const html=fs.readFileSync(new URL('../dist/index.html',import.meta.url),'utf8');
  const nav=html.match(/<nav aria-label="实测主导航">([\s\S]*?)<\/nav>/)[1];
  assert.equal((nav.match(/<a /g)||[]).length,3);
  assert.doesNotMatch(nav,/play|猜|旧成绩/);
  for(const route of ['results','works','repairs','agent-challenge','harness']){
    assert.equal(trafficRoute('#checkup/'+route),'checkup/'+route);
    assert.ok(validateTrafficEvent({eventId:crypto.randomUUID(),visitorId:crypto.randomUUID(),kind:'qa',route:'checkup/'+route,source:'direct',device:'desktop'}));
  }
  assert.equal(trafficRoute('#checkup/works/visual/kimi-k3'),'checkup/works');
  assert.equal(trafficRoute('#checkup/play'),'checkup/works');
  assert.equal(trafficRoute('#checkup/works/arbitrary'),null);
  assert.equal(trafficRoute('#checkup/agent-challenge/grok'),'checkup/agent-challenge');
  assert.equal(trafficRoute('#checkup/agent-challenge/christmas'),'checkup/agent-challenge');
  assert.equal(trafficRoute('#checkup/agent-challenge/cache'),'checkup/agent-challenge');
  assert.equal(trafficRoute('#checkup/agent-challenge/cache/grok47'),'checkup/agent-challenge');
  assert.equal(trafficRoute('#checkup/agent-challenge/cache/arbitrary'),null);
  assert.equal(trafficRoute('#checkup/history/model/kimi-k3'),'checkup/history');
  assert.equal(trafficRoute('#checkup/agent-challenge/arbitrary'),null);
});
