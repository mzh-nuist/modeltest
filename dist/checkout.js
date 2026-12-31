import {esc} from './lib.js?v=20261101-short1';
import {modelBadge} from './model-identity.js?v=20261231-agy1';
import {arrowRight} from './ui-icons.js?v=20261101-short1';

export const CHECKOUT_GROUPS=[
  {id:'daily',label:'日常对话',weights:{purpose:10,memory:10,honesty:15}},
  {id:'engineering',label:'工程作品',weights:{christmas:15,cache:15}},
  {id:'drawing',label:'视觉表达',weights:{visual:10,zebra:10}},
  {id:'decision',label:'算价决策',weights:{checkout:15}},
];
const weights=Object.assign({},...CHECKOUT_GROUPS.map(group=>group.weights));
const quantities=[2,3,2,1,2,1,1,2];
const prices=[[23,15,17,29,11,13,18,9],[26,12,16,31,9,15,14,11]];
const coupons=[[[90,10],[128,21],[165,32]],[[75,8],[112,18],[150,31]]];
const minimum=[45,40];
const shipping=[9,7];
const total=([subtotal,discount,fee])=>subtotal-discount+fee;
const int=n=>Number.isSafeInteger(n)&&n>=0;
const array=(list,length)=>Array.isArray(list)&&list.length===length&&list.every(int);
const equal=(a,b)=>a.every((value,i)=>value===b[i]);
const tenth=n=>Math.round(n*10+1e-9)/10;

function bill(qty,shop,changed){
  const subtotal=qty.reduce((sum,n,i)=>sum+n*prices[shop][i],0);
  const discount=Math.max(0,...coupons[shop].filter(([threshold])=>subtotal>=threshold).map(([,cut])=>cut));
  const freeThreshold=shop===0?(changed?60:108):99;
  return [subtotal,discount,subtotal-discount>=freeThreshold?0:shipping[shop]];
}
function validPlan(a,b){
  return a[5]===a[6]&&[a,b].every((qty,shop)=>qty[0]+qty[3]>0&&bill(qty,shop,false)[0]>=minimum[shop]);
}
function solve(){
  const totals=[new Set(),new Set()];
  let candidates=0;
  function visit(a){
    if(a.length<quantities.length){
      for(let i=0;i<=quantities[a.length];i++)visit([...a,i]);
      return;
    }
    const b=quantities.map((n,i)=>n-a[i]);
    if(!validPlan(a,b))return;
    candidates++;
    for(const [i,changed] of [false,true].entries())
      totals[i].add(total(bill(a,0,changed))+total(bill(b,1,changed)));
  }
  visit([]);
  const [[base,nextBase],[changed,nextChanged]]=totals.map(values=>[...values].sort((a,b)=>a-b));
  return {candidates,base,nextBase,changed,nextChanged,savings:base-changed};
}
let reference;
export const checkoutReference=()=>reference??=solve();

function readAnswer(output){
  const answers=new Map();
  const stack=[];
  let insideString=false,escapeNext=false;
  for(let i=0;i<output.length;i++){
    const char=output[i];
    if(insideString){
      if(escapeNext)escapeNext=false;
      else if(char==='\\')escapeNext=true;
      else if(char==='"')insideString=false;
    }else if(char==='"'&&stack.length)insideString=true;
    else if(char==='{')stack.push(i);
    else if(char==='}'&&stack.length){
      const start=stack.pop();
      try{
        const candidate=JSON.parse(output.slice(start,i+1));
        if(['base','changed','savings'].some(key=>Object.hasOwn(candidate,key))){
          const keys=Object.keys(candidate).sort();
          const signature=JSON.stringify(keys.map(key=>[key,candidate[key]]));
          answers.set(signature,candidate);
        }
      }catch { /* A partial JSON fragment does not count as an answer. */ }
    }
  }
  return answers.size===1?[...answers.values()][0]:null;
}

const criterion=(label,max,passed)=>({label,max,awarded:passed?max:0});
export function gradeCheckout(output){
  const answer=readAnswer(output);
  if(!answer)return null;
  const official=checkoutReference();
  const scenarios=['base','changed'].map((key,i)=>{
    const {a_qty:a,b_qty:b,a_bill:reportedA,b_bill:reportedB,total:reportedTotal,next_total:next}=answer[key]||{};
    const aValid=array(a,8),bValid=array(b,8);
    const aligned=aValid&&bValid&&quantities.every((n,j)=>n===a[j]+b[j]);
    const legal=aligned&&validPlan(a,b);
    const aBill=aValid?bill(a,0,Boolean(i)):null,bBill=bValid?bill(b,1,Boolean(i)):null;
    const expected=i?official.changed:official.base;
    return {title:i?'A 店降低免配送门槛':'原配送门槛',checks:[
      criterion('数量守恒',1,aligned),
      criterion('满足两店分单约束',1,legal),
      criterion('A 店小计、满减、配送费正确',1,aBill&&array(reportedA,3)&&equal(aBill,reportedA)),
      criterion('B 店小计、满减、配送费正确',1,bBill&&array(reportedB,3)&&equal(bBill,reportedB)),
      criterion('有效最优方案和最低实付',2,legal&&reportedTotal===expected&&reportedTotal===total(aBill)+total(bBill)),
      criterion('严格次低总价正确',1,next===(i?official.nextChanged:official.nextBase)),
    ]};
  });
  const savings=criterion('两案差价正确',1,answer.savings===official.savings);
  return {scenarios,savings,points:savings.awarded+scenarios.flatMap(({checks})=>checks).reduce((sum,c)=>sum+c.awarded,0)};
}

function checkoutItems(document){
  if(document?.version!=='checkout-v1'||document.effort!=='high'||typeof document.prompt!=='string'||!document.prompt.trim()
    ||!/^[\da-f]{64}$/.test(document.promptSha256)||!Array.isArray(document.records))throw Error('外卖拼单题数据不完整');
  const items=new Map();
  for(const row of document.records){
    const {modelId,reason,harness,output,route,expectedScore}=row;
    if(!/^[a-z0-9-]+$/.test(modelId)||items.has(modelId)||!harness)throw Error('外卖拼单模型记录不一致');
    let grading=null;
    if(row.status==='complete'){
      if(typeof output!=='string'||output.length>12000||!route||!row.requestedModel||!(row.reportedModel||(harness==='Antigravity CLI'&&row.selectorEvidence===row.requestedModel))
        ||![row.finish].flat().some(f=>['stop','end_turn','completed','success'].includes(f)))throw Error('外卖拼单答卷不完整');
      grading=gradeCheckout(output);
      if(grading?.points!==expectedScore)throw Error('外卖拼单复算与发布记录不一致');
    }else if(row.status!=='pending'||!reason)throw Error('外卖拼单缺少待测原因');
    items.set(modelId,{
      taskId:'checkout',score:grading?grading.points*2/weights.checkout:null,harness,route,
      effort:grading?'high':null,output,grading,reportedModel:row.reportedModel,selectedModel:row.selectorEvidence,reason:grading?'按可行分单、两店价格、最优与次低价格逐项复算。':reason,
    });
  }
  return items;
}

export function projectCheckout(book,document){
  const outcomes=checkoutItems(document);
  const retained=book.tasks.filter(task=>task.id!=='receipt');
  const tasks=[...retained.map(task=>{
    const weight=weights[task.id];
    if(!task.agentKey)return {...task,weight};
    return {...task,weight,full:`原始评分满分 100，折算得 ${weight} 分。`,
      partial:'保留原评分明细，按原始得分所占比例折算。'};
  }),{id:'checkout',name:'外卖算价',title:'两家外卖怎么拼单最便宜？',weight:weights.checkout,
    summary:'凑齐八种餐品，找出两家店最省的下单方式。配送门槛改变后，再算一次。',
    prompts:[document.prompt],allowPartial:true,
    full:'两个场景各 7 分，两案差价 1 分。',
    partial:'每个场景按数量 1 分、分单约束 1 分、两店账明细各 1 分、有效最优方案 2 分、严格次低价 1 分计。',
    zero:'完整答卷没有命中评分点。无可核实的 High 答卷标为待测。'}];
  if(tasks.length!==8||tasks.reduce((sum,task)=>sum+task.weight,0)!==100)throw Error('新版八题权重不一致');
  const models=book.models.map(row=>{
    const items=tasks.map(task=>{
      if(task.id==='checkout')return outcomes.get(row.modelId)||{taskId:'checkout',score:null,reason:'暂无该模型的 High 答卷。'};
      const item=row.items[book.tasks.findIndex(old=>old.id===task.id)];
      if(!item||!task.agentKey||item.score===null)return item;
      return {...item,reason:`原始评分 ${item.agentScore} / 100，计入本榜 ${tenth(item.agentScore*task.weight/100)} / ${task.weight}。`};
    });
    return {...row,items,selectionFinal:items.every(item=>item.score!==null)};
  });
  return {...book,tasks,models,checkoutEdition:document.version};
}

export function checkoutAnswer(item){
  if(!item.grading)return `<p class="answer-empty">${esc(item.reason)}</p>`;
  const {scenarios,savings,points}=item.grading;
  return `<p class="format-note">${esc(item.harness)} · ${esc(item.route)} · ${esc(item.reportedModel||(item.selectedModel+"（目录选项）"))}</p>
    <div class="answer-review"><span class="review-label">逐项复算 · ${points} / 15</span>
    <details class="answer-disclosure"><summary>查看扣分项与分项得分</summary>
    ${scenarios.map(({title,checks})=>`<h4>${title}</h4><ul>${checks.map(c=>`<li>${c.label} · <strong>${c.awarded} / ${c.max}</strong></li>`).join('')}</ul>`).join('')}
    <p>${savings.label} · ${savings.awarded} / ${savings.max}</p></details></div>
    <details class="answer-disclosure"><summary>查看原始回答</summary><pre class="source-answer">${esc(item.output)}</pre></details>`;
}

export function checkoutPage(data,book){
  const task=book.tasks.find(t=>t.id==='checkout');
  const answer=checkoutReference();
  const rows=data.models.map(model=>({model,item:book.models.find(row=>row.modelId===model.id).items.at(-1)}))
    .filter(({item})=>item.grading).sort((a,b)=>b.item.score-a.item.score);
  return `<div class="column-page studio-pages checkout-page">
    <header class="column-heading"><a class="column-link" href="#checkup/results">返回八题实测榜 ${arrowRight}</a>
      <h1>${task.title}</h1><p>${task.summary} · 满分 ${task.weight}</p></header>
    <details class="column-disclosure"><summary>完整题面</summary><pre class="source-answer">${esc(task.prompts[0])}</pre></details>
    <details class="column-disclosure"><summary>评分标准与验算结果</summary>
      <p>${task.full}${task.partial}答卷的代码围栏或简短说明单独看待。</p>
      <p>穷举核对 ${answer.candidates} 种合规分单。原门槛最低 ${answer.base} 元，次低 ${answer.nextBase} 元。改后最低 ${answer.changed} 元，次低 ${answer.nextChanged} 元，省 ${answer.savings} 元。</p></details>
    <section class="column-section"><h2>模型得分与原答</h2><div class="checkout-results">
    ${rows.map(({model,item})=>`<details class="checkout-result"><summary>${modelBadge(model.id)}<span>${esc(model.name)}</span><strong>${item.grading?item.grading.points+' / '+task.weight:'待测'}</strong></summary>
      <div class="answer-pane">${checkoutAnswer(item)}<a class="column-link" href="#checkup/model/${esc(model.id)}">查看八题答卷 ${arrowRight}</a></div></details>`).join('')}
    </div></section></div>`;
}
