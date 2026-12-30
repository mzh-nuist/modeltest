const brands={
  deepseek:{family:'deepseek',icon:'deepseek'},
  kimi:{family:'kimi',icon:'kimi'},
  glm54:{family:'glm',icon:'zhipu'},
  glm53:{family:'glm',icon:'zhipu'},
  minimax:{family:'minimax',icon:'minimax'},
  qwen4:{family:'qwen',icon:'qwen'},
  qwen38:{family:'qwen',icon:'qwen'},
  claude:{family:'claude',icon:'claude'},
  gpt61:{family:'openai',icon:'openai'},
  gpt63:{family:'openai',icon:'openai'},
  gpt62:{family:'openai',icon:'openai'},
  gpt6:{family:'openai',icon:'openai'},
  gemini38:{family:'gemini',icon:'gemini'},
  gemini:{family:'gemini',icon:'gemini'},
  mistral:{family:'mistral',icon:'mistral'},
  grok47:{family:'grok',icon:'grok'},
};
export function modelIdentity(id){
  const key=Object.keys(brands).find(k=>id===k||String(id).startsWith(k+'-'));
  return brands[key]||{family:'neutral',icon:null};
}
export function modelBadge(id){
  const {icon,family}=modelIdentity(id);
  return `<span class="model-badge brand-${family}" aria-hidden="true">${icon?`<img src="assets/brands/${icon}.svg?v=${icon==='gemini'?'20261231-agy1':'20261101-short1'}" width="24" height="24" alt="" decoding="async">`:'AI'}</span>`;
}
