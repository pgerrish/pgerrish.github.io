import {readMusicFile} from "./musicxml-file.js";
import {ensembleParts} from "./musicxml-score.js";
import {soloInstrumentFor} from "./instruments.js";
import {floorAt,quarterLength} from "./conductor.js";

export function timbre({name,program}){
  const id=soloInstrumentFor(name);
  if(id!=="violin")return id;
  if(/\b(violin[oi]?|violon|geige|fiddle)\b/i.test(name))return "violin";
  if(/\b(bassi|contrabas\w*|double bass|kontrabass)\b/i.test(name))return "cello";
  return ({7:"harpsichord",41:"violin",42:"viola",43:"cello",44:"cello",
    69:"oboe",72:"clarinet"})[program]||"percussive";
}

// Follow the order actually played, including skipped endings and repeat jumps.
// Older pairs carry printed measure numbers only. Prefer the next measure when
// numbers repeat. Never substitute another bar when the score doesn't match.
export function performanceOrder(parts,{bars}){
  const printed=parts[0].bars.map((b,i)=>b.number||String(i+1));
  let next=0;
  return bars.map(bar=>{
    const index=Number.isInteger(bar.index)?bar.index:
      printed[next]===bar.num?next:printed.indexOf(bar.num);
    if(index<0||printed[index]!==bar.num)throw Error("The saved measure timings do not match this score.");
    next=index+1;
    return index;
  });
}

export function clockFor({bars,quarters,duration},i,length){
  const {at,end,q}=bars[i];
  const until=bars[i+1]?.at??(Number.isFinite(end)&&end>at?Math.min(duration,end):
    Math.min(duration,at+length*(quarterLength(quarters,at)||.5)));
  const first=floorAt(quarters,at+.00001,t=>t)+1;
  const last=floorAt(quarters,until-.00001,t=>t);
  const offset=Number.isFinite(q)?Math.floor(q+.00001)+1-q:1;
  // Interpolate within individual beats when the exported anchors cover
  // this bar. For legacy pickups with unknown phase, use the bar boundaries.
  const points=[{beat:0,at}];
  if(last-first+1===Math.ceil(length-offset-.00001)){
    for(let j=first;j<=last;j++)points.push({beat:offset+j-first,at:quarters[j]});
  }
  points.push({beat:length,at:until});
  return beat=>{
    if(beat>=length)return until;
    const k=floorAt(points,beat,p=>p.beat),a=points[k],b=points[k+1];
    return a.at+(b.at-a.at)*(beat-a.beat)/(b.beat-a.beat);
  };
}

export async function ensembleNotes({score,part,sync}){
  const docs=await readMusicFile(score);
  if(docs.length!==1)throw Error("Choose one movement at a time to use synthesized instruments.");
  const parts=ensembleParts(docs[0].root);
  if(!Number.isInteger(part)||!parts[part])throw Error("The saved solo part is missing from this score.");
  if(parts.length<2)throw Error("This score contains only your part. Use a piano reduction or full score for synthesized accompaniment.");
  const order=performanceOrder(parts,sync);
  const sounds=parts.map(timbre),notes=[],previous=new Map();
  order.forEach((index,i)=>{
    const bar=sync.bars[i];
    const length=Number.isFinite(bar.length)&&bar.length>0?bar.length:Math.max(...parts.map(p=>{
      const b=p.bars[index];
      return b?(b.extent||b.meter[0]*4/b.meter[1]):0;
    }));
    if(!length)return;
    const time=clockFor(sync,i,length);
    for(const [lane,p] of parts.entries()){
      if(lane===part)continue;
      for(const event of p.bars[index]?.events||[]){
        if(event.cue)continue;
        const pitch=event.pitch+event.shift,at=time(event.beat),end=time(event.beat+event.duration);
        if(!(end>at))continue;
        const key=[lane,event.staff,event.voice,pitch].join("/"),old=previous.get(key);
        if(event.tied&&old&&Math.abs(old.end-at)<.003){old.end=end;continue}
        const note={lane,at,end,pitch:pitch+sync.tuning,instrument:sounds[lane]};
        notes.push(note);previous.set(key,note);
      }
    }
  });
  if(!notes.length)throw Error("This passage has no other scored parts to play.");
  return notes.sort((a,b)=>a.at-b.at);
}
