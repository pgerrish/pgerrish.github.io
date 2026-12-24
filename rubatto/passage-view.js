import {openPdf} from "./pdf-read.js";
import {createScoreScroll} from "./passage-scroll.mjs?v=page-preview-1";

// Only complete PDF pages. Never draw or rasterize the score during extraction.
export async function mountPassage(root,{file,signal,local,reader="slow",initial=null,onRead,onBack}){
  const $=id=>root.querySelector(id);
  root.innerHTML='<div class="page-head"><div><h1>Choose PDF pages</h1><p id="pdf-name"></p></div></div>'+
    '<form class="import-card" id="page-range-form"><h2>Page range</h2><p>Choose the first and last physical PDF pages, inclusive. Complete pages retain their original notation and resolution. Choose the exact measures after MusicXML import.</p>'+
    '<div class="import-fields"><label class="field">First PDF page<input type="number" id="pdf-first" min="1" required value="1"></label><label class="field">Last PDF page<input type="number" id="pdf-last" min="1" required value="1"></label></div>'+
    '<p class="recognition-note" id="pdf-count">Checking the PDF…</p>'+
    '<label class="field">Reader<select id="pdf-reader">'+(local?'<option value="slow">Slow / accurate (Audiveris)</option><option value="oemer">Oemer (local neural OMR)</option>':'')+'<option value="fast">Faster / less accurate (Rubatto)</option><option value="ai">AI reader (charges may apply)</option></select></label>'+
    (local?'<fieldset id="digitizer-options" class="digitizer-options"><legend>Score Digitizer — Input preparation</legend><label class="digitizer-toggle"><input type="checkbox" id="digitizer-enabled"> Digitize / enhance before reading</label><div id="digitizer-settings" hidden><p class="recognition-note">For faded, yellowed or skewed scans. Clean digital scores are best read unchanged.</p><div class="passage-toolbar"><label><input type="checkbox" id="digitizer-straighten" checked> Straighten staves</label><label><input type="checkbox" id="digitizer-shadows" checked> Remove shadows / discoloration</label><label><input type="checkbox" id="digitizer-resolution" checked> Optimize staff resolution</label></div><label class="field">Cleanup strength <output id="digitizer-strength-label">45%</output><input type="range" id="digitizer-strength" min="0" max="100" value="45"></label><div class="import-actions"><button type="button" class="btn" id="digitizer-preview">Preview enhanced page</button><button type="button" class="btn" id="digitizer-save">Save enhanced PDF</button></div><p id="digitizer-note" class="recognition-note" role="status"></p><div id="digitizer-comparison" class="digitizer-comparison" hidden><figure><figcaption>Original</figcaption><img id="digitizer-before" alt="Original selected PDF page"></figure><figure><figcaption>Enhanced</figcaption><img id="digitizer-after" alt="Enhanced selected PDF page"></figure></div></div></fieldset>':'')+
    '<p id="pdf-status" class="recognition-note" role="status" aria-live="polite"></p><div class="import-actions"><button type="button" class="btn" id="pdf-back">Choose another file</button><button type="button" class="btn" id="pdf-save">Save selected PDF</button><button class="btn primary" id="pdf-read">Read pages</button></div></form>'+
    '<section class="import-card pdf-range-preview"><h2>Original PDF preview</h2><p>Scroll through the complete score to find the pages you want. The preview does not change the PDF sent to the reader.</p><div class="passage-toolbar"><label>Go to page <input type="number" id="pdf-jump" min="1" value="1"></label><button type="button" class="btn" id="pdf-go">Go</button><span id="pdf-visible" role="status"></span><button type="button" class="btn" id="pdf-use-first">Use visible page as first</button><button type="button" class="btn" id="pdf-use-last">Use visible page as last</button></div><div id="pdf-preview-status" class="recognition-note" role="status"></div><div id="pdf-preview-scroll" class="score-scroll" tabindex="0" aria-label="Scrollable original PDF preview"></div></section>';
  $("#pdf-name").textContent=file.name;
  $("#pdf-reader").value=(reader==="slow"||reader==="oemer")&&!local?"fast":reader;
  let total=0,busy=true,previewHandle=null,viewer=null,visiblePage=1,digitized=null,previewURLs=[];
  const clearComparison=()=>{for(const url of previewURLs)URL.revokeObjectURL(url);previewURLs=[];if(local&&$("#digitizer-comparison"))$("#digitizer-comparison").hidden=true;};
  const clearDigitized=()=>{digitized=null;clearComparison();if(local)$("#digitizer-note").textContent="";};
  const previewStatus=message=>{if(!signal.aborted)$("#pdf-preview-status").textContent=message;};
  signal.addEventListener("abort",()=>{clearComparison();previewHandle?.close();previewHandle=null;},{once:true});
  const status=message=>{if(!signal.aborted)$("#pdf-status").textContent=message;};
  function refresh(){
    for(const id of ["#pdf-first","#pdf-last","#pdf-reader","#pdf-read","#pdf-save"])$(id).disabled=busy||!total;
    if(!local)$("#pdf-save").disabled=true;
    if(local){const enabled=$("#digitizer-enabled").checked;$("#digitizer-options").hidden=false;$("#digitizer-settings").hidden=!enabled;for(const id of ["#digitizer-enabled","#digitizer-straighten","#digitizer-shadows","#digitizer-resolution","#digitizer-strength","#digitizer-preview","#digitizer-save"])$(id).disabled=busy||!total; }
    for(const id of ["#pdf-jump","#pdf-go","#pdf-use-first","#pdf-use-last"])$(id).disabled=busy||!viewer;
  }
  function range(){
    const first=Number($("#pdf-first").value),last=Number($("#pdf-last").value);
    if(!Number.isInteger(first)||!Number.isInteger(last)||first<1||last<first||last>total)throw Error("Enter a valid inclusive range of PDF pages.");
    return {first,last};
  }
  async function subset(first,last){
    if(first===1&&last===total)return file;
    if(!local)throw Error("To extract a PDF page range without rasterizing, use the local Rubatto server, or save those pages in Preview and import the new PDF.");
    status("Extracting original PDF pages "+first+"–"+last+"…");
    const r=await fetch("/score-engine/pdf-pages",{method:"POST",body:file,signal,headers:{"Content-Type":"application/pdf","X-Score-Token":document.querySelector('meta[name="score-engine-token"]')?.content||"","X-First-Page":String(first),"X-Last-Page":String(last)}});
    if(!r.ok){const err=await r.json().catch(()=>({}));throw Error(err.error||"Page extraction failed. Restart the local Rubatto server.");}
    const blob=await r.blob();
    const selected=new File([blob],file.name.replace(/\.pdf$/i,"")+"-pages-"+first+"-"+last+".pdf",{type:"application/pdf"});
    const check=await openPdf(selected,signal);
    try{if(check.doc.numPages!==last-first+1)throw Error("The extracted PDF contains the wrong number of pages.");}
    finally{check.close();}
    return selected;
  }

  function digitizerSettings(){
    return {strength:Number($("#digitizer-strength").value),straighten:$("#digitizer-straighten").checked,shadows:$("#digitizer-shadows").checked,resolution:$("#digitizer-resolution").checked};
  }
  async function enhance(first,last,preview=false){
    const opt=digitizerSettings(),key=JSON.stringify({first,last,...opt});
    if(!preview&&digitized?.key===key)return digitized.file;
    const note=msg=>{if(!signal.aborted)$("#digitizer-note").textContent=msg;};
    note("Enhancing complete PDF pages locally…");
    const token=document.querySelector('meta[name="score-engine-token"]')?.content||"";
    const start=Date.now();
    let finished=false;
    const timer=setInterval(async()=>{
      try{
        const r=await fetch("/score-engine/progress",{signal,headers:{"X-Score-Token":token},cache:"no-store"});
        const p=(await r.json()).progress;
        if(finished||signal.aborted)return;
        const seconds=Math.floor((Date.now()-start)/1000);
        note("Digitizing · "+(p?.completed||0)+" of "+(last-first+1)+" pages · "+seconds+" s"+(p?.message?" · "+p.message:""));
      }catch{}
    },1000);
    try{
      const r=await fetch("/score-engine/digitize",{method:"POST",body:file,signal,headers:{
        "Content-Type":"application/pdf","X-Score-Token":token,"X-First-Page":String(first),"X-Last-Page":String(last),
        "X-Score-Name":encodeURIComponent(file.name),"X-Digitize-Strength":String(opt.strength),"X-Digitize-Straighten":opt.straighten?"1":"0","X-Digitize-Shadows":opt.shadows?"1":"0","X-Digitize-Resolution":opt.resolution?"1":"0","X-Digitize-Preview":preview?"1":"0"}});
      if(!r.ok){const err=await r.json().catch(()=>({}));throw Error(err.error||"Digitizer unavailable. Restart the local Rubatto server.");}
      const name=decodeURIComponent(r.headers.get("X-Digitized-Name")||"digitized.pdf");
      const saved=decodeURIComponent(r.headers.get("X-Digitized-Path")||"");
      const result=new File([await r.blob()],name,{type:"application/pdf"});
      const check=await openPdf(result,signal);
      try{if(check.doc.numPages!==last-first+1)throw Error("Enhanced PDF page count mismatch.");}finally{check.close();}
      if(!preview)digitized={key,file:result,saved};
      note(preview?"Preview ready. No original score has been changed.":saved?"Enhanced PDF saved in "+saved:"Enhanced PDF ready.");
      return result;
    }finally{finished=true;clearInterval(timer);}
  }
  async function renderImage(doc,n){
    const page=await doc.getPage(n),canvas=document.createElement("canvas");
    let task,stop;
    try{
      if(signal.aborted)throw new DOMException("Preview canceled","AbortError");
      const size=page.getViewport({scale:1}),viewport=page.getViewport({scale:Math.min(1500/size.width,2250/size.height)});
      canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
      task=page.render({canvas,canvasContext:canvas.getContext("2d"),viewport,background:"#ffffff"});
      stop=()=>task.cancel();signal.addEventListener("abort",stop,{once:true});
      await task.promise;
      const width=canvas.width,height=canvas.height;
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
      if(!blob)throw Error("Could not render preview.");
      return {blob,width,height};
    }finally{
      if(stop)signal.removeEventListener("abort",stop);
      page.cleanup();canvas.width=canvas.height=0;
    }
  }
  function downloadPDF(selected){
    const url=URL.createObjectURL(selected),a=document.createElement("a");a.href=url;a.download=selected.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
  }
  async function previewDigitized(){
    if(busy||!previewHandle)return;
    try{
      const {first,last}=range(),n=Math.max(first,Math.min(last,visiblePage));
      busy=true;refresh();clearComparison();
      const selected=await enhance(n,n,true);
      const enhanced=await openPdf(selected,signal);
      try{
        const before=await renderImage(previewHandle.doc,n),after=await renderImage(enhanced.doc,1);
        if(signal.aborted)return;
        previewURLs=[URL.createObjectURL(before.blob),URL.createObjectURL(after.blob)];
        $("#digitizer-before").src=previewURLs[0];$("#digitizer-after").src=previewURLs[1];$("#digitizer-comparison").hidden=false;
        $("#digitizer-note").textContent="Original PDF page "+n+" · compare notation before reading.";
      }finally{enhanced.close();}
    }catch(e){if(!signal.aborted)$("#digitizer-note").textContent=e.message;}
    finally{if(!signal.aborted){busy=false;refresh();}}
  }
  async function saveDigitized(){
    if(busy)return;
    try{
      const {first,last}=range();busy=true;refresh();
      const selected=await enhance(first,last);
      if(!signal.aborted){downloadPDF(selected);$("#digitizer-note").textContent="Saved "+selected.name+" to Downloads; permanent copy: "+(digitized?.saved||"local exports");}
    }catch(e){if(!signal.aborted)$("#digitizer-note").textContent=e.message;}
    finally{if(!signal.aborted){busy=false;refresh();}}
  }

  async function submit(download){
    if(busy||!total)return;
    let handedOff=false;
    try{
      const {first,last}=range(),method=$("#pdf-reader").value;
      busy=true;refresh();
      // The built-in reader can use its native page range directly, even on
      // the public static site. Other readers receive a whole-page PDF subset.
      const enhanced=!download&&local&&$("#digitizer-enabled").checked;
      const direct=method==="fast"&&!download&&!enhanced;
      const selected=enhanced?await enhance(first,last):direct?file:await subset(first,last);
      if(signal.aborted)return;
      if(download){
        downloadPDF(selected);
        status("Saved "+selected.name+" to your browser’s download directory.");
      }else{
        handedOff=true;
        onRead(selected,method,{original:file,first,last,state:{first,last},enhanced,directRange:direct?{first,last}:null});
      }
    }catch(e){status(e.message);}
    finally{if(!signal.aborted&&!handedOff){busy=false;refresh();}}
  }
  $("#page-range-form").onsubmit=e=>{e.preventDefault();void submit(false);};
  $("#pdf-save").onclick=()=>submit(true);
  $("#pdf-back").onclick=onBack;
  $("#pdf-reader").onchange=refresh;
  if(local){
    $("#digitizer-enabled").onchange=()=>{clearDigitized();refresh();};
    $("#digitizer-strength").oninput=()=>{$("#digitizer-strength-label").textContent=$("#digitizer-strength").value+"%";clearDigitized();};
    for(const id of ["#digitizer-straighten","#digitizer-shadows","#digitizer-resolution","#pdf-first","#pdf-last"])$(id).onchange=clearDigitized;
    $("#digitizer-preview").onclick=previewDigitized;$("#digitizer-save").onclick=saveDigitized;
  }
  refresh();
  try{
    const opened=await openPdf(file,signal);
    if(signal.aborted){opened.close();return;}
    previewHandle=opened;total=opened.doc.numPages;
    if(signal.aborted)return;
    $("#pdf-first").max=$("#pdf-last").max=total;
    const first=Math.min(total,Math.max(1,Number(initial?.first)||1));
    $("#pdf-first").value=first;$("#pdf-last").value=Math.min(total,Math.max(first,Number(initial?.last)||total));
    $("#pdf-count").textContent=total+" PDF pages. Page numbers are physical PDF positions, not printed page numbers.";
    busy=false;refresh();
    if(!local)status("The public site supports native page ranges for the built-in reader. To extract pages for AI, use the local server or a PDF saved from Preview.");
    // Preview rendering is entirely separate from the original file and
    // the native whole-page extraction endpoint.
    try{
      const doc=opened.doc;
      const firstPage=await doc.getPage(1),box=firstPage.getViewport({scale:1});firstPage.cleanup();
      if(signal.aborted)return;
      const pageImage=n=>renderImage(doc,n);
      const jump=()=>{
        if(!viewer||busy)return;
        const n=Math.min(total,Math.max(1,Math.round(Number($("#pdf-jump").value))||1));
        $("#pdf-jump").value=n;viewer.jump(n);
      };
      $("#pdf-jump").max=total;
      $("#pdf-go").onclick=jump;
      $("#pdf-jump").onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();jump();}};
      $("#pdf-use-first").onclick=()=>{
        $("#pdf-first").value=visiblePage;
        if(Number($("#pdf-last").value)<visiblePage)$("#pdf-last").value=visiblePage;
        clearDigitized();status("First PDF page set to "+visiblePage+".");
      };
      $("#pdf-use-last").onclick=()=>{
        $("#pdf-last").value=visiblePage;
        if(Number($("#pdf-first").value)>visiblePage)$("#pdf-first").value=visiblePage;
        clearDigitized();status("Last PDF page set to "+visiblePage+".");
      };
      viewer=createScoreScroll({host:$("#pdf-preview-scroll"),count:total,aspect:box.width/box.height,signal,renderPage:pageImage,
        onPage:n=>{visiblePage=n;$("#pdf-visible").textContent="Viewing page "+n+" of "+total;if(document.activeElement!==$("#pdf-jump"))$("#pdf-jump").value=n;},
        onError:(n,e)=>previewStatus("Preview page "+n+": "+e.message)});
      refresh();viewer.jump(first);
    }catch(e){previewStatus("PDF preview unavailable: "+e.message);}
  }catch(e){status(e.message);}
}
