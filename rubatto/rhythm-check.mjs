// Exact quarter-note arithmetic. No AI or network access.
const kids=(n,k)=>(n?.children||[]).filter(c=>c.name===k);
const child=(n,k)=>kids(n,k)[0];
const val=(n,k)=>child(n,k)?.text||"";
const gcd=(a,b)=>{a=a<0n?-a:a;b=b<0n?-b:b;while(b){const t=a%b;a=b;b=t;}return a||1n;};
const q=(n,d=1n)=>{if(!d)throw Error("Zero denominator");if(d<0n){n=-n;d=-d;}const g=gcd(n,d);return [n/g,d/g];};
const Z=q(0n),add=(a,b)=>q(a[0]*b[1]+b[0]*a[1],a[1]*b[1]),neg=a=>[-a[0],a[1]],sub=(a,b)=>add(a,neg(b)),mul=(a,b)=>q(a[0]*b[0],a[1]*b[1]),div=(a,b)=>q(a[0]*b[1],a[1]*b[0]),cmp=(a,b)=>{const x=a[0]*b[1]-b[0]*a[1];return x<0n?-1:x>0n?1:0;},eq=(a,b)=>cmp(a,b)===0,max=(a,b)=>cmp(a,b)>=0?a:b;
const fmt=a=>a[1]===1n?String(a[0]):a[0]+"/"+a[1];
function num(s){
  if(!/^[+-]?\d{1,14}(?:\.\d{1,10})?$/.test(String(s)))return null;
  const [a,b=""]=String(s).split("."),sign=a.startsWith("-")?-1n:1n;
  return q(sign*BigInt(a.replace(/^[+-]/,"")+b),10n**BigInt(b.length));
}
function positive(s){const a=num(s);return a&&cmp(a,Z)>0?a:null;}
const types={maxima:q(32n),long:q(16n),breve:q(8n),whole:q(4n),half:q(2n),quarter:q(1n),eighth:q(1n,2n),"16th":q(1n,4n),"32nd":q(1n,8n),"64th":q(1n,16n),"128th":q(1n,32n),"256th":q(1n,64n),"512th":q(1n,128n),"1024th":q(1n,256n)};
function timeLength(t){
  if(child(t,"senza-misura"))return null;
  const beats=kids(t,"beats"),units=kids(t,"beat-type");
  if(!beats.length||beats.length!==units.length)return null;
  let sum=Z;
  for(let i=0;i<beats.length;i++){
    const terms=beats[i].text.split("+").map(x=>positive(x.trim())),unit=positive(units[i].text);
    if(!unit||terms.some(x=>!x))return null;
    sum=add(sum,div(mul(terms.reduce(add,Z),q(4n)),unit));
  }
  return sum;
}
function written(n,expected){
  if(child(n,"rest")?.attrs.measure==="yes")return expected;
  const base=types[val(n,"type")];if(!base)return null;
  const dots=kids(n,"dot").length;if(dots>4)return null;
  let d=mul(base,q(2n**BigInt(dots+1)-1n,2n**BigInt(dots)));
  const tm=child(n,"time-modification");
  if(tm){const actual=positive(val(tm,"actual-notes")),normal=positive(val(tm,"normal-notes"));if(!actual||!normal)return null;d=mul(d,div(normal,actual));}
  return d;
}
function gaps(intervals,expected){
  let end=Z,total=Z,holes=[];
  const sorted=intervals.slice().sort((a,b)=>cmp(a.start,b.start)||cmp(a.end,b.end));
  for(const i of sorted){
    if(cmp(i.start,end)>0)holes.push([end,i.start]);
    const start=max(end,i.start);
    if(cmp(i.end,start)>0)total=add(total,sub(i.end,start));
    end=max(end,i.end);
  }
  if(cmp(end,expected)<0)holes.push([end,expected]);
  return {extent:end,coverage:total,holes};
}
function partsOf(root){
  if(root.name==="score-partwise")return kids(root,"part").map(p=>({id:p.attrs.id,measures:kids(p,"measure")}));
  if(root.name==="score-timewise"){
    const measures=kids(root,"measure"),ids=kids(child(root,"part-list"),"score-part").map(p=>p.attrs.id);
    return ids.map(id=>({id,measures:measures.map(m=>({attrs:m.attrs,children:kids(m,"part").find(p=>p.attrs.id===id)?.children||[]}))}));
  }
  throw Error("Unsupported MusicXML score.");
}
export function auditRhythm(root){
  const issues=[],repairs=[],suggestions=[];
  const parts=partsOf(root),names=new Map(kids(child(root,"part-list"),"score-part").map(p=>[p.attrs.id,val(p,"part-name")||p.attrs.id]));
  let checked=0,unmetered=0,irregular=0;
  for(const [pi,p] of parts.entries()){
    let divisions=null,meter=new Map(),staves=1;
    for(const [mi,m] of p.measures.entries()){
      let cursor=Z,extent=Z,previous=null,hasTiming=false,complex=false,invalid=false,midMeter=false,blocksSafe=true;
      const lanes=new Map(),voices=new Map(),notes=[],blocks=[{notes:[],backup:null}],context={part:p.id,name:names.get(p.id)||p.id,measure:m.attrs.number||String(mi+1),position:mi+1,partIndex:pi,measureIndex:mi};
      const issue=(kind,message,extra={})=>issues.push({...context,kind,message,...extra});
      const expectedFor=s=>meter.has(s)?meter.get(s):meter.get("all");
      const lane=s=>{if(!lanes.has(s))lanes.set(s,[]);return lanes.get(s);};
      function interval(s,v,start,end,chord=false){
        lane(s).push({start,end});
        const key=s+":"+v;
        if(!voices.has(key))voices.set(key,[]);
        if(!chord)voices.get(key).push({start,end});
        extent=max(extent,end);
      }
      for(const [ei,e] of (m.children||[]).entries()){
        if(e.name==="attributes"){
          if(child(e,"divisions")){const d=positive(val(e,"divisions"));if(!d){issue("invalid","Invalid divisions.");invalid=true;}else{if(hasTiming){complex=true;blocksSafe=false;}divisions=d;}}
          if(child(e,"staves")){const n=Number(val(e,"staves"));if(Number.isInteger(n)&&n>=1&&n<=64)staves=n;else{invalid=true;issue("invalid","Unsupported staff count.");}}
          for(const t of kids(e,"time")){if(hasTiming){midMeter=true;complex=true;blocksSafe=false;}const s=t.attrs.number||"all";if(s==="all")meter.clear();meter.set(s,timeLength(t));}
          continue;
        }
        if(e.name==="backup"||e.name==="forward"){
          complex=true;hasTiming=true;
          const d=positive(val(e,"duration"));
          if(!d||!divisions){issue("invalid","Missing or invalid "+e.name+" duration/divisions.");invalid=true;continue;}
          const dt=div(d,divisions),end=e.name==="backup"?sub(cursor,dt):add(cursor,dt);
          if(cmp(end,Z)<0){issue("invalid","Backup moves before the measure start.");invalid=true;}
          const s=val(e,"staff");
          if(e.name==="forward"){blocksSafe=false;extent=max(extent,end);if(s)interval(s,val(e,"voice")||"1",cursor,end);}
          else{
            const block=blocks.at(-1);
            if(!block.notes.length||!eq(end,Z))blocksSafe=false;
            block.backup={ei,from:fmt(d),units:divisions};
            blocks.push({notes:[],backup:null});
          }
          cursor=end;previous=null;continue;
        }
        if(e.name!=="note")continue;
        if(child(e,"grace")){complex=true;blocksSafe=false;continue;}
        hasTiming=true;
        const s=val(e,"staff")||"1",v=val(e,"voice")||"1",chord=!!child(e,"chord"),d=positive(val(e,"duration"));
        if(chord||child(e,"cue")||e.attrs["print-object"]==="no"){complex=true;blocksSafe=false;}
        if(!d||!divisions){issue("invalid","Missing or invalid note duration/divisions.",{staff:s,voice:v});invalid=true;continue;}
        const dt=div(d,divisions),expected=expectedFor(s),w=written(e,expected),start=chord?previous?.start:cursor;
        if(!start){issue("invalid","Chord has no preceding note.",{staff:s,voice:v});invalid=true;continue;}
        if(chord&&previous&&(previous.voice!==v||!eq(previous.duration,dt))){issue("review","Chord member differs in voice or duration from its anchor.",{staff:s,voice:v});complex=true;}
        const end=add(start,dt);
        interval(s,v,start,end,chord);
        const event={ei,staff:s,voice:v,duration:dt,written:w,units:divisions,rest:!!child(e,"rest"),type:val(e,"type"),dots:kids(e,"dot").length,tuplet:!!child(e,"time-modification"),chord};
        notes.push(event);blocks.at(-1).notes.push(event);
        if(w&&!eq(w,dt))issue("notation","Encoded duration "+fmt(dt)+" differs from written duration "+fmt(w)+" quarter-note beats.",{staff:s,voice:v,noteIndex:ei});
        if(!chord){cursor=end;previous={start,voice:v,duration:dt};}
      }
      if(midMeter){issue("review","Time signature changes inside this measure; manual review required.");continue;}
      const staffIDs=new Set([...Array.from({length:staves},(_,i)=>String(i+1)),...lanes.keys()]);
      const expected=expectedFor("1");
      const boundary=mi===0||mi===p.measures.length-1;
      const implicit=m.attrs.implicit==="yes"||m.attrs.noncontrolling==="yes";
      const multiRest=(m.children||[]).some(a=>kids(a,"measure-style").some(ms=>child(ms,"multiple-rest")));
      if(implicit||multiRest){irregular++;continue;}
      if(!expected&&[...staffIDs].every(s=>!expectedFor(s))){unmetered++;continue;}
      checked++;
      // Possible pickup/final partial bars: report, never propose automatic repairs.
      const partialBoundary=boundary&&expected&&cmp(extent,expected)<0;
      if(partialBoundary){irregular++;issue("review","Possible pickup or incomplete boundary measure: "+fmt(extent)+" of "+fmt(expected)+" quarter-note beats.");}
      for(const s of staffIDs){
        const e=expectedFor(s);if(!e)continue;
        const ints=lanes.get(s)||[],g=gaps(ints,e);
        if(cmp(g.extent,e)>0)issue("overfull","Staff "+s+" extends to "+fmt(g.extent)+" instead of "+fmt(e)+" quarter-note beats.",{staff:s,expected:fmt(e),actual:fmt(g.extent)});
        else if(g.holes.length&&!partialBoundary){
          // Cross-staff voices or intentionally unprinted silence can be valid.
          const kind=staves>1||complex?"review":"underfull";
          issue(kind,"Staff "+s+" covers "+fmt(g.coverage)+" of "+fmt(e)+" quarter-note beats; gap(s): "+g.holes.map(([a,b])=>fmt(a)+"–"+fmt(b)).join(", ")+(kind==="review"?". Check cross-staff notation or implicit silence.":"."),{staff:s,expected:fmt(e),actual:fmt(g.coverage)});
        }
      }
      for(const [key,ints] of voices){
        const sorted=ints.slice().sort((a,b)=>cmp(a.start,b.start));
        let end=Z;
        for(const i of sorted){if(cmp(i.start,end)<0){issue("review","Overlapping sequential notes in staff/voice "+key+". Check voice assignment.");break;}end=max(end,i.end);}
      }
      // Independent sequential staff blocks (including a piano's two
      // staves separated by full backups) can be repaired without changing
      // another staff's onset. Only use an explicit existing written value.
      const blockStaffs=blocks.map(b=>b.notes[0]?.staff);
      const independent=blocksSafe&&!invalid&&!boundary&&!midMeter&&blocks.length===staffIDs.size&&
        new Set(blockStaffs).size===blocks.length&&blocks.every(b=>b.notes.length&&b.notes.every(n=>n.staff===b.notes[0].staff&&n.voice===b.notes[0].voice));
      if(independent){
        const mismatch=notes.filter(n=>n.written&&!eq(n.duration,n.written));
        if(mismatch.length===1){
          const n=mismatch[0],block=blocks.find(b=>b.notes.includes(n)),want=expectedFor(n.staff),units=mul(n.written,n.units);
          const blockTotal=b=>b.notes.reduce((sum,n)=>add(sum,n.duration),Z);
          const newTotal=add(sub(blockTotal(block),n.duration),n.written);
          if(want&&eq(newTotal,want)&&units[1]===1n&&units[0]>0n&&blocks.every(b=>b===block||expectedFor(b.notes[0].staff)&&eq(blockTotal(b),expectedFor(b.notes[0].staff)))){
            const repair={...context,staff:n.staff,noteIndex:n.ei,from:fmt(mul(n.duration,n.units)),to:String(units[0]),description:"Staff "+n.staff+": match encoded duration to existing "+(n.rest?"rest":"note")+" notation ("+fmt(n.duration)+" → "+fmt(n.written)+" quarter-note beats)."};
            if(block.backup){
              const backupUnits=mul(newTotal,block.backup.units);
              if(backupUnits[1]!==1n||backupUnits[0]<=0n)continue;
              repair.backup={index:block.backup.ei,from:block.backup.from,to:String(backupUnits[0])};
              repair.description+=" Adjust the following backup to keep the next staff aligned.";
            }
            if(root.name==="score-partwise")repairs.push(repair);
            continue;
          }
        }
      }
      // Rank single-event alternatives independently in each simple staff
      // block. They are suggestions, not edits, since arithmetic alone
      // cannot distinguish an omitted dot from an omitted note or rest.
      if(independent)for(const block of blocks){
        const staff=block.notes[0].staff,want=expectedFor(staff);
        if(!want)continue;
        const total=block.notes.reduce((sum,n)=>add(sum,n.duration),Z);
        if(eq(total,want))continue;
        const delta=sub(want,total),options=[];
        for(const [index,n] of block.notes.entries()){
          if(!n.type||n.tuplet||n.dots>1||!n.written||!eq(n.duration,n.written))continue;
          const proposed=add(n.duration,delta);
          if(cmp(proposed,Z)<=0)continue;
          for(const [type,base] of Object.entries(types))for(let dot=0;dot<=1;dot++){
            const duration=dot?mul(base,q(3n,2n)):base;
            if(eq(duration,proposed)){
              const cost=(type===n.type?0:2)+Math.abs(dot-n.dots);
              options.push({cost,text:"Staff "+staff+", event "+(index+1)+": "+n.type+(n.dots?" dotted":"")+" → "+type+(dot?" dotted":"")});
            }
          }
        }
        options.sort((a,b)=>a.cost-b.cost);
        const ranked=options.slice(0,4).map(o=>o.text);
        if(cmp(delta,Z)>0)ranked.push("Check staff "+staff+" for a missing note or rest totaling "+fmt(delta)+" quarter-note beats.");
        else ranked.push("Check staff "+staff+" for an extra note/rest, incorrect duration, or voice assignment.");
        suggestions.push({...context,staff,delta:fmt(delta),options:ranked});
      }
    }
  }
  return {issues,repairs,suggestions,checked,unmetered,irregular};
}
// Apply only the explicitly selected encoding repairs to original XML,
// preserving every other element. Verify the old value before changing it.
export function applyRhythmRepairs(root,repairs){
  if(root.name!=="score-partwise"||!root.sourceXML)throw Error("Repair export requires score-partwise MusicXML.");
  const doc=new DOMParser().parseFromString(root.sourceXML,"application/xml");
  if(doc.getElementsByTagName("parsererror").length)throw Error("Cannot parse the original MusicXML for repair.");
  const dk=(n,k)=>Array.from(n?.children||[]).filter(c=>c.localName===k);
  const parts=dk(doc.documentElement,"part");
  for(const r of repairs){
    const p=parts[r.partIndex],m=dk(p,"measure")[r.measureIndex],n=m?.children[r.noteIndex],d=dk(n,"duration")[0];
    if(!p||p.getAttribute("id")!==r.part||n?.localName!=="note"||!d||!num(d.textContent.trim())||fmt(num(d.textContent.trim()))!==r.from)throw Error("Repair no longer matches source measure "+r.measure+".");
    d.textContent=r.to;
    if(r.backup){const b=m.children[r.backup.index],bd=dk(b,"duration")[0];if(b?.localName!=="backup"||!bd||!num(bd.textContent.trim())||fmt(num(bd.textContent.trim()))!==r.backup.from)throw Error("Backup repair no longer matches source.");bd.textContent=r.backup.to;}
  }
  return '<?xml version="1.0" encoding="UTF-8"?>\n'+new XMLSerializer().serializeToString(doc.documentElement);
}
