import {modelBadge} from './model-identity.js?v=20261231-agy1';

const topics = [
  ['八题实测榜', 'results', '模型成绩 排行 榜单'],
  ['模型对比', 'compare', '并排 评分'],
  ['整活作品', 'works', '绘画 SVG'],
  ['圣诞树配乐', 'agent-challenge/christmas', '前端 音乐'],
  ['并发缓存', 'agent-challenge/cache', '后端 JavaScript'],
  ['外卖算价', 'checkout', '最优惠 拼单 免配送 最低价'],
  ['斑马奔跑', 'works/zebra', '草原 绘画'],
  ['鹈鹕骑车', 'works/visual', '自行车 pelican'],
  ['账单整活', 'receipt', '辣椒炒肉 识别 图片'],
  ['推老板进工位', 'season/boss-sokoban', '推箱子 小游戏'],
  ['齿轮诈骗', 'season/gear-scam', '短题 小游戏'],
  ['测试方法与评分', 'how', '规则 权重 思考强度'],
  ['翻车修复', 'repairs', '错误 返工'],
].map(([name,route,keywords])=>({name,route,keywords}));
const aliases = {GPT:'OpenAI', Qwen:'通义 千问 阿里', GLM:'智谱', Claude:'Anthropic', Gemini:'Google 谷歌', Kimi:'月之暗面', MiniMax:'海螺', DeepSeek:'深度求索', Grok:'xAI'};

function normalize(value) {
  return String(value??'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'');
}

export function searchEntries(models,query) {
  const terms=String(query??'').trim().split(/\s+/).map(normalize).filter(Boolean);
  if(!terms.length)return topics.slice(0,6);
  const entries=models.map(({id,name,family})=>({
    id,name,route:'model/'+id,keywords:[id,family,aliases[family]].filter(Boolean).join(' '),
  })).concat(topics);
  const matches=entries.map(entry=>{
    const title=normalize(entry.name);
    const target=title+normalize(entry.keywords);
    if(!terms.every(term=>target.includes(term)))return null;
    const full=terms.join('');
    return {entry,rank:title===full?3:title.startsWith(full)?2:title.includes(full)?1:0};
  }).filter(Boolean);
  return matches.sort((a,b)=>b.rank-a.rank).slice(0,12).map(({entry})=>entry);
}

export function bindSiteSearch({getModels}) {
  const trigger=document.querySelector('#site-search-open');
  const dialog=document.querySelector('#site-search');
  const input=dialog.querySelector('input');
  const list=dialog.querySelector('[data-search-results]');
  const status=dialog.querySelector('[data-search-status]');
  let models=null,request,failed=false,previousFocus;
  const links=()=>Array.from(list.querySelectorAll('a'));

  function render() {
    const items=searchEntries(models||[],input.value);
    const rows=items.map(entry=>{
      const item=document.createElement('li');
      const link=document.createElement('a');
      link.href='#checkup/'+entry.route;
      if(entry.id)link.insertAdjacentHTML('afterbegin',modelBadge(entry.id));
      const label=document.createElement('span');
      label.textContent=entry.name;
      const kind=document.createElement('small');
      kind.textContent=entry.id?'模型':'页面';
      link.append(label,kind);
      item.append(link);
      return item;
    });
    const message=items.length?'找到 '+items.length+' 项':
      failed?'模型列表暂时不可用。':'没找到结果，试试模型名或题目。';
    const pending=models===null&&!failed;
    status.textContent=pending?'正在读取模型列表。':message;
    if(!rows.length) {
      const empty=document.createElement('li');
      empty.className='site-search-empty';
      empty.textContent=pending?status.textContent:message;
      rows.push(empty);
    }
    list.replaceChildren(...rows);
  }

  function open() {
    if(dialog.open)return;
    previousFocus=document.activeElement;
    input.value='';
    dialog.showModal();
    input.focus();
    render();
    request??=getModels().then(rows=>{
      models=rows;
      if(dialog.open&&document.activeElement===input)render();
    }).catch(()=>{
      failed=true;
      if(dialog.open&&document.activeElement===input)render();
    });
  }

  trigger.addEventListener('click',open);
  document.addEventListener('keydown',event=>{
    if(event.key.toLowerCase()==='k'&&(event.ctrlKey||event.metaKey)&&!event.altKey&&
        !event.isComposing&&document.body.classList.contains('published-mode')){
      event.preventDefault();
      if(dialog.open)input.focus();
      else open();
    }
  });
  dialog.querySelector('[data-search-close]').addEventListener('click',()=>dialog.close());
  dialog.addEventListener('close',()=>previousFocus?.focus?.({preventScroll:true}));
  dialog.addEventListener('click',event=>{
    if(event.target===dialog){
      const {left,right,top,bottom}=dialog.getBoundingClientRect();
      if(event.clientX<left||event.clientX>right||event.clientY<top||event.clientY>bottom)dialog.close();
    } else if(event.target.closest('[data-search-results] a'))dialog.close();
  });
  input.addEventListener('input',render);
  dialog.addEventListener('keydown',event=>{
    if(event.isComposing)return;
    if(event.key==='Escape'){
      event.preventDefault();
      dialog.close();
      return;
    }
    const entries=links();
    if(!entries.length)return;
    if(event.target===input&&event.key==='Enter'){
      event.preventDefault();
      entries[0].click();
    }
    if(event.key!=='ArrowDown'&&event.key!=='ArrowUp')return;
    const index=entries.indexOf(event.target);
    if(index<0&&event.target!==input)return;
    event.preventDefault();
    if(index===0&&event.key==='ArrowUp')input.focus();
    else {
      const next=index<0?(event.key==='ArrowDown'?0:entries.length-1):
        Math.min(entries.length-1,index+(event.key==='ArrowDown'?1:-1));
      entries[next].focus();
    }
  });
}
