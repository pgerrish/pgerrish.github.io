// Timing-preserving score corrections for a saved rehearsal.  The recording is
// never decoded or rewritten; the exact audio Blob and all time anchors survive.
import {readMusicFile} from "./musicxml-file.js";
import {ensembleParts} from "./musicxml-score.js";
import {performanceOrder,clockFor} from "./ensemble-score.js";
import {measureMXL} from "./musicxml-range.mjs";
import {checkMap} from "./rehearsal-file.js";
const kids=(e,name)=>Array.from(e?.children||[]).filter(n=>n.localName===name);
const child=(e,name)=>kids(e,name)[0];
const value=(e,name)=>child(e,name)?.textContent?.trim()||"";
const serialize=doc=>'<?xml version="1.0" encoding="UTF-8"?>\n'+new XMLSerializer().serializeToString(doc.documentElement);
const pitchNames={C:0,D:2,E:4,F:5,G:7,A:9,B:11};
function parseXML(xml){
  const doc=new DOMParser().parseFromString(xml,"application/xml");
  if(doc.getElementsByTagName("parsererror").length||!["score-partwise","score-timewise"].includes(doc.documentElement?.localName))
    throw Error("Choose a valid MusicXML score.");
  return doc;
}
function partsDOM(doc){
  const root=doc.documentElement,defs=kids(child(root,"part-list"),"score-part");
  const byId=new Map(defs.map(p=>[p.getAttribute("id"),value(p,"part-name")]));
  if(root.localName==="score-timewise"){
    const bars=kids(root,"measure"),ids=defs.map(p=>p.getAttribute("id"));
    return ids.map((id,i)=>({id,name:byId.get(id)||"Part "+(i+1),measures:bars.map(m=>({number:m.getAttribute("number"),node:kids(m,"part").find(p=>p.getAttribute("id")===id)}))}));
  }
  return kids(root,"part").map((p,i)=>({id:p.getAttribute("id"),name:byId.get(p.getAttribute("id"))||"Part "+(i+1),
    measures:kids(p,"measure").map(m=>({number:m.getAttribute("number"),node:m}))}));
}
function noteInfo(note){
  const p=child(note,"pitch");
  if(!p)return null;
  return {step:value(p,"step"),alter:Number(value(p,"alter")||0),octave:Number(value(p,"octave")),accidental:value(note,"accidental"),
    voice:value(note,"voice")||"1",staff:value(note,"staff")||"1"};
}
function pitchLabel({step,alter,octave}){return step+(alter<0?"♭".repeat(-alter):"♯".repeat(alter))+octave;}
function tied(note){return kids(note,"tie").length||kids(child(note,"notations"),"tied").length;}
function addElement(parent,name,text,where=null){
  const e=parent.ownerDocument.createElementNS(parent.namespaceURI,name);e.textContent=text;parent.insertBefore(e,where);return e;
}
// Only change an existing pitch; do not fabricate durations or missing notes.
export function setWrittenPitch(note,{step,alter,octave,accidental=""}){
  const old=noteInfo(note),p=child(note,"pitch");
  if(!p||!Object.hasOwn(pitchNames,step)||!Number.isInteger(alter)||Math.abs(alter)>2||!Number.isInteger(octave)||octave<0||octave>9)
    throw Error("Choose a note name, accidental and octave from 0 to 9.");
  const midi=(octave+1)*12+pitchNames[step]+alter;
  if(midi<0||midi>127)throw Error("Choose a pitch within the supported range.");
  if(tied(note)&&(step!==old.step||alter!==old.alter||octave!==old.octave))throw Error("This note is tied. Edit the complete tie in a notation editor and import the corrected MusicXML.");
  const s=child(p,"step"),o=child(p,"octave"),a=child(p,"alter");
  if(!s||!o)throw Error("The original pitch is incomplete.");
  const allowed={"":null,auto:null,"double-flat":-2,flat:-1,natural:0,sharp:1,"double-sharp":2,"flat-flat":-2,"sharp-sharp":2};
  const supported=Object.hasOwn(allowed,accidental);
  if(!supported||allowed[accidental]!==null&&allowed[accidental]!==alter)throw Error("The displayed accidental must agree with the written pitch.");
  s.textContent=step;o.textContent=String(octave);
  if(alter){if(a)a.textContent=String(alter);else addElement(p,"alter",String(alter),o);}
  else a?.remove();
  const printed=child(note,"accidental");
  if(accidental&&accidental!=="auto"){
    if(printed)printed.textContent=accidental;
    else{
      const before=Array.from(note.children).find(e=>["time-modification","stem","notehead","notehead-text","staff","beam","notations","lyric","play","listen"].includes(e.localName));
      addElement(note,"accidental",accidental,before||null);
    }
  }else printed?.remove();
}
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const timingError="These changes alter the score’s note timing, structure, or repeats. Reimport and align the edited score with the recording instead.";
const mappingError="A changed solo pitch cannot be mapped uniquely to the saved recording. Reimport and align the corrected score to avoid an incorrect Follow me cue.";
const eventTiming=e=>[e.staff,e.voice,e.beat,e.duration,e.cue,e.tied];
const restTiming=r=>[r.staff,r.beat,r.duration,r.notation?.voice];
export function validateScoreEdit(before,after,entry){
  if(before.length!==after.length||!before[entry.part])throw Error(timingError);
  const soloChanges=new Map();
  for(let p=0;p<before.length;p++){
    const old=before[p],next=after[p];
    if(old.id!==next.id||old.count!==next.count||old.bars.length!==next.bars.length||old.grace!==next.grace)throw Error(timingError);
    for(let i=0;i<old.bars.length;i++){
      const a=old.bars[i],b=next.bars[i];
      if(!equal([a.number,a.implicit,a.meter,a.extent,a.barlines,a.initialShifts,a.shiftChanges],
                [b.number,b.implicit,b.meter,b.extent,b.barlines,b.initialShifts,b.shiftChanges])||
        !equal(a.events.map(eventTiming),b.events.map(eventTiming))||
        !equal(a.rests.map(restTiming),b.rests.map(restTiming)))throw Error(timingError);
      if(p!==entry.part)continue;
      const changes=[];
      for(let j=0;j<a.events.length;j++){
        const x=a.events[j],y=b.events[j],oldPitch=x.pitch+x.shift,newPitch=y.pitch+y.shift;
        if(oldPitch===newPitch||x.cue)continue;
        if(x.tied||y.tied||a.events.some((z,k)=>k!==j&&!z.cue&&z.staff===x.staff&&Math.abs(z.beat-x.beat)<.00001&&z.pitch+z.shift===oldPitch))throw Error(mappingError);
        changes.push({oldPitch,newPitch,event:x});
      }
      if(changes.length)soloChanges.set(i,changes);
    }
  }
  const sync=checkMap(entry.sync);
  const order=performanceOrder(after,sync);
  if(!soloChanges.size)return sync;
  const notes=sync.notes.map(n=>({...n})),used=new Set();
  for(let i=0;i<order.length;i++){
    const changes=soloChanges.get(order[i]);if(!changes)continue;
    const bar=sync.bars[i],end=sync.bars[i+1]?.at??sync.duration;
    const length=Number.isFinite(bar.length)&&bar.length>0?bar.length:Math.max(...before.map(p=>{
      const b=p.bars[order[i]];return b?(b.extent||b.meter[0]*4/b.meter[1]):0;
    }));
    const time=clockFor(sync,i,length);
    for(const {oldPitch,newPitch,event} of changes){
      const predicted=time(event.beat),duration=Math.max(.001,time(event.beat+event.duration)-predicted);
      // A small timing window and same original pitch are required. If in
      // doubt, refuse to change the follower's reference rather than guess.
      const tol=Math.min(.08,Math.max(.012,duration*.25));
      const candidates=[];
      for(let j=0;j<sync.notes.length;j++){
        const n=sync.notes[j];
        if(n.at>Math.min(end,predicted+tol)+.0001)break;
        if(n.at<Math.max(bar.at-.0001,predicted-tol)||n.at>=end||n.pitch!==oldPitch)continue;
        if(n.duration>duration+Math.max(.1,duration*.35))continue; // likely a tied or merged note
        candidates.push(j);
      }
      if(candidates.length!==1||used.has(candidates[0]))throw Error(mappingError);
      used.add(candidates[0]);notes[candidates[0]].pitch=newPitch;
    }
  }
  return checkMap({...sync,notes});
}
async function readOne(file){
  const docs=await readMusicFile(file);
  if(docs.length!==1)throw Error("Choose a single MusicXML movement.");
  return {root:docs[0].root,parts:ensembleParts(docs[0].root),doc:parseXML(docs[0].root.sourceXML)};
}
function makeFile(doc,name){
  const file=measureMXL(serialize(doc));
  return new File([file],name.replace(/\.(mxl|xml|musicxml)$/i,"")+"-edited.mxl",{type:file.type});
}
function download(data,name){
  const url=URL.createObjectURL(data),a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function options(select,items){select.replaceChildren();for(const [val,label] of items){const opt=document.createElement("option");opt.value=String(val);opt.textContent=label;select.append(opt);}}
// Caller provides the entry and an async save-copy callback. Nothing persists
// until the user selects Save edited rehearsal.
export async function openScoreEditor({entry,onSave}){
  if(!entry?.score||typeof onSave!=="function")throw Error("Open a matching saved score and recording first.");
  const original=await readOne(entry.score);
  let doc=original.doc,parts=partsDOM(doc),changed=false,busy=false;
  const performed=[...new Set(performanceOrder(original.parts,entry.sync))].sort((a,b)=>a-b);
  const d=document.createElement("dialog");d.setAttribute("aria-label","Edit score");
  d.style.cssText="width:min(720px,calc(100vw - 24px));max-height:90vh;overflow:auto;padding:0";
  d.innerHTML='<div class="modal-head"><h2>Edit score</h2><button class="icon-btn" data-close aria-label="Close score editor">×</button></div>'+
    '<div class="modal-body"><p>Correct existing notes in this rehearsal’s measures or import a revised MusicXML. The recording and measure timing stay intact; note corrections affect the displayed score, Follow me reference and synthesized parts, not the original accompaniment sound. Save a separate edited rehearsal to keep the original.</p>'+
    '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:12px">'+
    '<label class="field">Part<select data-part></select></label><label class="field">Measure<select data-measure></select></label><label class="field">Existing note<select data-note></select></label></div>'+
    '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(115px,1fr));gap:10px">'+
    '<label class="field">Written note<select data-step><option>C</option><option>D</option><option>E</option><option>F</option><option>G</option><option>A</option><option>B</option></select></label>'+
    '<label class="field">Pitch alteration<select data-alter><option value="-2">Double flat</option><option value="-1">Flat</option><option value="0">Natural</option><option value="1">Sharp</option><option value="2">Double sharp</option></select></label>'+
    '<label class="field">Octave<input type="number" min="0" max="9" step="1" data-octave></label>'+
    '<label class="field">Printed accidental<select data-accidental></select></label></div>'+
    '<div class="modal-actions left"><button class="btn" data-apply>Apply note correction</button><button class="btn" data-reset>Reset edits</button></div>'+
    '<hr><h3>Advanced score editing</h3><p>For slurs, dynamics and other notation, export XML to your notation editor, make corrections, then load the revised score. Changes to note lengths, rests, measure structure or repeats require realignment.</p>'+
    '<div class="modal-actions left"><button class="btn" data-export>Export MusicXML</button><button class="btn" data-import>Load revised score</button></div>'+
    '<input type="file" accept=".mxl,.xml,.musicxml" hidden data-input><p role="status" aria-live="polite" data-status></p>'+
    '<div class="modal-actions"><button class="btn" data-close>Cancel</button><button class="btn primary" data-save disabled>Save edited rehearsal</button></div></div>';
  document.body.append(d);
  const q=x=>d.querySelector("[data-"+x+"]");
  const controls=["part","measure","note","step","alter","octave","accidental","apply","reset","import","export","save"].map(q);
  const message=(s,failed=false)=>{q("status").textContent=s;q("status").style.color=failed?"#c44":"";};
  const notifyChanged=(s)=>{changed=true;q("save").disabled=false;message(s);};
  let currentNotes=[];
  function useBusy(flag){busy=flag;for(const el of controls)el.disabled=flag;if(!flag){q("save").disabled=!changed;updateNote();}}
  function accidentalOptions(alter,selected){
    const acc=["double-flat","flat","natural","sharp","double-sharp"][alter+2];
    options(q("accidental"),[["","Automatic"],[acc,"Show "+acc.replace("-"," ")]]);
    q("accidental").value=selected===acc?selected:"";
  }
  function updateNote(){
    const n=currentNotes[Number(q("note").value)],info=n&&noteInfo(n);
    for(const tag of ["step","alter","octave","accidental","apply"])q(tag).disabled=busy||!info;
    if(!info){q("octave").value="";return;}
    q("step").value=info.step;q("alter").value=String(info.alter);q("octave").value=info.octave;
    accidentalOptions(info.alter,info.accidental);
  }
  function updateNotes(selected=0){
    const p=parts[Number(q("part").value)],m=p?.measures[Number(q("measure").value)];
    currentNotes=kids(m?.node,"note").filter(n=>!!noteInfo(n));
    options(q("note"),currentNotes.length?currentNotes.map((n,i)=>{
      const info=noteInfo(n),type=value(n,"type");
      return [i,(i+1)+". "+pitchLabel(info)+(type?" · "+type:"")+" · staff "+info.staff+" / voice "+info.voice+(tied(n)?" · tied":"")];
    }):[["","No pitched notes"]]);
    if(currentNotes[selected])q("note").value=String(selected);
    updateNote();
  }
  function updateMeasures(selected=performed[0]){
    const p=parts[Number(q("part").value)];
    options(q("measure"),performed.filter(i=>p?.measures[i]).map(i=>[i,(p.measures[i].number||i+1)+" (bar "+(i+1)+")"]));
    if(performed.includes(selected)&&p?.measures[selected])q("measure").value=String(selected);
    updateNotes();
  }
  function updateParts(selected=entry.part){
    options(q("part"),parts.map((p,i)=>[i,p.name+(i===entry.part?" · solo":"")]));
    if(parts[selected])q("part").value=String(selected);
    updateMeasures();
  }
  q("part").onchange=()=>updateMeasures();q("measure").onchange=()=>updateNotes();q("note").onchange=updateNote;
  q("alter").onchange=()=>accidentalOptions(Number(q("alter").value),"");
  q("apply").onclick=()=>{
    const i=Number(q("note").value),n=currentNotes[i];
    try{setWrittenPitch(n,{step:q("step").value,alter:Number(q("alter").value),octave:Number(q("octave").value),accidental:q("accidental").value});
      updateNotes(i);notifyChanged("Correction applied to the score draft.");}catch(e){message(e.message,true);}
  };
  q("reset").onclick=()=>{doc=parseXML(original.root.sourceXML);parts=partsDOM(doc);changed=false;q("save").disabled=true;updateParts();message("Original score restored.");};
  q("export").onclick=()=>download(new Blob([serialize(doc)],{type:"application/xml"}),entry.score.name.replace(/\.(mxl|xml|musicxml)$/i,"")+"-edited.musicxml");
  q("import").onclick=()=>q("input").click();
  q("input").onchange=async()=>{
    const file=q("input").files?.[0];q("input").value="";if(!file)return;
    useBusy(true);message("Checking the revised score…");
    try{const revised=await readOne(file);validateScoreEdit(original.parts,revised.parts,entry);
      doc=revised.doc;parts=partsDOM(doc);updateParts();notifyChanged("Revised score loaded. Existing recording and measure timing remain unchanged.");
    }catch(e){message(e.message,true);}finally{useBusy(false);}
  };
  q("save").onclick=async()=>{
    if(busy||!changed)return;
    useBusy(true);message("Validating edits and saving a new rehearsal…");
    try{const score=makeFile(doc,entry.score.name),revised=await readOne(score),sync=validateScoreEdit(original.parts,revised.parts,entry);
      await onSave({...entry,score,sync});d.close();
    }catch(e){message(e.message,true);}finally{useBusy(false);}
  };
  d.querySelectorAll("[data-close]").forEach(b=>b.onclick=()=>{if(!busy)d.close();});
  d.addEventListener("cancel",e=>{if(busy)e.preventDefault();});d.addEventListener("close",()=>d.remove(),{once:true});
  updateParts();d.showModal();
  return d;
}

