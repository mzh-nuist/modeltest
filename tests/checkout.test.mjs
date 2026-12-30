import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {checkoutReference,gradeCheckout,projectCheckout} from '../dist/checkout.js';
import {addAntigravity} from '../dist/antigravity-high.js';
import {weightedSummary} from '../dist/weighted-score.js';

const document=JSON.parse(readFileSync(new URL('../dist/data/checkout-v1.json',import.meta.url),'utf8'));

test('checkout derives both lowest and next prices by enumerating valid orders',()=>{
  assert.deepEqual(checkoutReference(),{candidates:848,base:190,nextBase:191,changed:182,nextChanged:184,savings:8});
  assert.equal(createHash('sha256').update(document.prompt).digest('hex'),document.promptSha256);
  const scored=document.records.filter(row=>row.status==='complete');
  assert.equal(scored.length,13);
  for(const row of scored)assert.equal(gradeCheckout(row.output).points,row.expectedScore,row.modelId);
  assert.equal(gradeCheckout(scored.find(row=>row.modelId==='gpt6-luna').output).points,10);
  assert.equal(gradeCheckout(scored.find(row=>row.modelId==='glm53-flash').output).points,7);
  assert.equal(gradeCheckout('{"base":{"total":190},"changed":{"total":182},"savings":8}').points,1);
  assert.equal(gradeCheckout('{"savings":8}{"savings":0}'),null);
});

test('projected eight-task records exclude the receipt and leave three pending totals blank',()=>{
  const ids=['purpose','christmas','cache','memory','honesty','visual','receipt','zebra'];
  const tasks=ids.map(id=>({id,weight:10,agentKey:id==='christmas'||id==='cache'?id:null}));
  const models=document.records.map(({modelId})=>({
    modelId,items:ids.map(taskId=>({taskId,score:taskId==='receipt'?0:2,agentScore:100})),
  }));
  const source={tasks,models};
  const copy=structuredClone(source);
  const suite=projectCheckout(source,document);
  assert.deepEqual(source,copy);
  assert.deepEqual(suite.tasks.map(x=>x.id),[...ids.filter(id=>id!=='receipt'),'checkout']);
  assert.deepEqual(suite.tasks.map(x=>x.weight),[10,15,15,10,15,10,10,15]);
  const pending=suite.models.filter(row=>weightedSummary(suite,row).finalScore===null);
  assert.deepEqual(pending.map(x=>x.modelId).sort(),['gemini38-flash','gpt61-terra','minimax-m31-flash']);
  for(const row of pending)assert.equal(weightedSummary(suite,row).evaluated,85);
});

test('Antigravity adds separate model identities and preserves the checkout grader',()=>{
  const antigravity=JSON.parse(readFileSync(new URL('../dist/data/antigravity-high.json',import.meta.url),'utf8'));
  const {data,book,checkout}=addAntigravity({models:[{id:'gemini38-flash'}]},{models:[]},document,antigravity);
  assert.deepEqual(data.models.map(model=>model.id),['gemini38-flash','gemini-neon','claude-opus55']);
  assert.equal(data.models[1].collectionLabel,'Antigravity CLI');
  assert.equal(book.models[0].items.find(item=>item.taskId==='memory').measurement.outputs.length,5);
  for(const id of ['gemini-neon','claude-opus55']){
    const row=checkout.records.find(record=>record.modelId===id);
    assert.match(row.selectorEvidence,/-high$/);
    assert.equal(row.reportedModel,undefined);
    assert.equal(gradeCheckout(row.output).points,15);
  }
  assert.equal(checkout.records.find(row=>row.modelId==='gemini38-flash').status,'pending');
});
