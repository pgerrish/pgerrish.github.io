// Stable, always-visible handles. The artwork and hit targets are independent
// of the disposable selection-shading overlay and optical layout worker.
export function installPassageHandles({surface,canvas,buttons,signal,ready,mode,onSelect,onPlace,onFinish}){
  const layer=document.createElement('div');
  Object.assign(layer.style,{position:'absolute',inset:'0',zIndex:'10',pointerEvents:'none',overflow:'hidden'});
  surface.append(layer);
  const handles={};
  for(const kind of ['begin','end']){
    const el=document.createElement('div');el.dataset.passageHandle=kind;
    el.textContent=kind.toUpperCase();el.setAttribute('role','img');el.setAttribute('aria-label',kind.toUpperCase()+' marker');
    Object.assign(el.style,{position:'absolute',width:'22px',minHeight:'34px',background:'#c91e2b',color:'#fff',border:'2px solid #fff',borderRadius:'4px',boxSizing:'border-box',writingMode:'vertical-rl',display:'none',alignItems:'center',justifyContent:'center',font:'bold 12px system-ui',letterSpacing:'.04em',transform:'translateX(-50%)',cursor:'grab',touchAction:'none',pointerEvents:'auto',userSelect:'none',boxShadow:'0 1px 4px #0007'});
    layer.append(el);handles[kind]=el;
  }
  let gesture=null;
  function point(e){const r=canvas.getBoundingClientRect();return {x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height};}
  const inside=p=>p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1;
  function start(e,kind,toolbar){
    if(!ready()||e.button!==0||gesture)return;
    e.preventDefault();e.stopPropagation();
    onSelect(kind);gesture={kind,toolbar,id:e.pointerId,x:e.clientX,y:e.clientY,placed:false};
    if(!toolbar){const p=point(e);if(inside(p))gesture.placed=!!onPlace(kind,p);}
  }
  for(const kind of ['begin','end']){
    buttons[kind].addEventListener('pointerdown',e=>start(e,kind,true),{signal});
    buttons[kind].addEventListener('click',e=>{if(e.detail===0&&ready())onSelect(kind);},{signal});
  }
  surface.addEventListener('pointerdown',e=>{
    const handle=e.target.closest('[data-passage-handle]');
    if(mode()==='manual'&&!handle)return;
    start(e,handle?.dataset.passageHandle||mode(),false);
  },{signal});
  window.addEventListener('pointermove',e=>{
    if(!gesture||gesture.id!==e.pointerId)return;
    const p=point(e);
    if(inside(p)&&(!gesture.toolbar||Math.hypot(e.clientX-gesture.x,e.clientY-gesture.y)>4)){
      e.preventDefault();gesture.placed=!!onPlace(gesture.kind,p)||gesture.placed;
    }
  },{signal,passive:false});
  window.addEventListener('pointerup',e=>{
    if(!gesture||gesture.id!==e.pointerId)return;
    const g=gesture;gesture=null;const p=point(e);
    if(inside(p)&&(!g.toolbar||Math.hypot(e.clientX-g.x,e.clientY-g.y)>4))g.placed=!!onPlace(g.kind,p)||g.placed;
    if(g.placed)onFinish(g.kind);
  },{signal});
  window.addEventListener('pointercancel',()=>{gesture=null;},{signal});
  window.addEventListener('blur',()=>{gesture=null;},{signal});
  return function draw(page,systems,begin,end){
    for(const kind of ['begin','end']){
      const marker=kind==='begin'?begin:end,el=handles[kind];
      if(!systems.length){el.style.display='none';continue;}
      const active=marker?.page===page&&systems[marker.system];
      const system=active?systems[marker.system]:systems[kind==='begin'?0:systems.length-1];
      const x=active?marker.x:kind==='begin'?system.left:system.right;
      const width=canvas.getBoundingClientRect().width||1;
      const inset=Math.min(.1,12/width);
      Object.assign(el.style,{display:'flex',left:(100*Math.max(inset,Math.min(1-inset,x)))+'%',top:(100*system.top)+'%',height:(100*(system.bottom-system.top))+'%',opacity:active?'1':'.76',borderStyle:active?'solid':'dashed'});
      el.title=active?'Drag to move '+kind.toUpperCase():'Drag to place '+kind.toUpperCase()+' on this page';
    }
  };
}
