import {openPdf} from "./pdf-read.js";
import {readMusicFile} from "./musicxml-file.js?v=page-range-1";
import {measureMXL} from "./musicxml-range.mjs?v=page-range-1";

const children=(n,name)=>(n?.children||[]).filter(c=>c.name===name);
const canonical=n=>[n.name,Object.entries(n.attrs||{}).sort(([a],[b])=>a.localeCompare(b)),n.text||"",...(n.children||[]).map(canonical)];
const signature=n=>JSON.stringify(canonical(n));
const categories={
  "Notes / rhythm":new Set(["pitch","duration","rest","chord","voice","staff","accidental","type","dot","time-modification","backup","forward","grace"]),
  "Slurs / ties / articulation":new Set(["slur","tie","tied","articulations","ornaments","fermata","technical"]),
  "Dynamics / tempo":new Set(["dynamics","wedge","metronome","sound","words"]),
  "Layout / beaming":new Set(["print","beam","stem","staff-layout","system-layout"]),
  "Key / meter / clefs / repeats":new Set(["attributes","barline"])
};
function collect(n,set,arr=[]){
  if(set.has(n.name))arr.push(signature(n));
  for(const c of n.children||[])collect(c,set,arr);
  return arr;
}
export function compareScores(a,b){
  if(a.name!=="score-partwise"||b.name!=="score-partwise")throw Error("Proofreading currently supports score-partwise MusicXML.");
  const old=children(a,"part"),next=children(b,"part");
  if(!old.length||old.length!==next.length||old.some((p,i)=>p.attrs.id!==next[i].attrs.id))throw Error("Candidate changed the number, order or IDs of the instrumental parts. It was not accepted.");
  const changes=[],counts=Object.fromEntries(Object.keys(categories).map(k=>[k,0]));
  for(let i=0;i<old.length;i++){
    const x=children(old[i],"measure"),y=children(next[i],"measure");
    if(x.length!==y.length||x.some((m,j)=>m.attrs.number!==y[j].attrs.number))throw Error("Candidate changed measure count or numbering in "+old[i].attrs.id+". It was not accepted.");
    for(let j=0;j<x.length;j++){
      if(signature(x[j])===signature(y[j]))continue;
      const kinds=[];
      for(const [label,set] of Object.entries(categories)){
        if(JSON.stringify(collect(x[j],set))!==JSON.stringify(collect(y[j],set))){counts[label]++;kinds.push(label);}
      }
      changes.push({part:old[i].attrs.id,measure:x[j].attrs.number||String(j+1),kinds:kinds.length?kinds:["Other notation / metadata"]});
    }
  }
  const metadataChanged=JSON.stringify((a.children||[]).filter(n=>n.name!=="part").map(canonical))!==JSON.stringify((b.children||[]).filter(n=>n.name!=="part").map(canonical));
  return {changes,counts,metadataChanged};
}
const prompt="Compare this original PDF with the existing MXL/MusicXML transcription. Correct only errors you can verify visually. Preserve all part IDs, measure numbers, order, key signatures, and instrument identities. Check pitches, rhythm, rests, slurs, ties, articulations, dynamics, hairpins, tempo, repeats, beams and page/system formatting. Do not invent missing markings or guess unreadable passages. Return the entire corrected score-partwise MusicXML file, not a patch. If the PDF does not match the draft, explain the mismatch. Do not add or remove parts or measures.";
const baseName=n=>(n||"score").split("/").pop().replace(/\.(mxl|musicxml|xml|pdf)$/i,"");
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);}
function base64(bytes){let s="";for(let i=0;i<bytes.length;i+=32768)s+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(s);}
export function mountProofreader(host,{entry,source,signal,local,onUse}){
  const $=id=>host.querySelector(id);
  const xml=entry.root.sourceXML;
  if(!xml||entry.root.name!=="score-partwise"){host.textContent="Proofreading requires score-partwise MusicXML.";return;}
  host.innerHTML='<details class="layout-option" open><summary><strong>Score postprocessor · proofread against original PDF</strong></summary><p>Compare the recognition result with the original printed score. AI can propose corrections to notes, rhythms, slurs, dynamics, tempo and layout. Always review the proposed changes. Nothing is automatically applied.</p>'+
    '<label class="field">Original PDF (replace if necessary)<input id="proof-pdf" type="file" accept=".pdf,application/pdf"></label><p id="proof-source" class="recognition-note"></p>'+
    '<div class="import-fields"><label class="field">First source PDF page<input id="proof-first" type="number" min="1" value="1"></label><label class="field">Last source PDF page<input id="proof-last" type="number" min="1" value="1"></label></div><p class="recognition-note">Choose exactly the pages corresponding to this movement or extracted measure block. The page numbers refer to the original PDF, not the enhanced copy.</p>'+
    '<div class="import-actions"><button type="button" class="btn" id="proof-source-save">Save matching PDF</button><button type="button" class="btn" id="proof-draft">Save recognition MXL</button></div>'+
    '<details><summary>Manual ChatGPT proofreading (or another AI)</summary><p>Attach both downloaded files in ChatGPT. Copy this prompt, then import the corrected result below.</p><textarea id="proof-prompt" rows="5" readonly></textarea><button type="button" class="btn" id="proof-copy">Copy prompt</button></details>'+
    (local?'<div class="layout-option"><h3>Automatic AI proofreading</h3><p>Sends the matching original PDF and MusicXML to the connected ChatGPT account. May consume usage or credits. No request is sent until you click Compare and correct.</p><div class="import-actions"><button type="button" class="btn" id="proof-login">Connect ChatGPT</button><button type="button" class="btn" id="proof-refresh">Refresh models</button></div><label class="field">Model<select id="proof-model"></select></label><button type="button" class="btn primary" id="proof-run" disabled>Compare and correct</button></div>':'')+
    '<label class="field">Import corrected MXL / MusicXML<input id="proof-result" type="file" accept=".mxl,.musicxml,.xml"></label><p id="proof-status" class="recognition-note" role="status" aria-live="polite"></p><button type="button" class="btn" id="proof-cancel" hidden>Cancel proofreading</button>'+
    '<div id="proof-review" hidden><h3>Proposed changes</h3><p id="proof-summary"></p><div id="proof-list"></div><p class="recognition-note">Structural checks are not proof of musical accuracy. Open the candidate in a notation editor to compare with the PDF. Some expression and formatting markings may not be rendered or played by Cadenza yet.</p><div class="import-actions"><button type="button" class="btn" id="proof-save">Save corrected MXL</button><button type="button" class="btn primary" id="proof-accept">Use corrected score</button><button type="button" class="btn" id="proof-discard">Discard candidate</button></div></div></details>';
  $("#proof-prompt").value=prompt;
  let pdf=source?.original||null,total=0,busy=false,candidate=null,models=false,request=null;
  const live=()=>!signal.aborted&&host.isConnected;
  const status=m=>{if(live())$("#proof-status").textContent=m;};
  const token=()=>document.querySelector('meta[name="score-engine-token"]')?.content||"";
  function refresh(){
    if(!live())return;
    for(const id of ["#proof-pdf","#proof-first","#proof-last","#proof-result","#proof-draft"])$(id).disabled=busy;
    $("#proof-source-save").disabled=busy||!total;
    $("#proof-cancel").hidden=!busy;
    for(const id of ["#proof-save","#proof-accept","#proof-discard"])$(id).disabled=busy;
    if(local){$("#proof-run").disabled=busy||!models||!total;$("#proof-login").disabled=busy;$("#proof-refresh").disabled=busy;$("#proof-model").disabled=busy;}
  }
  async function prepare(f,initial){
    pdf=f;total=0;candidate=null;$("#proof-review").hidden=true;refresh();
    if(!f){$("#proof-source").textContent="Attach the matching original score PDF.";return;}
    try{
      const p=await openPdf(f,signal);const n=p.doc.numPages;p.close();
      if(!live()||pdf!==f)return;
      total=n;$("#proof-first").max=$("#proof-last").max=n;
      $("#proof-first").value=Math.min(n,Math.max(1,initial?.first||1));
      $("#proof-last").value=Math.min(n,Math.max(Number($("#proof-first").value),initial?.last||n));
      $("#proof-source").textContent=f.name+" · "+n+" original pages";
      refresh();
    }catch(e){status(e.message);}
  }
  async function matchingPDF(){
    const first=Number($("#proof-first").value),last=Number($("#proof-last").value);
    if(!pdf||!Number.isInteger(first)||!Number.isInteger(last)||first<1||last<first||last>total)throw Error("Choose a valid matching PDF page range.");
    if(first===1&&last===total)return pdf;
    if(!local)throw Error("Save the matching pages in Preview first and attach that PDF.");
    const r=await fetch("/score-engine/pdf-pages",{method:"POST",signal:request?.signal||signal,body:pdf,headers:{"Content-Type":"application/pdf","X-Score-Token":token(),"X-First-Page":String(first),"X-Last-Page":String(last)}});
    if(!r.ok)throw Error((await r.json().catch(()=>({}))).error||"Could not extract matching pages.");
    return new File([await r.blob()],baseName(pdf.name)+"-pages-"+first+"-"+last+".pdf",{type:"application/pdf"});
  }
  async function showCandidate(f){
    const docs=await readMusicFile(f);
    if(!live()||request?.signal.aborted)return;
    if(docs.length!==1)throw Error("Candidate must contain one movement.");
    const diff=compareScores(entry.root,docs[0].root);
    candidate={file:new File([measureMXL(docs[0].root.sourceXML)],baseName(entry.name)+"-proofread.mxl",{type:"application/vnd.recordare.musicxml"}),entry:{...docs[0],name:baseName(entry.name)+"-proofread.mxl"}};
    $("#proof-summary").textContent=diff.changes.length+" changed part-measure entries. "+Object.entries(diff.counts).map(([k,n])=>k+": "+n).join(" · ")+(diff.metadataChanged?" · Score metadata also changed.":"");
    const list=$("#proof-list");list.replaceChildren();
    for(const c of diff.changes.slice(0,150)){const line=document.createElement("p");line.textContent=c.part+" · measure "+c.measure+": "+c.kinds.join(", ");list.append(line);}
    if(diff.changes.length>150){const line=document.createElement("p");line.textContent="Showing first 150 changed entries.";list.append(line);}
    $("#proof-review").hidden=false;status("Candidate passed part and measure structure checks. Review before accepting.");
  }
  const api=async(op,body={},headers={})=>{
    const r=await fetch("/ai-score/"+op,{method:"POST",signal:request?.signal||signal,headers:{"Content-Type":"application/json","X-Score-Token":token(),...headers},body:JSON.stringify(body)});
    const data=await r.json();if(!r.ok)throw Error(data.error||"AI proofreading failed.");return data;
  };
  async function run(fn){
    if(busy||!live())return;
    const controller=new AbortController();request=controller;busy=true;refresh();
    const abort=()=>controller.abort();signal.addEventListener("abort",abort,{once:true});
    const observer=typeof MutationObserver==="function"?new MutationObserver(()=>{if(!host.isConnected)abort();}):null;
    observer?.observe(document.body,{childList:true,subtree:true});
    try{await fn();}catch(e){status(controller.signal.aborted?"Canceled. No correction was applied.":e.message);}
    finally{observer?.disconnect();signal.removeEventListener("abort",abort);request=null;busy=false;refresh();}
  }
  $("#proof-cancel").onclick=()=>request?.abort();
  $("#proof-pdf").onchange=e=>{if(e.target.files[0])void prepare(e.target.files[0]);};
  $("#proof-draft").onclick=()=>download(measureMXL(xml),baseName(entry.name)+"-recognition.mxl");
  $("#proof-source-save").onclick=()=>run(async()=>{const f=await matchingPDF();if(live()&&!request?.signal.aborted)download(f,f.name);});
  $("#proof-copy").onclick=async()=>{try{await navigator.clipboard.writeText(prompt);status("Prompt copied.");}catch{$("#proof-prompt").select();status("Copy the selected prompt manually.");}};
  $("#proof-result").onchange=e=>{const f=e.target.files[0];if(f)void run(async()=>{candidate=null;$("#proof-review").hidden=true;await showCandidate(f);});};
  $("#proof-save").onclick=()=>{if(candidate)download(candidate.file,candidate.file.name);};
  $("#proof-accept").onclick=()=>{if(candidate&&live())onUse(candidate.entry,candidate.file);};
  $("#proof-discard").onclick=()=>{candidate=null;$("#proof-review").hidden=true;status("Candidate discarded. Recognition result unchanged.");};
  if(local){
    $("#proof-login").onclick=()=>{
      const tab=window.open("about:blank","_blank");if(tab)tab.opener=null;
      void run(async()=>{try{const r=await api("login"),url=new URL(r.url);if(url.origin!=="https://auth.openai.com")throw Error("Invalid login URL.");if(tab)tab.location.href=url.href;else window.location.href=url.href;status("Finish sign-in, then Refresh models.");}catch(e){tab?.close();throw e;}});
    };
    $("#proof-refresh").onclick=()=>run(async()=>{const state=await api("status");if(!state.allowed){models=false;throw Error("Connect an eligible ChatGPT account first.");}const r=await api("models");if(!live())return;$("#proof-model").replaceChildren(...r.models.map(m=>new Option(m.name,m.slug)));models=r.models.length>0;status("Choose a model and confirm the matching page range.");});
    $("#proof-run").onclick=()=>run(async()=>{
      candidate=null;$("#proof-review").hidden=true;
      const f=await matchingPDF();if(request?.signal.aborted)return;if(f.size>20*1024*1024)throw Error("Choose a smaller PDF (20 MiB maximum).");
      if(new TextEncoder().encode(xml).length>1500000)throw Error("Choose a shorter MusicXML passage (1.5 MB maximum).");
      if(!confirm("Send the matching original PDF and recognized MusicXML to ChatGPT for proofreading? This may consume plan usage or credits."))return;
      status("Comparing the score with the original PDF…");
      const data=await api("proofread",{pdf:base64(new Uint8Array(await f.arrayBuffer())),xml},{"X-Score-Model":$("#proof-model").value,"X-Score-Name":encodeURIComponent(baseName(entry.name)+"-proofread")});
      if(!live()||request?.signal.aborted)return;
      const bytes=Uint8Array.from(atob(data.mxl),c=>c.charCodeAt(0));
      await showCandidate(new File([bytes],baseName(entry.name)+"-proofread.mxl"));
      if(live())$("#proof-status").textContent+=" AI output saved in "+data.savedFolder;
    });
  }
  refresh();void prepare(pdf,source);
}
