import {gradeShort} from './short-challenge-grading.js?v=20261101-short1';

const file='data/native-high.json';
const previous = new Map([['claude-sonnet56','claude-sonnet55'],['gpt63-astra','gpt62-astra']]);
const excluded = new Set(['edit','reasoning']);
const scoreable = (answer,task) => {
  if (!answer || !Array.isArray(answer.turns) || answer.turns.length !== task.prompts.length
      || answer.turns.some(value=>typeof value!=='string'||!value.trim())
      || !Number.isFinite(answer.score) || answer.score<0 || answer.score>task.weight || !answer.reason) return false;
  if (task.id==='zebra' && answer.score) {
    if (answer.criteria?.length!==4 || answer.criteria.some((n,i)=>!Number.isInteger(n)||n<0||n>[5,4,3,3][i])
        || answer.criteria.reduce((a,b)=>a+b,0)!==answer.score) return false;
  }
  return true;
};
function metadata(batch,m){
  if (m.effort!=='high'||!m.apiModel||!m.harness||!m.name||!m.id.match(/^[a-z0-9-]+$/)) throw Error('原生测评记录无效');
  return {apiModel:m.apiModel,checkedAt:batch.date,collectionFile:file,effort:'high',
    provider:m.harness==='Codex'?'OpenAI':'CommandCode',collectionLabel:m.harness+' · High',
    condition:(m.harness==='Codex'?'Codex 0.180 · 订阅额度':m.harness+' · GOAT')+' · 请求 High。每题独立，记忆题按顺序带入本题的对话历史。'+(m.note||'')};
}
export function mergeNativeMain({data,book},batch,bank,agent) {
  let models=[...data.models],rows=[...book.models];
  for(const m of batch.models){
    if(!m.main) continue;
    const info=metadata(batch,m);
    const items=book.tasks.map(t=>{
      if(excluded.has(t.id))return {taskId:t.id,score:null,measurement:{status:'not_run',outputs:[]}};
      const a=m.main[t.id];
      if(!scoreable(a,t)||JSON.stringify(a.prompts)!==JSON.stringify(t.prompts))throw Error(m.name+' 题目或评分不匹配');
      return {taskId:t.id,score:2*a.score/t.weight,reason:a.reason,reviewer:'assistant',
        criteriaScores:a.criteria?.map(awarded=>({awarded,reason:''})),
        measurement:{...info,status:'success',output:a.turns.at(-1),outputs:a.turns}};
    });
    const prior=previous.get(m.id);
    if(prior){
      const run=agent?.runs.find(row=>row.modelId===m.id);
      if(!Number.isFinite(run?.frontend?.score)||!Number.isFinite(run?.backend?.score))continue;
      models=models.filter(model=>model.id!==prior);
      rows=rows.filter(row=>row.modelId!==prior);
    }
    if(models.some(x=>x.id===m.id))throw Error('模型标识重复');
    models.push({...info,id:m.id,name:m.name,family:m.family,hasShort:Boolean(Object.keys(m.short).length),selectedEffort:'high',highOnly:true,
      report:{runs:items.slice(0,bank.tasks.length).map(x=>({taskId:x.taskId,
        status:x.score===null?'not_run':'complete',outputs:x.measurement.outputs}))}});
    rows.push({modelId:m.id,items,selectionFinal:false});
  }
  return {data:{...data,models,nativeDate:batch.date},book:{...book,models:rows}};
}
export function mergeNativeShort(results,batch,bank){
  let records=[...results.records];
  for(const m of batch.models){
    const info=metadata(batch,m);
    if(!Object.keys(m.short).length)continue;
    const incoming=bank.tasks.flatMap(t=>t.cases.map(c=>{
      const a=m.short[c.id];
      if(!a || c.prompt!==a.prompt || !a.output?.trim())throw Error('短题与实测版本不符');
      const grade=gradeShort(t,c,a.output,'success');
      return {...info,modelId:m.id,name:m.name,taskId:t.id,caseId:c.id,status:'success',output:a.output,grade};
    }));
    records=records.filter(r=>r.modelId!==m.id && r.modelId!==previous.get(m.id)).concat(incoming);
  }
  const isCodex = row => row.collectionLabel === 'Codex High' || row.provider === 'OpenAI';
  const api = records.filter(row => !isCodex(row));
  return {...results, records, modelCalls:api.length, codexCalls:records.length-api.length,
    successfulRequests:api.filter(row => row.status === 'success').length};
}
