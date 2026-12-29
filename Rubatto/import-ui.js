import {compareFile,guidePlan,replaceGuideNote} from "./reference-import.js";
import {engrave} from "./notation.js";
import {shiftedFifths,timeline} from "./music.js";
import {icon} from "./icons.js";
import {escapeHtml as esc} from "./dialogs.js";
import {openPdf,readPages,inspectPage,renderAIPageImages} from "./pdf-read.js";
import {mountPassage} from "./passage-view.js?v=proofread-1";


import {measureLabels,extractMeasureXML,measureMXL} from "./musicxml-range.mjs?v=page-range-1";
import {parts,partNames,keyNames,clefBottom,noteText,parseLine,soundingLine,buildImportedBar,buildImportedScore,settingsFor,saveImport,importedReview} from "./import-score.js";

const meterOptions=[[2,4],[3,4],[4,4],[2,2],[3,2],[6,8],[9,8],[12,8],[3,8],[5,4],[7,8]];
const shown = n=>String(Math.round(n*1000)/1000);
function selectedOptions(values,current,label=v=>v){
  return values.map(v=>`<option value="${esc(v)}" ${String(v)===String(current)?"selected":""}>${esc(label(v))}</option>`).join("");
}
function pdfNote(text){return `<p class="import-feedback" role="alert">${esc(text)}</p>`;}
function initialText(m,s) {
  const fifths=m.fifths??s.fifths,soloKey=s.soloShift?shiftedFifths(fifths,-s.soloShift):fifths;
  return Object.fromEntries(parts.map(p=>[p,noteText(m.raw[p],s.clefs[p],p==="solo"?soloKey:fifths,p==="solo"?s.soloShift:0)]));
}
export function mountImport(root,{id,notify,onSave,sound}){
  let active=true,job=new AbortController(),opened=null,file=null,draft=null,settings=null,measure=0,listenToken=0,working=false,preview=null,firstPage=1,lastPage=1;
  const $=s=>root.querySelector(s);
  const heading=(title,sub)=>`<div class="page-head"><div><h1>${title}</h1><p>${sub}</p></div></div>`;
  const error=e=>{if(active && e.name!=="AbortError"){const el=$("#import-error");if(el){el.textContent=e.message;el.hidden=false;el.focus();}else notify(e.message);}};
  const errorBox='<p id="import-error" class="import-feedback" tabindex="-1" role="alert" hidden></p>';
  function hush(){listenToken++;sound.hush();}

  let referenceFile=null,referenceUrl="",scope="ensemble",audioJob=null,guideMessage="";
  function selectAudio(f){
    audioJob?.abort();audioJob=null;
    if(referenceUrl)URL.revokeObjectURL(referenceUrl);
    referenceFile=f;referenceUrl=f?URL.createObjectURL(f):"";guideMessage="";
  }
  function referenceFields(){
    return '<label class="field">Reference recording (optional MP3)<input id="reference-file" type="file" accept=".mp3,audio/mpeg,audio/mp3"></label>'+
      select("Recording contains","scope",selectedOptions(["ensemble","solo","piano"],scope,v=>({ensemble:"Solo and piano",solo:"Solo only",piano:"Piano only"})[v]));
  }
  function bindAudioFields(){
    $("#reference-file").onchange=e=>{if(e.target.files[0])selectAudio(e.target.files[0]);if(draft)drawGuide();};
    $("#imp-scope").onchange=e=>{scope=e.target.value;audioJob?.abort();audioJob=null;if(draft)drawGuide();};
  }
  async function analyzeReference(){
    if(!referenceFile||!draft)return;
    try{commitMeasure();}catch(e){error(e);return;}
    audioJob?.abort();const controller=new AbortController();audioJob=controller;
    const recording=referenceFile,mode=scope;
    guideMessage="Decoding recording…";drawGuide();
    try{
      const result=await compareFile(recording,guidePlan(draft.measures,mode),controller.signal,f=>{
        if(active&&!controller.signal.aborted&&$("#guide-status"))$("#guide-status").textContent=f===1?"Aligning the performance to the score…":"Reading pitches · "+Math.round(f*100)+"%";
      });
      if(!active||controller.signal.aborted)return;
      draft.guide={...result,name:recording.name,scope:mode};
      guideMessage="";
    }catch(e){if(active&&!controller.signal.aborted)guideMessage=e.message+" You can continue reviewing the score.";}
    finally{if(active&&audioJob===controller){audioJob=null;drawGuide();}}
  }
  function drawGuide(){
    const box=$("#guide-box");if(!box)return;
    const g=draft.guide,changes=g?.changes||[];
    const status=guideMessage||(g?(g.matched?g.checked+" notes checked. "+(changes.length?changes.length+" suggested accidental "+(changes.length===1?"correction.":"corrections."):"No clear accidental corrections."):
      "The recording could not be matched confidently to this passage."):"");
    box.innerHTML='<h2>Reference recording</h2><p>Compare the printed pitches with a performance of the same passage. The audio stays in this browser.</p><div class="import-fields">'+referenceFields()+'</div>'+
      (referenceFile?'<p>'+esc(referenceFile.name)+'</p>':'')+
      '<div class="import-actions">'+(audioJob?'<button class="btn" id="cancel-guide">Cancel analysis</button>':referenceFile?'<button class="btn" id="analyze-guide">Check accidentals with recording</button>':'')+'</div>'+
      '<p id="guide-status" role="status">'+esc(status)+'</p>'+
      (g?'<p class="recognition-note">Pitch comparison · '+esc(g.name)+'</p>':'')+
      (changes.length?'<div class="guide-list">'+changes.map((c,i)=>'<div><button class="text-btn" data-guide-bar="'+i+'">Measure '+(c.bar+1)+'</button> · '+esc(partNames[c.part])+' · beat '+shown(c.beat+1)+' · <strong>'+esc(c.from)+' → '+esc(c.to)+'</strong> <button class="btn" data-guide-change="'+i+'">'+(c.applied?"Undo":"Apply")+'</button></div>').join("")+'</div>':'')+
      (referenceUrl?'<audio controls preload="metadata" aria-label="Reference recording playback"></audio>':'');
    bindAudioFields();
    if(referenceUrl){const player=box.querySelector("audio");player.src=referenceUrl;}
    if($("#analyze-guide"))$("#analyze-guide").onclick=analyzeReference;
    if($("#cancel-guide"))$("#cancel-guide").onclick=()=>{audioJob?.abort();audioJob=null;guideMessage="Analysis cancelled.";drawGuide();};
    for(const btn of box.querySelectorAll("[data-guide-bar]"))btn.onclick=()=>{
      try{commitMeasure();hush();const c=changes[+btn.dataset.guideBar];measure=c.bar;drawMeasure();
        const player=box.querySelector("audio");if(player&&referenceFile?.name===g.name)player.currentTime=Math.max(0,c.seconds-.15);
        $("#measure-body").scrollIntoView({block:"nearest"});}catch(e){error(e);}
    };
    for(const btn of box.querySelectorAll("[data-guide-change]"))btn.onclick=()=>{
      try{commitMeasure();const c=changes[+btn.dataset.guideChange];
        if(!replaceGuideNote(draft.measures[c.bar],c,!!c.applied))throw Error("This note has been edited. Compare the recording again to update its suggestion.");
        c.applied=!c.applied;measure=c.bar;hush();drawMeasure();drawGuide();
      }catch(e){error(e);}
    };
  }
  const scoreToken=()=>document.querySelector('meta[name="score-engine-token"]')?.content;
  function choose(message=""){
    returnToPostprocessing=null;
    savedAudiverisFolder="";savedAIRepair=null;proofSource=null;job.abort();job=new AbortController();opened?.close();opened=null;draft=null;selectAudio(null);
    root.innerHTML=heading("Import a score","Rehearse solo and piano, or bring in a string trio or quartet.")+
      `<section class="import-card import-choice"><div class="import-icon">${icon("book",27)}</div><h2>Import MusicXML</h2>
      <p>Export the full score from MuseScore or another notation editor as MusicXML or MXL. For scanned solo-and-piano scores, you can also use Audiveris to transcribe the PDF first.</p>
      <div class="import-buttons"><label class="btn primary file-button">Choose MusicXML or MXL<input type="file" accept=".musicxml,.mxl,.xml,application/vnd.recordare.musicxml+xml,application/vnd.recordare.musicxml" id="xml-file"></label>
      <button class="btn" id="xml-example">Try an Audiveris example</button></div><span class="file-hint">or drop your score here</span>
      <a class="audiveris-link" href="https://github.com/Audiveris/audiveris/releases/latest" target="_blank" rel="noopener">Download Audiveris</a></section>
      <section class="import-card pdf-readers"><h2>Read PDF score</h2>
      <div class="pdf-reader-grid"><div><p class="pdf-reader-caption">Locally processed:</p>
      <div class="pdf-reader-buttons">
      ${scoreToken()?'<label class="btn primary file-button">Slow / accurate<input type="file" accept=".pdf,.png,.jpg,.jpeg,.tif,.tiff" id="audiveris-file"></label>':'<button type="button" class="btn" id="audiveris-unavailable">Slow / accurate</button>'}
      <label class="btn file-button">Faster / less accurate<input type="file" accept="application/pdf,.pdf" id="pdf-file"></label>
      ${scoreToken()?'<label class="btn file-button">Oemer<input type="file" accept="application/pdf,.pdf" id="oemer-file"></label>':'<button type="button" class="btn" id="oemer-unavailable">Oemer</button>'}</div>
      <p class="pdf-reader-note">Audiveris or Rubatto’s built-in reader, respectively. Oemer uses local neural recognition.</p></div>
      <div class="pdf-reader-ai"><p class="pdf-reader-caption">Cloud processed:</p><label class="btn file-button">AI reader (charges may apply)<input type="file" accept=".pdf,application/pdf" id="ai-reader"></label>
      <p class="pdf-reader-note">ChatGPT · experimental transcription</p></div></div></section>
      <p class="local-note">${icon("info",15)} Local readers and reference recordings stay on this device. The AI reader sends a score only when you explicitly submit it.</p>${message?pdfNote(message):""}${errorBox}`;
    $("#xml-file").onchange=e=>{if(e.target.files[0])open(e.target.files[0]);};
    $("#pdf-file").onchange=e=>{if(e.target.files[0])selectPassage(e.target.files[0],"fast");};
    if($("#oemer-file"))$("#oemer-file").onchange=e=>{if(e.target.files[0])selectPassage(e.target.files[0],"oemer");};
    if($("#oemer-unavailable"))$("#oemer-unavailable").onclick=()=>choose("Oemer runs on your Mac. Start Rubatto with the local server and install Oemer using bash studio/tools/install-oemer.sh.");
    const audiverisInput=$("#audiveris-file");
    if(audiverisInput)audiverisInput.onchange=e=>{const f=e.target.files[0];if(f){if(/\.pdf$/i.test(f.name)||f.type==="application/pdf")selectPassage(f,"slow");else openAudiveris(f);}};
    if($("#audiveris-unavailable"))$("#audiveris-unavailable").onclick=()=>choose("Slow / accurate uses Audiveris on your computer. Start the local Rubatto ScoreEngine preview, or import an MXL exported by Audiveris.");
    $("#ai-reader").onchange=e=>{if(e.target.files[0])selectPassage(e.target.files[0],"ai");};
    $("#xml-example").onclick=async e=>{
      const button=e.currentTarget,signal=job.signal;button.disabled=true;
      try{
        const response=await fetch("./assets/courtyard-air.mxl",{signal});
        if(!response.ok)throw Error("The example could not be loaded.");
        const blob=await response.blob();
        if(active&&!signal.aborted)open(new File([blob],"Courtyard Air.mxl"));
      }catch(err){if(active&&!signal.aborted){button.disabled=false;error(err);}}
    };
    for(const drop of root.querySelectorAll(".import-choice,.pdf-readers")){
      drop.ondragover=e=>{e.preventDefault();drop.classList.add("drag");};
      drop.ondragleave=()=>drop.classList.remove("drag");
      drop.ondrop=e=>{e.preventDefault();drop.classList.remove("drag");if(e.dataTransfer.files[0]){const f=e.dataTransfer.files[0];if(/\.pdf$/i.test(f.name)||f.type==="application/pdf")selectPassage(f,scoreToken()?"slow":"fast");else if(drop.classList.contains("pdf-readers")&&scoreToken()&&/\.(png|jpe?g|tiff?)$/i.test(f.name))openAudiveris(f);else open(f);}};
    }
  }
  function selectPassage(f,reader="slow",initial=null){
    returnToPostprocessing=null;
    job.abort();job=new AbortController();opened?.close();opened=null;draft=null;selectAudio(null);
    savedAudiverisFolder="";savedAIRepair=null;proofSource=null;
    const signal=job.signal;
    void mountPassage(root,{file:f,signal,local:!!scoreToken(),reader,initial,onBack:()=>{job.abort();choose();},onRead:(selected,method,selection)=>{
      if(!active||signal.aborted)return;
      proofSource={original:selection.original,first:selection.first,last:selection.last};
      if(method==="slow"||method==="oemer")void openAudiveris(selected,method==="oemer"?"Oemer":"Audiveris");
      else if(method==="fast")void open(selected,true,selection.directRange);
      else showAIReader(selected,selection);
    }});
  }
  const aiPrompt="Please transcribe the attached printed sheet music into complete, valid MusicXML 4.0 (score-partwise). Read the visible notation, not merely extracted text. Preserve separate instrument parts, piano staves, pitches, rhythms, rests, accidentals, key and time signatures, clefs, transpositions, ties, repeats, endings and measure numbers. Do not invent missing notes. Return a downloadable .mxl file (or .musicxml if compression is unavailable). If the score is too long, tell me and transcribe separate movements, preserving their order. Check that each measure has the correct rhythmic duration before exporting.";
  function showAIReader(selectedFile=null,selection=null){
    job.abort();job=new AbortController();const signal=job.signal;
    root.innerHTML=heading("AI reader","Experimental score transcription with ChatGPT.")+
      '<section class="import-card ai-score-card"><h2>Use ChatGPT in your browser</h2><p>Free accounts may be used within their limits. Open ChatGPT, sign in if needed, attach the score, and paste the prepared prompt. For scans, attach page images if PDF visuals are unavailable. Download the returned MXL or MusicXML and import it here.</p>'+
      '<label class="field">Prepared transcription prompt<textarea id="ai-prompt" rows="5" readonly></textarea></label>'+
      '<div class="ai-score-actions"><button type="button" class="btn primary" id="ai-open">Open ChatGPT and copy prompt</button><button type="button" class="btn" id="ai-save-passage" hidden>Save selected PDF</button></div><div id="ai-source-transfer" hidden><div id="ai-pdf-drag" class="ai-file-transfer" draggable="true"><strong>Drag selected PDF into ChatGPT</strong><span id="ai-source-name"></span><small>Or save the PDF and drag it from Chrome Downloads or Finder.</small></div></div><label class="ai-result-drop" id="ai-result-drop" tabindex="0" role="button"><strong>Drop returned MXL here</strong><span>MusicXML or MXL · or click to browse</span><input type="file" id="ai-result" accept=".mxl,.musicxml,.xml" aria-label="Choose returned MusicXML or MXL"></label><div class="ai-score-actions"><button type="button" class="btn" id="ai-find-result" hidden>Find downloaded MXL</button></div>'+
      '<p id="ai-copy-note" class="recognition-note" role="status"></p></section>'+
      (scoreToken()?'<section class="import-card ai-score-card"><h2>Automatic reader with your account</h2><p>Connect an eligible ChatGPT plan (currently Plus or Pro). This sends your chosen PDF to OpenAI and may consume plan usage or credits. No request is sent until you click Read with AI. Music recognition may be inaccurate; review the result.</p>'+
      '<div class="ai-score-actions"><button class="btn primary" id="ai-login">Continue with ChatGPT</button><button class="btn" id="ai-refresh">Refresh connection</button><button class="btn" id="ai-logout" hidden>Sign out</button></div>'+
      '<div class="ai-score-actions" id="ai-account-row" hidden><label class="field">Account<select id="ai-account"></select></label><button class="btn" id="ai-add">Add account</button></div><p id="ai-status" role="status"></p>'+
      '<div id="ai-submit-fields" hidden><label class="field">Model<select id="ai-model"></select></label><label class="field">PDF score (up to 20 MiB)<input id="ai-pdf" type="file" accept=".pdf,application/pdf"></label><label class="field">Reading mode<select id="ai-mode"><option value="pages">Selected pages (recommended for testing)</option><option value="full">Entire PDF</option></select></label><div id="ai-page-range" class="ai-score-actions"><label class="field">First PDF page<input id="ai-first" type="number" min="1" value="1"></label><label class="field">Last PDF page<input id="ai-last" type="number" min="1" value="1"></label><span class="recognition-note" id="ai-page-count">Choose up to four pages per request.</span></div><div class="ai-score-actions"><button class="btn primary" id="ai-submit">Read with AI</button><button class="btn" id="ai-cancel" hidden>Cancel</button></div><p id="ai-submit-note" class="ai-submit-note" role="status" aria-live="polite">Choose a PDF score to begin.</p><progress id="ai-reading-progress" class="omr-reading-bar" aria-label="AI reading in progress" hidden></progress></div></section>':'<p class="local-note">The automatic signed-in reader requires the local Rubatto server.</p>')+
      '<div class="ai-score-actions"><button class="btn" id="ai-back">Back to import</button></div>';
    $("#ai-prompt").value=aiPrompt;
    const transferNote=m=>{if(active&&!signal.aborted&&$("#ai-copy-note"))$("#ai-copy-note").textContent=m;};
    let downloadURL=null,openedAt=Date.now(),resultLoading=false;
    if(selectedFile){
      $("#ai-save-passage").hidden=false;$("#ai-source-transfer").hidden=false;
      $("#ai-source-name").textContent=selectedFile.name;
      downloadURL=URL.createObjectURL(selectedFile);
      signal.addEventListener("abort",()=>URL.revokeObjectURL(downloadURL),{once:true});
      $("#ai-save-passage").onclick=()=>{const a=document.createElement("a");a.href=downloadURL;a.download=selectedFile.name;a.click();transferNote("PDF saved. Drag it from Chrome Downloads into ChatGPT.");};
      $("#ai-pdf-drag").ondragstart=e=>{
        try{
          e.dataTransfer.effectAllowed="copy";
          e.dataTransfer.items.add(selectedFile);
          e.dataTransfer.setData("DownloadURL","application/pdf:"+selectedFile.name.replace(/:/g,"_")+":"+downloadURL);
          transferNote("Drop the PDF into ChatGPT's attachment area. If Chrome does not transfer it, use Save selected PDF.");
        }catch{transferNote("Direct dragging is unavailable. Use Save selected PDF instead.");}
      };
    }
    $("#ai-back").onclick=()=>selection?.original?selectPassage(selection.original,"ai",selection.state):choose();
    $("#ai-open").onclick=()=>{
      openedAt=Date.now();
      window.open("https://chatgpt.com/","_blank","noopener,noreferrer");
      if(navigator.clipboard?.writeText)navigator.clipboard.writeText(aiPrompt).then(()=>{if(active&&!signal.aborted)$("#ai-copy-note").textContent="Prompt copied. Paste it into ChatGPT, then drag the selected PDF from Rubatto or Downloads.";}).catch(()=>{if(active&&!signal.aborted){$("#ai-prompt").select();$("#ai-copy-note").textContent="Copy the selected prompt manually."; }});
      else{$("#ai-prompt").select();$("#ai-copy-note").textContent="Copy the selected prompt manually.";}
    };
    async function importResult(f){
      if(!f||resultLoading||signal.aborted)return;
      if(!/\.(mxl|musicxml|xml)$/i.test(f.name)){transferNote("Please drop an MXL or MusicXML file, not a PDF or web link.");return;}
      resultLoading=true;
      transferNote("Checking "+f.name+"…");
      try{
        const {readMusicFile}=await import("./musicxml-file.js?v=page-range-1");
        await readMusicFile(f);
        if(!signal.aborted&&active)await open(f);
      }catch(e){transferNote("Could not import "+f.name+": "+e.message);}
      finally{resultLoading=false;}
    }
    const landing=$("#ai-result-drop"),picker=$("#ai-result");
    picker.onchange=e=>{const f=e.target.files[0];picker.value="";void importResult(f);};
    landing.onkeydown=e=>{if(e.target===landing&&(e.key==="Enter"||e.key===" ")){e.preventDefault();picker.click();}};
    landing.ondragover=e=>{e.preventDefault();e.dataTransfer.dropEffect="copy";landing.classList.add("drag");};
    landing.ondragleave=e=>{if(!landing.contains(e.relatedTarget))landing.classList.remove("drag");};
    landing.ondrop=e=>{e.preventDefault();e.stopPropagation();landing.classList.remove("drag");const files=Array.from(e.dataTransfer.files||[]);if(files.length!==1){transferNote("Drop one downloaded MXL or MusicXML file at a time.");return;}void importResult(files[0]);};
    // Opt-in folder scan: no automatic import, no access without a browser
    // permission grant, and no files are transmitted to any server.
    if(typeof window.showDirectoryPicker==="function"){
      const find=$("#ai-find-result");find.hidden=false;
      find.onclick=async()=>{
        try{
          const dir=await window.showDirectoryPicker({id:"cadenza-ai-results",mode:"read",startIn:"downloads"});
          if(signal.aborted)return;
          const matches=[];
          for await(const [name,handle] of dir.entries()){
            if(signal.aborted)return;
            if(handle.kind!=="file"||!/\.(mxl|musicxml|xml)$/i.test(name))continue;
            try{const f=await handle.getFile();if(f.lastModified>=openedAt-5000)matches.push(f);}catch{}
            if(matches.length>=200)break;
          }
          matches.sort((a,b)=>b.lastModified-a.lastModified);
          if(!matches.length){transferNote("No recently downloaded MusicXML files found. Drop your file here or click to browse.");return;}
          const old=$("#ai-recent-results");old?.remove();
          const box=document.createElement("div");box.id="ai-recent-results";box.className="layout-option";
          const label=document.createElement("p");label.textContent="Recent MusicXML files — choose the correct result:";box.append(label);
          for(const f of matches.slice(0,12)){
            const b=document.createElement("button");b.type="button";b.className="btn";b.textContent=f.name;b.onclick=()=>importResult(f);box.append(b);
          }
          find.parentElement.after(box);
          transferNote("Choose the returned score from the list. Nothing has been imported automatically.");
        }catch(e){if(e.name!=="AbortError")transferNote("Folder access unavailable. Drop the MXL here or click to browse.");}
      };
    }
    if(!scoreToken())return;
    async function api(op,body={},headers={},requestSignal=signal){
      const response=await fetch("/ai-score/"+op,{method:"POST",signal:requestSignal,headers:{"X-Score-Token":scoreToken(),"Content-Type":"application/json",...headers},body:body instanceof Blob?body:JSON.stringify(body)});
      const data=await response.json();
      if(!response.ok)throw Error(data.error||"AI reader failed.");return data;
    }
    const status=message=>{if(active&&!signal.aborted&&$("#ai-status"))$("#ai-status").textContent=message;};
    async function refresh(){
      try{
        const state=await api("status");
        if(!active||signal.aborted)return;
        $("#ai-account-row").hidden=!state.accounts.length;
        $("#ai-account").replaceChildren(...state.accounts.map(a=>new Option(a.label,a.id)));
        if(state.selected)$("#ai-account").value=state.selected;
        $("#ai-logout").hidden=!state.signed;
        $("#ai-submit-fields").hidden=true;
        status(state.allowed?"Connected. Checking available models…":state.signed?"Signed in; plan usage is not authorized.":"Not connected.");
        if(state.allowed){
          const result=await api("models");
          if(!active||signal.aborted)return;
          $("#ai-model").replaceChildren(...result.models.map(m=>new Option(m.name,m.slug)));
          $("#ai-submit-fields").hidden=false;
          status("Connected. Choose a model that supports PDF input.");
        }
      }catch(e){status(e.message);}
    }
    async function login(add=false){
      // Open synchronously from the user gesture so the sign-in tab is not blocked.
      const tab=window.open("about:blank","_blank");
      if(tab)tab.opener=null;
      try{
        if(add)await api("select",{id:null});
        const result=await api("login");
        const url=new URL(result.url);
        if(url.origin!=="https://auth.openai.com")throw Error("Invalid sign-in address.");
        if(tab)tab.location.href=url.href;else window.location.href=url.href;
        status("Complete sign-in in your browser, then click Refresh connection.");
      }catch(e){tab?.close();status(e.message);}
    }
    $("#ai-login").onclick=()=>login();
    $("#ai-add").onclick=()=>login(true);
    $("#ai-refresh").onclick=refresh;
    $("#ai-account").onchange=async e=>{try{await api("select",{id:e.target.value});await refresh();}catch(err){status(err.message);}};
    $("#ai-logout").onclick=async()=>{try{await api("signout");await refresh();}catch(e){status(e.message);}};
    let reading=null;
    const note=(message,isError=false)=>{
      if(!active||signal.aborted||!$("#ai-submit-note"))return;
      const el=$("#ai-submit-note");el.textContent=message;el.classList.toggle("ai-error",isError);
    };
    let pdfPageCount=0;
    let chosenAIFile=selectedFile;
    let aiFileReady=!selectedFile;
    if(selectedFile)$("#ai-submit").disabled=true;
    $("#ai-mode").onchange=()=>{$("#ai-page-range").hidden=$("#ai-mode").value==="full";};
    async function prepareAIFile(f){
      pdfPageCount=0;aiFileReady=false;$("#ai-submit").disabled=true;
      if(!f){note("Choose a PDF score to begin.");return;}
      note(f.name+" · "+(f.size/1048576).toFixed(1)+" MiB. Checking page count locally…");
      try{
        const opened=await openPdf(f,signal);
        const count=opened.doc.numPages;opened.close();
        if(!active||signal.aborted||chosenAIFile!==f)return;
        pdfPageCount=count;aiFileReady=true;$("#ai-submit").disabled=false;
        for(const id of ["#ai-first","#ai-last"])$(id).max=count;
        $("#ai-first").value=1;$("#ai-last").value=selectedFile&&count<=4?count:1;
        if(selectedFile){$("#ai-mode").value="full";$("#ai-page-range").hidden=true;}
        $("#ai-page-count").textContent=count+" PDF pages · select up to four per image request.";
        note(f.name+" · "+(f.size/1048576).toFixed(1)+" MiB · "+count+" pages. "+(selectedFile?"The chosen passage is ready; click Read with AI to submit.":"Choose the desired pages or Entire PDF."));
      }catch(e){if(active&&!signal.aborted)note(e.message,true);}
    }
    $("#ai-pdf").onchange=()=>{const f=$("#ai-pdf").files[0];if(f)selectPassage(f,"ai");};
    if(selectedFile){
      try{const transfer=new DataTransfer();transfer.items.add(selectedFile);$("#ai-pdf").files=transfer.files;}catch{}
      void prepareAIFile(selectedFile);
    }
    $("#ai-cancel").onclick=()=>{if(reading){reading.abort();note("Canceling the request…");}};
    $("#ai-submit").onclick=async()=>{
      if(reading||!aiFileReady)return;
      const f=chosenAIFile||$("#ai-pdf").files[0],model=$("#ai-model").value;
      if(!f){note("Please choose a PDF score first.",true);$("#ai-pdf").click();return;}
      if(!model){note("Choose a model first.",true);$("#ai-model").focus();return;}
      const mode=$("#ai-mode").value,first=Number($("#ai-first").value),last=Number($("#ai-last").value);
      if(mode==="full"&&f.size>20*1024*1024){note("Entire PDF mode accepts up to 20 MiB. Try selected pages instead.",true);return;}
      if(mode==="pages"&&(!Number.isInteger(first)||!Number.isInteger(last)||first<1||last<first||last-first>=4||(pdfPageCount&&last>pdfPageCount))){note("Choose a valid range of one to four PDF pages.",true);return;}
      const controller=new AbortController();reading=controller;
      const abort=()=>controller.abort();signal.addEventListener("abort",abort,{once:true});
      const ids=["#ai-submit","#ai-pdf","#ai-mode","#ai-first","#ai-last","#ai-model","#ai-login","#ai-refresh","#ai-logout","#ai-account","#ai-add"];
      const lock=value=>{for(const id of ids){const el=$(id);if(el)el.disabled=value;}};
      lock(true);$("#ai-cancel").hidden=false;$("#ai-reading-progress").hidden=false;
      const started=Date.now();
      const tick=()=>{if(controller.signal.aborted)return;const secs=Math.floor((Date.now()-started)/1000);note("Reading the score with AI… "+Math.floor(secs/60)+":"+String(secs%60).padStart(2,"0")+" elapsed. Waiting for the complete MusicXML response.");};
      tick();const timer=setInterval(tick,1000);
      try{
        const name=f.name.replace(/\.pdf$/i,"")+(mode==="pages"?"-pages-"+first+"-"+last:"")+".mxl";
        const headers={"X-Score-Model":model,"X-Score-Name":encodeURIComponent(name)};
        let result;
        if(mode==="pages"){
          const images=await renderAIPageImages(f,first,last,controller.signal,n=>note("Preparing PDF page "+n+" locally…"));
          if(controller.signal.aborted)return;
          result=await api("read",{images},headers,controller.signal);
        }else result=await api("read",f,{"Content-Type":"application/pdf",...headers},controller.signal);
        if(!active||signal.aborted||controller.signal.aborted)return;
        if(typeof result.mxl!=="string"||!result.mxl)throw Error("The server did not return an MXL file.");
        clearInterval(timer);note("AI response received. Importing MXL…");
        savedAudiverisFolder=result.savedFolder||"";
        savedAIRepair={changes:result.repairs||0,unknown:result.unknown||[]};
        const data=Uint8Array.from(atob(result.mxl),c=>c.charCodeAt(0));
        const recognized=new File([data],name,{type:"application/vnd.recordare.musicxml"});
        if(selection?.original){const offset=(selection.first||1)-1;proofSource={original:selection.original,first:mode==="pages"?offset+first:selection.first,last:mode==="pages"?offset+last:selection.last};}
        await openXML(recognized);
      }catch(e){
        if(active&&!signal.aborted)note(controller.signal.aborted?"AI request canceled. Select Read with AI to try again.":(e.message||"AI reader failed.")+" No automatic retry was made.",!controller.signal.aborted);
      }finally{
        clearInterval(timer);signal.removeEventListener("abort",abort);reading=null;
        if(active&&!signal.aborted&&$("#ai-submit")){lock(false);$("#ai-cancel").hidden=true;$("#ai-reading-progress").hidden=true;}
      }
    };
    void refresh();
  }
  let savedAudiverisFolder='',savedAIRepair=null,proofSource=null;
  function progress(text,sub){
    root.innerHTML=heading("Import a score",esc(file.name))+
      `<section class="import-card"><h2 id="import-progress" role="status">${esc(text)}</h2><p>${esc(sub)}</p>
      <progress aria-label="Import progress"></progress><div><button class="btn" id="cancel-read">Cancel</button></div></section>`;
    $("#cancel-read").onclick=()=>choose();
  }
  async function openAudiveris(f,engine="Audiveris"){
    job.abort();job=new AbortController();const signal=job.signal;
    opened?.close();opened=null;selectAudio(null);draft=null;file=f;
    if(!/\.(pdf|png|jpe?g|tiff?)$/i.test(f.name)){choose("Choose a PDF or scanned score.");return;}
    progress("Reading the score with "+engine,"Using "+engine+" locally on this Mac. Review the exported score before playing.");
    $("#import-progress").classList.add("omr-reading-label");
    $("progress").classList.add("omr-reading-bar");
    const detail=document.createElement("p");detail.className="omr-reading-detail";detail.textContent="Working…";$("progress").after(detail);
    const started=Date.now();
    const timer=setInterval(async()=>{
      try{
        const r=await fetch("/score-engine/progress",{headers:{"X-Score-Token":scoreToken()},signal,cache:"no-store"});
        const p=(await r.json()).progress;
        if(!active||signal.aborted||!detail.isConnected)return;
        const sec=Math.floor((Date.now()-started)/1000),bar=$("progress");
        if(Number.isFinite(p?.fraction)&&p.fraction>0){bar.max=1;bar.value=p.fraction;}else bar.removeAttribute("value");
        detail.textContent=(p?.fraction>0?"~"+Math.round(p.fraction*100)+"% · ":"")+(p?.total?p.completed+" of "+p.total+" pages completed":p?.completed?p.completed+" pages completed":"Working")+(p?.page?" · Page "+p.page:"")+(p?.step?" · "+p.step.toLowerCase().replaceAll("_"," ")+" completed":"")+" · "+Math.floor(sec/60)+":"+String(sec%60).padStart(2,"0")+(p?.message?" · "+p.message:"");
      }catch{}
    },1000);
    signal.addEventListener("abort",()=>clearInterval(timer),{once:true});
    try{
      const response=await fetch(engine==="Oemer"?"/score-engine/oemer":"/score-engine/recognize",{method:"POST",signal,body:f,headers:{"Content-Type":"application/octet-stream","X-Score-Token":scoreToken(),"X-Score-Extension":f.name.split(".").pop().toLowerCase(),"X-Score-Name":encodeURIComponent(f.name)}});
      if(!response.ok){const err=await response.json().catch(()=>({}));throw Error(err.error||engine+" recognition failed.");}
      const result=await response.json();
      if(!active||signal.aborted)return;
      if(engine==="Oemer"&&result.engine!=="Oemer")throw Error("The local server did not confirm Oemer recognition. Restart Rubatto.");
      savedAudiverisFolder=result.savedFolder||"";
      progress("Opening MusicXML…","Importing all recognized movements.");
      const [{readMusicFile},music]=await Promise.all([import("./musicxml-file.js?v=page-range-1"),import("./musicxml-score.js")]);
      const documents=[],errors=[];
      for(const entry of result.exports||[]){
        if(!active||signal.aborted)return;
        try{
          const data=Uint8Array.from(atob(entry.base64),c=>c.charCodeAt(0));
          const docs=await readMusicFile(new File([data],entry.name));
          for(const doc of docs)documents.push({...doc,name:docs.length>1?entry.name+" · "+doc.name:entry.name});
        }catch(e){errors.push(entry.name+": "+e.message);}
      }
      if(!active||signal.aborted)return;
      if(!documents.length)throw Error("No readable MusicXML exports. "+errors.join("; "));
      file=new File([],f.name);
      assignParts(documents,music);
      if(result.warning)errors.unshift(result.warning);
      if(errors.length){const note=document.createElement("p");note.className="import-feedback";note.textContent=errors.join("; ");root.append(note);}
    }catch(e){if(active&&!signal.aborted)choose(e.message);}finally{clearInterval(timer);}
  }
  async function open(f,prepared=false,pageRange=null){
    returnToPostprocessing=null;
    if(!prepared&&(/\.pdf$/i.test(f.name)||f.type==="application/pdf"))return selectPassage(f,scoreToken()?"slow":"fast");
    job.abort();job=new AbortController();
    if(/\.(mxl|musicxml|xml)$/i.test(f.name))return openXML(f);
    if(/\.omr$/i.test(f.name)){choose("In Audiveris choose Book → Export book, then open the exported .mxl here.");return;}
    if(!f.name.toLowerCase().endsWith(".pdf")&&f.type!=="application/pdf"){choose("Choose a PDF, MusicXML or MXL score.");return;}
    selectAudio(null);draft=null;file=f;settings=settingsFor(f.name);preview=null;firstPage=1;
    progress("Opening PDF…","Checking the page count.");
    const signal=job.signal;
    try{
      const pdf=await openPdf(f,signal);
      if(!active||signal.aborted){pdf.close();return;}
      opened=pdf;firstPage=pageRange?.first||1;lastPage=pageRange?.last||pdf.doc.numPages;
      try{preview=await inspectPage(pdf.doc,firstPage,signal);}catch{preview=null;}
      if(!active||signal.aborted)return;
      if(preview?.hint?.meter&&meterOptions.some(m=>m.join("/")===preview.hint.meter.join("/")))settings.meter=preview.hint.meter;
      if(preview?.hint)settings.fifths=preview.hint.fifths;
      setup();
    }catch(e){if(active&&!signal.aborted)choose(e.message);}
  }
  async function openXML(f){
    selectAudio(null);draft=null;file=f;const signal=job.signal;
    progress("Opening MusicXML…","Reading the parts, staves and measures.");
    try{
      const [{readMusicFile},music]=await Promise.all([import("./musicxml-file.js"),import("./musicxml-score.js")]);
      const documents=await readMusicFile(f);
      if(!active||signal.aborted)return;
      assignParts(documents,music);
    }catch(e){if(active&&!signal.aborted)choose(e.message+(savedAudiverisFolder?" The generated score is saved in "+savedAudiverisFolder+". You can import it again without using AI credits.":""));}
  }
  let returnToPostprocessing=null;
  function assignParts(documents,music,original=null,selectedIndex=0){
    returnToPostprocessing=null;
    const indexes=documents.map((_,i)=>i),cache=new Map();
    const repairs=[savedAIRepair,...documents.map(d=>d.root.entityRepair)].filter(r=>r?.changes);
    const repairedCount=repairs.reduce((n,r)=>n+r.changes,0),unknown=[...new Set(repairs.flatMap(r=>r.unknown||[]))];
    root.innerHTML=heading("Assign score parts",esc(file.name))+
      (savedAudiverisFolder?`<p class="local-note">MusicXML saved in ${esc(savedAudiverisFolder)}</p>`:"")+
      (repairedCount?`<p class="import-feedback">Repaired ${repairedCount} XML character reference(s) locally.${unknown.length?" Unrecognized entity names were preserved as literal text: "+esc(unknown.slice(0,20).join(", "))+".":""} Review the notation before playing.</p>`:"")+
      `<form id="xml-form" class="import-card"><h2>Score layout</h2>
      <p id="xml-layout-help">Choose the staff Rubatto should follow and the two staves the piano should play.</p>
      <div id="xml-layout-box"></div>
      ${documents.length>1?select("Movement","movement",selectedOptions(indexes,selectedIndex,i=>documents[i].name)):""}
      <section class="postprocessing-panel" aria-label="Score postprocessing"><h2>Post-processing</h2><p>Check rhythmic consistency locally, then optionally compare against the original PDF using AI.</p><div id="xml-rhythm">Loading rhythmic checker…</div><div id="xml-proofread">Loading PDF/MXL proofreader…</div></section><div id="xml-measure-range"></div><div id="xml-staves" class="import-fields"></div><div id="xml-options"></div>
      <div id="xml-reference" class="import-fields reference-setup">${referenceFields()}</div>${errorBox}
      <div class="import-actions"><button class="btn" type="button" id="change-score">Choose another file</button><button class="btn primary" id="xml-review">Review measures</button></div></form>`;
    let doc=null,ensemble=[],rangeLabels=[];
    const selectedEntry=()=>documents[Number($("#imp-movement")?.value||0)];
    function renderMeasureRange(){
      const box=$("#xml-measure-range");rangeLabels=[];
      try{rangeLabels=measureLabels(selectedEntry().root);}catch(e){box.innerHTML=`<p class="recognition-note">${esc(e.message)}</p>`;return;}
      const count=rangeLabels.length;
      box.innerHTML=`<section class="layout-option"><h3>Measure range (optional)</h3><p>Choose the exact measures from the imported movement, including every part. Numbers in the list are positions in the file, followed by the printed measure number.</p><div class="import-fields"><label class="field">First measure<select id="xml-first-measure">${selectedOptions(rangeLabels.map((_,i)=>i+1),1,i=>i+" · measure "+rangeLabels[i-1])}</select></label><label class="field">Last measure<select id="xml-last-measure">${selectedOptions(rangeLabels.map((_,i)=>i+1),count,i=>i+" · measure "+rangeLabels[i-1])}</select></label></div><p id="xml-range-status" class="recognition-note">${count} measures available.</p><div class="import-actions"><button class="btn" type="button" id="xml-use-range">Use selected measures</button><button class="btn" type="button" id="xml-save-range">Save selected MXL</button>${original?'<button class="btn" type="button" id="xml-restore-range">Restore full movement</button>':""}</div><p class="recognition-note">Original note notation and parts are preserved. Opening key, clefs, time and duration units are carried forward where available; review ties, repeats and other markings crossing the cut.</p></section>`;
      function range(){const first=Number($("#xml-first-measure").value),last=Number($("#xml-last-measure").value);if(first<1||last<first||last>count)throw Error("Choose a valid inclusive measure range.");return {first,last};}
      const change=()=>{try{const {first,last}=range();$("#xml-range-status").textContent=(last-first+1)+" measures selected (positions "+first+"–"+last+").";}catch(e){$("#xml-range-status").textContent=e.message;}};
      $("#xml-first-measure").onchange=$("#xml-last-measure").onchange=change;
      async function extract(download){
        try{
          const signal=job.signal,{first,last}=range(),entry=selectedEntry(),xml=extractMeasureXML(entry.root,first,last);
          const name=(entry.name||file.name).split("/").pop().replace(/\.(mxl|musicxml|xml|pdf)$/i,"")+"-measures-"+first+"-"+last+".mxl";
          const cropped=new File([measureMXL(xml)],name,{type:"application/vnd.recordare.musicxml"});
          const {readMusicFile}=await import("./musicxml-file.js?v=page-range-1");
          const parsed=await readMusicFile(cropped);
          if(!active||signal.aborted||selectedEntry()!==entry)return;
          if(download){const url=URL.createObjectURL(cropped),a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);$("#xml-range-status").textContent="Saved "+name+" to your browser’s downloads.";}
          else{const full=original||{documents,file};file=cropped;assignParts(parsed,music,full);}
        }catch(e){error(e);}
      }
      $("#xml-use-range").onclick=()=>extract(false);$("#xml-save-range").onclick=()=>extract(true);
      if($("#xml-restore-range"))$("#xml-restore-range").onclick=()=>{file=original.file;assignParts(original.documents,music);};
    }
    const isChamber=()=>$("#imp-xml-layout")?.value==="chamber";
    const staffMap=()=>Object.fromEntries(parts.map(p=>[p,$("#imp-xml-"+p).value]));
    function options(){
      const mapping=staffMap(),source=doc.sources.find(s=>s.key===mapping.solo),pairs=music.pairedLayout(doc,mapping);
      const voices=source?.voices||[];
      $("#xml-options").innerHTML=(voices.length>1?select("Solo voice","voice",selectedOptions(["",...voices],"",v=>v?"Voice "+v:"All voices (upper note of each chord)")):"")+
        (pairs?`<div class="layout-option"><p>Audiveris placed the solo and piano in successive systems with matching bar widths.</p><label class="note-tie"><input type="checkbox" id="xml-pair">Play matching solo and piano systems together (${pairs.length} measures)</label></div>`:"");
    }
    function movement(){
      const idx=Number($("#imp-movement")?.value||0),entry=documents[idx];doc=null;
      $("#xml-options").replaceChildren();$("#xml-staves").replaceChildren();$("#import-error").hidden=true;
      try{
        const rhythmHost=document.createElement("div"),proofHost=document.createElement("div");
        rhythmHost.id="xml-rhythm";proofHost.id="xml-proofread";
        $("#xml-rhythm").replaceWith(rhythmHost);$("#xml-proofread").replaceWith(proofHost);
        rhythmHost.textContent="Loading rhythmic checker…";proofHost.textContent="Loading PDF/MXL proofreader…";
        const signal=job.signal;
        const useRevision=(corrected,correctedFile)=>{
          if(signal.aborted||!active)return;
          const revised=documents.map((d,i)=>i===idx?corrected:d);
          const full=original||{documents,file};file=correctedFile;assignParts(revised,music,full,idx);
        };
        // Load independently: a missing/cached module or malformed score must
        // not hide the other tool or prevent ordinary score import.
        void import("./rhythm-review.mjs?v=postprocessing-2").then(({mountRhythmReview})=>{
          if(!signal.aborted&&rhythmHost.isConnected)mountRhythmReview(rhythmHost,{entry,signal,onUse:useRevision});
        }).catch(e=>{if(rhythmHost.isConnected)rhythmHost.textContent="Rhythmic checker unavailable: "+e.message;});
        void import("./score-proofread.mjs?v=postprocessing-2").then(({mountProofreader})=>{
          if(!signal.aborted&&proofHost.isConnected)mountProofreader(proofHost,{entry,source:proofSource,signal,local:!!scoreToken(),onUse:useRevision});
        }).catch(e=>{if(proofHost.isConnected)proofHost.textContent="PDF/MXL proofreader unavailable: "+e.message;});
        renderMeasureRange();
        if(!cache.has(idx))cache.set(idx,music.inspectMusicXML(entry.root,documents.length===1?file.name:entry.name.split("/").pop()));
        doc=cache.get(idx);ensemble=music.chamberParts(doc);
        const candidate=ensemble.length&&ensemble.filter(c=>c.recognized).length>=2?"chamber":"duet";
        $("#xml-layout-box").innerHTML=ensemble.length?select("Score type","xml-layout",selectedOptions(["duet","chamber"],candidate,
          v=>v==="duet"?"Solo and piano":ensemble.length===3?"String trio":"String quartet")):"";
        renderLayout();
        if($("#imp-xml-layout"))$("#imp-xml-layout").onchange=renderLayout;
        $("#xml-review").disabled=false;
      }catch(err){$("#xml-review").disabled=true;error(err);}
    }
    function renderLayout(){
      const chamber=isChamber();
      $("#xml-reference").hidden=chamber;
      $("#xml-layout-help").textContent=chamber?"All written parts are kept. Choose the chair you want to play first.":
        "Choose the staff Rubatto should follow and the two staves the piano should play.";
      $("#xml-review").textContent=chamber?"Review chamber score":"Review measures";
      if(chamber){
        const names=new Map(ensemble.map(c=>[c.id,c.name]));
        $("#xml-staves").innerHTML=select("My part","xml-chair",selectedOptions([...names.keys()],ensemble[0].id,k=>names.get(k)));
        $("#xml-options").replaceChildren();
      }else{
        const keys=doc.sources.map(source=>source.key),labels=new Map(doc.sources.map(source=>[source.key,source.label]));
        $("#xml-staves").innerHTML=parts.map(p=>select(p==="solo"?"Solo staff":partNames[p],"xml-"+p,
          selectedOptions(p==="solo"?keys:["",...keys],doc.defaults[p],k=>labels.get(k)||"Unused"))).join("");
        for(const p of parts)$("#imp-xml-"+p).onchange=options;
        options();
      }
    }
    movement();bindAudioFields();
    if($("#imp-movement"))$("#imp-movement").onchange=movement;
    $("#change-score").onclick=()=>choose();
    $("#xml-form").onsubmit=e=>{
      e.preventDefault();if(!doc)return;
      const idx=Number($("#imp-movement")?.value||0);
      returnToPostprocessing=()=>{hush();audioJob?.abort();audioJob=null;assignParts(documents,music,original,idx);};
      try{
        if(isChamber()){
          draft=music.chamberXMLDraft(doc,file.name,$("#imp-xml-chair").value);
          chamberReview();return;
        }
        draft=music.musicXMLDraft(doc,staffMap(),file.name,{voice:$("#imp-voice")?.value||"",pair:!!$("#xml-pair")?.checked});
        measure=0;review();if(referenceFile)void analyzeReference();
      }catch(err){error(err);}
    };
  }
  function postprocessingLink(){
    return returnToPostprocessing?`<div class="import-card"><h2>Post-processing</h2><p>Return to the original MXL to check rhythm or proofread against the PDF. Unsaved review edits will not be carried back.</p><button type="button" class="btn" id="back-postprocessing">Back to post-processing</button></div>`:"";
  }
  function bindPostprocessingLink(){const b=$("#back-postprocessing");if(b)b.onclick=()=>{if(!working&&confirm("Return to post-processing? Unsaved measure-review edits will be discarded."))returnToPostprocessing?.();};}
  function chamberReview(){
    const s=draft.settings,partLabel=id=>draft.chamber.find(c=>c.id===id).name;
    root.innerHTML=heading(id?"Review chamber score":"Review chamber import",esc(draft.fileName))+postprocessingLink()+
      `<form class="import-card" id="chamber-review"><h2>${esc(s.instrument)}</h2>
      <p>${draft.measures.length} measures · ${draft.chamber.map(c=>esc(c.name)).join(" · ")}</p>
      <p>In Follow me, Rubatto listens for one line at a time and plays the other chairs. Listen plays all parts. Change chairs or instrument sounds in the score.</p>
      <div class="import-fields">${field("Title","title","text",s.title,'required maxlength="160"')}
        ${field("Composer","composer","text",s.composer,'maxlength="100"')}
        ${field("Tempo (BPM)","bpm","number",s.bpm,'required min="25" max="240"')}
        ${id?"":select("My part","chamber-chair",selectedOptions(draft.chamber.map(c=>c.id),draft.initialChair,partLabel))}</div>
      ${draft.grace?"<p>Grace notes are omitted from rehearsal playback.</p>":""}
      <div id="chamber-preview" aria-label="Opening measures"></div>${errorBox}
      <div class="import-actions"><a class="btn" href="${id?"#score/"+id:"#library"}">Cancel</a>
      <button class="btn primary" id="save-import">${id?"Save changes":"Save and open score"}</button></div></form>`;
    bindPostprocessingLink();
    const preview=buildImportedScore({...draft,measures:draft.measures.slice(0,2)},"chamber-preview");
    $("#chamber-preview").innerHTML=engrave(preview,timeline(preview),0,760,{},"full");
    for(const el of root.querySelectorAll("#chamber-preview [tabindex]")){el.removeAttribute("tabindex");el.removeAttribute("role");}
    $("#chamber-review").onsubmit=async e=>{
      e.preventDefault();if(working)return;
      const button=$("#save-import");
      try{
        s.title=$("#imp-title").value;s.composer=$("#imp-composer").value;s.bpm=+$("#imp-bpm").value;
        if($("#imp-chamber-chair"))draft.initialChair=$("#imp-chamber-chair").value;
        const piece=buildImportedScore(draft,id||"xml-"+crypto.randomUUID());
        working=true;button.disabled=true;
        const saved=await saveImport(piece,draft);if(active)onSave(piece,saved);
      }catch(err){working=false;button.disabled=false;error(err);}
    };
  }
  function field(label,name,type,value,attributes=""){
    return `<label class="field">${label}<input id="imp-${name}" type="${type}" value="${esc(value)}" ${attributes}></label>`;
  }
  function select(label,name,options){
    return `<label class="field">${label}<select id="imp-${name}">${options}</select></label>`;
  }
  function setup(){
    const pages=opened.doc.numPages;
    root.innerHTML=heading("Read the score",esc(file.name)+` · ${pages} ${pages===1?"page":"pages"}`)+
      `<form class="import-card" id="read-form"><h2>Score settings</h2>
      <p>Confirm the opening time signature, the piano’s key signature and the clefs against the print.</p>
      ${preview?`<figure class="opening-preview"><figcaption>PDF page ${preview.page||1}</figcaption><img src="${preview.image}" alt="Opening notation on the selected PDF page"></figure>`:""}
      <div class="import-fields">
      ${select("Time signature","meter",selectedOptions(meterOptions.map(x=>x.join("/")),settings.meter.join("/")))}
      ${select("Key signature","key",selectedOptions(keyNames.map((_,i)=>i-7),settings.fifths,n=>keyNames[+n+7]))}
      ${field("First PDF page","first","number",firstPage,`required min="1" max="${pages}"`)}
      ${field("Last PDF page","last","number",lastPage,`required min="1" max="${pages}"`)}</div>
      <details class="import-details"><summary>Clefs and transposing instruments</summary><div class="import-fields">
      ${parts.map(p=>select(partNames[p]+" clef",p,selectedOptions(Object.keys(clefBottom),settings.clefs[p],v=>v[0].toUpperCase()+v.slice(1)))).join("")}
      ${select("Solo written-to-sounding transposition","shift",selectedOptions([-24,-14,-12,-9,-7,-5,-3,-2,0,2,3,5,7,12],0,
        v=>v===0?"Concert pitch":(v>0?"+":"")+v+" semitones"))}
      </div></details><div id="xml-reference" class="import-fields reference-setup">${referenceFields()}</div><p class="recognition-note">A recording of the same passage can help check accidentals. Audio is processed locally.</p>${errorBox}<div class="import-actions"><button class="btn" id="change-pdf" type="button">Choose another PDF</button><button class="btn primary">Read music</button></div></form>`;
    bindAudioFields();
    $("#imp-first").onchange=async e=>{
      const n=+e.target.value;if(!Number.isInteger(n)||n<1||n>pages)return;
      const doc=opened?.doc,signal=job.signal;if(!doc)return;
      try{const image=await inspectPage(doc,n,signal);
        if(!active||signal.aborted||!$("#read-form")||+$("#imp-first").value!==n)return;
        preview={...image,page:n};
        const box=$(".opening-preview");if(box){box.querySelector("figcaption").textContent="PDF page "+n;box.querySelector("img").src=image.image;}
      }catch{}
    };
    $("#change-pdf").onclick=()=>{opened?.close();opened=null;choose();};
    $("#read-form").onsubmit=async e=>{
      e.preventDefault();const first=+$("#imp-first").value,last=+$("#imp-last").value;
      if(last<first){error(Error("The last page must come after the first page."));return;}
      firstPage=first;lastPage=last;
      settings.meter=$("#imp-meter").value.split("/").map(Number);settings.fifths=+$("#imp-key").value;
      for(const p of parts)settings.clefs[p]=$("#imp-"+p).value;
      settings.soloShift=+$("#imp-shift").value;
      const signal=job.signal;
      progress("Reading music…","Finding each solo staff and both piano staves.");
      try{
        const result=await readPages(opened.doc,first,last,settings.meter,signal,n=>{
          $("#import-progress").textContent="Reading page "+n+" of "+last+"…";const bar=$("progress");bar.max=last-first+1;bar.value=n-first;
        });
        if(!active||signal.aborted)return;
        opened.close();opened=null;
        let current=settings.fifths,observed=result.measures[0].detectedFifths;
        for(const [index,m] of result.measures.entries()){
          if(index&&Number.isInteger(m.detectedFifths)&&m.detectedFifths!==observed){current=m.detectedFifths;observed=current;}
          m.fifths=current;m.text=initialText(m,settings);delete m.raw;
        }
        draft={...result,fileName:file.name,settings,range:[first,last]};measure=0;review();if(referenceFile)void analyzeReference();
      }catch(err){if(active&&!signal.aborted){setup();error(err);}}
    };
  }
  function commitMeasure(){
    if(!draft||!$("#part-solo"))return;
    const m=draft.measures[measure];
    for(const p of parts)m.text[p]=$("#part-"+p).value;
    m.length=Number($("#measure-length").value);
    if(!Number.isFinite(m.length)||m.length<.125||m.length>64)throw Error("Choose a measure length between 0.125 and 64 quarter-note beats.");
    for(const p of parts)try{soundingLine(m,p);}catch(e){throw Error(partNames[p]+". "+e.message);}
    $("#import-error").hidden=true;
  }
  function listen(part=null){
    try{commitMeasure();}catch(e){error(e);return;}
    hush();const token=listenToken,m=draft.measures[measure],s=draft.settings;
    const events=(part?[part]:parts).flatMap(k=>soundingLine(m,k).map(n=>({...n,part:k})));
    if(!events.length){notify("This part rests through the measure.");return;}
    sound.ready().then(async ctx=>{
      await sound.warm(events.map(n=>n.pitch));if(!active||token!==listenToken)return;
      const unit=60/s.bpm,t=ctx.currentTime+.035;
      for(const n of events)sound.voice(n.pitch,t+unit*n.beat,unit*n.duration,n.part==="solo"?.75:.55,n.part==="solo"?"guide":"piano");
    }).catch(error);
  }
  function review(){
    const s=draft.settings,xml=draft.sourceFormat==="musicxml";
    const source=xml?(draft.engine==="Audiveris"?"Audiveris MusicXML":"MusicXML"):draft.systems+" "+(draft.systems===1?"system":"systems");
    root.innerHTML=heading("Review the score",esc(draft.fileName)+` · ${draft.measures.length} measures · ${source}`)+postprocessingLink()+(!xml&&!id?`<p class="local-note">The built-in PDF reader produces an internal draft. MXL post-processing is available when importing MusicXML or using Audiveris, Oemer or the AI reader.</p>`:"")+
      `<div class="review-shell"><div class="import-card">
      <h2>Score details</h2><div class="import-fields details-fields">
      ${field("Title","title","text",s.title,'maxlength="160" required')}
      ${field("Composer","composer","text",s.composer,'maxlength="100" placeholder="Optional"')}
      ${field("Solo instrument","instrument","text",s.instrument,'maxlength="60"')}
      ${field("Practice tempo (BPM)","bpm","number",s.bpm,'min="25" max="240" required')}
      </div></div>
      ${xml&&(draft.reduced||draft.grace||draft.paired)?`<p class="import-feedback">${draft.paired?"The matching solo and piano systems are paired for playback. ":""}${draft.reduced?"Follow me uses one melody, taking the upper note of solo chords and shortening overlapping solo notes. ":""}${draft.grace?"Grace notes are omitted from rehearsal playback.":""}</p>`:""}
      ${(draft.skipped.length||draft.unread.length)?`<p class="import-feedback" role="status">${draft.skipped.length?"No staves found on PDF "+(draft.skipped.length===1?"page ":"pages ")+draft.skipped.join(", ")+". ":""}${draft.unread.length?"Pages with an unrecognized staff layout were left out: "+draft.unread.join(", ")+".":""}</p>`:""}
      <section class="import-card measure-review" aria-label="Measure review">
      <div class="measure-tools"><h2>Measure review</h2><div class="measure-switch"><button class="btn" id="prev-m">Previous</button><label class="field"><span class="sr-only">Select measure</span><select id="which-m"></select></label><button class="btn" id="next-m">Next</button></div></div>
      <div id="measure-body"></div></section><section class="import-card" id="guide-box" aria-label="Reference recording"></section>${errorBox}
      <div class="import-actions"><button class="btn" id="cancel-review">${id?"Back to score":"Cancel import"}</button><button class="btn primary" id="save-import">${id?"Save corrections":"Save and open score"}</button></div></div>`;
    bindPostprocessingLink();
    for(const key of ["title","composer","instrument","bpm"])$("#imp-"+key).oninput=e=>{s[key]=key==="bpm"?Number(e.target.value):e.target.value;};
    $("#which-m").innerHTML=draft.measures.map((_,i)=>`<option value="${i}">Measure ${i+1}</option>`).join("");
    const switchTo=n=>{
      try{commitMeasure();hush();measure=n;drawMeasure();$("#import-error").hidden=true;}
      catch(e){$("#which-m").value=measure;error(e);}
    };
    $("#prev-m").onclick=()=>switchTo(measure-1);$("#next-m").onclick=()=>switchTo(measure+1);$("#which-m").onchange=e=>switchTo(+e.target.value);
    $("#cancel-review").onclick=()=>{location.hash=id?"#score/"+id:"#library";};
    $("#save-import").onclick=async()=>{
      if(working)return;
      try{
        commitMeasure();if(!$("#imp-title").reportValidity()||!$("#imp-bpm").reportValidity())return;
        const piece=buildImportedScore(draft,id||(xml?"xml-":"pdf-")+crypto.randomUUID());
        working=true;$("#save-import").disabled=true;hush();
        const stored=await saveImport(piece,draft);if(active)onSave(piece,stored);
      }catch(e){
        working=false;$("#save-import").disabled=false;
        if(Number.isInteger(e.measureIndex)&&e.measureIndex!==measure){measure=e.measureIndex;drawMeasure();}
        error(e);
      }
    };
    drawMeasure();drawGuide();
  }

  function bindNoteEditor(m){
    const role=$("#edit-part"),choice=$("#edit-choice"),pitch=$("#edit-pitch"),start=$("#edit-start"),duration=$("#edit-duration"),tie=$("#edit-tie");
    function values(){return parseLine($("#part-"+role.value).value,m.length,role.value==="solo");}
    function showNote(){
      const index=choice.value===""?-1:Number(choice.value);
      const n=index<0?null:values()[index];pitch.value=n?.spelling||"";start.value=n?shown(n.beat):"0";duration.value=n?shown(n.duration):"1";tie.checked=!!n?.tied;
      $("#write-note").textContent=n?"Update note":"Add note";$("#remove-note").disabled=!n;
    }
    function refresh(){
      try{
        const events=values();
        choice.innerHTML='<option value="">New note</option>'+events.map((n,i)=>`<option value="${i}">${esc(n.spelling)} · beat ${shown(n.beat+1)}</option>`).join("");
        showNote();
      }catch(e){error(e);}
    }
    function apply(remove){
      try{
        const events=values(),index=choice.value===""?-1:Number(choice.value);
        if(index>=0)events.splice(index,1);
        const token=n=>shown(n.beat)+":"+n.spelling+(n.tied?"~":"")+"/"+shown(n.duration);
        const tokens=events.map(token);
        if(!remove)tokens.push(start.value+":"+pitch.value.trim()+(tie.checked?"~":"")+"/"+duration.value);
        const sorted=parseLine(tokens.join(" "),m.length,role.value==="solo");
        $("#part-"+role.value).value=sorted.map(token).join("  ");m.text[role.value]=$("#part-"+role.value).value;$("#part-"+role.value).dispatchEvent(new Event("input"));
        $("#import-error").hidden=true;refresh();
      }catch(e){error(e);}
    }
    $("#note-editor").ontoggle=()=>{if($("#note-editor").open)refresh();};
    role.onchange=refresh;choice.onchange=showNote;$("#write-note").onclick=()=>apply(false);$("#remove-note").onclick=()=>apply(true);
  }

  function drawMeasure(){
    const m=draft.measures[measure];$("#which-m").value=measure;$("#prev-m").disabled=measure===0;$("#next-m").disabled=measure===draft.measures.length-1;
    const xml=draft.sourceFormat==="musicxml";
    const figure=xml?`<figure class="pdf-measure xml-measure"><figcaption>Solo part · score measure ${esc(m.number||measure+1)} · ${esc(m.meter.join("/"))} · ${keyNames[7+m.fifths]}</figcaption><div id="xml-staff"></div>
      <dl>${parts.map(p=>`<dt>${partNames[p]}</dt><dd>${esc(draft.sourceParts[p])}</dd>`).join("")}</dl></figure>`:
      `<figure class="pdf-measure"><figcaption>Original PDF · page ${m.page}, system ${m.system} · ${keyNames[7+(m.fifths??draft.settings.fifths)]}</figcaption>
      <img src="${m.image}" alt="Printed solo and piano staves for measure ${measure+1}"></figure>`;
    $("#measure-body").innerHTML=`<div class="review-columns">${figure}
      <div class="recognized"><div class="recognized-title"><h3>${xml?"Imported notes":"Recognized notes"}</h3><button class="btn" id="hear-measure">${icon("play",13)} Hear measure</button></div>
      ${m.uncertain?'<p class="review-flag">Check the timing and solo line in this measure.</p>':""}
      ${parts.map(p=>`<label class="part-label" for="part-${p}">${partNames[p]}</label><div class="part-edit"><textarea id="part-${p}" spellcheck="false" rows="2" placeholder="Full-measure rest">${esc(m.text[p])}</textarea><button class="icon-btn" data-hear="${p}" aria-label="Hear ${partNames[p]}" title="Hear ${partNames[p]}">${icon("play",13)}</button></div>`).join("")}</div></div>
      <details class="import-details" id="note-editor"><summary>Edit an individual note</summary>
      <div class="import-fields">
      <label class="field">Part<select id="edit-part">${parts.map(p=>`<option value="${p}">${partNames[p]}</option>`).join("")}</select></label>
      <label class="field">Note<select id="edit-choice"></select></label>
      <label class="field">Pitch<input id="edit-pitch" placeholder="e.g. Bb4"></label>
      <label class="field">Start in quarter beats from zero<input id="edit-start" type="number" min="0" step="any"></label>
      <label class="field">Duration in quarter beats<input id="edit-duration" type="number" min=".001" step="any"></label>
      <label class="note-tie"><input type="checkbox" id="edit-tie"> Tied from previous note</label></div>
      <div class="import-actions"><button class="btn" id="remove-note">Remove note</button><button class="btn" id="write-note">Add note</button></div></details>
      <details class="import-details"><summary>How to edit notes and pickups</summary><p>Write each note as <code>start:pitch/duration</code> in quarter-note beats, counting from zero. <code>1:Bb4/2</code> begins on the second beat and lasts two beats. A piano chord can be written <code>0:C4+E4+G4/1</code>. Gaps are rests. Mark a tied continuation with <code>~</code>, as in <code>0:C4~/1</code>. Use one melody for the solo.</p>
      <label class="field length-field">Length of this measure in quarter-note beats<input id="measure-length" type="number" step="any" min=".125" max="64" value="${shown(m.length)}"></label></details>
      <p class="recognition-note">Check accidentals, ties, voices and rhythms against the print. Measures play in printed order. Use Loop in rehearsal for repeated passages.</p>`;
    if(xml){
      const drawSolo=()=>{
        const previewMeasure={...m,text:{...m.text,solo:$("#part-solo").value}};
        try{
          const bar=buildImportedBar(previewMeasure,draft.settings,measure);
          const piece={meter:m.meter,clef:m.clef,fifths:m.fifths,bars:[bar]};
          $("#xml-staff").innerHTML=engrave(piece,timeline(piece),0,400);
          const barNumber=m.number||String(measure+1);
          $("#xml-staff .bar-number").textContent=barNumber;
          const region=$("#xml-staff .measure");
          region.removeAttribute("role");region.removeAttribute("tabindex");region.setAttribute("aria-label","Measure "+barNumber);
        }catch{$("#xml-staff").textContent="Edit the solo notes to update the preview.";}
      };
      drawSolo();$("#part-solo").oninput=drawSolo;
    }
    bindNoteEditor(m);$("#hear-measure").onclick=()=>listen();for(const b of root.querySelectorAll("[data-hear]"))b.onclick=()=>listen(b.dataset.hear);
  }
  if(id){
    root.innerHTML=heading("Review the score","Loading your saved measures…");
    importedReview(id).then(saved=>{if(!active)return;if(!saved)throw Error("The saved review is unavailable in this browser.");draft=saved;if(draft.chamber)chamberReview();else review();})
      .catch(e=>{if(active)root.innerHTML=heading("Review the score","")+pdfNote(e.message)+'<a class="btn" href="#library">Music library</a>';});
  }else choose();
  return ()=>{active=false;job.abort();selectAudio(null);opened?.close();hush();};
}
