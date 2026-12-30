export function repairViewer(){
  return `<dialog class="repair-viewer" aria-labelledby="repair-viewer-title">
    <header>
      <h2 id="repair-viewer-title"></h2>
      <form method="dialog"><button aria-label="关闭大图" autofocus>×</button></form>
    </header>
    <div class="repair-viewer-tools">
      <div role="group" aria-label="切换返工图">
        <button type="button" data-repair-side="before" aria-pressed="true">返工前</button>
        <button type="button" data-repair-side="after" aria-pressed="false">返工后</button>
      </div>
      <button type="button" data-repair-zoom aria-pressed="false"><span>放大 2 倍</span></button>
    </div>
    <div class="repair-viewer-viewport" role="region" aria-label="作品大图，放大后可拖动查看" tabindex="0">
      <img alt="" draggable="false">
    </div>
  </dialog>`;
}

export function bindRepairViewer(main){
  let drag;

  function showSide(dialog,card,side){
    const source=card.querySelector(`[data-repair-view="${side}"] img`);
    if(!source)return;
    const image=dialog.querySelector('.repair-viewer-viewport img');
    image.alt=source.alt;
    image.src=source.src;
    for(const button of dialog.querySelectorAll('[data-repair-side]')){
      button.disabled=!card.querySelector(`[data-repair-view="${button.dataset.repairSide}"] img`);
      button.setAttribute('aria-pressed',String(button.dataset.repairSide===side));
    }
  }

  function setZoom(dialog,zoomed){
    const viewport=dialog.querySelector('.repair-viewer-viewport');
    const zoom=dialog.querySelector('[data-repair-zoom]');
    const wasZoomed=zoom.getAttribute('aria-pressed')==='true';
    if(zoomed===wasZoomed)return;
    viewport.classList.toggle('is-zoomed',zoomed);
    zoom.setAttribute('aria-pressed',String(zoomed));
    zoom.firstElementChild.textContent=zoomed?'还原大小':'放大 2 倍';
    viewport.scrollLeft=zoomed?(viewport.scrollWidth-viewport.clientWidth)/2:0;
    viewport.scrollTop=zoomed?(viewport.scrollHeight-viewport.clientHeight)/2:0;
  }

  let activeCard;
  main.addEventListener('click',event=>{
    const trigger=event.target.closest('[data-repair-view]');
    const dialog=main.querySelector('.repair-viewer');
    if(!dialog)return;
    if(trigger){
      activeCard=trigger.closest('[data-repair-model]');
      dialog.querySelector('h2').textContent=activeCard.getAttribute('aria-label');
      setZoom(dialog,false);
      showSide(dialog,activeCard,trigger.dataset.repairView);
      dialog.showModal();
      dialog.addEventListener('close',()=>{
        dialog.querySelector('img').removeAttribute('src');
        activeCard=null;
        drag=null;
        trigger.focus({preventScroll:true});
      },{once:true});
      return;
    }
    if(!dialog.open||!dialog.contains(event.target))return;
    if(event.target===dialog){
      const box=dialog.getBoundingClientRect();
      if(event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom)dialog.close();
      return;
    }
    const side=event.target.closest('[data-repair-side]');
    if(side&&activeCard)showSide(dialog,activeCard,side.dataset.repairSide);
    const zoom=event.target.closest('[data-repair-zoom]');
    if(zoom)setZoom(dialog,zoom.getAttribute('aria-pressed')!=='true');
  });

  main.addEventListener('touchstart',event=>{
    if(event.target.closest('.repair-viewer-viewport.is-zoomed img'))event.preventDefault();
  },{passive:false});
  main.addEventListener('pointerdown',event=>{
    const viewport=event.target.closest('.repair-viewer-viewport.is-zoomed');
    if(!viewport||!event.isPrimary||event.button!==0||event.target===viewport)return;
    drag={viewport,id:event.pointerId,x:event.clientX,y:event.clientY,left:viewport.scrollLeft,top:viewport.scrollTop};
    viewport.setPointerCapture(event.pointerId);
  });
  main.addEventListener('pointermove',event=>{
    if(drag?.id!==event.pointerId)return;
    drag.viewport.scrollLeft=drag.left+drag.x-event.clientX;
    drag.viewport.scrollTop=drag.top+drag.y-event.clientY;
  });
  main.addEventListener('lostpointercapture',event=>{
    if(drag?.id===event.pointerId)drag=null;
  });
}
