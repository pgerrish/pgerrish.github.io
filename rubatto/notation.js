import {staffAbbr} from "./staff-labels.js";
import {glyphs} from "./glyphs.js";
import {barAt, clamp, keySignature, shiftedFifths, spellPitch} from "./music.js";

const round=n=>Math.round(n*100)/100;
const line=(x1,y1,x2,y2,extra="")=>`<line x1="${round(x1)}" y1="${round(y1)}" x2="${round(x2)}" y2="${round(y2)}" ${extra}/>`;
function glyph(name,x,y,height,width) {
  const g=glyphs[name], [l,b,r,t]=g.bounds;
  const sy=height/(t-b), sx=width ? width/(r-l) : sy;
  return `<path d="${g.d}" transform="translate(${round(x-l*sx)} ${round(y+t*sy)}) scale(${round(sx*10000)/10000} ${-round(sy*10000)/10000})" fill="currentColor"/>`;
}
const writtenValue={whole:4,half:2,quarter:1,eighth:.5,"16th":.25,"32nd":.125,"64th":.0625,"128th":.03125};
function durationKind(duration,notation) {
  const val=writtenValue[notation?.type];
  if(val)return {val,dots:notation.dots||0};
  const opts=[4,2,1,.5,.25,.125];
  for(const val of opts) for(const [factor,dots] of [[1,0],[1.5,1],[1.75,2],[2/3,0]])
    if(Math.abs(duration-val*factor)<.002)return {val,dots,triplet:factor===2/3};
  return {val:opts.find(x=>x<=duration+.001)||.125,dots:0};
}
function accGlyph(alt,x,y) {
  if(alt===2)return glyph("doubleSharp",x-1,y-4,8,8);
  if(alt===-2)return glyph("doubleFlat",x-3,y-13.5,17,10);
  return alt>0?glyph("sharp",x,y-10,19,7):alt<0?glyph("flat",x,y-13.5,17,6):glyph("natural",x,y-9,17,5.3);
}
function signatureMarkup(score,fifths,x,Y,firstSystem) {
  const clef=score.clef;
  let g=clef==="alto"||clef==="tenor"?glyph("cClef",x,Y+(clef==="tenor"?-8:0),32,24):
    clef==="bass"?glyph("bass",x,Y+1,27,26):glyph("treble",x,Y-12,59,23);
  x+=31;
  const keyOffset={bass:1,alto:.5,tenor:-.5,treble:0}[clef]??0;
  const sharpOffsets=[0,1.5,-.5,1,2.5,.5,2], flatOffsets=[2,.5,2.5,1,3,1.5,3.5];
  const offsets=fifths>=0?sharpOffsets:flatOffsets;
  for(let i=0;i<Math.abs(fifths);i++) {
    g+=accGlyph(Math.sign(fifths),x,Y+8*(offsets[i]+keyOffset));
    x+=8;
  }
  if(firstSystem) {
    x+=2;
    g+=`<g class="meter-text" text-anchor="middle"><text x="${x+7}" y="${Y+14.5}">${score.meter[0]}</text><text x="${x+7}" y="${Y+30.5}">${score.meter[1]}</text></g>`;
    x+=19;
  }
  return g;
}
function barNotation(bar,fifths,transpose,clef) {
  const key=keySignature(fifths), accidental=new Map();
  const base={bass:18,alto:24,tenor:22,treble:30}[clef]??30;
  return bar.notes.map(n=>{
    const k=durationKind(n.duration,n.notation);
    if(n.pitch==null)return {...n,...k,coord:0,sign:null};
    const pitch=spellPitch((n.writtenPitch??n.pitch)+transpose,fifths,transpose?null:n.spelling);
    const before=accidental.get(pitch.diatonic)??key[pitch.letter];
    accidental.set(pitch.diatonic,pitch.alt);
    return {...n,...k,coord:(pitch.diatonic-base)*4,sign:before!==pitch.alt && !n.tied?pitch.alt:null};
  });
}
function groupNotes(notes,start,beatUnit) {
  const groups=[];let group=[];
  const flush=()=>{if(group.length)groups.push(group);group=[];};
  for(const n of notes) {
    if(n.pitch==null || n.val>=1) {flush();continue;}
    const bucket=Math.floor((n.beat-start+.0002)/beatUnit);
    if(group.length && group[0].bucket!==bucket)flush();
    n.bucket=bucket;group.push(n);
  }
  flush();return groups;
}
function printedGroups(notes,start,beatUnit) {
  const byVoice=new Map();
  for(const n of notes){
    const voice=n.notation?.voice??"1";
    if(!byVoice.has(voice))byVoice.set(voice,[]);
    byVoice.get(voice).push(n);
  }
  const groups=[];
  for(const voice of byVoice.values()){
    if(!voice.some(n=>Object.keys(n.notation?.beams??{}).length)){
      groups.push(...groupNotes(voice,start,beatUnit));continue;
    }
    let group=[];
    const flush=()=>{if(group.length)groups.push(group);group=[];};
    for(const n of voice){
      const mark=n.notation?.beams?.[1];
      if(n.pitch==null||n.val>=1){flush();continue;}
      if(mark==="begin"){flush();group=[n];}
      else if((mark==="continue"||mark==="end")&&group.length){
        group.push(n);if(mark==="end")flush();
      }else{flush();groups.push([n]);}
    }
    flush();
  }
  return groups;
}
function stemAndBeams(group, up) {
  const dir=up?-1:1, sx=n=>n.x+(up?4.4:-4.4);
  const ys=group.map(n=>n.y);
  const first=group[0], last=group[group.length-1];
  const slope=clamp((last.y-first.y)*.20,-5,5);
  const edge=(up?Math.min(...ys):Math.max(...ys))+dir*25;
  const tip=n=>edge+(group.length===1?0:slope*((n.x-first.x)/Math.max(1,last.x-first.x)-.5));
  let g="";
  for(const n of group) g+=line(sx(n),n.y,sx(n),tip(n),'stroke="currentColor" stroke-width="1.25"');
  const flags=n=>Math.max(0,Math.round(Math.log2(1/n.val)));
  if(group.length===1) {
    for(let j=0;j<flags(first);j++) {
      const x=sx(first),y=tip(first)-dir*j*4.3;
      g+=`<path d="M ${x} ${y} q 1 ${-dir*5} 5 ${-dir*7} q 6 ${-dir*6} 1 ${-dir*13} q 3 ${dir*8} -3 ${dir*11} q -3 ${dir*2} -3 ${dir*3} Z" fill="currentColor"/>`;
    }
  } else {
    const beam=(x1,y1,x2,y2,level=1)=>`<path data-beam-level="${level}" d="M${x1} ${y1} L${x2} ${y2} l0 ${-dir*3.4} L${x1} ${y1-dir*3.4} Z" fill="currentColor"/>`;
    g+=beam(sx(first),tip(first),sx(last),tip(last));
    const max=Math.max(...group.map(flags));
    for(let j=2;j<=max;j++) {
      for(let i=0;i<group.length;i++) {
        const n=group[i];if(flags(n)<j)continue;
        const right=group[i+1],left=group[i-1], y=tip(n)-dir*(j-1)*5;
        const mark=n.notation?.beams?.[j],other=right?.notation?.beams?.[j];
        if(mark==="forward hook"||mark==="backward hook"){
          const z=mark==="forward hook"?7:-7;
          g+=beam(sx(n),y,sx(n)+z,y+slope*z/Math.max(1,last.x-first.x),j);
        }else if(mark==="begin"||mark==="continue"){
          if(right&&(other==="continue"||other==="end"))g+=beam(sx(n),y,sx(right),tip(right)-dir*(j-1)*5,j);
        }else if(!mark&&!group.some(q=>q.notation?.beams?.[j])){
          if(right&&flags(right)>=j)g+=beam(sx(n),y,sx(right),tip(right)-dir*(j-1)*5,j);
          else if(!left||flags(left)<j){const z=right?7:-7;g+=beam(sx(n),y,sx(n)+z,y+slope*z/Math.max(1,last.x-first.x),j);}
        }
      }
    }
    if(group.some(n=>n.triplet))g+=`<text x="${(first.x+last.x)/2}" y="${edge+(up?-5:13)}" text-anchor="middle" font-size="11">3</text>`;
  }
  return g;
}
function paintBar(score,bar,notes,x,width,Y,startPad,positions=null,lane="solo",isGuide=lane==="solo") {
  const bottom=Y+32, pad=12+startPad, right=x+width-11;
  const weight=notes.map(n=>Math.max(.6,Math.sqrt(n.duration))+(n.sign==null?0:.30));
  const units=weight.reduce((a,b)=>a+b,0);
  let pos=x+pad, available=width-pad-6;
  const g=[];
  notes.forEach((n,i)=>{
    n.x=positions?.get(beatKey(n.beat))??round(pos+Math.min(8,available/units*.22)+(n.sign!==null?3:0));
    n.y=bottom-n.coord;
    pos+=available*weight[i]/units;
  });
  const grouped=new Set();
  const beamUnit=score.meter[1]===8 && score.meter[0]%3===0?1.5:1;
  const voices=new Map();
  const chorded=notes.some(n=>{
    if(n.pitch==null)return false;
    const key=(n.notation?.voice??"1")+":"+beatKey(n.beat);
    if(voices.has(key))return true;
    voices.set(key,true);return false;
  });
  if(lane!=="solo"&&chorded){
    // Give a chord one stem per duration, and separate adjacent noteheads.
    const attacks=new Map();
    for(const n of notes){
      if(n.pitch==null||n.val>=4)continue;
      const key=beatKey(n.beat)+":"+n.val+":"+n.dots;
      if(!attacks.has(key))attacks.set(key,[]);
      attacks.get(key).push(n);
    }
    for(const chord of attacks.values()){
      chord.sort((a,b)=>b.y-a.y);
      const up=chord.reduce((s,n)=>s+n.y,0)/chord.length>Y+16;
      for(const n of chord)n.stemUp=up;
      const anchor=up?chord[0]:chord.at(-1);
      const tip=up?chord.at(-1):chord[0];
      const sx=anchor.x+(up?4.4:-4.4);
      if(chord.length>1)g.push(line(sx,anchor.y,sx,tip.y,'stroke="currentColor" stroke-width="1.25"'));
      g.push(stemAndBeams([tip],up));
      let shifted=false;
      chord.forEach((n,i)=>{
        if(i&&Math.abs(n.y-chord[i-1].y)<=4){shifted=!shifted;if(shifted)n.x+=up?7:-7;}
        else shifted=false;
        grouped.add(n);
      });
    }
  }
  const groups=chorded?[]:printedGroups(notes,bar.start,beamUnit);
  for(const group of groups) {
    for(const n of group)grouped.add(n);
    const stem=group.find(n=>n.notation?.stem)?.notation.stem;
    const up=stem?stem==="up":group.reduce((s,n)=>s+n.y,0)/group.length>Y+16;
    for(const n of group)n.stemUp=up;
    g.push(stemAndBeams(group,up));
  }
  for(const n of notes) {
    if(n.pitch==null) {
      const entire=notes.length===1 && bar.length===score.meter[0]*4/score.meter[1];
      const name=entire || n.val===4?"restWhole":n.val===2?"restHalf":n.val===1?"restQuarter":n.val===.5?"rest8":n.val===.25?"rest16":"rest32";
      if(entire)n.x=(x+startPad+right)/2;
      const sizes={restWhole:[Y+8,4,10],restHalf:[Y+12,4,10],restQuarter:[Y+4,25,8],rest8:[Y+8,16,9],rest16:[Y+4,24,10],rest32:[Y,30,12]};
      const [y,h,w]=sizes[name];
      g.push(glyph(name,n.x-4,y,h,w));
      if(!entire)for(let j=0;j<n.dots;j++)g.push(`<circle cx="${n.x+9+j*4}" cy="${Y+12}" r="1.3" fill="currentColor"/>`);
      continue;
    }
    for(let y=bottom+8;y<=n.y+.01;y+=8)g.push(line(n.x-7,y,n.x+7,y,'stroke="currentColor" stroke-width=".95"'));
    for(let y=Y-8;y>=n.y-.01;y-=8)g.push(line(n.x-7,y,n.x+7,y,'stroke="currentColor" stroke-width=".95"'));
    if(n.sign!==null)g.push(accGlyph(n.sign,n.x-14,n.y));
    const whole=n.val>=4, open=n.val>=2;
    g.push(`<g class="written-note"${isGuide?` data-note="${bar.index}-${n.index}"`:` data-piano-note="${n.pitch}"`}><ellipse cx="${n.x}" cy="${n.y}" rx="${whole?6.2:4.75}" ry="3.35" transform="rotate(${whole?8:-20} ${n.x} ${n.y})" fill="currentColor"/>`);
    if(open)g.push(`<ellipse cx="${n.x}" cy="${n.y}" rx="${whole?2.7:3.45}" ry="1.55" transform="rotate(${whole?48:-28} ${n.x} ${n.y})" fill="var(--paper)"/>`);
    g.push("</g>");
    for(let j=0;j<n.dots;j++){
      const off=Math.round(n.coord/4)%2===0? -3.5:0;
      g.push(`<circle cx="${n.x+8+j*4.5}" cy="${n.y+off}" r="1.35" fill="currentColor"/>`);
    }
    if(!whole && !grouped.has(n)){n.stemUp=n.notation?.stem?n.notation.stem==="up":n.y>Y+16;g.push(stemAndBeams([n],n.stemUp));}
  }
  return g.join("");
}
const beatKey=beat=>Math.round(beat*1000);
const hands=["right","left"];
const staffName={solo:"Solo staff",right:"Piano right hand",left:"Piano left hand"};

function pianoNotes(score,track){
  const parts=track.bars.map((b,i)=>Object.fromEntries(hands.map(hand=>[
    hand,(score.bars[i].piano?.[hand]??[]).map(n=>({...n,beat:b.start+n.beat}))
  ])));
  // Imported staves preserve their written notes. Built-in accompaniment is
  // generated for playback, so notate an approximation of that reduction.
  for(const e of track.writtenEvents??track.events){
    if(e.lane!=="piano"||!e.hand)continue;
    const i=barAt(track.bars,e.beat);
    if(score.bars[i].piano)continue;
    const b=track.bars[i],beat=b.start+Math.round((e.beat-b.start)*8)/8;
    if(beat<b.end-.001)parts[i][e.hand].push({...e,beat});
  }
  return parts.map((p,i)=>Object.fromEntries(hands.map(hand=>{
    const b=track.bars[i],notes=p[hand].sort((a,z)=>a.beat-z.beat||z.pitch-a.pitch);
    if(!notes.length)return [hand,[{beat:b.start,pitch:null,duration:b.length}]];
    if(score.bars[i].piano)return [hand,notes];
    const ends=[...new Set(notes.map(n=>n.beat)),b.end],next=new Map(ends.slice(0,-1).map((t,j)=>[t,ends[j+1]]));
    return [hand,notes.map(n=>({...n,duration:next.get(n.beat)-n.beat}))];
  })));
}
function alignedPositions(staves,x,width,pad){
  const byBeat=new Map();
  for(const n of staves.flat()){
    const k=beatKey(n.beat),weight=Math.max(.6,Math.sqrt(n.duration))+(n.sign==null?0:.30);
    byBeat.set(k,Math.max(byBeat.get(k)||0,weight));
  }
  const available=width-pad-19,units=[...byBeat.values()].reduce((sum,w)=>sum+w,0),result=new Map();
  let pos=x+pad+12;
  for(const [k,w] of [...byBeat].sort(([a],[b])=>a-b)){
    result.set(k,round(pos+Math.min(8,available/units*.22)));
    pos+=w*available/units;
  }
  return result;
}
function repeatMark(x,Y,direction){
  const sign=direction==="forward"?1:-1;
  return `<g data-repeat="${direction}" aria-label="${direction==="forward"?"Start repeat":"End repeat"}">`+
    line(x+sign*2,Y,x+sign*2,Y+32,'stroke="currentColor" stroke-width="3"')+
    line(x+sign*7,Y,x+sign*7,Y+32,'stroke="currentColor" stroke-width="1"')+
    [12,20].map(dy=>`<circle cx="${round(x+sign*11)}" cy="${Y+dy}" r="1.7" fill="currentColor"/>`).join("")+"</g>";
}
function endingMarkup(segment,y){
  const {number,x1,x2,start,stop}=segment;
  return `<g data-ending="${number}" aria-label="Ending ${number}" pointer-events="none">`+
    line(x1,y,x2,y,'stroke="currentColor" stroke-width="1"')+
    (start?line(x1,y,x1,y+13,'stroke="currentColor" stroke-width="1"')+
      `<text class="ending-label" x="${round(x1+5)}" y="${round(y+11)}">${number.replace(/\.$/,"")}.</text>`:"")+
    (stop?line(x2,y,x2,y+13,'stroke="currentColor" stroke-width="1"'):"")+"</g>";
}
function slurMarkup(x1,y1,x2,y2,below,factor=1){
  if(x2<=x1+1)return "";
  const sign=below?1:-1,span=x2-x1,depth=sign*clamp(span/8,9*factor,31*factor);
  const d=`M${round(x1)} ${round(y1)} C${round(x1+span*.27)} ${round(y1+depth)} ${round(x2-span*.27)} ${round(y2+depth)} ${round(x2)} ${round(y2)}`;
  return `<path class="bowing-slur" d="${d}" fill="none" stroke="currentColor" stroke-width="${1.2*factor}" stroke-linecap="round" pointer-events="none"/>`;
}
// Merge overlapping notes (including chords and ties), leaving genuine rests blank.
export function playingIntervals(notes,start,end){
  const spans=notes.filter(n=>n.pitch!=null&&n.duration>0)
    .map(n=>[Math.max(start,n.beat),Math.min(end,n.beat+n.duration)])
    .filter(([a,b])=>b>a).sort((a,b)=>a[0]-b[0]);
  const merged=[];
  for(const [a,b] of spans){
    if(merged.length&&a<=merged.at(-1)[1]+.0001)merged.at(-1)[1]=Math.max(merged.at(-1)[1],b);
    else merged.push([a,b]);
  }
  return merged;
}
function beatPosition(positions,bar,left,right){
  // The guide's engraved attacks are anchors; interpolate between them so
  // other strings and winds' entrances agree visually with the printed solo.
  const points=[[bar.start,left],...Array.from(positions||[]).map(([k,x])=>[k/1000,x])
    .filter(([beat,x])=>beat>bar.start+.0001&&beat<bar.end-.0001&&x>left&&x<right),
    [bar.end,right]].sort((a,b)=>a[0]-b[0]);
  return beat=>{
    if(beat<=points[0][0])return points[0][1];
    for(let i=1;i<points.length;i++)if(beat<=points[i][0]){
      const [a,x]=points[i-1],[b,y]=points[i];
      return x+(y-x)*(beat-a)/(b-a);
    }
    return right;
  };
}
export function engrave(score,track,transpose,actualWidth,annotations={},view="solo",layout={}) {
  if(track.written)track=track.written;
  const W=clamp(Math.round(actualWidth)||820,218,1250),full=["full","compact","activity"].includes(view),ensemble=track.chamber,compact=view==="compact",activity=view==="activity";
  const guide=track.chair??"solo";
  const lanes=ensemble?(full?(compact||activity?[guide,...ensemble.map(c=>c.id).filter(id=>id!==guide)]:ensemble.map(c=>c.id)):[guide]):full?["solo",...hands]:["solo"];
  const labeled=!!(compact||activity||score.imported||score.paired||ensemble||score.staffLabels);
  const abbr=lanes.map(lane=>{
    const chair=ensemble?.find(c=>c.id===lane);
    if(chair){
      const label=staffAbbr(chair.name,chair.short),same=ensemble.filter(c=>staffAbbr(c.name,c.short)===label);
      return label+(same.length>1?" "+(same.indexOf(chair)+1):"");
    }
    return staffAbbr(score.staffLabels?.[lane]||(lane==="solo"?score.instrument:"Piano"));
  });
  const inset=labeled?Math.min(82,Math.max(33,...abbr.map(v=>v.length*5.8+10))):full?10:0;
  const piano=full&&!ensemble?pianoNotes(score,track):null;
  const xml=v=>String(v).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
  const signatureWidth=f=>36+Math.abs(f)*8;
  const prepared=track.bars.map(b=>{
    const source=score.bars[b.index],clef=source.clef??score.clef,meter=source.meter??score.meter;
    const f=shiftedFifths(source.fifths??score.fifths,transpose);
    const clefs={solo:clef,right:source.pianoClefs?.right??"treble",left:source.pianoClefs?.left??"bass"};
    const keys={solo:f,right:f,left:f};
    let staves;
    if(ensemble){
      staves=lanes.map(lane=>{
        const index=ensemble.findIndex(c=>c.id===lane),staff=source.chairs[index];
        clefs[lane]=staff.clef;keys[lane]=shiftedFifths(staff.fifths,transpose);
        return barNotation({notes:b.staves[index]},keys[lane],transpose,clefs[lane]);
      });
    }else{
      staves=[barNotation(b,f,transpose,clef)];
      if(full)for(const hand of hands)staves.push(barNotation({notes:piano[b.index][hand]},f,transpose,clefs[hand]));
    }
    const needs=staves.map(data=>22+data.reduce((n,v)=>n+(v.val<1?14:20)+(v.sign!==null?8:0),0));
    const slots=full&&!activity?new Set(staves.flat().map(n=>beatKey(n.beat))).size:0;
    const need=Math.max(W<460?85:120,...(activity?[needs[lanes.indexOf(guide)]]:needs),full&&!activity?22+14*slots:0);
    return {b,staves,need,f,clefs,keys,meter,pageBreak:!!(layout.usePrintBreaks&&source.pageBreak),systemBreak:!!(layout.usePrintBreaks&&source.systemBreak)};
  });
  const systems=[];let row=[],used=0;
  for(const b of prepared) {
    const head=Math.max(...lanes.map(lane=>signatureWidth(b.keys[lane])))+(systems.length===0?24:3);
    if(row.length && (b.pageBreak||b.systemBreak||used+b.need+head>W-inset || row.length>=4 || row[0].f!==b.f ||
      lanes.some(lane=>row[0].clefs[lane]!==b.clefs[lane]||row[0].keys[lane]!==b.keys[lane]) || row[0].meter.join("/")!==b.meter.join("/"))){systems.push(row);row=[];used=0;}
    row.push(b);used+=b.need;
  }
  if(row.length)systems.push(row);
  const anchors=lanes.map(()=>[]);
  const hasEndings=score.bars.some(b=>b.barlines?.left?.ending||b.barlines?.right?.ending);
  let openEnding=null;
  const systemExtents=systems.map(items=>lanes.map((lane,i)=>{
      const all=items.flatMap(m=>m.staves[i]).filter(n=>n.pitch!=null);
      const top=clamp(Math.max(i?28:40,...all.map(n=>n.coord-16)),i?28:40,225);
      const bottom=Math.max(i?62:69,...all.map(n=>64-n.coord));
      return {top,bottom};
    }));
  const height=Number.isFinite(layout.availableHeight)?layout.availableHeight:650;
  const targetHeight=height-(hasEndings?20:0);
  const guideIndex=lanes.indexOf(guide);
  const compactScale=compact?clamp(Math.min(...systemExtents.map(extents=>{
    const guideExtent=extents[guideIndex],otherExtent=extents.reduce((total,e,i)=>total+(i===guideIndex?0:e.top+e.bottom),0);
    return (targetHeight-guideExtent.top-guideExtent.bottom)/Math.max(1,otherExtent);
  })),.18,.68):1;
  const activityHeight=activity?clamp(Math.min(...systemExtents.map(extents=>(targetHeight-extents[guideIndex].top-extents[guideIndex].bottom)/Math.max(1,lanes.length-1))),12,19):19;
  const panels=systems.map((items,si)=>{
    let H=hasEndings?20:0;
    const extents=systemExtents[si];
    const factors=lanes.map(lane=>compact&&lane!==guide?compactScale:1);
    const rows=lanes.map((lane,i)=>{
      if(activity&&lane!==guide){const Y=H+activityHeight/2;H+=activityHeight;return Y;}
      const {top,bottom}=extents[i],scale=factors[i];
      const Y=H+top*scale;
      H=Y+bottom*scale-(full&&!ensemble&&!compact&&!activity&&i<2?18:0);
      return Y;
    });
    const {clefs,keys,meter}=items[0],showMeter=si===0||systems[si-1][0].meter.join("/")!==meter.join("/");
    const head=Math.max(...lanes.map(lane=>signatureWidth(keys[lane])))+(showMeter?24:3), weight=items.reduce((sum,m)=>sum+m.need,0);
    let x=inset;
    const out=[],endings=[];
    let endingFragment=openEnding?{number:openEnding,x1:x,start:false}:null;
    const markEnding=(ending,at)=>{
      if(!ending)return;
      if(ending.type==="start"){
        if(endingFragment)endings.push({...endingFragment,x2:at});
        openEnding=ending.number;endingFragment={number:openEnding,x1:at,start:true};
      }else if(endingFragment&&ending.number===openEnding){
        endings.push({...endingFragment,x2:at,stop:ending.type==="stop"});
        openEnding=null;endingFragment=null;
      }
    };
    items.forEach(({b,staves,need},j)=>{
      const pad=j===0?head:0;
      const scale=(W-inset-head-2)/weight;
      const width=pad+need*(layout.usePrintBreaks&&!layout.justifySystems?Math.min(1.3,scale):scale);
      const note=annotations[b.index+1],number=xml(score.bars[b.index].number??b.index+1);
      const markers=score.bars[b.index].barlines,begin=markers?.left?.repeat==="forward",finish=markers?.right?.repeat==="backward";
      const lead=begin?15:0,trail=finish?15:0;
      markEnding(markers?.left?.ending,x+1);
      out.push(`<g class="measure" data-measure="${b.index}" tabindex="0" role="button" aria-label="Measure ${number}${note?", annotated":""}"><rect class="measure-shade" x="${round(x+.5)}" y="6" width="${round(width-1)}" height="${H-12}" rx="4"/><text class="bar-number" x="${round(x+(j===0?2:7))}" y="${rows[0]-21}">${number}${note?" •":""}</text>`);
      const positions=full||ensemble&&new Set(staves[0].map(n=>beatKey(n.beat))).size<staves[0].length?alignedPositions(activity?[staves[lanes.indexOf(guide)]]:staves,x,width-trail,pad+lead):null;
      const activityX=activity?beatPosition(positions,b,j===0?(positions?.get(beatKey(b.start))??x+pad+lead+8):x,x+width):null;
      for(const [i,lane] of lanes.entries()){
        const Y=rows[i],staff={clef:clefs[lane],meter},data=staves[i],end=x+width;
        const chair=ensemble?.find(c=>c.id===lane),label=chair?.name??staffName[lane];
        const factor=factors[i],isActivity=activity&&lane!==guide;
        out.push(`<g class="${isActivity?"activity-staff":lane===guide?"solo-staff":"piano-staff"}" data-staff="${lane}" data-staff-scale="${factor}" role="group" aria-label="${xml(label)}${isActivity?" activity":""}">`);
        if(labeled&&j===0)out.push(`<text x="${round(inset-7)}" y="${round(Y+(isActivity?3:16*factor+3))}" class="staff-abbr">${xml(abbr[i])}</text>`);
        if(isActivity){
          for(const [a,z] of playingIntervals(data,b.start,b.end)){
            const left=activityX(a),right=activityX(z);
            out.push(line(left,Y,Math.max(left+1,right),Y,'class="activity-line" stroke-linecap="butt"'));
          }
          out.push("</g>");continue;
        }
        // Work in full-size staff coordinates and transform the entire staff,
        // rather than squeezing glyphs vertically or moving their time anchors.
        const xx=x/factor,yy=Y/factor,ee=end/factor,ww=width/factor,pp=pad/factor,ll=lead/factor,tt=trail/factor;
        const pos=factor===1||!positions?positions:new Map([...positions].map(([key,v])=>[key,v/factor]));
        out.push(`<g transform="scale(${factor})">`);
        for(let k=0;k<5;k++)out.push(line(xx,yy+k*8,ee,yy+k*8,'stroke="currentColor" stroke-opacity=".68" stroke-width=".75"'));
        if(j===0)out.push(signatureMarkup(staff,keys[lane],xx+1,yy,showMeter));
        if(begin)out.push(repeatMark(xx+pp,yy,"forward"));
        if(finish)out.push(repeatMark(ee,yy,"backward"));
        out.push(paintBar(staff,b,data,xx,ww-tt,yy,pp+ll,pos,lane,lane===guide));
        if((lane!=="right"||compact)&&!finish){
          out.push(line(ee,yy,ee,yy+32,'stroke="currentColor" stroke-width="1"'));
          if(b.index===track.bars.length-1)out.push(line(ee-3,yy,ee-3,yy+32,'stroke="currentColor" stroke-width="2.6"'));
        }
        out.push("</g></g>");
        for(const n of data)if(n.pitch!=null)anchors[i].push({beat:n.beat,x:n.x*factor,y:n.y*factor,end:n.beat+n.duration,tied:n.tied,index:si,pitch:n.pitch,stemUp:n.stemUp,notation:n.notation});
      }
      if(full&&!ensemble&&!compact&&!activity){
        const y=rows[1],bottom=rows[2]+32,mid=(y+bottom)/2,end=x+width;
        out.push(line(end,y,end,bottom,'stroke="currentColor" stroke-width="1"'));
        if(b.index===track.bars.length-1&&!finish)out.push(line(end-3,y,end-3,bottom,'stroke="currentColor" stroke-width="2.6"'));
        if(j===0)out.push(`<path d="M${x-1} ${y} Q${x-8} ${y} ${x-6} ${mid-7} Q${x-6} ${mid-2} ${x-9} ${mid} Q${x-6} ${mid+2} ${x-6} ${mid+7} Q${x-8} ${bottom} ${x-1} ${bottom}" fill="none" stroke="currentColor" stroke-width="1.5"/>`);
      }
      out.push("</g>");
      x+=width;
      markEnding(markers?.right?.ending,x-1);
    });
    if(endingFragment)endings.push({...endingFragment,x2:x-1});
    out.push(...endings.filter(e=>e.x2>e.x1).map(e=>endingMarkup(e,10)));
    return {H,out,rows,factors,right:x,firstMeasure:items[0].b.index,pageBreak:items[0].pageBreak,extra:[]};
  });
  const arc=(x1,x2,y,f=1)=>`<path d="M${round(x1)} ${round(y)} Q${round((x1+x2)/2)} ${round(y+9*f)} ${round(x2)} ${round(y)} Q${round((x1+x2)/2)} ${round(y+12*f)} ${round(x1)} ${round(y)}" fill="currentColor" pointer-events="none"/>`;
  for(const [lane,staff] of anchors.entries()){
    const previous=new Map(),slurs=new Map();
    const connect=(a,b,below)=>{
      const sign=below?1:-1;
      const offset=n=>sign*(n.stemUp===undefined?6:(n.stemUp===below?6:10))*panels[n.index].factors[lane];
      for(let i=a.index;i<=b.index;i++){
        const p=panels[i],factor=p.factors[lane],level=p.rows[lane]+(below?42:-8)*factor;
        p.extra.push(slurMarkup(i===a.index?a.x+2:inset+2,i===a.index?a.y+offset(a):level,
          i===b.index?b.x-2:p.right-3,i===b.index?b.y+offset(b):level,below,factor));
      }
    };
    for(const a of staff){
      const prior=previous.get(a.pitch);
      if(a.tied&&prior&&Math.abs(prior.end-a.beat)<.002){
        const f=panels[a.index].factors[lane],pf=panels[prior.index].factors[lane];
        if(a.index===prior.index)panels[a.index].extra.push(arc(prior.x+3*f,a.x-3*f,a.y+6*f,f));
        else {panels[prior.index].extra.push(arc(prior.x+3*pf,panels[prior.index].right-2,prior.y+6*pf,pf));panels[a.index].extra.push(arc(Math.max(inset,a.x-19*f),a.x-3*f,a.y+6*f,f));}
      }
      previous.set(a.pitch,a);
      const marks=[...(a.notation?.slurs??[])].sort((l,r)=>Number(l.type==="start")-Number(r.type==="start"));
      for(const mark of marks){
        const key=(a.notation.voice??"1")+":"+mark.number,prior=slurs.get(key);
        if(mark.type!=="start"&&prior){
          connect(prior.anchor,a,prior.below);slurs.delete(key);
        }
        if(mark.type!=="stop")slurs.set(key,{anchor:a,below:prior?.below??(mark.placement?mark.placement==="below":a.stemUp??a.notation.stem==="up")});
      }
    }
  }
  return panels.map(p=>`<svg class="staff-system" data-system-start="${p.firstMeasure}"${p.pageBreak?' data-page-break="true"':""} viewBox="0 0 ${W} ${p.H}" aria-label="${activity?"Solo and instrument activity":compact?"Compact full score":full?(ensemble?"Chamber score system":"Solo and piano system"):(ensemble?"Your part":"Solo staff")}" preserveAspectRatio="xMinYMin meet">${p.out.join("")}${p.extra.join("")}</svg>`).join("");
}
