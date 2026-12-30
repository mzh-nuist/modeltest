const taskOrder=['purpose','reasoning','edit','memory','honesty','visual','receipt','zebra'];
const taskCounts={purpose:1,memory:5,honesty:1,visual:1,zebra:1,checkout:1};
const label='Antigravity CLI';
export const antigravitySource='data/antigravity-high.json?v=20261231-agy1';

function validScore(score,max){
  return Number.isInteger(score)&&score>=0&&score<=max;
}

export function addAntigravity(data,book,checkout,doc){
  if(doc?.version!=='antigravity-high-v1'||!Array.isArray(doc.models))throw Error('Antigravity 实测数据格式不符');
  const ids=new Set(data.models.map(model=>model.id));
  const models=[...data.models], rows=[...book.models], records=[...checkout.records];
  for(const entry of doc.models){
    const {id,name,requestedModel,testedAt,answers}=entry;
    if(!/^[a-z0-9-]+$/.test(id)||ids.has(id)||!name||!/^[a-z0-9-]+-high$/.test(requestedModel)
       ||!Number.isFinite(Date.parse(testedAt))||typeof answers!=='object'||answers===null)
      throw Error('Antigravity 实测型号或时间不符');
    ids.add(id);
    for(const [taskId,answer] of Object.entries(answers)){
      const max=taskId==='zebra'||taskId==='checkout'?15:2;
      if(!Object.hasOwn(taskCounts,taskId)||!answer?.reason
         ||!['complete','pending'].includes(answer.status)
         ||(answer.status==='complete'&&(!validScore(answer.score,max)||answer.finish!=='SUCCESS'
          ||!Array.isArray(answer.turns)||answer.turns.length!==taskCounts[taskId]
          ||answer.turns.some(turn=>typeof turn!=='string'||!turn.trim()))))
        throw Error('Antigravity 答卷或评分不符');
    }
    const runs=taskOrder.map(taskId=>{
      const answer=answers[taskId];
      const complete=answer?.status==='complete';
      return {taskId,status:complete?'complete':'not_run',outputs:complete?answer.turns:[],note:answer?.reason||''};
    });
    const items=taskOrder.map(taskId=>{
      const answer=answers[taskId];
      const reason=answer?.reason||'暂无可核验的 High 答卷。';
      if(answer?.status!=='complete')return {taskId,score:null,reason};
      const measurement={status:'success',output:answer.turns.at(-1),outputs:answer.turns,effort:'high',collectionLabel:label};
      if(taskId!=='zebra')return {taskId,score:answer.score,reason,measurement};
      const criteriaScores=answer.criteriaScores;
      const maxes=[5,4,3,3];
      if(!Array.isArray(criteriaScores)||criteriaScores.length!==maxes.length
        ||criteriaScores.some((score,index)=>!validScore(score.awarded,maxes[index])||!score.reason)
        ||criteriaScores.reduce((sum,score)=>sum+score.awarded,0)!==answer.score)
        throw Error('Antigravity 斑马分项评分不符');
      return {taskId,score:answer.score*2/15,reason,measurement,criteriaScores};
    });
    models.push({id,name,family:name.split(' ')[0],apiModel:requestedModel,checkedAt:testedAt,provider:label,selectedEffort:'high',
      highOnly:true,collectionLabel:label,collectionFile:antigravitySource,hasShort:false,
      condition:'选择 Antigravity 模型目录里的 High 档。答卷由 CLI 标明完成，模型身份按所选目录项记录。',
      report:{runs},checks:runs.map(run=>({note:run.note})),pendingReason:'尚有测试未完成。'});
    rows.push({modelId:id,items,selectedEffort:'high'});
    const answer=answers.checkout;
    if(answer){
      records.push({modelId:id,status:answer.status,reason:answer.reason,harness:label,route:'订阅入口',
        requestedModel,selectorEvidence:requestedModel,finish:answer.finish==='SUCCESS'?'success':undefined,
        output:answer.turns?.[0],expectedScore:answer.score,promptSha256:checkout.promptSha256});
    }
  }
  return {data:{...data,models},book:{...book,models:rows},checkout:{...checkout,records}};
}
