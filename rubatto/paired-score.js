import {readMusicFile,child,children,value} from "./musicxml-file.js";
import {ensembleParts} from "./musicxml-score.js?v=seating-1";
import {clockFor,performanceOrder,timbre} from "./ensemble-score.js";
import {timeline,barAt} from "./music.js";

// A paired rehearsal has one *performed* bar per saved timestamp. Keep
// printed numbers, but don't expand a repeat a second time in timeline().
function staffNotes(bar,staff){
  if(!bar)return [];
  return [...bar.events,...bar.rests].filter(n=>n.staff===staff&&!n.cue)
    .sort((a,b)=>a.beat-b.beat||(b.pitch??-1)-(a.pitch??-1))
    .map(n=>({beat:n.beat,duration:n.duration,notation:n.notation,pitch:n.pitch===null?null:n.pitch+n.shift,
      writtenPitch:n.pitch,spelling:n.spelling,tied:n.tied}));
}
import {staffAbbr} from "./staff-labels.js";
export async function pairedScore({score,part,sync,title,instrument}){
  const docs=await readMusicFile(score);
  if(docs.length!==1)throw Error("Select a single MusicXML movement to display the score.");
  const root=docs[0].root,parts=ensembleParts(root);
  if(!Number.isInteger(part)||!parts[part])throw Error("The saved solo part is missing from this score.");
  if(!sync.bars.length)throw Error("This rehearsal has no measure timings.");
  const order=performanceOrder(parts,sync);
  const chamber=parts.flatMap((p,i)=>Array.from({length:p.count},(_,j)=>({
    id:"part"+i+"s"+(j+1),part:i,staff:j+1,name:p.name+(p.count>1?" · "+(j+1):""),
    short:staffAbbr(p.name,p.short),instrument:timbre(p),program:p.program
  })));
  const chosen=chamber.find(c=>c.part===part&&parts[part].voices.has(c.staff))??chamber.find(c=>c.part===part);
  const bars=order.map((index,i)=>{
    const reference=parts[0].bars[index],saved=sync.bars[i];
    const length=Number.isFinite(saved.length)&&saved.length>0?saved.length:Math.max(...parts.map(p=>{
      const b=p.bars[index];return b?(b.extent||b.meter[0]*4/b.meter[1]):0;
    }));
    const chairs=chamber.map(c=>{
      const b=parts[c.part].bars[index];
      return {notes:staffNotes(b,c.staff),unpitched:(b?.unpitched??[]).filter(n=>n.staff===c.staff),clef:b?.clefs[c.staff]||"treble",fifths:b?.keys[c.staff]??b?.keys.all??0};
    });
    return {length,number:saved.num,meter:reference.meter,chairs,pageBreak:reference.pageBreak,
      systemBreak:reference.systemBreak,sourceIndex:index};
  });
  const composer=children(child(root,"identification"),"creator").find(c=>c.attrs.type==="composer")?.text||"";
  const work=value(child(root,"work"),"work-title")||value(root,"movement-title");
  const printed=bars[0].chairs[chamber.indexOf(chosen)];
  const bpm=Math.round(Math.min(240,Math.max(25,bars.reduce((sum,b)=>sum+b.length,0)*60/sync.duration)));
  return {title:title||work||score.name,work,composer,paired:true,instrument:instrument||chosen.name,
    chamber,initialChair:chosen.id,removedPart:part,bars,bpm,meter:bars[0].meter,clef:printed.clef,
    fifths:printed.fifths,key:"the written key",edition:score.name,fileName:score.name};
}

// Keep the written durations for beams, rests and ties. Only the transport
// receives the performed timing, in beats at the movement's average tempo.
// Both playback sources now use the very same positions and measure numbers.
export function pairedTimeline(score,sync,chair=score.initialChair){
  const written=timeline(score,chair),scale=score.bpm/60;
  const clocks=written.bars.map((b,i)=>clockFor(sync,i,b.length));
  const beatAt=(beat)=>{
    const i=barAt(written.bars,beat);
    return clocks[i](Math.max(0,beat-written.bars[i].start))*scale;
  };
  const timed=n=>{
    const beat=beatAt(n.beat);
    return {...n,beat,duration:Math.max(.001,beatAt(n.beat+n.duration)-beat)};
  };
  const total=sync.duration*scale;
  const bars=written.bars.map((b,i)=>{
    const start=sync.bars[i].at*scale,end=(sync.bars[i+1]?.at??sync.duration)*scale;
    return {start,end,length:end-start,index:i,meter:b.meter,notes:b.notes.map(timed)};
  });
  const solo=chair===score.initialChair?sync.notes.map(n=>({
    beat:n.at*scale,duration:n.duration*scale,pitch:n.pitch,bar:barAt(bars,n.at*scale)
  })):written.solo.map(timed);
  const events=written.events.map(timed).filter(e=>e.beat<total);
  const selected=score.chamber.find(c=>c.id===chair);
  const omitted=score.chamber.filter(c=>c.part===selected.part).map(c=>c.id);
  return {bars,events,solo,total,chamber:score.chamber,chair,written,scale,sync,omitted,baseTempo:score.bpm};
}
