// A visual beat guide only: never drives the accompaniment or the follower.
// Cue times are in the original recording's seconds (not wall-clock time).
import {clockFor} from "./ensemble-score.js";
import {floorAt} from "./conductor.js";

const limit=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const ready=[32,28], down=[33,136], inner=[61,84], outer=[12,82], up=[32,28];
function points(count){
  if(count===1)return [down];
  if(count===2)return [down,up];
  if(count===3)return [down,outer,up];
  if(count===4)return [down,inner,outer,up];
  // For irregular meters, show every pulse, emphasizing the barline.
  return [down,...Array.from({length:Math.max(1,count-2)},(_,i)=>i%2?outer:inner),up];
}
function pushCue(cues,at,beat,count,bar){
  if(!Number.isFinite(at)||at<0||at<=(cues.at(-1)?.at??-1)+.000001)return;
  cues.push({at,beat,count,bar,tip:points(count)[beat]??up,down:beat===0});
}
export function scoreBeatCues(score,track){
  const sync=track?.sync;
  if(!sync?.bars?.length||!sync.quarters?.length)return [];
  const cues=[];
  score.bars.forEach((bar,i)=>{
    const meter=bar.meter??score.meter??[4,4], [n,d]=meter;
    const length=bar.length,unit=d===8&&n>=6&&n%3===0?12/d:4/d;
    if(!(length>0&&unit>0&&Number.isFinite(length)&&n>0&&n<=32)||!sync.bars[i])return;
    const count=Math.max(1,Math.round(n*4/d/unit));
    // A first, shortened measure is an upbeat, rather than a full downbeat.
    const pickup=i===0&&length<n*4/d-.001;
    const first=pickup?Math.max(0,count-Math.ceil(length/unit)):0;
    const metricalOffset=pickup?Math.max(0,length-(count-first-1)*unit):unit;
    const time=clockFor(sync,i,length);
    for(let j=0;j<Math.ceil(length/unit-.000001);j++){
      const q=j===0?0:pickup?metricalOffset+(j-1)*unit:j*unit;
      if(q>=length-.000001)break;
      pushCue(cues,time(q),(first+j)%count,count,i);
    }
  });
  return cues;
}
// Legacy rehearsal files have quarter timestamps but may not contain a score.
// Use their real quarter anchors. Never invent a BPM for an unaligned MP3.
export function mappedBeatCues(sync){
  const quarters=sync?.quarters;
  if(!quarters?.length)return [];
  const cues=[],bars=sync.bars??[];
  for(let i=0;i<quarters.length;i++){
    const at=quarters[i],bar=floorAt(bars,at+.00001);
    if(bar<0){pushCue(cues,at,0,1,-1);continue;}
    const first=floorAt(quarters,bars[bar].at-.00001,t=>t)+1;
    const last=floorAt(quarters,(bars[bar+1]?.at??sync.duration)-.00001,t=>t);
    const count=limit(last-first+1,1,32);
    pushCue(cues,at,limit(i-first,0,count-1),count,bar);
  }
  return cues;
}
const smooth=t=>t*t*(3-2*t);
function mix(a,b,t){return a+(b-a)*t;}
// A precise ictus at each anchor, a rounded rebound, and a preparatory
// sweep toward the next anchor. Interpolate over local performed intervals.
export function conductingPose(cues,seconds,duration=Infinity){
  if(!cues.length||!Number.isFinite(seconds)||seconds>=duration)return {x:ready[0],y:ready[1],accent:0,beat:-1,phase:0};
  const i=floorAt(cues,seconds);
  if(i<0){
    const first=cues[0], p=smooth(limit(1-(first.at-seconds)/.35,0,1));
    return {x:mix(ready[0],first.tip[0],p),y:mix(ready[1],first.tip[1],p),accent:0,beat:-1,phase:p};
  }
  const a=cues[i], b=cues[i+1];
  const end=b?.at??Math.min(duration,a.at+(i?Math.max(.15,a.at-cues[i-1].at):.6));
  const p=limit((seconds-a.at)/Math.max(.001,end-a.at),0,1);
  const target=b?.tip??ready;
  // At phase 0 and 1 there is zero offset; hence exact synchronization.
  const x=mix(a.tip[0],target[0],smooth(p));
  const rebound=(a.down?19:12)*Math.sin(Math.PI*p)*Math.exp(-1.5*p);
  const y=mix(a.tip[1],target[1],smooth(p))-rebound;
  return {x,y,accent:(a.down?1:.35)*Math.exp(-7*p),beat:a.beat,phase:p};
}

const art=`<svg viewBox="0 0 176 180" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
 <defs>
  <linearGradient id="vc-coat" x2="1" y2="1"><stop stop-color="#364766"/><stop offset="1" stop-color="#101b2f"/></linearGradient>
  <linearGradient id="vc-face" x2=".5" y2="1"><stop stop-color="#ffe1bd"/><stop offset="1" stop-color="#ecad83"/></linearGradient>
  <filter id="vc-shadow" x="-25%" y="-25%" width="150%" height="155%"><feDropShadow dx="0" dy="2" stdDeviation="2" flood-color="#13243a" flood-opacity=".28"/></filter>
 </defs>
 <g filter="url(#vc-shadow)" stroke-linecap="round" stroke-linejoin="round">
  <!-- Tiny cutaway tails and shoes; no background rectangle. -->
  <path d="M82 143L78 164Q86 171 97 165L103 149L112 166Q122 171 133 164L127 143" fill="#19273c" stroke="#101a2b" stroke-width="2"/>
  <path d="M78 161Q67 163 70 171L95 171L97 165M112 165L113 171L139 171Q141 163 131 161" fill="#182233" stroke="#0e1624" stroke-width="2"/>
  <g data-vc="body">
    <path d="M96 79Q75 79 64 91L68 133Q68 143 81 151L102 145L118 151Q135 142 137 130L138 94Q129 81 112 79Z" fill="url(#vc-coat)" stroke="#152238" stroke-width="2.4"/>
    <path d="M91 80L102 126L117 80" fill="#f8f4ed" stroke="#c2c9d0" stroke-width="1.5"/>
    <path d="M89 81L80 91L90 99L84 105L102 128L99 99Z M117 81L127 90L116 100L122 107L102 128L107 100Z" fill="#52617a" stroke="#23324b" stroke-width="1.5"/>
    <path d="M102 87L94 83L94 94L102 90L111 94L111 83Z" fill="#2377d8" stroke="#164e9d" stroke-width="1.4"/>
    <circle cx="102" cy="87.5" r="3" fill="#5aabf3"/>
    <path d="M102 109L102 131" stroke="#b6bcc9" stroke-width="1.2"/><circle cx="102" cy="132" r="2.5" fill="#bac5d9"/>
    <path d="M94 77L94 67H112V77Q105 86 94 77" fill="#edb38e" stroke="#ad6f55" stroke-width="1.6"/>
    <ellipse cx="81" cy="52" rx="5.5" ry="7" fill="#efb58c" stroke="#b77558" stroke-width="1.5"/>
    <ellipse cx="125" cy="52" rx="5.5" ry="7" fill="#efb58c" stroke="#b77558" stroke-width="1.5"/>
    <path d="M80 42Q78 22 96 19Q123 12 128 38L125 57Q122 76 103 77Q84 75 81 57Z" fill="url(#vc-face)" stroke="#9d6247" stroke-width="2"/>
    <path d="M80 48Q69 30 78 20Q82 11 94 8Q100 5 110 9Q126 2 135 15Q143 28 126 45L121 33Q105 37 96 25Q90 37 83 39Z" fill="#a6b4ca" stroke="#596a85" stroke-width="2"/>
    <path d="M82 26Q89 11 101 17M101 16Q115 8 127 17M107 23Q119 18 130 23" stroke="#e1e7ef" stroke-width="2.5" fill="none"/>
    <path d="M89 45Q93 42 98 45M108 45Q114 42 119 45" stroke="#5f4c46" stroke-width="2" fill="none"/>
    <ellipse cx="94" cy="51" rx="2.5" ry="3.5" fill="#26374c"/><ellipse cx="114" cy="51" rx="2.5" ry="3.5" fill="#26374c"/>
    <circle cx="94.5" cy="49.9" r=".8" fill="#fff"/><circle cx="114.5" cy="49.9" r=".8" fill="#fff"/>
    <path d="M103 49L100 58Q104 60 108 58" fill="none" stroke="#bb7c60" stroke-width="1.6"/>
    <path d="M95 64Q103 71 112 63" stroke="#704450" stroke-width="2" fill="none"/>
    <ellipse cx="87" cy="58" rx="5" ry="2.8" fill="#e28c79" opacity=".48"/><ellipse cx="121" cy="58" rx="5" ry="2.8" fill="#e28c79" opacity=".48"/>
  </g>
  <g data-vc="left">
    <path d="M132 95Q143 112 151 107L160 91" fill="none" stroke="#152238" stroke-width="15"/>
    <path d="M132 95Q143 112 151 107L160 91" fill="none" stroke="#394c69" stroke-width="10"/>
    <path d="M158 95L162 89" stroke="#f6f3ed" stroke-width="8"/>
    <path d="M158 89L156 82Q157 79 160 82L165 85L171 79Q174 78 173 83L169 91Q166 97 161 94Z" fill="#f4c299" stroke="#ad7358" stroke-width="1.5"/>
  </g>
  <path data-vc="sleeve-edge" d="M73 94Q55 110 43 103" stroke="#18253b" stroke-width="16" fill="none"/>
  <path data-vc="sleeve" d="M73 94Q55 110 43 103" stroke="#415472" stroke-width="11" fill="none"/>
  <path data-vc="cuff" d="M47 103L43 103" stroke="#f4f1eb" stroke-width="8" fill="none"/>
  <line data-vc="baton-edge" x1="43" y1="103" x2="32" y2="28" stroke="#544736" stroke-width="3.2"/>
  <line data-vc="baton" x1="43" y1="103" x2="32" y2="28" stroke="#fff5d8" stroke-width="1.6"/>
  <circle data-vc="hand" cx="43" cy="103" r="6.1" fill="#f3c49d" stroke="#ad7358" stroke-width="1.6"/>
  <path data-vc="thumb" d="M39 101Q43 98 46 101" stroke="#b97b5e" stroke-width="1.2" fill="none"/>
 </g>
</svg>`;
export class VirtualConductor{
  constructor(read,write){
    this.read=read;this.write=write;
    this.enabled=read("virtual-conductor-visible",true)!==false;
    this.custom=read("virtual-conductor-position",null);
    this.raf=0;this.resize=()=>this.place();
  }
  attach({button,cues,duration,time,playing}){
    this.detach();
    if(!button||!cues.length){if(button)button.hidden=true;return;}
    this.button=button;this.cues=cues;this.duration=duration;this.time=time;this.playing=playing;
    button.hidden=false;button.onclick=()=>this.toggle();
    const el=this.el=document.createElement("div");
    el.className="virtual-conductor";el.id="virtual-conductor";
    el.innerHTML=`<button class="vc-figure" type="button" aria-label="Move virtual conductor. Drag, use arrow keys, or Home to reset." title="Drag to move · arrow keys to reposition">${art}</button><button class="vc-close" type="button" aria-label="Hide virtual conductor" title="Hide conductor">×</button>`;
    document.body.append(el);
    const figure=this.figure=el.querySelector(".vc-figure");
    this.parts=Object.fromEntries([...el.querySelectorAll("[data-vc]")].map(n=>[n.dataset.vc,n]));
    el.querySelector(".vc-close").onclick=()=>{this.toggle(false);this.button?.focus({preventScroll:true})};
    figure.addEventListener("pointerdown",e=>this.startDrag(e));
    figure.addEventListener("pointermove",e=>this.moveDrag(e));
    for(const name of ["pointerup","pointercancel","lostpointercapture"])figure.addEventListener(name,e=>this.endDrag(e));
    figure.addEventListener("keydown",e=>this.moveKey(e));
    window.addEventListener("resize",this.resize);
    document.addEventListener("fullscreenchange",this.resize);
    this.toggle(this.enabled,false);
  }
  detach(){
    cancelAnimationFrame(this.raf);this.raf=0;
    if(this.button)this.button.onclick=null;
    this.el?.remove();this.el=null;this.button=null;this.drag=null;
    window.removeEventListener("resize",this.resize);document.removeEventListener("fullscreenchange",this.resize);
  }
  toggle(value=!this.enabled,persist=true){
    this.enabled=value;
    if(persist)this.write("virtual-conductor-visible",value);
    if(!this.el)return;
    this.el.hidden=!value;
    this.button.setAttribute("aria-pressed",String(value));
    this.button.title=value?"Hide virtual conductor":"Show virtual conductor";
    if(value){this.place();this.refresh();}
    else{cancelAnimationFrame(this.raf);this.raf=0;}
  }
  place(){
    if(!this.el||this.el.hidden)return;
    const margin=6,w=this.el.offsetWidth,h=this.el.offsetHeight;
    const maxX=Math.max(margin,innerWidth-w-margin),maxY=Math.max(margin,innerHeight-h-margin);
    const toolbar=document.querySelector(".focus-mode #focus-toolbar"),top=toolbar&&!toolbar.hidden?toolbar.getBoundingClientRect().bottom:0;
    const sheet=document.querySelector(".reader .sheet"),sheetTop=sheet?.getBoundingClientRect().top??0;
    let y=top>0&&top<innerHeight/2?top+8:sheetTop>0?Math.min(sheetTop+8,innerHeight*.43):Math.min(154,Math.max(margin,innerHeight*.2));
    const x=this.custom&&Number.isFinite(this.custom.x)?margin+this.custom.x*(maxX-margin):maxX-8;
    if(this.custom&&Number.isFinite(this.custom.y))y=margin+this.custom.y*(maxY-margin);
    this.el.style.left=limit(x,margin,maxX)+"px";this.el.style.top=limit(y,margin,maxY)+"px";
  }
  moveTo(x,y,save=false){
    if(!this.el)return;
    const margin=6,maxX=Math.max(margin,innerWidth-this.el.offsetWidth-margin),maxY=Math.max(margin,innerHeight-this.el.offsetHeight-margin);
    this.custom={x:limit((x-margin)/Math.max(1,maxX-margin),0,1),y:limit((y-margin)/Math.max(1,maxY-margin),0,1)};
    this.place();if(save)this.write("virtual-conductor-position",this.custom);
  }
  startDrag(e){
    if(e.button!==0||this.drag)return;
    const r=this.el.getBoundingClientRect();
    this.drag={id:e.pointerId,dx:e.clientX-r.left,dy:e.clientY-r.top};
    this.figure.setPointerCapture(e.pointerId);
    this.el.classList.add("dragging");e.preventDefault();
  }
  moveDrag(e){if(this.drag?.id===e.pointerId)this.moveTo(e.clientX-this.drag.dx,e.clientY-this.drag.dy);}
  endDrag(e){if(this.drag?.id!==e.pointerId)return;this.drag=null;this.el?.classList.remove("dragging");this.write("virtual-conductor-position",this.custom);}
  moveKey(e){
    if(e.key==="Home"){e.preventDefault();e.stopPropagation();this.custom=null;this.write("virtual-conductor-position",null);this.place();return}
    const moves={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
    if(!moves[e.key])return;
    e.preventDefault();e.stopPropagation();const [dx,dy]=moves[e.key],r=this.el.getBoundingClientRect(),step=e.shiftKey?30:10;
    this.moveTo(r.left+step*dx,r.top+step*dy,true);
  }
  draw(){
    if(!this.el||this.el.hidden)return;
    const pose=conductingPose(this.cues,this.time(),this.duration),{x,y,accent}=pose;
    const from=[72,94],vx=x-from[0],vy=y-from[1],len=Math.max(1,Math.hypot(vx,vy)),baton=Math.min(34,len*.65);
    const hx=x-vx/len*baton,hy=y-vy/len*baton,ex=(from[0]+hx)/2-6,ey=(from[1]+hy)/2+13;
    const {parts}=this;
    const sleeve=`M72 94Q${ex.toFixed(2)} ${ey.toFixed(2)} ${hx.toFixed(2)} ${hy.toFixed(2)}`;
    for(const name of ["sleeve","sleeve-edge"])parts[name].setAttribute("d",sleeve);
    parts.cuff.setAttribute("d",`M${hx+3} ${hy+2}L${hx} ${hy}`);
    for(const name of ["baton","baton-edge"]){const n=parts[name];n.setAttribute("x1",hx);n.setAttribute("y1",hy);n.setAttribute("x2",x);n.setAttribute("y2",y);}
    parts.hand.setAttribute("cx",hx);parts.hand.setAttribute("cy",hy);
    parts.thumb.setAttribute("d",`M${hx-3} ${hy-2}Q${hx} ${hy-5} ${hx+3} ${hy-2}`);
    parts.left.setAttribute("transform",`rotate(${-12*accent+4*Math.sin(pose.phase*Math.PI)} 132 95)`);
    parts.body.setAttribute("transform",`translate(0 ${2*accent})`);
    // Expose the current musical phase for accessibility-neutral diagnostics.
    this.el.dataset.beat=String(pose.beat+1);this.el.dataset.phase=pose.phase.toFixed(4);
  }
  refresh(){
    if(!this.el||!this.enabled)return;
    if(this.playing()){if(!this.raf){this.draw();this.raf=requestAnimationFrame(()=>this.animate());}}
    else{if(this.raf){cancelAnimationFrame(this.raf);this.raf=0;}this.draw();}
  }
  animate(){
    this.raf=0;
    if(!this.el||!this.enabled)return;
    this.draw();if(this.playing())this.raf=requestAnimationFrame(()=>this.animate());
  }
}
