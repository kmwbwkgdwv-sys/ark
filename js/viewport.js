// Measure the viewport, never an element sized by the previous measurement.
export function viewportBox(w,doc,dynamicHeight=0){
  const root=doc.documentElement, vv=w.visualViewport;
  const width=w.innerWidth||root.clientWidth;
  const inner=w.innerHeight||root.clientHeight;
  const visual=vv?.height>0 && Math.abs((vv.scale||1)-1)<.03 && Math.abs((vv.width||width)-width)<4;
  const typing=doc.activeElement?.matches?.('input:not([type=range]):not([type=checkbox]), textarea, [contenteditable=true]');
  const home=w.navigator.standalone || w.matchMedia('(display-mode: standalone)').matches || !!doc.fullscreenElement;
  const sw=w.screen.width,sh=w.screen.height;
  // iOS may still report portrait screen dimensions after rotating a Home Screen app.
  const full=Math.abs(sw-width)<3?sh:Math.abs(sh-width)<3?sw:0;
  const useFull=home && (w.navigator.standalone || doc.fullscreenElement || w.matchMedia('(pointer: coarse)').matches) &&
    full>0 && Math.abs(full-inner)<=Math.max(115,full*.27);
  const keyboard=typing && visual && vv.height<Math.max(inner,useFull?full:0)-55;
  let h=visual?vv.height:inner;
  if(!keyboard){
    if(useFull)h=full;
    else if(!typing){
      // Safari can return the old visual viewport for several frames after resuming.
      // A separate dvh measurement follows the browser bars without feeding back --ah.
      if(dynamicHeight && Math.abs(dynamicHeight-inner)<130)h=Math.max(h,dynamicHeight);
      if(visual && inner>h+85)h=inner;
    }
  }
  return {width,height:Math.max(1,Math.ceil(h)),top:keyboard?Math.round(vv.pageTop??vv.offsetTop??0):0,typing};
}

export function installViewport(onSize){
  const root=document.documentElement,vv=window.visualViewport;
  const probe=document.createElement('div');
  probe.style.cssText='position:absolute;top:0;left:0;width:0;height:0;height:100dvh;visibility:hidden;pointer-events:none';
  document.body.appendChild(probe);
  let prev='',queued=false,timers=[];
  function measure(){
    queued=false;
    if(document.hidden)return;
    const {width,height,top,typing}=viewportBox(window,document,probe.offsetHeight);
    if(!typing && (window.scrollY||window.scrollX))window.scrollTo(0,0);
    const id=[width,height,top].join('/');
    if(id===prev||!width||height<2)return;
    prev=id;
    root.style.setProperty('--ah',height+'px');
    root.style.setProperty('--vh',(height/100)+'px');
    root.style.setProperty('--app-y',top+'px');
    root.dataset.menuHeight=height<321?'tiny':height<=500?'compact':'normal';
    onSize();
  }
  function queue(){if(!queued){queued=true;requestAnimationFrame(measure)}}
  function settle(){
    queue();
    timers.forEach(clearTimeout);
    timers=[100,360,850,1500].map(t=>setTimeout(queue,t));
  }
  for(const name of ['resize','orientationchange','pageshow','focusin','focusout'])window.addEventListener(name,settle);
  for(const name of ['visibilitychange','fullscreenchange'])document.addEventListener(name,settle);
  vv?.addEventListener('resize',settle);
  vv?.addEventListener('scroll',queue);
  window.addEventListener('scroll',queue,{passive:true});
  if(window.ResizeObserver){const ro=new ResizeObserver(queue);ro.observe(root);ro.observe(probe)}
  setInterval(()=>{if(!document.hidden)queue()},2000);
  measure();
}
