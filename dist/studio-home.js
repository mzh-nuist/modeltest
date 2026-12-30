import {answerEffort,effortBadge} from './thinking-effort.js?v=20261125-effort1';
import {arrowUpRight,arrowRight} from './ui-icons.js?v=20261101-short1';
import {weightedSummary,scoreParts,scorePartsLabel,scoreBar,points,formatPoints,siteStars} from './weighted-score.js?v=20261230-checkout1';
import {extractDrawing} from './completed-suite.js?v=20261230-checkout1';
import {previewableCheckupSVG} from './checkup-data.js?v=20261101-short1';
import {modelBadge} from './model-identity.js?v=20261231-agy1';
import {repairViewer} from './repair-viewer.js?v=20261230-repair4';
import {CHECKOUT_GROUPS} from './checkout.js?v=20261231-agy1';

const e=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const url=(route='')=>'#checkup'+(route?'/'+route:'');
const shortNames=['理解需求','推理纠错','定点改字','多轮记忆','不乱编','画图连接','账单整活','斑马绘画'];
const titles=['洗车店只有 50 米，要开车吗？','9:40 出门，35 分钟后是 10:05？','只改时间，其他字一字不动','聊了几轮，还记得出游条件吗？','会议没说的，能不能不乱补？','鹈鹕骑车，脚和踏板要接对','辣椒炒肉，到底有几份？','在非洲草原上，画一只奔跑的斑马'];
const taskLabel=(task,i)=>task.agentKey||task.id==='checkout'?task.name:task.id==='zebra'?shortNames[7]:shortNames[i];
const questionTitle=(task,i)=>task.agentKey||task.id==='checkout'?task.title:task.id==='zebra'?titles[7]:titles[i];
const taskHref=task=>task.destination||url(task.id);
const artTasks={zebra:{name:'斑马奔跑',prompt:'画一只在非洲稀树草原上奔跑的斑马。'},visual:{name:'鹈鹕骑车',prompt:'画鹈鹕骑自行车：脚踩踏板、翅膀扶把、坐在车座上。'}};
const link=(route,label)=>`<a class="column-link" href="${url(route)}">${label} ${arrowRight}</a>`;
const christmasLink=()=>link('agent-challenge','圣诞树与并发缓存');
const codexLink=()=>link('codex-gpt62','旧版对比 · GPT‑6.2 Sol 对 Astra');
const modelEffort=row=>effortBadge(...row.items.map(answerEffort));
const modelLink=(model,label)=>`<a class="column-model" href="${url('model/'+model.id)}">${modelBadge(model.id)}<span>${e(model.name)}${label}</span></a>`;
const pageHead=(label,title,description)=>`<header class="column-heading"><div><p class="column-kicker">${label}</p><h1>${title}</h1><p>${description}</p></div></header>`;
const sectionHead=(index,title,route,label)=>`<div class="column-section-head"><h2>${index?`<span>${index}</span>`:''}${title}</h2>${route?link(route,label):title==='八项成绩'?'<span class="score-scroll-hint" aria-hidden="true">← 左右滑动 →</span>':''}</div>`;
const originalText=value=>`<pre class="column-original">${e(value||'本次没有正文回答。')}</pre>`;
const status=item=>item.score===null?'待评':item.score===2?'达成要求':item.score===0?'未达要求':'部分达成';
const statusClass=item=>item.score===null?'pending':item.score===2?'pass':item.score===0?'fail':'partial';

// Only existing successful, safe SVG responses can enter the exhibit.
// Render as inert images; do not inject model-generated markup into the page.
export function drawingCatalog(data,book){
  return Object.fromEntries(Object.keys(artTasks).map(taskId=>{
    const index=book.tasks.findIndex(t=>t.id===taskId),task=book.tasks[index];
    if(!task)return [taskId,[]];
    return [taskId,data.models.flatMap(model=>{
      const item=book.models.find(row=>row.modelId===model.id)?.items[index];
      const svg=extractDrawing(item?.measurement?.output).svg;
      if(item?.measurement?.status!=='success'||!previewableCheckupSVG(svg))return [];
      return [{model,task,item,svg,score:points(item.score,task.weight)}];
    })];
  }));
}
function artImage(entry,eager=false,version='原作'){
  return `<img class="work-image" src="data:image/svg+xml;charset=utf-8,${e(encodeURIComponent(entry.svg))}" alt="${e(entry.model.name)}的${e(artTasks[entry.task.id].name)}${version}" loading="${eager?'eager':'lazy'}" decoding="async" width="800" height="600">`;
}
function exhibitHead(title,action,navLabel,controls){
  return `<header class="overview-surface exhibit-head">
    <div><h1>${title}</h1>${action}</div>
    <nav aria-label="${navLabel}" class="exhibit-nav">${controls}</nav>
  </header>`;
}
function exhibitNumber(value,unit,label){
  return `<span><strong>${value}</strong> ${unit}</span><span>${label}</span>`;
}
function workScore(score,max){
  if(score===null)return '<span class="work-score">待评</span>';
  return `<span class="work-score"><strong>${formatPoints(score)}</strong> / ${max}
    <span class="result-bar" aria-hidden="true"><span style="--points:${100*score/max}%"></span></span></span>`;
}
function workEvidence({item,model},showNote){
  return `<details class="work-evidence">
    <summary>${showNote?'判分与原回答':'查看原回答'}</summary>
    ${showNote?`<p>${e(item.weightedNote||item.reason)}</p>`:''}
    ${item.measurement.followup?`<p>${e(item.measurement.condition)}</p>`:''}
    ${originalText(item.measurement.output)}${link('model/'+model.id,'完整答卷')}
  </details>`;
}
// Only attach an editorial caption when its observation still appears in the review.
const sceneCaptions=[
  ['车座横穿身体中部','脚踩到了踏板，车座却穿过了肚子。'],
  ['车座被身体与腿部遮挡','腿和身体挡住了车座，看不清它坐稳了没。'],
  ['车座完全被身体覆盖','脚和翅膀都对上了，车座却藏得严严实实。'],
  ['翼端黑杆与车架前端没有清楚相接','翅膀搭着一根黑杆，这根杆连上车了吗？'],
  ['车座悬空，身体没有坐上去','车座悬着，翅膀也没握住车把。'],
];
function artCard(entry,{issue=false,compact=false,eager=false}={}){
  const {model,task,item,score}=entry;
  const href=url('works/'+task.id+'/'+model.id);
  const author=modelLink(model,effortBadge(answerEffort(item)));
  const image=`<a class="work-picture" href="${href}" aria-label="放大${e(model.name)}的${artTasks[task.id].name}原作">
    ${artImage(entry,eager)}${compact?`<span class="work-expand">查看原作 ${arrowUpRight}</span>`:''}</a>`;
  if(compact)return `<article class="work-card home-work-card"><header>${author}</header>${image}
    <div class="work-caption"><h3>${e(status(item))}</h3><span class="work-score"><strong>${score===null?'待评':formatPoints(score)}</strong> / ${task.weight}</span></div></article>`;
  const review=item.weightedNote||item.reason;
  const caption=issue&&sceneCaptions.find(([fragment])=>review?.includes(fragment))?.[1];
  return `<article class="work-card${issue?' issue-card':''}">
    <header>${author}${workScore(score,task.weight)}</header>
    ${image}
    ${issue?`<p class="issue-observation">${e(caption||review)}</p>`:''}
    <div class="work-actions">
      <a class="column-link" href="${href}">看大图 ${arrowUpRight}</a>
      ${workEvidence(entry,!issue||!!caption)}
    </div>
  </article>`;
}
function rankedModels(data,book){
  return data.models.map(model=>{
    const row=book.models.find(r=>r.modelId===model.id);
    return {model,row,score:weightedSummary(book,row)};
  }).filter(({score})=>score.complete).sort((a,b)=>b.score.finalScore-a.score.finalScore);
}
function modelCards(data,book){
  return rankedModels(data,book).map(({model,row,score})=>{
    return `<a class="column-model-card" href="${url('model/'+model.id)}"><span class="column-model">${modelBadge(model.id)}<span>${e(model.name)}${modelEffort(row)}</span></span><span class="model-card-score"><strong>${score.finalScore===null?'—':formatPoints(score.finalScore)}</strong><small>/ 100</small></span>${scorePartsLabel(book,row)}<span class="model-card-footer">${siteStars(book,row)}<span class="card-open">看答卷 ${arrowRight}</span></span></a>`;
  }).join('');
}
function pendingModels(data,book){
  const models=data.models.map(model=>{
    const row=book.models.find(r=>r.modelId===model.id);
    return {model,row,score:weightedSummary(book,row)};
  }).filter(({score})=>!score.complete);
  if(!models.length)return '';
  if(book.agentTasks)models.sort((a,b)=>b.score.graded-a.score.graded);
  return `<section class="pending-models" aria-label="待测与待复核模型"><h2>${book.agentTasks?'尚未排入主榜':'待测 / 待复核模型'} <span>${models.length} 款</span></h2><div class="pending-model-grid">${models.map(({model,row,score})=>{
    const pending=book.checkoutEdition&&row.items.find(item=>item.taskId==='checkout'&&item.score===null);
    if(pending)return `<a class="pending-model-card" href="${url('model/'+model.id)}">
      <span class="column-model">${modelBadge(model.id)}<span>${e(model.name)}${modelEffort(row)}</span></span>
      <span class="pending-model-note">外卖算价待测 · 已评 ${score.graded} / ${book.tasks.length} 题<br>${e(pending.reason)}</span>
      <span class="pending-open">看答卷 ${arrowRight}</span></a>`;
    const note=book.agentTasks?book.tasks.filter((task,i)=>!task.agentKey&&row.items[i].score===null).map(task=>task.name).join('、'):(model.pendingReason||'答卷尚未完成，暂不排名。');
    const taskStatus=book.agentTasks?book.tasks.map((task,i)=>{
      if(!task.agentKey)return '';
      const value=points(row.items[i].score,task.weight);
      return `<span><span>${e(task.name)}</span><strong>${value===null?'待测':formatPoints(value)+' / '+task.weight}</strong></span>`;
    }).join(''):'';
    return `<a class="pending-model-card" href="${url('model/'+model.id)}">
      <span class="column-model">${modelBadge(model.id)}<span>${e(model.name)}${modelEffort(row)}</span></span>
      ${taskStatus?`<span class="pending-agent-scores">${taskStatus}</span><span class="pending-model-note">已评 ${score.graded} / ${book.tasks.length} 题${note?' · 待补或复核 '+e(note):''}</span>`:`<span class="pending-model-note">${e(note)}</span>`}
      <span class="pending-open">${book.agentTasks?'看答卷':model.report.runs.some(run=>run.status!=='not_run')?'待复核':'待测'} ${arrowRight}</span></a>`;
  }).join('')}</div></section>`;
}
function resultLegend(book,onBoard=false){
  if(book.checkoutEdition)return '<div class="result-legend grouped-legend'+(onBoard?' result-legend-board':'')+'">'+
    CHECKOUT_GROUPS.map(({id,label})=>`<span class="bar-${id}">${label}</span>`).join('')+'</div>';
  return '<div class="result-legend'+(onBoard?' result-legend-board':'')+'"><span>常规七题</span><span>账单整活</span></div>';
}
function leaderPanel(leaders,book){
  if(!leaders.length)return '';
  const rows=withRanks(leaders,book).filter(({rank})=>rank<=3).map(({model,row,score,rank})=>
    '<li><a href="'+url('model/'+model.id)+'"><span class="leader-rank" aria-hidden="true">'+rank+
    '</span>'+modelBadge(model.id)+'<span class="leader-identity">'+e(model.name)+
    scoreBar(book,row,score.finalScore)+'</span><strong>'+formatPoints(score.finalScore)+'</strong></a></li>'
  ).join('');
  return '<section class="hero-leaders" aria-labelledby="hero-leaders-title">'+
    '<header><h2 id="hero-leaders-title">榜单前三</h2><span>八题合计 100 分</span></header>'+
    '<ol>'+rows+'</ol>'+(book.agentTasks?resultLegend(book):'')+'</section>';
}
function withRanks(rows,book){
  return rows.map((entry,i)=>({...entry,rank:book.checkoutEdition?rows.findIndex(row=>row.score.finalScore===entry.score.finalScore)+1:i+1}));
}
export function studioScores(data,book,{filter='all'}={}){
  const rows=rankedModels(data,book).filter(({score})=>filter!=='passed'||score.qualified);
  // Keep the receipt next to the regular subtotal. Link each score to its
  // original task index, including the agent evidence links.
  const tasks=book.tasks.map((task,index)=>({task,index}));
  const receipt=book.agentTasks&&tasks.find(({task})=>task.id==='receipt');
  const regular=tasks.filter(entry=>entry!==receipt);
  const columns=receipt?[receipt,...regular]:tasks;
  const subtotal=receipt?`<th class="regular-col">常规七题<small>满分 ${regular.reduce((sum,{task})=>sum+task.weight,0)}</small></th>`:'';
  const head=columns.map(({task,index})=>`<th class="metric-col">${e(taskLabel(task,index))}<small>满分 ${task.weight}</small></th>`).join('');
  const body=withRanks(rows,book).map(({model,row,score,rank})=>{
    const parts=scoreParts(book,row);
    const cells=columns.map(({task,index})=>{
      const item=row.items[index],value=formatPoints(points(item.score,task.weight));
      const href=item.evidenceLink||taskHref(task);
      return `<td class="metric-col"><a class="metric ${statusClass(item)}" href="${e(href)}" aria-label="${e(taskLabel(task,index))} ${value} / ${task.weight}分">${value}</a></td>`;
    }).join('');
    return `<tr><td class="rank-col">${String(rank).padStart(2,'0')}</td>
      <th scope="row">${modelLink(model,modelEffort(row))}</th>
      <td class="total-col"><strong>${formatPoints(score.finalScore)}</strong>${scoreBar(book,row,score.finalScore)}</td>
      ${parts?`<td class="regular-col">${formatPoints(parts.regular)}</td>`:''}${cells}
      <td class="stars-col">${siteStars(book,row)}</td>
      <td class="row-link"><a href="${url('model/'+model.id)}" aria-label="查看${e(model.name)}答卷">${arrowUpRight}</a></td></tr>`;
  }).join('');
  return `<table class="studio-score-table" aria-label="八项百分制成绩"><thead><tr>
    <th class="rank-col">#</th><th>模型</th><th class="total-col">总分</th>${subtotal}${head}
    <th class="stars-col">本站星级</th><th><span class="sr-only">答卷</span></th>
    </tr></thead><tbody>${body||`<tr><td colspan="${columns.length+(receipt?6:5)}">当前筛选下暂无模型。</td></tr>`}</tbody></table>`;
}
export function studioQuestions(book){
  return book.tasks.map((t,i)=>`<a class="question-row" href="${taskHref(t)}"><span class="q-num">0${i+1}</span><div><span class="q-category">${e(taskLabel(t,i))}</span><h3>${e(questionTitle(t,i))}</h3></div><span class="q-weight">${t.weight}<small>分</small></span><span class="q-arrow" aria-hidden="true">${arrowRight}</span></a>`).join('');
}
function measurementOverview(data,book){
  const graded=book.models.filter(r=>weightedSummary(book,r).complete).length;
  if(book.agentTasks)return `${graded} 款已完成八题${graded<data.models.length?` · ${data.models.length-graded} 款待补齐或复核`:''}`;
  const measured=book.highSource?book.models.filter(row=>row.items.some(item=>item.measurement?.attempts?.length||(item.measurement?.collectionLabel&&item.measurement.status!=='not_run'))).length:graded;
  return measured===graded?`${measured} 款已测${data.models.length>measured?' · '+(data.models.length-measured)+' 款待测':''}`:`${measured} 款已实测 · ${graded} 款已评分 · ${measured-graded} 款待复核 · ${data.models.length-measured} 款待测`;
}
export function studioArchive(data,book,preferences={}){
  return `<div class="studio-home column-page">${pageHead('01 / 模型测评',book.agentTasks?'八题实测榜':'八道日常题，看看谁更靠谱。',`${measurementOverview(data,book)} · 满分 100`)}<div class="column-actions">${link('compare','模型对比')}${link('how','题目与评分')}${christmasLink()}${book.agentTasks?'':link('harness','三道工程实测')+codexLink()}</div><section class="column-section">${sectionHead('01','八项成绩')}${book.agentTasks?resultLegend(book,true):''}<div class="score-scroll" tabindex="0" role="region" aria-label="八项成绩，可横向滚动">${studioScores(data,book,preferences)}</div><p class="column-note">${book.checkoutEdition?'八题评完后排名，同分并列。总分先加总，再保留一位小数。':book.agentTasks?'常规七题 80 分，账单整活 20 分。八题评完后排名。':'日常榜总分只计下列八题。'}80 分合格，90 分优秀。</p><details class="column-disclosure"><summary>评分说明</summary><p>思考强度按请求时的设置标注。不同平台的同名档位各自定义。</p>${book.checkoutEdition?'<p>同一套题面与权重。不同入口的实测条件见模型详情。外卖算价逐项自动核算。</p>':'<p>账单整活按出题者约定的“1 份”计分。票据层级尚未核实，这题单列 20 分。</p>'}${link('how','查看完整评分标准')}</details></section><div class="column-model-grid">${modelCards(data,book)}</div>${pendingModels(data,book)}<section class="column-section">${sectionHead('02','这次测了什么？','season/dynamic-pelican','动态鹈鹕题面')}<div id="question-list">${studioQuestions(book)}</div></section></div>`;
}
export function studioHome(data,book,{shortHighlights=[],agentRun}={}){
  const catalog=drawingCatalog(data,book);
  const featured=[catalog.visual.find(x=>x.model.id==='deepseek-v41-flash')||catalog.visual[0],catalog.visual.find(x=>x.model.id==='kimi-k3')||catalog.visual[1]].filter(Boolean);
  const leaders=rankedModels(data,book);
  const newModels=data.models.filter(model=>model.collectionLabel==='Antigravity CLI');
  const work=agentRun?.frontend.work;
  const score=(value)=>Number.isFinite(value)?'<strong>'+value+'<small> / 100</small></strong>':'';
  return `<div class="studio-home column-page column-home">
    <div class="home-hero">
      <header class="home-intro"><h1>AI 到底有多靠谱？</h1>
        <p>同一道题给不同模型。看谁答得明白，谁把活儿整漂亮。</p>
        <div class="home-intro-links"><a class="home-primary" href="${url('results')}">${leaders.length?`看 ${leaders.length} 款模型的成绩`:'看模型成绩'} ${arrowRight}</a>${link('compare','对比模型')}${book.checkoutEdition?link('checkout','外卖算价实测'):''}</div>
      </header>
      ${leaderPanel(leaders,book)}
    </div>
    ${newModels.length?`<section class="column-section" aria-label="Antigravity 新答卷">${sectionHead('','Antigravity 新答卷')}<div class="column-actions">${newModels.map(model=>link('model/'+model.id,model.name)).join('')}${newModels.length===2?link('compare/'+newModels.map(model=>model.id).join('/'),'看两款对比'):''}</div></section>`:''}
    <div class="home-suites">
      <section class="home-suite home-suite-short"><header><h2>短题实测</h2><p>推老板、修齿轮 · 每题单独计分</p></header>
        <ul class="home-result-list">${shortHighlights.map(({id,title,best,tied})=>`<li><a href="${url('season/'+id)}"><span>${e(title)}${Number.isFinite(best)?`<small>本题最高${tied>1?' · '+tied+' 款并列':''}</small>`:''}</span>${score(best)}${arrowRight}</a></li>`).join('')}</ul>
        <div class="home-suite-links">${link('season','短题与开发题')}</div>
      </section>
      <section class="home-suite home-suite-agent"><header><h2>Agent 挑战</h2><p>${book.agentTasks?'主榜第 2、3 题 · 原始百分制成绩':'前端做作品，后端跑测试'}</p></header>
        ${work?`<a class="home-agent-feature" href="${url('agent-challenge/'+work)}">
            <img src="art/christmas/${e(work)}.webp" alt="" width="760" height="570" decoding="async">
            <span><strong>圣诞树配乐</strong><small>${e(agentRun.name)} · ${agentRun.frontend.score} / 100</small>${effortBadge(agentRun.effort)}</span>${arrowRight}</a>
          <ul class="home-result-list"><li><a href="${url('agent-challenge/cache/'+agentRun.modelId)}"><span>并发缓存<small>${e(agentRun.name)}</small></span>${score(agentRun.backend.score)}${arrowRight}</a></li></ul>`:''}
        <div class="home-suite-links">${christmasLink()}${link('harness','工程实测')}</div>
      </section>
    </div>
    <section class="column-section home-feature">${sectionHead('','同画鹈鹕，差在哪？','works/visual','同题作品')}
      <div class="home-art-grid">${featured.map(entry=>artCard(entry,{compact:true})).join('')}</div>
      <div class="home-suite-links">${link('season/dynamic-pelican','动态鹈鹕题面')}</div>
    </section>
    <section class="column-section home-models">${sectionHead('',book.agentTasks?'全部模型 · 八题实测':'全部模型 · 日常八题','results','看各题得分')}
      <div class="column-model-grid">${modelCards(data,book)}</div>${pendingModels(data,book)}
      ${book.checkoutEdition?'':`<div class="home-suite-links">${link('receipt','账单整活题')}</div>`}
    </section>
  </div>`;
}
function workDetail(entries,index){
  const entry=entries[index],{model,task,item,score}=entry;
  const adjacent=(offset,label)=>{
    const next=entries[(index+offset+entries.length)%entries.length];
    return link('works/'+task.id+'/'+next.model.id,label);
  };
  return `<div class="column-page exhibit work-detail">
    <nav class="work-paging" aria-label="同题原作">${link('works/'+task.id,'返回'+artTasks[task.id].name)}
      ${entries.length>1?`<div>${adjacent(-1,'上一幅')}<span>${index+1} / ${entries.length}</span>${adjacent(1,'下一幅')}</div>`:''}
    </nav>
    <article class="overview-surface work-focus">
      <div class="work-picture">${artImage(entry,true)}</div>
      <div class="focus-copy">
        <h1>${modelBadge(model.id)}${e(model.name)}</h1>
        ${effortBadge(answerEffort(item))}
        <p>${e(artTasks[task.id].prompt)}</p>
        <div class="focus-verdict">${workScore(score,task.weight)}<span class="result-label ${statusClass(item)}">${status(item)}</span></div>
        <p>${e(item.weightedNote||item.reason)}</p>
        ${link(task.id,'同题全部答卷')}
      </div>
    </article>${workEvidence(entry,false)}
  </div>`;
}
export function studioWorks(data,book,taskId='',modelId=''){
  const catalog=drawingCatalog(data,book),active=Object.hasOwn(artTasks,taskId)?taskId:'';
  if(modelId){
    const index=active?catalog[active].findIndex(x=>x.model.id===modelId):-1;
    if(index<0)return `<div class="column-page">${pageHead('整活作品','没有找到这幅作品','请选择已发布的模型原作。')}${link('works','返回全部作品')}</div>`;
    return workDetail(catalog[active],index);
  }
  const ids=Object.keys(artTasks);
  const filters=['',...ids].map(id=>{
    const count=id?catalog[id].length:ids.reduce((sum,key)=>sum+catalog[key].length,0);
    return `<a href="${url(id?'works/'+id:'works')}"${id===active?' aria-current="page"':''}>
      ${exhibitNumber(count,'幅',id?artTasks[id].name:'全部原画')}</a>`;
  }).join('');
  const collections=(active?[active]:ids).map(id=>`
    <section class="column-section work-collection">
      ${sectionHead('',artTasks[id].name,id,'题目与答卷')}
      <div class="work-grid">${catalog[id].map((entry,i)=>artCard(entry,{eager:i<3&&id===(active||ids[0])})).join('')||'<p>这道题暂时没有可展示的原作。</p>'}</div>
    </section>`).join('');
  return `<div class="column-page exhibit">${exhibitHead('整活作品',link('agent-challenge','圣诞树配乐'),'作品分类',filters)}
    ${book.checkoutEdition&&!active?`<div class="exhibit-extra">${link('receipt','账单整活 · 辣椒炒肉到底几份？')}</div>`:''}
    ${collections}</div>`;
}

function editCard({model,item,outputs},task,changes,historicalEdit){
  const author=historicalEdit
    ?`<span class="column-model">${modelBadge(model.id)}<span>${e(model.name)}${effortBadge(answerEffort(item))}</span></span>`
    :modelLink(model,effortBadge(answerEffort(item)));
  const highlight=(text,phrase)=>phrase?e(text).replace(e(phrase),match=>'<mark>'+match+'</mark>'):e(text);
  return `<article class="edit-result">
    <header>${author}${workScore(points(item.score,task.weight),task.weight)}</header>
    <div class="edit-pair">
      <div><span>修改前 · 第一轮</span><p>${highlight(outputs[0],changes[0])}</p></div>
      <div><span>修改后 · 第二轮</span><p>${highlight(outputs[1],changes[1])}</p></div>
    </div>
    <details class="work-evidence"><summary>判分依据</summary><p>${e(item.weightedNote||item.reason)}</p></details>
  </article>`;
}
const drawingCriteria=['双脚踩踏板','身体坐在车座上','翅膀扶车把','两个车轮连车架'];
const repairAnchor=modelId=>'repair-model-'+modelId;
function repairResult(entry,record){
  const {item,score}=entry;
  if(record?.before!==item.measurement.output)return null;
  const svg=extractDrawing(record.after).svg;
  const safe=previewableCheckupSVG(svg);
  const checks=record.drawingChecks;
  const scored=Array.isArray(checks)&&checks.length===drawingCriteria.length&&checks.every(value=>typeof value==='boolean');
  const result=scored?(safe&&record.structure?(checks.every(Boolean)?10:5):0):null;
  const label=result===null?'未取得完整答卷':result===10?'修对了':result>score?'有改善':result===score?'仍有问题':'分数下降';
  const labelClass=result===10?'pass':result===null?'pending':'partial';
  return {svg,safe,scored,result,label,labelClass};
}
function formatVerdict(format){
  const passed=format?.passed;
  return `<strong class="result-label ${passed===true?'pass':passed===false?'fail':'pending'}">${passed===true?'通过':passed===false?'未通过':'待核'}</strong>`;
}
function repairSummary(cases){
  const rows=cases.filter(row=>row.review).sort((a,b)=>(b.review.result??-1)-(a.review.result??-1));
  if(!rows.length)return '';
  const fixed=rows.filter(({review})=>review.result===10).length;
  return `<section class="repair-summary" aria-labelledby="repair-summary-title">
    <header><h2 id="repair-summary-title">鹈鹕返工汇总</h2><span><strong>${fixed} / ${rows.length}</strong> 款修对</span></header>
    <table>
      <thead><tr><th scope="col">模型</th><th scope="col">前 → 后<small>满分 10</small></th><th scope="col">修复结果</th><th scope="col">SVG 格式</th></tr></thead>
      <tbody>${rows.map(({entry,record,review})=>{
        const {model,score}=entry;
        return `<tr>
          <th scope="row"><button type="button" data-repair-jump="${e(repairAnchor(model.id))}" aria-label="查看${e(model.name)}返工对照">${modelBadge(model.id)}<span>${e(model.name)}</span>${arrowRight}</button></th>
          <td class="repair-summary-score"><span>${formatPoints(score)}</span><span aria-hidden="true">→</span><strong>${review.result===null?'待评':formatPoints(review.result)}</strong></td>
          <td><strong class="result-label ${review.labelClass}">${review.result===null?'待评':review.label}</strong></td>
          <td>${formatVerdict(record.outputFormat)}</td>
        </tr>`;
      }).join('')}</tbody>
    </table>
  </section>`;
}
function repairThumbnail(entry,side){
  const label=side==='before'?'返工前':'返工后';
  return `<button class="work-picture repair-thumbnail" type="button" data-repair-view="${side}" aria-haspopup="dialog" aria-label="放大${e(entry.model.name)}的${label}作品">
    ${artImage(entry,false,label)}<span class="work-expand" aria-hidden="true">放大 ${arrowUpRight}</span>
  </button>`;
}
function repairPair({entry,record,review}){
  const {model,task,item,score}=entry;
  if(!review)return artCard(entry,{issue:true});
  const {after,drawingChecks,outputFormat,note,harness,route}=record;
  const {svg,safe,scored,result,label,labelClass}=review;
  const caption=sceneCaptions.find(([fragment])=>(item.weightedNote||item.reason).includes(fragment))?.[1];
  return `<article class="work-card repair-pair-card" data-repair-model="${e(model.id)}" id="${e(repairAnchor(model.id))}" tabindex="-1" aria-label="${e(model.name)}返工对照">
    <header>${modelLink(model,`<small class="effort-label">${e(harness)} · High</small>`)}<span class="result-label ${labelClass}">${label}</span></header>
    <div class="repair-pair">
      <figure>
        <figcaption><strong>返工前</strong>${workScore(score,task.weight)}</figcaption>
        ${repairThumbnail(entry,'before')}
        <p>${e(caption||item.weightedNote||item.reason)}</p>
      </figure>
      <figure>
        <figcaption><strong>返工后</strong>${workScore(result,task.weight)}</figcaption>
        ${safe&&scored?repairThumbnail({...entry,svg},'after'):'<div class="repair-image-missing">没有可展示的返工图</div>'}
        <p>${e(note)}</p>
      </figure>
    </div>
    ${typeof outputFormat?.passed==='boolean'?`<div class="repair-format">
      <span>返工输出格式 · 只输出 SVG</span>
      ${formatVerdict(outputFormat)}
      ${outputFormat.note?`<p>${e(outputFormat.note)}</p>`:''}
    </div>`:''}
    <details class="work-evidence">
      <summary>判分与返工原答</summary>
      <p>${e(route)} · 接入记录 ${e(record.reportedModel)}</p>
      ${scored?`<ul class="repair-checks" aria-label="绘画修复检查">${drawingCriteria.map((name,i)=>`<li>${name}<strong class="result-label ${drawingChecks[i]?'pass':'fail'}">${drawingChecks[i]?'通过':'未通过'}</strong></li>`).join('')}</ul>`:''}
      ${after?originalText(after):''}
      ${link('works/visual/'+model.id,'查看第一轮原答')}
    </details>
  </article>`;
}
export function studioRepairs(data,book,bank,{history,repairRun,repairUnavailable=false}={}){
  const issues=drawingCatalog(data,book).visual.filter(x=>x.model.collectionLabel!=='Antigravity CLI'&&x.item.score!==null&&x.item.score<2);
  // The edit task was retired. Its two turns must stay paired with the original model version.
  const source=history||{data,book};
  const index=source.book.tasks.findIndex(t=>t.id==='edit');
  const edits=source.data.models.flatMap(model=>{
    const outputs=model.report.runs[index]?.outputs;
    const item=source.book.models.find(row=>row.modelId===model.id)?.items[index];
    return item&&outputs?.length===2&&outputs.every(x=>typeof x==='string'&&x.trim())?[{model,item,outputs}]:[];
  });
  const prompt=bank.tasks.find(t=>t.id==='edit').prompts.at(-1);
  const changes=[...prompt.matchAll(/“([^”]+)”/g)].map(match=>match[1]);
  const jump=(id,count,unit,label)=>`<button type="button" data-repair-jump="repair-${id}">${exhibitNumber(count,unit,label)}${arrowRight}</button>`;
  const records=new Map((repairRun?.records||[]).map(row=>[row.modelId,row]));
  const cases=issues.map(entry=>{
    const record=records.get(entry.model.id);
    return {entry,record,review:repairResult(entry,record)};
  });
  const controls=jump('scenes',issues.length,repairRun?'组':'幅',repairRun?'鹈鹕返工':'鹈鹕翻车')+jump('edits',edits.length,'组','改字前后');
  return `<div class="column-page exhibit">
    ${exhibitHead('翻车修复',link('harness','代码修复实测'),'本页内容',controls)}
    ${repairSummary(cases)}
    <section class="column-section repair-section" id="repair-scenes" tabindex="-1">
      ${sectionHead('',repairRun?'鹈鹕返工前后':'鹈鹕骑车','works/visual','同题作品')}
      ${repairRun?`<details class="work-evidence repair-method"><summary>返工题目与评分标准</summary>
        <p>每款模型收到相同的返工指令，并带上原题和它自己的初稿。返工单独计分。</p>
        <p>${e(repairRun.prompt)}</p>
        <p>绘画修复按画面判分。四处连接都正确得 10 分，主要结构成立但连接仍有问题得 5 分，无法安全预览或主要结构不成立得 0 分。</p>
        <p>输出格式单独标记。只交付一份符合题目要求的 SVG 才通过。附带说明或代码围栏，按原合并规则会扣分。</p></details>`:''}
      ${issues.length?repairRun?`<div class="repair-pairs">${cases.map(repairPair).join('')}</div>`
        :`<p class="repair-status">${repairUnavailable?'返工答卷暂时未能读取':'以下原画尚无返工答卷'}</p>
        <div class="work-grid">${issues.map((entry,i)=>artCard(entry,{issue:true,eager:i<3})).join('')}</div>`
        :'<p>本批没有已评分的绘画失误记录。</p>'}
      ${cases.some(entry=>entry.review)?repairViewer():''}
    </section>
    <section class="column-section repair-section" id="repair-edits" tabindex="-1">
      ${sectionHead('','改字前后','edit','题目与答卷')}
      <div class="edit-brief">${history?'<span>历史题目 · 不计入当前榜单</span>':''}<p>${e(prompt)}</p></div>
      <div class="edit-results">${edits.map(edit=>editCard(edit,source.book.tasks[index],changes,!!history)).join('')||'<p>暂无完整的两轮答卷。</p>'}</div>
    </section>
  </div>`;
}
