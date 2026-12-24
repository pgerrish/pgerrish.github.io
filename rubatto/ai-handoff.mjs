// User-mediated handoff. No cross-origin DOM access, no automatic submission,
// and no permission to read the user's Downloads directory.
export function mountAIHandoff(host,{pdf,prompt,signal,onResult}){
  const $=id=>host.querySelector(id);
  const live=()=>!signal.aborted&&host.isConnected;
  const note=message=>{if(live())$("#ai-copy-note").textContent=message;};
  let submitting=false;
  function savePDF(){
    if(!pdf)return false;
    const url=URL.createObjectURL(pdf),a=document.createElement("a");
    a.href=url;a.download=pdf.name;a.click();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
    return true;
  }
  function copyPrompt(){
    // Start clipboard access while this tab still has focus and the user
    // gesture is active, before opening the external tab.
    if(navigator.clipboard?.writeText){
      try{return navigator.clipboard.writeText(prompt).then(()=>true,()=>false);}
      catch{return Promise.resolve(false);}
    }
    return Promise.resolve(false);
  }
  $("#ai-prompt").value=prompt;
  $("#ai-save-passage").hidden=!pdf;
  $("#ai-save-passage").onclick=()=>{if(savePDF())note("Selected PDF downloaded: "+pdf.name+".");};
  $("#ai-open").textContent=pdf?"Open ChatGPT, copy prompt & download PDF":"Open ChatGPT and copy prompt";
  $("#ai-open").onclick=()=>{
    if(submitting||!live())return;
    submitting=true;
    const copied=copyPrompt();
    let saved=false;
    try{saved=savePDF();}catch{}
    window.open("https://chatgpt.com/","_blank","noopener,noreferrer");
    void copied.then(ok=>{
      if(!live())return;
      if(!ok)$("#ai-prompt").select();
      note((ok?"Prompt copied. Paste it into ChatGPT. ":"Clipboard unavailable; copy the selected prompt manually. ")+(saved?"The selected PDF is in your browser downloads. Drag it into ChatGPT or use Attach. ":"Attach the selected score manually. ")+"Submit there, then download the returned MXL and drop it below.");
    }).finally(()=>{submitting=false;});
  };
  const drop=$("#ai-return-drop"),input=$("#ai-result");
  let importing=false,depth=0;
  function receive(files){
    if(importing||!live())return;
    const all=Array.from(files||[]);
    if(all.length!==1){note("Drop exactly one returned .mxl, .musicxml or .xml file.");return;}
    const f=all[0];
    if(!/\.(mxl|musicxml|xml)$/i.test(f.name)){note("Please drop a MusicXML or MXL file, not a PDF, ZIP or link.");return;}
    importing=true;note("Importing "+f.name+"…");onResult(f);
  }
  const hasFiles=e=>Array.from(e.dataTransfer?.types||[]).includes("Files");
  drop.addEventListener("dragenter",e=>{e.preventDefault();depth++;drop.classList.add("drag");});
  drop.addEventListener("dragover",e=>{e.preventDefault();if(e.dataTransfer)e.dataTransfer.dropEffect=hasFiles(e)?"copy":"none";});
  drop.addEventListener("dragleave",e=>{e.preventDefault();if(--depth<=0){depth=0;drop.classList.remove("drag");}});
  drop.addEventListener("drop",e=>{e.preventDefault();e.stopPropagation();depth=0;drop.classList.remove("drag");receive(e.dataTransfer?.files);});
  drop.addEventListener("paste",e=>{if(e.clipboardData?.files.length){e.preventDefault();receive(e.clipboardData.files);}});
  drop.addEventListener("keydown",e=>{if(e.target===drop&&(e.key==="Enter"||e.key===" ")){e.preventDefault();input.click();}});
  drop.addEventListener("click",e=>{if(e.target!==input)input.click();});
  input.addEventListener("change",()=>{if(input.files?.length)receive(input.files);});
}
