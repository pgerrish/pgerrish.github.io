// Scrollable page stack. Clicks belong to individual page surfaces; the marker
// layer is decorative and never receives mouse or touch events.
export function createScoreScroll({host,count,aspect,signal,renderPage,onPoint,onPage,onError}){
  const entries=new Map(),queue=new Set();let active=0,closed=false,observer;
  host.style.position="relative";
  for(let n=1;n<=count;n++){
    const frame=document.createElement("section"),caption=document.createElement("div"),surface=document.createElement("div"),image=document.createElement("img"),layer=document.createElement("div");
    frame.className="score-scroll-page";frame.dataset.page=String(n);
    caption.className="score-scroll-caption";caption.textContent="PDF page "+n+" of "+count;
    surface.className="score-scroll-surface";surface.style.aspectRatio=String(aspect);
    image.alt="PDF page "+n;image.draggable=false;image.hidden=true;
    layer.className="score-scroll-markers";layer.setAttribute("aria-hidden","true");
    surface.append(image,layer);frame.append(caption,surface);host.append(frame);
    const entry={n,frame,surface,image,layer,state:"idle",url:null};
    entries.set(n,entry);
    if(onPoint)surface.addEventListener("click",e=>{
      if(closed||entry.state!=="ready")return;
      const r=image.getBoundingClientRect();
      if(!r.width||!r.height)return;
      const x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;
      if(x>=0&&x<=1&&y>=0&&y<=1)onPoint({page:n,x,y});
    },{signal});
  }
  function request(n){
    const e=entries.get(n);if(!e||e.state!=="idle"||closed)return;
    e.state="queued";queue.add(n);pump();
  }
  function pump(){
    while(!closed&&active<2&&queue.size){
      const n=queue.values().next().value;queue.delete(n);
      const e=entries.get(n);e.state="rendering";active++;
      Promise.resolve().then(()=>renderPage(n)).then(({blob,width,height})=>{
        if(closed)return;
        e.url=URL.createObjectURL(blob);
        e.surface.style.aspectRatio=String(width/height);
        e.image.src=e.url;e.image.hidden=false;e.state="ready";
        e.surface.dataset.ready="true";
      }).catch(err=>{
        if(!closed){e.state="failed";e.surface.dataset.failed="true";onError(n,err);}
      }).finally(()=>{active--;pump();});
    }
  }
  function jump(n){
    const e=entries.get(n);if(!e)return;
    request(n);host.scrollTop=e.frame.offsetTop;onPage(n);
  }
  function draw(start,end){
    for(const e of entries.values()){
      e.layer.replaceChildren();
      for(const [name,p] of [["START",start],["END",end]]){
        if(!p||p.page!==e.n)continue;
        const bar=document.createElement("div"),label=document.createElement("span");
        bar.className="score-scroll-bar";bar.dataset.kind=name;
        const top=name==="START"?p.y:(Number.isFinite(p.top)?p.top:Math.max(0,p.y-.10));
        const bottom=name==="END"?p.y:(Number.isFinite(p.bottom)?p.bottom:Math.min(1,p.y+.10));
        Object.assign(bar.style,{position:"absolute",left:(100*p.x)+"%",top:(100*top)+"%",height:(100*Math.max(.01,bottom-top))+"%",pointerEvents:"none"});
        label.textContent=name;bar.append(label);e.layer.append(bar);
      }
    }
  }
  if(typeof IntersectionObserver==="function"){
    observer=new IntersectionObserver(changes=>{
      for(const item of changes)if(item.isIntersecting)request(Number(item.target.dataset.page));
    },{root:host,rootMargin:"900px 0px",threshold:0});
    for(const e of entries.values())observer.observe(e.frame);
  }else for(const n of entries.keys())request(n);
  let ticking=false;
  host.addEventListener("scroll",()=>{
    if(ticking)return;ticking=true;
    requestAnimationFrame(()=>{
      ticking=false;if(closed)return;
      // Use the page containing the centre of the visible area, so the last
      // page is selectable even when it is shorter than the viewport.
      const top=host.scrollTop+host.clientHeight/2;
      let current=1;
      for(const e of entries.values()){if(e.frame.offsetTop>top)break;current=e.n;}
      onPage(current);request(current);
    });
  },{signal,passive:true});
  signal.addEventListener("abort",()=>{
    closed=true;observer?.disconnect();queue.clear();
    for(const e of entries.values())if(e.url)URL.revokeObjectURL(e.url);
  },{once:true});
  request(1);
  return {jump,draw};
}
