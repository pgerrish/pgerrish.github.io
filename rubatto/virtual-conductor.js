// A visual beat guide only: never drives the accompaniment or the follower.
// Cue times are in the original recording's seconds (not wall-clock time).
import {clockFor} from "./ensemble-score.js";
import {floorAt} from "./conductor.js";
import {conductorCharacters,characterFor,conductorArt} from "./conductor-characters.js?v=bobinsky-1";
import {SnoopyScene,MustachedMaestroScene,BeethovenScene,MozartScene,FannyScene,BobinskyScene} from "./snoopy-scene.js?v=bobinsky-1";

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
const pulseStrength=c=>c?.down?1:.43;

// A positive value means "move forward"; a negative value means "broaden".
// Compare the local performed beat periods, not a metronome or note density.
// The next interval is known in an aligned recording; use it to prepare
// the player before the upcoming ictus, without changing the audio clock.
export function tempoProfile(cues){
  const interval=i=>{
    const d=cues[i+1]?.at-cues[i]?.at;
    return Number.isFinite(d)&&d>=.09&&d<=6?Math.log(d):null;
  };
  return cues.map((_,i)=>{
    const before=interval(i-1),after=interval(i);
    if(before===null||after===null)return 0;
    const earlier=interval(i-2)??before, later=interval(i+1)??after;
    const change=.78*before+.22*earlier-(.78*after+.22*later);
    const magnitude=Math.max(0,Math.abs(change)-.022);
    return Math.sign(change)*limit(magnitude/.21,0,1);
  });
}

// A continuous, phase-locked conducting gesture. The expressive anticipation
// peaks before a tempo transition; the baton still strikes every exact cue.
export function conductingPose(cues,seconds,duration=Infinity,profile=tempoProfile(cues)){
  const rest={x:ready[0],y:ready[1],accent:0,beat:-1,phase:0,intent:0,breath:0,sway:0};
  if(!cues.length||!Number.isFinite(seconds)||seconds>=duration)return rest;
  const i=floorAt(cues,seconds);
  if(i<0){
    const first=cues[0],p=smooth(limit(1-(first.at-seconds)/.42,0,1));
    return {...rest,x:mix(ready[0],first.tip[0],p),y:mix(ready[1],first.tip[1],p),
      accent:p*p,breath:Math.sin(Math.PI*p),phase:p,intent:(profile[0]||0)*p};
  }
  const a=cues[i],b=cues[i+1],after=b?.at??Math.min(duration,a.at+(i?Math.max(.15,a.at-cues[i-1].at):.6));
  const p=limit((seconds-a.at)/Math.max(.001,after-a.at),0,1);
  const target=b?.tip??ready, targetStrength=b?pulseStrength(b):0;
  // Ease toward the *next* expressive state early in the preceding beat,
  // so the face, free hand and torso prepare a change rather than react late.
  const intent=mix(profile[i]||0,b?profile[i+1]||0:0,smooth(limit(p/.73,0,1)));
  const accent=pulseStrength(a)*Math.pow(1-p,4)+targetStrength*Math.pow(p,4);
  const travel=smooth(p), breath=Math.sin(Math.PI*p);
  const sway=mix((a.tip[0]-32)/28,b?(b.tip[0]-32)/28:0,travel);
  // For a ritardando the rebound is generous and sustained; acceleration
  // uses a lighter, more compact trajectory. Offsets vanish at the anchors.
  const breadth=1-.28*intent, arc=(a.down?22:15)*breadth*Math.sin(Math.PI*p)*Math.exp(-.9*p);
  const lateral=4*breadth*Math.sin(2*Math.PI*p);
  return {x:mix(a.tip[0],target[0],travel)+lateral,y:mix(a.tip[1],target[1],travel)-arc,
    accent,beat:a.beat,phase:p,intent,breath,sway};
}

// Additional visual cues come from the aligned solo-note map. A long rest
// defines a re-entry; continuous notes do not create spurious "entrances".
// No dynamics are inferred from note count or pitch.
export function expressionCues(sync,cues){
  if(!sync||!cues.length)return {entries:[],releases:[],ending:null};
  const period=at=>{
    const i=limit(floorAt(cues,at),0,cues.length-1);
    const dt=(cues[i+1]?.at??NaN)-cues[i].at;
    const prev=cues[i].at-(cues[i-1]?.at??NaN);
    return limit(Number.isFinite(dt)&&dt>.08?dt:Number.isFinite(prev)&&prev>.08?prev:.6,.18,2.4);
  };
  const entries=[],releases=[];
  let ending=null,lastEnd=-Infinity;
  for(const n of sync.notes??[]){
    const at=n.at,end=at+n.duration;
    if(!Number.isFinite(at)||!Number.isFinite(end)||end<=at)continue;
    const pulse=period(at),gap=at-lastEnd;
    if(gap>=Math.max(.75,1.35*pulse)){
      entries.push({at,lead:Math.min(2.0,1.4*pulse,at),tail:Math.min(.65,.55*pulse)});
      if(Number.isFinite(lastEnd))releases.push({at:lastEnd,lead:Math.min(.35,.3*pulse),tail:Math.min(.9,.8*pulse,gap/2)});
    }
    lastEnd=Math.max(lastEnd,end);
  }
  if(Number.isFinite(lastEnd)){
    const pulse=period(lastEnd);releases.push({at:lastEnd,lead:Math.min(.35,.3*pulse),tail:Math.min(.9,.8*pulse)});
  }
  const end=sync.bars?.at(-1)?.end;
  const at=Number.isFinite(end)&&end>0&&end<=sync.duration?end:sync.duration;
  if(Number.isFinite(at)&&at>0){
    const pulse=period(at);ending={at,lead:Math.min(2,1.6*pulse,at),tail:Math.min(.7,Math.max(0,sync.duration-at))};
  }
  return {entries,releases,ending};
}
function envelope(event,t){
  if(!event)return 0;
  const dt=t-event.at;
  if(dt<0)return event.lead>0?smooth(limit(1+dt/event.lead,0,1)):0;
  return event.tail>0?smooth(limit(1-dt/event.tail,0,1)):dt===0?1:0;
}
function nearEvent(list,t){
  const i=floorAt(list,t),next=list[i+1],prev=list[i];
  return envelope(next,t)>envelope(prev,t)?next:prev;
}
export function expressionPose(cues,time){
  const entry=nearEvent(cues.entries,time),release=nearEvent(cues.releases,time);
  const entryAmount=envelope(entry,time),releaseAmount=envelope(release,time),endAmount=envelope(cues.ending,time);
  const arriving=entry?smooth(limit((time-entry.at+.18)/.36,0,1)):0;
  const arrival=entryAmount*arriving,prepare=entryAmount*(1-arriving);
  // Smoothly progress from preparation into the cue, with a brief nod around
  // the precise onset. The stronger cue begins well before the solo note.
  const nod=entry?Math.exp(-Math.pow((time-entry.at)/.16,2))*entryAmount:0;
  const cutoff=cues.ending?endAmount*smooth(limit(1+(time-cues.ending.at)/.38,0,1)):0;
  const state=endAmount>.15?"finale":entryAmount>.12?(time<entry.at?"prepare entrance":"entrance"):releaseAmount>.13?"release":"conduct";
  return {entry:entryAmount,prepare,arrival,nod,release:releaseAmount,ending:endAmount,cutoff,state};
}

// Default modern symphonic seating, from the maestro's own viewpoint.
// x<0 is his left (violins); x>0 his right (cellos/basses).
// Back rows have a higher gaze elevation. Unknown parts are cued centrally.
const seats={
  violin1:["First violins",-.94,.05],violin2:["Second violins",-.56,.13],
  viola:["Violas",.36,.1],cello:["Cellos",.88,.05],bass:["Double basses",1,.38],
  flute:["Flutes",-.34,.54],oboe:["Oboes",.04,.53],
  clarinet:["Clarinets",-.23,.68],bassoon:["Bassoons",.35,.68],
  horn:["Horns",-.78,.78],trumpet:["Trumpets",.13,.83],
  trombone:["Trombones",.59,.86],tuba:["Tuba",.86,.9],
  timpani:["Timpani",0,1],percussion:["Percussion",.6,1],
  harp:["Harp",-.98,.65],keyboard:["Keyboard",-.48,.37],
  choir:["Choir",0,1],guitar:["Guitar",-.35,.2],other:["Ensemble",0,.35]
};
export function orchestralSeat(chair){
  const name=String(chair?.name||"").toLowerCase(),short=String(chair?.short||"").toLowerCase(),n=name+" "+short;
  const second=/\b(?:ii|2|2nd|second|seconds|zweite|secondo)\b/.test(n);
  let id;
  if(/\b(?:double bass(?:es)?|contrabass(?:es)?|kontrabass|contrebasse|violone|bassi|cb|db|bass viol)\b/.test(n)||/^(?:bass|basses)$/.test(name.trim()))id="bass";
  else if(/\b(?:violoncello|violoncelli|violoncelle|cello|cellos|vc|vlc)\b/.test(n))id="cello";
  else if(/\b(?:viola|violas|viole|vla|alto|bratsche)\b/.test(n)&&!/\b(?:flute|fl|clarinet|cl|saxophone|sax|oboe)\b/.test(n))id="viola";
  else if(/\b(?:violin|violins|violino|violini|violon|violons|vln|vlns|geige|fiddle|vn)\b/.test(n))id=second?"violin2":"violin1";
  else if(/\b(?:piccolo|flute|flutes|flauto|fl|fls|flöte)\b/.test(n))id="flute";
  else if(/\b(?:english horn|cor anglais|oboe|oboes|hautbois|ob)\b/.test(n))id="oboe";
  else if(/\b(?:clarinet|clarinets|clarinetto|clarinette|klarinette|cl|clt)\b/.test(n))id="clarinet";
  else if(/\b(?:bassoon|bassoons|contrabassoon|fagott|fagotto|basson|bsn|fg)\b/.test(n))id="bassoon";
  else if(/\b(?:horn|horns|corno|corni|hn|hrn|cor)\b/.test(n))id="horn";
  else if(/\b(?:trumpet|trumpets|cornet|tromba|trombe|tpt|trp)\b/.test(n))id="trumpet";
  else if(/\b(?:trombone|trombones|trb|tbn|posaune)\b/.test(n))id="trombone";
  else if(/\b(?:tuba|euphonium)\b/.test(n))id="tuba";
  else if(/\b(?:timpani|timp|kettledrum|kettledrums|pauke|timbales)\b/.test(n))id="timpani";
  else if(/\b(?:percussion|perc|cymbals?|triangle|drums?|tambourine|snare|gong|xylophone|marimba|vibraphone|glockenspiel|celesta|tam-tam|castanets?|bells)\b/.test(n))id="percussion";
  else if(/\b(?:harp|arpa|harpe)\b/.test(n))id="harp";
  else if(/\b(?:piano|pianoforte|pno|pf|klavier|cembalo|harpsichord|hps|organ|keyboard)\b/.test(n))id="keyboard";
  else if(/\b(?:choir|chorus|voice|voices|soprano|tenor|baritone|chorale)\b/.test(n))id="choir";
  else if(/\b(?:guitar|guitarra|lute)\b/.test(n))id="guitar";
  else if(/\b(?:saxophone|sax|saxophones)\b/.test(n))id="clarinet";
  // The MusicXML GM program is preferable to a generic synthesized timbre:
  // the latter may default to piano or cello for an unsupported instrument.
  else id=({1:"keyboard",7:"keyboard",20:"keyboard",25:"guitar",41:second?"violin2":"violin1",42:"viola",43:"cello",44:"bass",47:"harp",48:"timpani",57:"trumpet",58:"trombone",59:"tuba",61:"horn",69:"oboe",70:"oboe",71:"bassoon",72:"clarinet",73:"flute",74:"flute"})[chair?.program]||"other";
  const [label,x,depth]=seats[id];
  return {id,label:id==="other"?chair?.name||label:label,x,depth};
}
function localPulse(cues,at){
  const i=limit(floorAt(cues,at),0,cues.length-1);
  const next=cues[i+1]?.at-cues[i]?.at,prev=cues[i]?.at-cues[i-1]?.at;
  return limit(Number.isFinite(next)&&next>.08?next:Number.isFinite(prev)&&prev>.08?prev:.6,.18,2.4);
}
// Read actual written sounding intervals in the performed order, mapping each
// through its recording quarter clock. Ignore rests, score cues and the solo
// chair. Tied/overlapping notes and short articulation gaps are not entries.
export function ensembleEntranceCues(score,track,cues){
  if(!score?.chamber?.length||!track?.sync?.bars?.length||!cues.length)return [];
  const sync=track.sync,omitted=new Set(track.omitted??score.chamber.filter(c=>c.part===score.removedPart).map(c=>c.id));
  const sections=new Map(),chairs=score.chamber.map(c=>{
    if(omitted.has(c.id)||(!track.omitted&&c.id===score.initialChair))return null;
    const seat=orchestralSeat(c),key=seat.id==="other"?seat.id+":"+c.part:seat.id;
    if(!sections.has(key))sections.set(key,{seat,intervals:[]});
    return sections.get(key);
  });
  score.bars.forEach((bar,i)=>{
    if(!sync.bars[i]||!(bar.length>0))return;
    const time=clockFor(sync,i,bar.length);
    bar.chairs?.forEach((staff,j)=>{
      const section=chairs[j];if(!section)return;
      for(const n of [...(staff.notes??[]),...(staff.unpitched??[])]){
        if(n.cue||(!n.unpitched&&!Number.isFinite(n.pitch))||!(n.duration>0)||!Number.isFinite(n.beat)||n.beat>=bar.length)continue;
        const at=time(limit(n.beat,0,bar.length)),end=time(limit(n.beat+n.duration,0,bar.length));
        if(Number.isFinite(at)&&Number.isFinite(end)&&end>at) section.intervals.push({at,end});
      }
    });
  });
  const events=[];
  for(const {seat,intervals} of sections.values()){
    intervals.sort((a,b)=>a.at-b.at||b.end-a.end);
    let lastEnd=-Infinity;
    for(const {at,end} of intervals){
      const pulse=localPulse(cues,at),gap=at-lastEnd;
      if(gap>=limit(.52*pulse,.24,.85)){
        events.push({at,seat,weight:Number.isFinite(gap)?1+.45*limit(gap/(3*pulse),0,1):1.45,
          lead:Math.min(at,limit(.86*pulse,.32,1.3)),tail:limit(.50*pulse,.22,.72)});
      }
      lastEnd=Math.max(lastEnd,end);
    }
  }
  events.sort((a,b)=>a.at-b.at);
  // Several sections attack the same written moment: prepare them with a
  // shared look (or a graceful scan across opposite sides), not rapid jumps.
  const groups=[];
  for(const e of events){
    const g=groups.at(-1);
    if(g&&e.at-g.at<=.055){g.targets.push(e);g.lead=Math.max(g.lead,e.lead);g.tail=Math.max(g.tail,e.tail+e.at-g.at);}
    else groups.push({at:e.at,lead:e.lead,tail:e.tail,targets:[e]});
  }
  return groups;
}
function groupLook(g,time){
  const total=g.targets.reduce((v,e)=>v+e.weight,0);
  const average=g.targets.reduce((v,e)=>v+e.seat.x*e.weight,0)/total;
  const depth=g.targets.reduce((v,e)=>v+e.seat.depth*e.weight,0)/total;
  const lo=Math.min(...g.targets.map(e=>e.seat.x)),hi=Math.max(...g.targets.map(e=>e.seat.x));
  const p=g.lead?limit(1+(time-g.at)/g.lead,0,1):1;
  let x=average;
  if(hi-lo>.85&&lo<-.2&&hi>.2&&time<g.at){
    // Scan the two sides while preparing; meet at their shared center.
    x=p<.46?mix(lo,hi,smooth(p/.46)):mix(hi,average,smooth((p-.46)/.54));
  }
  return {x,depth,weight:total/g.targets.length};
}
export function orchestraGaze(groups,time){
  if(!groups?.length)return {x:0,depth:0,strength:0,labels:[],at:null};
  const from=Math.max(0,floorAt(groups,time-.75)),to=Math.min(groups.length-1,floorAt(groups,time+1.31));
  let x=0,depth=0,total=0,strength=0,dominant=null,peak=0;
  for(let i=from;i<=to;i++){
    const g=groups[i],amount=envelope(g,time);
    if(!amount)continue;
    const look=groupLook(g,time),w=amount*look.weight;
    x+=look.x*w;depth+=look.depth*w;total+=w;
    strength=Math.max(strength,amount);
    if(w>peak){peak=w;dominant=g}
  }
  return {x:total?x/total:0,depth:total?depth/total:0,strength,labels:dominant?.targets.map(e=>e.seat.label)??[],at:dominant?.at??null};
}

// Estimate the *recorded accompaniment's* phrase dynamics from its PCM.
// A short RMS envelope is smoothed over several windows, with robust
// within-recording normalization rather than a fixed microphone threshold.
// This is a visual guide to relative loudness, not a reconstruction of
// written dynamic markings, and never modifies the sound.
export function loudnessProfile(channels,rate){
  if(!channels.length||!(rate>0)||!channels[0].length)return null;
  const step=Math.max(1,Math.round(rate*.125)),length=Math.min(...channels.map(c=>c.length));
  const db=[];
  for(let from=0;from<length;from+=step){
    const to=Math.min(length,from+step);let energy=0;
    for(const channel of channels)for(let j=from;j<to;j++)energy+=channel[j]*channel[j];
    db.push(10*Math.log10(Math.max(1e-10,energy/((to-from)*channels.length))));
  }
  const values=db.map((_,i)=>{
    let total=0,weight=0;
    for(let d=-3;d<=3;d++){
      const k=i+d;if(k<0||k>=db.length)continue;
      const w=4-Math.abs(d);total+=db[k]*w;weight+=w;
    }
    return total/weight;
  });
  const peak=values.reduce((a,b)=>Math.max(a,b),-Infinity),active=values.filter(v=>v>peak-42).sort((a,b)=>a-b);
  if(peak<-72||!active.length)return null;
  const q=p=>active[Math.floor((active.length-1)*p)];
  const middle=(q(.12)+q(.90))/2,range=Math.max(7,(q(.90)-q(.12))/2);
  const normalized=values.map(v=>limit((v-middle)/range,-1,1));
  return {step:step/rate,values:normalized,sides:crouchSides(normalized,step/rate)};
}
// Choose a direction once per quiet phrase, not once per frame. A shuffled
// bag gives all three stances (left, right, center) variety; a brief recovery
// above the soft threshold separates distinct phrases. The cached map makes
// repeat playback and seeking stable, while easing prevents visible jumps.
export function crouchSides(values,step,random=Math.random){
  let bag=[],previous=null,target=0,side=0,quiet=false,recovery=0;
  const next=()=>{
    if(!bag.length){
      bag=[-1,0,1];
      for(let i=bag.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[bag[i],bag[j]]=[bag[j],bag[i]]}
      if(bag[0]===previous)[bag[0],bag[1]]=[bag[1],bag[0]];
    }
    return previous=bag.shift();
  };
  return values.map(v=>{
    if(!quiet&&v<-.28){quiet=true;recovery=0;target=next();}
    if(quiet){
      recovery=v>-.10?recovery+step:0;
      if(recovery>=.45){quiet=false;target=0;}
    }
    side=mix(side,target,Math.min(1,step/.32));
    return side;
  });
}
const dynamicsCache=new WeakMap();
async function analyzeDynamics(file){
  if(!file||typeof file.arrayBuffer!=="function"||typeof OfflineAudioContext==="undefined")return null;
  let task=dynamicsCache.get(file);
  if(!task){
    task=(async()=>{
      // Lower sample rate is sufficient for relative RMS and keeps the
      // decoded buffer modest. No microphone or external service is used.
      const ctx=new OfflineAudioContext(1,1,12000);
      const buffer=await ctx.decodeAudioData(await file.arrayBuffer());
      return loudnessProfile(Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i)),buffer.sampleRate);
    })().catch(()=>null);
    dynamicsCache.set(file,task);
  }
  return task;
}
function profileAt(profile,time,key="values"){
  const values=profile?.[key];
  if(!values?.length)return 0;
  const pos=limit(time/profile.step-.5,0,values.length-1),i=Math.floor(pos);
  return mix(values[i],values[Math.min(i+1,values.length-1)],smooth(pos-i));
}
export function dynamicPose(profile,cues,time){
  const i=limit(floorAt(cues,time),0,cues.length-1);
  const interval=k=>{const d=cues[k+1]?.at-cues[k]?.at;return Number.isFinite(d)&&d>.08?d:null};
  const period=interval(i)??interval(i-1)??.6,next=interval(i+1)??period;
  const phase=limit((time-(cues[i]?.at??time))/period,0,1);
  const lead=limit(.72*mix(period,next,smooth(phase)),.28,1.05);
  const current=profileAt(profile,time),future=profileAt(profile,time+lead);
  const change=future-current;
  // Preview the next phrase, not just mirror the current amplitude.
  const level=limit(.17*current+.83*future+.16*change,-1,1);
  const soft=Math.max(0,-level),loud=Math.max(0,level);
  const side=profileAt(profile,time+lead,'sides');
  return {level,change,soft,loud,lead,side,crouch:7*soft-5*loud,
    torsoScale:1-.095*soft+.055*loud,gestureScale:1-.57*soft+.26*loud,
    state:!profile?"neutral":change>.23?"crescendo":change<-.23?"diminuendo":soft>.30?"soft":loud>.30?"loud":"moderate"};
}

const art=`<svg viewBox="0 0 176 180" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
 <defs>
  <linearGradient id="vc-coat" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#33353b"/><stop offset=".55" stop-color="#151619"/><stop offset="1" stop-color="#08090b"/></linearGradient>
  <linearGradient id="vc-lapel" x2="1" y2=".5"><stop stop-color="#5a5c64"/><stop offset=".4" stop-color="#222329"/><stop offset="1" stop-color="#111215"/></linearGradient>
  <linearGradient id="vc-face" x1=".1" y1="0" x2=".85" y2="1"><stop stop-color="#dba985"/><stop offset=".55" stop-color="#c38c65"/><stop offset="1" stop-color="#986749"/></linearGradient>
  <linearGradient id="vc-tie" x2="1" y2="1"><stop stop-color="#52a5ff"/><stop offset=".4" stop-color="#1964cc"/><stop offset="1" stop-color="#0c3588"/></linearGradient>
  <filter id="vc-shadow" x="-25%" y="-25%" width="150%" height="155%"><feDropShadow dx="0" dy="1.6" stdDeviation="1.5" flood-color="#172237" flood-opacity=".26"/></filter>
 </defs>
 <g filter="url(#vc-shadow)" stroke-linecap="round" stroke-linejoin="round">
  <!-- The feet stay grounded as the knees absorb the conductor's weight shift. -->
  <path data-vc="legs" d="M88 136L83 153L82 168M115 136L122 152L125 168" fill="none" stroke="#090a0c" stroke-width="15"/>
  <path data-vc="leg-seam" d="M88 136L83 153L82 168M115 136L122 152L125 168" fill="none" stroke="#34363d" stroke-width="2"/>
  <path d="M76 163Q64 166 68 172L91 172Q94 168 89 164Z M121 164Q119 170 121 173L142 173Q145 168 137 165Z" fill="#111216" stroke="#090a0c" stroke-width="1.5"/>
  <g data-vc="body">
   <path d="M93 76Q80 78 70 86L74 114L73 142Q82 149 95 144L103 137L113 146Q127 149 135 141L131 112L137 88Q128 79 115 77Z" fill="url(#vc-coat)" stroke="#090a0d" stroke-width="2"/>
   <path d="M91 79L102 127L116 79" fill="#f6f1e8" stroke="#bdc2c9" stroke-width="1.1"/>
   <path d="M101 89L105 89L109 117L102 123L97 116Z" fill="url(#vc-tie)" stroke="#0d3d91" stroke-width="1.1"/>
   <path d="M99 85L107 85L107 91L102 93L98 90Z" fill="url(#vc-tie)" stroke="#0d3d91" stroke-width="1.2"/>
   <path d="M91 78L81 85L93 98L87 103L102 128L97 99Z M116 78L128 86L115 98L122 104L103 128L109 98Z" fill="url(#vc-lapel)" stroke="#101116" stroke-width="1.3"/>
   <path d="M85 126L94 125M118 126L128 127M123 100L130 100" fill="none" stroke="#555861" stroke-width="1.3"/>
   <circle cx="102" cy="128" r="2" fill="#8d8d92"/><circle cx="102" cy="137" r="1.5" fill="#494c53"/>
   <path d="M95 76L95 66H112V76Q103 83 95 76" fill="#ba835d" stroke="#63331e" stroke-width="1.3"/>
  </g>
  <g data-vc="head">
   <ellipse data-vc="ear-left" cx="83" cy="52" rx="5.2" ry="6.8" fill="#c58a63" stroke="#67351f" stroke-width="1.35"/>
   <ellipse data-vc="ear-right" cx="124" cy="52" rx="5.2" ry="6.8" fill="#c58a63" stroke="#67351f" stroke-width="1.35"/>
   <path d="M82 42Q80 21 102 20Q124 20 126 41L124 58Q119 73 104 76Q89 73 83 57Z" fill="url(#vc-face)" stroke="#64341f" stroke-width="1.8"/>
   <path d="M83 47Q77 37 79 25Q82 13 98 13Q113 8 124 18Q132 28 125 44L121 34Q116 24 104 28Q94 26 85 37Z" fill="#9a9da6" stroke="#555963" stroke-width="2"/>
   <path d="M85 28Q92 16 103 18M104 18Q116 15 123 23M89 32Q97 24 104 26" fill="none" stroke="#e1e3e7" stroke-width="1.5"/>
   <g data-vc="features">
   <path data-vc="brow-left" d="M89 43Q94 41 99 43" fill="none" stroke="#423c3b" stroke-width="3.25"/>
   <path data-vc="brow-right" d="M109 43Q115 41 120 43" fill="none" stroke="#423c3b" stroke-width="3.25"/>
   <ellipse data-vc="eye-left" cx="94" cy="49" rx="5" ry="2.8" fill="#efe0d3" stroke="#643721" stroke-width=".7"/>
   <ellipse data-vc="eye-right" cx="115" cy="49" rx="5" ry="2.8" fill="#efe0d3" stroke="#643721" stroke-width=".7"/>
   <circle data-vc="pupil-left" cx="94" cy="49" r="2" fill="#261b17"/><circle data-vc="pupil-right" cx="115" cy="49" r="2" fill="#261b17"/>
   <path d="M103 48L100 57Q104 60 109 57" fill="none" stroke="#703921" stroke-width="1.5"/>
   <path data-vc="mouth" d="M96 64Q103 63 111 64Q104 66 96 64Z" fill="#542b24" stroke="#63332a" stroke-width="1.15"/>
   <path d="M94 69Q103 72 111 69" fill="none" stroke="#723e27" opacity=".75" stroke-width="1"/>
   <path d="M87 56Q89 59 93 59M119 59Q122 57 122 55" fill="none" stroke="#d8a17a" opacity=".45" stroke-width="1.3"/>
   </g>
  </g>
  <path data-vc="free-edge" d="M134 89Q145 111 153 104" stroke="#090a0d" stroke-width="14" fill="none"/>
  <path data-vc="free-sleeve" d="M134 89Q145 111 153 104" stroke="#26282d" stroke-width="9.5" fill="none"/>
  <path data-vc="free-cuff" d="M148 108L153 104" stroke="#eeece8" stroke-width="7.5" fill="none"/>
  <g data-vc="free-hand" transform="translate(153 104)">
   <path data-vc="palm" d="M-5 2Q-7 -3 -7 -10Q-6 -13 -4 -10L-1 -5L-1 -13Q1 -16 3 -12L4 -6L8 -10Q11 -10 10 -6L7 -1Q6 5 2 6Z" fill="#ca946b" stroke="#653923" stroke-width="1.2"/>
   <path d="M-1 -4Q2 -3 4 0" fill="none" stroke="#724125" stroke-width=".9"/>
  </g>
  <path data-vc="sleeve-edge" d="M73 89Q54 112 44 103" stroke="#090a0d" stroke-width="15.5" fill="none"/>
  <path data-vc="sleeve" d="M73 89Q54 112 44 103" stroke="#26282d" stroke-width="10.5" fill="none"/>
  <path data-vc="cuff" d="M47 103L43 103" stroke="#f0ede7" stroke-width="8" fill="none"/>
  <line data-vc="baton-edge" x1="43" y1="103" x2="32" y2="28" stroke="#584c3c" stroke-width="3.2"/>
  <line data-vc="baton" x1="43" y1="103" x2="32" y2="28" stroke="#faf1d8" stroke-width="1.55"/>
  <circle data-vc="hand" cx="43" cy="103" r="6" fill="#ca946b" stroke="#653923" stroke-width="1.3"/>
  <path data-vc="thumb" d="M39 101Q43 98 46 101" stroke="#6e3c25" stroke-width="1.2" fill="none"/>
 </g>
</svg>`;
export const artworkFor=id=>conductorArt(art,id);
export class VirtualConductor{
  constructor(read,write){
    this.read=read;this.write=write;
    this.enabled=read("virtual-conductor-visible",true)!==false;
    this.character=characterFor(read("virtual-conductor-character","maestro")).id;
    this.custom=read("virtual-conductor-position",null);
    const savedSize=read("virtual-conductor-size",null);this.size=Number.isFinite(savedSize)&&savedSize>0?savedSize:null;
    this.raf=0;this.resize=()=>{this.place();this.refresh();};
  }
  attach({button,cues,duration,time,playing,sync,file,recorded=()=>true,score,track}){
    this.detach();
    if(!button||!cues.length){if(button){button.hidden=true;button.closest(".vc-controls")?.setAttribute("hidden","");}return;}
    this.button=button;this.cues=cues;this.profile=tempoProfile(cues);this.expressions=expressionCues(sync,cues);this.sections=ensembleEntranceCues(score,track,cues);this.duration=duration;this.time=time;this.playing=playing;this.recorded=recorded;this.file=file;this.dynamics=null;this.dynamicsStarted=false;
    button.hidden=false;button.onclick=()=>this.toggle();
    const control=button.closest(".vc-controls");
    if(control)control.hidden=false;
    this.characterSelect=control?.querySelector("select")??null;
    if(this.characterSelect){
      this.characterSelect.replaceChildren(...conductorCharacters.map(c=>new Option(c.label,c.id)));
      this.characterSelect.value=this.character;
      this.characterSelect.onchange=()=>this.setCharacter(this.characterSelect.value);
    }
    const el=this.el=document.createElement("div");
    el.className="virtual-conductor";el.id="virtual-conductor";
    el.innerHTML=`<button class="vc-figure" type="button" aria-label="Move virtual conductor. Drag, use arrow keys, or Home to reset." title="Drag to move · arrow keys to reposition">${artworkFor(this.character)}</button><button class="vc-close" type="button" aria-label="Hide virtual conductor" title="Hide conductor">×</button><button class="vc-resize" type="button" aria-label="Resize virtual conductor. Drag diagonally or use arrow keys; Home resets." title="Drag to resize · double-click to reset">↙</button>`;
    document.body.append(el);
    const figure=this.figure=el.querySelector(".vc-figure");
    this.parts=Object.fromEntries([...el.querySelectorAll("[data-vc]")].map(n=>[n.dataset.vc,n]));
    el.dataset.character=this.character;this.installScene();
    el.querySelector(".vc-close").onclick=()=>{this.toggle(false);this.button?.focus({preventScroll:true})};
    figure.addEventListener("pointerdown",e=>this.startDrag(e));
    figure.addEventListener("pointermove",e=>this.moveDrag(e));
    for(const name of ["pointerup","pointercancel","lostpointercapture"])figure.addEventListener(name,e=>this.endDrag(e));
    figure.addEventListener("keydown",e=>this.moveKey(e));
    const grip=this.grip=el.querySelector(".vc-resize");
    grip.addEventListener("pointerdown",e=>this.startResize(e));
    grip.addEventListener("pointermove",e=>this.moveResize(e));
    for(const name of ["pointerup","pointercancel","lostpointercapture"])grip.addEventListener(name,e=>this.endResize(e));
    grip.addEventListener("keydown",e=>this.resizeKey(e));
    grip.addEventListener("dblclick",e=>{e.preventDefault();this.resetSize()});
    window.addEventListener("resize",this.resize);
    document.addEventListener("fullscreenchange",this.resize);
    this.toggle(this.enabled,false);
  }
  detach(){
    cancelAnimationFrame(this.raf);this.raf=0;
    if(this.button)this.button.onclick=null;
    if(this.characterSelect)this.characterSelect.onchange=null;this.characterSelect=null;
    this.scene3d?.dispose();this.scene3d=null;
    this.el?.remove();this.el=null;this.button=null;this.drag=null;this.resizing=null;
    window.removeEventListener("resize",this.resize);document.removeEventListener("fullscreenchange",this.resize);
  }
  setCharacter(id){
    const next=characterFor(id).id;
    this.character=next;this.write("virtual-conductor-character",next);
    if(this.characterSelect)this.characterSelect.value=next;
    if(!this.el||!this.figure)return;
    // Swap only artwork. Keep the music timeline, learned dynamics, cue map,
    // current playhead, running animation and saved size/position intact.
    this.scene3d?.dispose();this.scene3d=null;
    this.figure.innerHTML=artworkFor(next);
    this.parts=Object.fromEntries([...this.figure.querySelectorAll("[data-vc]")].map(n=>[n.dataset.vc,n]));
    this.el.dataset.character=next;this.installScene();
    if(!this.enabled)this.toggle(true);
    else this.draw();
  }
  installScene(){
    this.el.dataset.renderer="svg";
    if(!["snoopy","mustache","beethoven","mozart","fanny","bobinsky"].includes(this.character)||!this.figure)return;
    const svg=this.figure.querySelector("svg"),canvas=document.createElement("canvas");
    canvas.className="vc-cg-canvas";canvas.setAttribute("aria-hidden","true");
    this.figure.append(canvas);
    try{
      const Scene=this.character==="mustache"?MustachedMaestroScene:this.character==="beethoven"?BeethovenScene:this.character==="mozart"?MozartScene:this.character==="fanny"?FannyScene:this.character==="bobinsky"?BobinskyScene:SnoopyScene;
      this.scene3d=new Scene(canvas,()=>this.fallbackScene());
      svg.style.opacity="0";this.el.dataset.renderer="webgl";
    }catch{canvas.remove();this.scene3d=null;}
  }
  fallbackScene(){
    this.scene3d?.dispose();this.scene3d=null;
    const svg=this.figure?.querySelector("svg");if(svg)svg.style.opacity="";
    if(this.el)this.el.dataset.renderer="svg";
  }
  toggle(value=!this.enabled,persist=true){
    this.enabled=value;
    if(persist)this.write("virtual-conductor-visible",value);
    if(!this.el)return;
    this.el.hidden=!value;
    this.button.setAttribute("aria-pressed",String(value));
    this.button.title=value?"Hide virtual conductor":"Show virtual conductor";
    if(value){this.place();this.refresh();this.loadDynamics();}
    else{cancelAnimationFrame(this.raf);this.raf=0;}
  }
  setEnsemble(score,track){
    if(!this.el)return;
    this.sections=ensembleEntranceCues(score,track,this.cues);
    this.refresh();
  }
  loadDynamics(){
    if(!this.file||this.dynamicsStarted)return;
    this.dynamicsStarted=true;
    const el=this.el;
    analyzeDynamics(this.file).then(profile=>{
      if(this.el!==el)return; // score changed while decoding
      this.dynamics=profile;
      this.refresh();
    });
  }
  place(){
    if(!this.el||this.el.hidden)return;
    this.el.style.width=this.size==null?"":this.clampSize(this.size)+"px";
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
  clampSize(size){
    const max=Math.max(64,Math.min(360,innerWidth*.65,innerHeight*.68));
    return limit(size,Math.min(84,max),max);
  }
  resizeTo(size,right,top,save=false){
    if(!this.el)return;
    this.size=this.clampSize(size);this.place();
    this.moveTo(right-this.el.offsetWidth,top,save);
    if(this.scene3d&&!this.playing())this.draw();
    if(save)this.write("virtual-conductor-size",this.size);
  }
  startResize(e){
    if(e.button!==0||this.resizing)return;
    const r=this.el.getBoundingClientRect();
    this.resizing={id:e.pointerId,x:e.clientX,y:e.clientY,width:r.width,right:r.right,top:r.top};
    this.grip.setPointerCapture(e.pointerId);this.el.classList.add("resizing");
    e.preventDefault();e.stopPropagation();
  }
  moveResize(e){
    const r=this.resizing;if(r?.id!==e.pointerId)return;
    const dx=r.x-e.clientX,dy=(e.clientY-r.y)*176/180;
    // The bottom-left handle grows leftwards or downwards, keeping the
    // right edge and top fixed until the viewport boundary is reached.
    const delta=Math.abs(dx)>Math.abs(dy)?dx:dy;
    this.resizeTo(r.width+delta,r.right,r.top);
  }
  endResize(e){
    if(this.resizing?.id!==e.pointerId)return;
    this.resizing=null;this.el?.classList.remove("resizing");
    this.write("virtual-conductor-size",this.size);
    this.write("virtual-conductor-position",this.custom);
  }
  resetSize(){
    if(!this.el)return;
    const r=this.el.getBoundingClientRect();this.size=null;this.place();
    this.moveTo(r.right-this.el.offsetWidth,r.top,true);
    this.write("virtual-conductor-size",null);
    if(this.scene3d&&!this.playing())this.draw();
  }
  resizeKey(e){
    if(e.key==="Home"||e.key==="0"){e.preventDefault();e.stopPropagation();this.resetSize();return;}
    const delta=["ArrowUp","ArrowLeft","+","="].includes(e.key)?1:["ArrowDown","ArrowRight","-"].includes(e.key)?-1:0;
    if(!delta)return;
    e.preventDefault();e.stopPropagation();
    const r=this.el.getBoundingClientRect();
    this.resizeTo(r.width+delta*(e.shiftKey?30:12),r.right,r.top,true);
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
    const time=this.time();
    const pose=conductingPose(this.cues,time,this.duration,this.profile);
    const {accent,intent,breath,sway}=pose,{parts}=this;
    const character=characterFor(this.character);
    const dynamics=dynamicPose(this.recorded()?this.dynamics:null,this.cues,time);
    const {soft,loud,crouch,torsoScale,gestureScale,change,side}=dynamics;
    // Wheeling, sweeping arms at forte; small strokes close to the chest at piano.
    // Ictus timing remains exactly the same; only the trajectory is scaled.
    const x=limit(mix(35,pose.x,gestureScale)+17*soft-3*loud,8,83);
    const y=limit(mix(85,pose.y,gestureScale)+12*soft-3*loud,9,154);
    const faster=Math.max(0,intent),slower=Math.max(0,-intent);
    const cue=expressionPose(this.expressions,time),{entry,prepare,nod:entryNod,release,ending,cutoff}=cue;
    const invitation=entry*(1-.7*ending),relax=release*(1-entry);
    const lift=prepare*(1-.65*ending),finish=ending;
    const section=orchestraGaze(this.sections,time);
    // He faces the player, so the maestro's right is the viewer's left.
    // Turn the face in perspective (not merely a sideways head tilt).
    const attention=section.strength*(1-.88*invitation)*(1-.8*ending);
    const yaw=-section.x*attention,upLook=section.depth*attention;
    const sectionBreathe=attention*(1-.62*smooth(limit((time-(section.at??time)+.06)/.24,0,1)));
    // Ground the feet, bend the knees and lead with the shoulder. The head
    // counter-rotates and looks into the upcoming entrance, not at a fixed point.
    const dx=(4*sway+3.5*faster-2.7*slower+3.7*invitation-2.2*relax)*(1-.45*soft)+7.5*side*soft+2.8*yaw,dy=(2.8*accent-3.1*breath+2.2*faster-2.8*slower-5.2*lift+5.2*entryNod+2*relax-4*finish+4*cutoff)*(1-.35*soft)+crouch;
    const angle=(6*sway+10*faster-8*slower+6*invitation+5*entryNod-4*relax-5*finish)*(1-.55*soft)-9*side*soft-4*loud-3*yaw,rad=angle*Math.PI/180;
    const bodyPoint=(a,b)=>{
      const u=a-103,v=(b-139)*torsoScale;
      return [103+dx+u*Math.cos(rad)-v*Math.sin(rad),139+dy+u*Math.sin(rad)+v*Math.cos(rad)];
    };
    const transform=`translate(${dx} ${dy}) rotate(${angle} 103 139) translate(103 139) scale(1 ${torsoScale}) translate(-103 -139)`;
    parts.body.setAttribute("transform",transform);
    const hipL=bodyPoint(88,137),hipR=bodyPoint(115,137);
    const legs=`M${hipL.join(" ")} L${83+dx*.55-4.5*soft*(1-.35*side)} ${153+dy*.16} L82 166 M${hipR.join(" ")} L${122+dx*.55+4.5*soft*(1+.35*side)} ${153+dy*.16} L127 166`;
    parts.legs.setAttribute("d",legs);parts["leg-seam"].setAttribute("d",legs);
    const nod=6*accent-4.5*breath+5*faster-6*slower-7*lift+12*entryNod+3*relax+4*cutoff+5*soft-5*loud-5*upLook;
    parts.head.setAttribute("transform",transform+` rotate(${-.42*angle+nod} 104 74) translate(${2.5*yaw} ${-2*upLook})`);
    parts.features.setAttribute("transform",`translate(${7.8*yaw} ${-2.4*upLook}) translate(104 52) scale(${1-.13*Math.abs(yaw)} 1) translate(-104 -52)`);
    if(character.paw){
      // Foreshorten the farther floppy ear instead of fading it through the
      // sheet music. Keep solid materials and give the ears a subtle swing.
      for(const side of ["left","right"]){
        const ear=parts["ear-"+side],left=side==="left",cx=left?82:125;
        const far=Math.max(0,left?-yaw:yaw),flop=(left?-1:1)*(3*accent+2*breath+4*far);
        ear.setAttribute("opacity","1");
        ear.setAttribute("transform",`rotate(${flop} ${cx} 33) translate(${cx} 50) scale(${1-.52*far} 1) translate(${-cx} -50)`);
      }
    }else{
      parts["ear-left"].setAttribute("opacity",1-.68*Math.max(0,-yaw));
      parts["ear-right"].setAttribute("opacity",1-.68*Math.max(0,yaw));
    }
    // Focused brow, gaze and breath. Anticipatory lift for acceleration,
    // and a deliberate, wide-eyed invitation to linger for rallentando.
    const browLift=1.6*breath+3.1*slower+2*faster+4.2*lift+2.7*finish+2.8*loud+1.8*sectionBreathe,knit=1+2.1*faster+1.1*accent+1.5*entryNod+2*cutoff-1.3*relax+2.5*soft;
    parts["brow-left"].setAttribute("d",`M89 ${42-browLift} Q94 ${39.5-browLift} 99 ${42-browLift+knit}`);
    parts["brow-right"].setAttribute("d",`M109 ${42-browLift+knit} Q115 ${39.5-browLift} 120 ${42-browLift}`);
    const blinkPhase=((Math.max(0,time)+1.1)%5.8),blink=blinkPhase<.17?Math.sin(Math.PI*blinkPhase/.17):0;
    const aperture=Math.max(.25,(2.6+1.7*slower+.85*breath-.65*faster+1.8*lift-1.1*relax+.7*finish+1.1*loud-.9*soft)*(1-.94*blink));
    for(const side of ["left","right"]){
      const eye=parts["eye-"+side],pupil=parts["pupil-"+side],cx=side==="left"?94:115;
      eye.setAttribute("ry",aperture*character.eyeRy);
      eye.setAttribute("rx",character.eyeRx- Math.min(character.eyeRx*.28,1.45)*Math.max(0,side==="left"?yaw:-yaw));
      pupil.setAttribute("cx",cx+limit((x-32)/24,-1.7,1.7)*(1-invitation)*(1-attention)+1.8*yaw);
      pupil.setAttribute("cy",49+limit((y-78)/60,-.9,.9)*(1-invitation)-.65*lift-1.0*upLook);pupil.setAttribute("opacity",character.paw?0:Math.max(.05,1-blink));
    }
    const opening=Math.max(.35,.7+1.8*breath+2.1*slower+.9*faster+4.2*lift-1.4*entryNod-1.2*relax+2*finish-2.2*cutoff+1.7*loud-1.2*soft);
    const mouthTilt=.8*faster-.55*slower,smile=1.7*relax*(1-finish);
    const snout=character.paw?-.52*(1-Math.abs(yaw))+yaw:0;
    if(character.paw){
      // A beagle's muzzle projects to the side he turns toward. In neutral
      // posture the three-quarter view emphasizes his characteristic snout.
      const left=70+Math.min(0,snout)*12,right=140+Math.max(0,snout)*8;
      parts["dog-head"].setAttribute("d",`M83 35Q79 19 88 12Q100 4 117 10Q132 16 129 34Q${right} 42 ${right} 54Q${right} 69 125 74Q107 83 87 74Q${left} 71 ${left} 54Q${left} 43 83 35Z`);
      parts["dog-nose"].setAttribute("transform",`translate(${20*snout} 0)`);
    }
    parts.mouth.setAttribute("d",character.id==="beethoven"?`M95 65 Q103 ${62-smile*.2} 113 65 Q104 ${65+opening*.27} 95 65Z`:character.paw?`M${96+10*snout} 65 Q${103+10*snout} ${67+opening*.25-smile} ${111+10*snout} 65`:`M96 ${64+mouthTilt-smile} Q103 ${63-opening*.35+smile*.5} 111 ${64-mouthTilt-smile} Q104 ${64+opening+smile*.7} 96 ${64+mouthTilt-smile}Z`);
    // Baton hand: an articulated shoulder / elbow / wrist. The final tip
    // position is always pose.x/y, even as the body leans and prepares.
    const from=bodyPoint(73,89),vx=x-from[0],vy=y-from[1],len=Math.max(1,Math.hypot(vx,vy)),baton=Math.min(35,len*.64);
    const hx=x-vx/len*baton,hy=y-vy/len*baton;
    const ex=mix(from[0],hx,.5)-7-4*slower,ey=mix(from[1],hy,.5)+11+4*slower-3*faster;
    const sleeve=`M${from.join(" ")} Q${ex} ${ey} ${hx} ${hy}`;
    for(const name of ["sleeve","sleeve-edge"])parts[name].setAttribute("d",sleeve);
    parts.cuff.setAttribute("d",`M${mix(hx,ex,.18)} ${mix(hy,ey,.18)} L${hx} ${hy}`);
    for(const name of ["baton","baton-edge"]){const n=parts[name];n.setAttribute("x1",hx);n.setAttribute("y1",hy);n.setAttribute("x2",x);n.setAttribute("y2",y);}
    parts.hand.setAttribute("cx",hx);parts.hand.setAttribute("cy",hy);
    parts.thumb.setAttribute("d",`M${hx-3} ${hy-2}Q${hx} ${hy-5} ${hx+3} ${hy-2}`);
    // Free hand: gather in and urge forward on acceleration; open the arm
    // and hold the palm up when the upcoming beats broaden. The approach
    // starts before the tempo changes and relaxes on the new beat.
    const shoulder=bodyPoint(134,89),fx=limit(151+dx*.45+8*slower-11*faster+2*sway+8*lift-7*entryNod-5*relax-12*cutoff-23*soft+12*loud+10*yaw,116,164);
    const fy=limit(106+dy-19*breath-12*faster-8*slower+4*accent-29*lift+9*entryNod+18*relax-17*finish+12*cutoff+11*soft-17*loud-10*sectionBreathe-8*upLook,48,147);
    const elbowX=limit(mix(shoulder[0],fx,.55)+4+5*slower-11*soft+5*loud,119,168);
    const elbowY=mix(shoulder[1],fy,.5)+13-5*faster;
    const free=`M${shoulder.join(" ")} Q${elbowX} ${elbowY} ${fx} ${fy}`;
    parts["free-edge"].setAttribute("d",free);parts["free-sleeve"].setAttribute("d",free);
    parts["free-cuff"].setAttribute("d",`M${mix(fx,elbowX,.18)} ${mix(fy,elbowY,.18)} L${fx} ${fy}`);
    parts["free-hand"].setAttribute("transform",`translate(${fx} ${fy}) rotate(${20+34*faster-45*slower+12*breath-36*lift+34*entryNod+53*relax+55*cutoff+29*soft-24*loud})`);
    // The open hand visibly gathers into a rounded release/cutoff; the
    // fingers are extended invitingly before the soloist enters.
    const fold=limit(.3*faster+.75*relax+.9*cutoff-.5*lift+.55*soft-.4*loud-.28*sectionBreathe,0,1);
    parts.palm.setAttribute("d",character.paw?`M-5 4Q-9 -1 -7 ${-7+4*fold}Q-6 -10 -3 -8Q-1 ${-12+5*fold} 1 -9Q4 -12 6 -8Q10 -8 9 -3Q8 4 3 6Q-1 7 -5 4Z`:`M-5 2Q-7 -3 -7 ${-10+5*fold}Q-6 ${-13+5*fold} -4 ${-10+6*fold}L-1 -5L-1 ${-13+7*fold}Q1 ${-16+8*fold} 3 ${-12+8*fold}L4 -6L8 ${-10+7*fold}Q11 ${-10+7*fold} 10 -3L7 -1Q6 5 2 6Z`);
    if(this.scene3d){
      const pivot=bodyPoint(104,74),center=bodyPoint(104,44),turn=(-.42*angle+nod)*Math.PI/180;
      const u=center[0]-pivot[0],v=center[1]-pivot[1];
      const head=[pivot[0]+u*Math.cos(turn)-v*Math.sin(turn)+2.5*yaw,pivot[1]+u*Math.sin(turn)+v*Math.cos(turn)-2*upLook];
      try{
        const ok=this.scene3d.draw({head,torso:bodyPoint(103,113),hipL,hipR,
          kneeL:[83+dx*.55-4.5*soft*(1-.35*side),153+dy*.16],
          kneeR:[122+dx*.55+4.5*soft*(1+.35*side),153+dy*.16],
          shoulder:from,elbow:[ex,ey],hand:[hx,hy],tip:[x,y],
          freeShoulder:shoulder,freeElbow:[elbowX,elbowY],freeHand:[fx,fy],
          angle,torsoScale,soft,loud,yaw,upLook,accent,breath,fold,aperture,blink,opening,smile,nod,entryNod,browLift,knit});
        if(!ok)this.fallbackScene();
      }catch{this.fallbackScene();}
    }
    this.el.dataset.expression=cue.state;
    this.el.dataset.sectionCue=section.labels.join(" / ");
    this.el.dataset.sectionAt=section.at==null?"":section.at.toFixed(4);
    this.el.dataset.sectionDirection=(section.x*attention).toFixed(4);
    this.el.dataset.sectionElevation=upLook.toFixed(4);
    this.el.dataset.dynamics=dynamics.state;
    this.el.dataset.dynamicLevel=dynamics.level.toFixed(4);
    this.el.dataset.crouchSide=side.toFixed(4);
    this.el.dataset.dynamicChange=change.toFixed(4);
    this.el.dataset.entry=entry.toFixed(4);
    this.el.dataset.beat=String(pose.beat+1);this.el.dataset.phase=pose.phase.toFixed(4);
    this.el.dataset.tempoIntent=intent.toFixed(4);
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
