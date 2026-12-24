import {auditRhythm,applyRhythmRepairs} from "./rhythm-check.mjs";
import {measureMXL} from "./musicxml-range.mjs?v=page-range-1";
import {readMusicFile} from "./musicxml-file.js?v=page-range-1";

const line=i=>i.name+" · measure "+i.measure+" (position "+i.position+")"+(i.staff?" · staff "+i.staff:"")+": "+i.message;
export function mountRhythmReview(host,{entry,signal,onUse}){
  const report=auditRhythm(entry.root);
  const $=s=>host.querySelector(s);
  const live=()=>host.isConnected&&!signal.aborted;
  const title=report.issues.length?report.issues.length+" rhythmic finding(s)":"No rhythmic inconsistencies found";
  host.innerHTML='<details class="layout-option rhythm-review"><summary><strong>Rhythmic consistency · '+title+'</strong></summary><p id="rhythm-summary" class="recognition-note"></p><p>Beat quantities are in quarter-note units. Chords count once in the time cursor; independent voices are combined by their time coverage. Partial measures and cross-staff notation may be legitimate. This check does not identify missing pitches.</p><div id="rhythm-findings" class="rhythm-findings" tabindex="0" aria-label="Rhythm findings"></div><div id="rhythm-repairs"></div><p id="rhythm-status" role="status" aria-live="polite" class="recognition-note"></p><div class="import-actions"><button type="button" class="btn" id="rhythm-copy">Copy findings for proofreading</button><button type="button" class="btn" id="rhythm-report">Save rhythm report</button></div></details>';
  const details=host.querySelector("details");
  // Keep the overview compact; the user expands the detailed findings.
  $("#rhythm-summary").textContent=report.checked+" metered part-measures checked · "+report.unmetered+" without known meter · "+report.irregular+" possible partial or special measures · "+report.repairs.length+" notation-supported repair candidate(s).";
  function para(parent,text){const p=document.createElement("p");p.textContent=text;parent.append(p);return p;}
  const findings=$("#rhythm-findings");
  if(!report.issues.length)para(findings,"No errors detected in the checks performed. This does not guarantee the notes are correct.");
  for(const i of report.issues.slice(0,150))para(findings,line(i));
  if(report.issues.length>150)para(findings,"Showing 150 findings. Save the full report for the rest.");
  for(const s of report.suggestions.slice(0,40))para(findings,s.name+" · measure "+s.measure+": Possible repairs (verify with PDF): "+s.options.join("; "));
  const text=["Rhythmic consistency report: "+entry.name,$("#rhythm-summary").textContent,...report.issues.map(line),...report.repairs.map(r=>r.name+" · measure "+r.measure+": "+r.description),...report.suggestions.map(r=>r.name+" · measure "+r.measure+": "+r.options.join("; "))].join("\n");
  const name=(entry.name||"score").split("/").pop().replace(/\.(mxl|xml|musicxml)$/i,"");
  const status=s=>{if(live())$("#rhythm-status").textContent=s;};
  function save(blob,filename){const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);}
  $("#rhythm-copy").onclick=async()=>{try{await navigator.clipboard.writeText(text);status("Rhythm findings copied. Paste into the proofreading prompt alongside the matching PDF and MXL.");}catch{status("Clipboard unavailable. Save the rhythm report instead.");}};
  $("#rhythm-report").onclick=()=>save(new Blob([text],{type:"text/plain;charset=utf-8"}),name+"-rhythm-report.txt");
  if(!report.repairs.length||entry.root.name!=="score-partwise")return report;
  const box=$("#rhythm-repairs");
  const heading=document.createElement("h3");heading.textContent="Encoding repairs (review before applying)";box.append(heading);
  para(box,"These changes reconcile the encoded durations with the note values already written in the XML and the meter. They do not prove what was printed in the PDF. Check the listed measures.");
  const choices=[];
  for(const [i,r] of report.repairs.entries()){
    const label=document.createElement("label"),input=document.createElement("input");input.type="checkbox";input.value=String(i);input.checked=false;
    label.className="note-tie";label.append(input,document.createTextNode(" "+r.name+" · measure "+r.measure+": "+r.description));box.append(label);choices.push(input);
  }
  const actions=document.createElement("div");actions.className="import-actions";box.append(actions);
  function button(text,action){const b=document.createElement("button");b.type="button";b.className="btn";b.textContent=text;b.onclick=action;actions.append(b);return b;}
  button("Select all",()=>{for(const c of choices)c.checked=true;});
  let busy=false;
  async function repaired(download){
    if(busy||!live())return;
    const selected=choices.filter(c=>c.checked).map(c=>report.repairs[Number(c.value)]);
    if(!selected.length){status("Select one or more encoding repairs.");return;}
    busy=true;
    try{
      const xml=applyRhythmRepairs(entry.root,selected),f=new File([measureMXL(xml)],name+"-rhythm-repaired.mxl",{type:"application/vnd.recordare.musicxml"});
      const docs=await readMusicFile(f);if(!live())return;
      if(docs.length!==1)throw Error("Repaired file must contain one movement.");
      const next=auditRhythm(docs[0].root);
      const key=i=>i.partIndex+":"+i.measureIndex+":"+i.kind+":"+i.message;
      const oldKeys=new Set(report.issues.map(key));
      if(next.issues.some(i=>!oldKeys.has(key(i))))throw Error("Repair introduced a new rhythmic finding. No changes applied.");
      if(next.repairs.some(r=>selected.some(s=>s.partIndex===r.partIndex&&s.measureIndex===r.measureIndex)))throw Error("A selected repair did not resolve the inconsistency.");
      if(download){save(f,f.name);status("Saved repaired copy. Original unchanged. "+next.issues.length+" finding(s) remain.");}
      else onUse({...docs[0],name:f.name},f);
    }catch(e){status(e.message);}
    finally{busy=false;}
  }
  button("Save repaired MXL",()=>repaired(true));
  button("Use selected repairs",()=>repaired(false)).classList.add("primary");
  return report;
}
