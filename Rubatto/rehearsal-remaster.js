// Remaster operates only on the accompaniment already contained in a rehearsal.
// The score, timing map, part selection and original recording remain untouched.
const dbGain=db=>Math.pow(10,db/20);
export const remasterDefaults=Object.freeze({rumble:0,hiss:0,hum:0,bass:0,presence:0,treble:0,gain:0,normalize:false});
const numeric=(value,lo,hi,fallback=0)=>Number.isFinite(Number(value))?Math.min(hi,Math.max(lo,Number(value))):fallback;
export function remasterSettings(values={}){
  return {rumble:numeric(values.rumble,0,150),hiss:numeric(values.hiss,0,20000),hum:[50,60].includes(Number(values.hum))?Number(values.hum):0,
    bass:numeric(values.bass,-12,12),presence:numeric(values.presence,-12,12),treble:numeric(values.treble,-12,12),gain:numeric(values.gain,-18,12),normalize:!!values.normalize};
}
const ctxCtor=()=>globalThis.AudioContext||globalThis.webkitAudioContext;
const offlineCtor=()=>globalThis.OfflineAudioContext||globalThis.webkitOfflineAudioContext;
function filter(ctx,head,type,frequency,Q,gain=0){
  const node=ctx.createBiquadFilter();
  node.type=type;node.frequency.value=Math.max(1,Math.min(frequency,ctx.sampleRate/2-1));
  if(Q!==null)node.Q.value=Q;
  if(["lowshelf","highshelf","peaking"].includes(type))node.gain.value=gain;
  head.connect(node);return node;
}
export function peakScale(peak,normalize=false){
  if(!(peak>0)||!Number.isFinite(peak))return 1;
  const ceiling=dbGain(-1);
  return normalize?ceiling/peak:Math.min(1,ceiling/peak);
}
function absPeak(buffer){
  let peak=0;
  for(let c=0;c<buffer.numberOfChannels;c++){
    const v=buffer.getChannelData(c);
    for(let i=0;i<v.length;i++)peak=Math.max(peak,Math.abs(v[i]));
  }
  return peak;
}
export async function renderRemaster(buffer,settings={},start=0,length=buffer.duration){
  const s=remasterSettings(settings);const rate=buffer.sampleRate;
  const first=Math.max(0,Math.min(Math.round(start*rate),buffer.length-1));
  const frames=Math.min(buffer.length-first,Math.max(1,Math.round(length*rate)));
  const Offline=offlineCtor(); if(!Offline)throw Error("This browser does not support offline audio filters.");
  const ctx=new Offline(Math.min(2,buffer.numberOfChannels),frames,rate);
  const src=ctx.createBufferSource();src.buffer=buffer;
  let head=src;
  if(s.rumble>0)head=filter(ctx,head,"highpass",s.rumble,Math.SQRT1_2);
  if(s.hum>0){head=filter(ctx,head,"notch",s.hum,25);head=filter(ctx,head,"notch",s.hum*2,25);}
  if(s.bass!==0)head=filter(ctx,head,"lowshelf",180,null,s.bass);
  if(s.presence!==0)head=filter(ctx,head,"peaking",2500,0.85,s.presence);
  if(s.treble!==0)head=filter(ctx,head,"highshelf",6500,null,s.treble);
  if(s.hiss>0)head=filter(ctx,head,"lowpass",s.hiss,Math.SQRT1_2);
  const gain=ctx.createGain();gain.gain.value=dbGain(s.gain);head.connect(gain);gain.connect(ctx.destination);
  src.start(0,first/rate,frames/rate);
  const result=await ctx.startRendering();
  const factor=peakScale(absPeak(result),s.normalize);
  if(factor!==1)for(let c=0;c<result.numberOfChannels;c++){
    const v=result.getChannelData(c);for(let i=0;i<v.length;i++)v[i]*=factor;
  }
  return {buffer:result,factor};
}
export async function encodeRemaster(buffer,progress=()=>{}){
  const worker=new Worker(new URL("./remaster-mp3-worker.js?v=1",import.meta.url));
  let pending;
  worker.onmessage=({data})=>{
    const p=pending;pending=null;
    if(!p)return;
    data.error?p.reject(Error(data.error)):p.resolve(data);
  };
  worker.onerror=e=>{const p=pending;pending=null;p?.reject(Error(e.message||"MP3 encoding failed."));};
  function call(data,transfer=[]){return new Promise((resolve,reject)=>{
    pending={resolve,reject};try{worker.postMessage(data,transfer);}catch(e){pending=null;reject(e)}
  });}
  try{
    await call({action:"start",rate:buffer.sampleRate,channels:buffer.numberOfChannels});
    const stride=1048576; // stream short PCM blocks; don't copy the entire concerto
    for(let start=0;start<buffer.length;start+=stride){
      const end=Math.min(start+stride,buffer.length);
      const channels=Array.from({length:buffer.numberOfChannels},(_,c)=>buffer.getChannelData(c).slice(start,end));
      const result=await call({action:"chunk",channels},channels.map(c=>c.buffer));
      if(result.frames!==end)throw Error("An audio block was lost while encoding.");
      progress(end/buffer.length);
    }
    const result=await call({action:"finish"});
    if(result.frames!==buffer.length||!result.file?.size)throw Error("Incomplete MP3 output.");
    return result.file;
  }finally{worker.terminate();}
}
const pad=n=>String(n).padStart(2,"0");
function clock(sec){sec=Math.max(0,Math.floor(sec));return Math.floor(sec/60)+":"+pad(sec%60);}
const controls=[
  ["rumble","Rumble / high-pass",0,150,5,"Hz",0,"20–50 Hz removes deep rumble."],
  ["hiss","Hiss / low-pass",0,20000,500,"Hz",0,"Turn down the cutoff to soften residual hiss."],
  ["bass","Bass", -12,12,1,"dB",0,"Low shelf at 180 Hz."],
  ["presence","Presence", -12,12,1,"dB",0,"Broad midrange at 2.5 kHz."],
  ["treble","Treble", -12,12,1,"dB",0,"High shelf at 6.5 kHz."],
  ["gain","Output level",-18,12,1,"dB",0,"Clips are prevented automatically."]
];
function preset(name){
  return name==="clean"?{...remasterDefaults,rumble:35,hum:60}:
    name==="soft"?{...remasterDefaults,rumble:25,presence:-3,treble:-3,hiss:11000}:
    name==="warm"?{...remasterDefaults,rumble:25,bass:2,presence:-2,treble:-1}:
    {...remasterDefaults};
}
function buildDialog(){
  const box=document.createElement("dialog");
  box.className="rubatto-remaster";box.setAttribute("aria-labelledby","rm-heading");
  box.innerHTML=`<style>
    .rubatto-remaster{box-sizing:border-box;width:min(670px,calc(100vw - 24px));max-height:90vh;overflow:auto;border:1px solid #a9b0bd;border-radius:15px;background:Canvas;color:CanvasText;padding:24px;box-shadow:0 12px 70px #0005;color-scheme:light dark}
    .rubatto-remaster::backdrop{background:#1319259c}
    .rubatto-remaster h2{margin:0 0 4px;font-size:1.5rem}.rubatto-remaster p{margin:8px 0 14px;line-height:1.4}
    .rubatto-remaster .rm-top,.rubatto-remaster .rm-actions{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px}
    .rubatto-remaster .rm-control{display:grid;grid-template-columns:150px minmax(90px,1fr) 75px;align-items:center;gap:10px;margin:10px 0}
    .rubatto-remaster .rm-control small{grid-column:2/4;opacity:.75;font-size:.75rem;margin-top:-7px}
    .rubatto-remaster input[type=range]{width:100%;accent-color:#478ec7}
    .rubatto-remaster output{font-size:.85rem;text-align:right;font-variant-numeric:tabular-nums}
    .rubatto-remaster button,.rubatto-remaster select{border:1px solid #8f9cae;border-radius:8px;padding:8px 12px;background:Canvas;color:CanvasText;cursor:pointer}
    .rubatto-remaster button:disabled{opacity:.45;cursor:default}
    .rubatto-remaster .rm-primary{background:#246ca7;color:white;border-color:#246ca7}
    .rubatto-remaster fieldset{border:1px solid #9aa5b6;border-radius:10px;padding:10px 12px;margin:14px 0}
    .rubatto-remaster legend{font-weight:600;padding:0 5px}
    .rubatto-remaster label.rm-check{display:block;margin:12px 0}
    .rubatto-remaster .rm-status{min-height:2.6em;font-size:.9rem;margin:14px 0 5px}
    .rubatto-remaster progress{width:100%;height:6px;accent-color:#478ec7}
    @media(max-width:460px){.rubatto-remaster{padding:14px}.rubatto-remaster .rm-control{grid-template-columns:110px minmax(60px,1fr) 65px;font-size:.86rem}.rubatto-remaster button{padding:7px 9px}}
  </style>
    <h2 id="rm-heading">Remaster accompaniment</h2>
    <p id="rm-piece"></p>
    <div class="rm-top"><label>Preset <select id="rm-preset"><option value="neutral">No adjustments</option><option value="clean">Remove rumble / hum</option><option value="soft">Softer brilliance</option><option value="warm">Warmer sound</option><option value="custom">Custom</option></select></label><button type="button" id="rm-reset">Reset</button></div>
    <fieldset><legend>Filters and tone</legend><div id="rm-controls"></div><label class="rm-check">Mains hum <select id="rm-hum"><option value="0">Off</option><option value="50">50 Hz and 100 Hz</option><option value="60">60 Hz and 120 Hz</option></select></label>
    <label class="rm-check"><input type="checkbox" id="rm-normalize"> Normalize peak to −1 dBFS</label></fieldset>
    <fieldset><legend>Compare a 20-second excerpt</legend>
      <label for="rm-start">Preview start <output id="rm-position">0:00</output></label><input type="range" id="rm-start" min="0" max="0" value="0" step="1">
      <div class="rm-actions"><button id="rm-original" type="button" disabled>Original A</button><button id="rm-preview" type="button" disabled>Remastered B</button><button id="rm-stop" type="button" disabled>Stop</button></div>
      <p><small>Both previews use the same starting position. Normalization is based on the excerpt here and the entire recording on export.</small></p>
    </fieldset>
    <progress id="rm-progress" max="1" value="0" hidden></progress>
    <p class="rm-status" id="rm-status" role="status" aria-live="polite">Reading the saved recording…</p>
    <div class="rm-actions"><button type="button" id="rm-cancel">Close</button><button id="rm-save" class="rm-primary" type="button" disabled>Save remastered copy</button></div>
    <p><small>The score, measure timings and original rehearsal are preserved. These filters adjust existing sound; they cannot reconstruct notes that were removed.</small></p>`;
  const group=box.querySelector("#rm-controls");
  for(const [key,label,min,max,step,unit,value,help] of controls){
    const row=document.createElement("div");row.className="rm-control";
    row.innerHTML=`<label for="rm-${key}">${label}</label><input id="rm-${key}" type="range" min="${min}" max="${max}" step="${step}" value="${value}"><output for="rm-${key}"></output><small>${help}</small>`;
    group.append(row);
  }
  return box;
}
export function openRemaster({entry,onSave}){
  if(!entry?.file?.size||typeof onSave!=="function")throw Error("Open a saved score and accompaniment first.");
  const Audio=ctxCtor();
  if(!Audio)throw Error("Audio processing is not available in this browser.");
  const dialog=buildDialog();document.body.append(dialog);
  const $=id=>dialog.querySelector("#rm-"+id);
  $("piece").textContent=entry.title||"Saved rehearsal";
  let ctx=null,buffer=null,source=null,busy=false,closed=false,previewing=false,serial=0;
  function status(msg){if(!closed)$("status").textContent=msg;}
  function read(){
    const values={hum:$("hum").value,normalize:$("normalize").checked};
    controls.forEach(([key])=>values[key]=$ (key).value);
    return remasterSettings(values);
  }
  function labels(){
    for(const [key,,min,, ,unit] of controls){
      const inp=$(key),v=Number(inp.value),o=dialog.querySelector('output[for="'+inp.id+'"]');
      o.textContent=unit==="Hz"&&v===0?"Off":(v>0&&unit==="dB"?"+":"")+v+" "+unit;
    }
  }
  function apply(values){
    controls.forEach(([key])=>$(key).value=values[key]);
    $("hum").value=String(values.hum);$("normalize").checked=values.normalize;labels();
  }
  function change(){labels();$("preset").value="custom";}
  controls.forEach(([key])=>$(key).addEventListener("input",change));
  $("hum").addEventListener("change",change);$("normalize").addEventListener("change",change);
  $("preset").addEventListener("change",()=>{if($("preset").value!=="custom")apply(preset($("preset").value));});
  $("reset").addEventListener("click",()=>{$("preset").value="neutral";apply(remasterDefaults);});
  $("start").addEventListener("input",()=>{$("position").textContent=clock($("start").value);});
  function updateButtons(){
    $("original").disabled=busy||previewing||!buffer;$("preview").disabled=busy||previewing||!buffer;
    $("stop").disabled=!(source||previewing)||busy;$("save").disabled=busy||previewing||!buffer;
    $("cancel").disabled=busy;dialog.querySelectorAll("input,select,#rm-reset").forEach(el=>el.disabled=busy);
  }
  function stop(){
    serial++;previewing=false;
    if(source){source.onended=null;try{source.stop()}catch{}source.disconnect();source=null;}
    if(!closed)updateButtons();
  }
  async function preview(remastered){
    stop();const token=serial;previewing=true;updateButtons();
    try{
      await ctx.resume();
      const at=Number($("start").value),length=Math.min(20,buffer.duration-at);
      let clip=buffer,start=at;
      if(remastered){
        status("Preparing the remastered excerpt…");
        const result=await renderRemaster(buffer,read(),at,length);clip=result.buffer;start=0;
      }
      if(closed||token!==serial)return;
      previewing=false;source=ctx.createBufferSource();source.buffer=clip;source.connect(ctx.destination);
      source.onended=()=>{if(token===serial){source=null;updateButtons();status("Preview finished. Compare A or B, then save a copy.");}};
      source.start(0,start,length);
      status((remastered?"Remastered B":"Original A")+" · "+clock(at)+"–"+clock(at+length));
      updateButtons();
    }catch(e){if(!closed&&token===serial){previewing=false;updateButtons();status(e?.message||String(e));}}
  }
  $("original").addEventListener("click",()=>preview(false));$("preview").addEventListener("click",()=>preview(true));
  $("stop").addEventListener("click",()=>{stop();status("Preview stopped.");});
  $("save").addEventListener("click",async()=>{
    if(busy||!buffer)return;
    stop();busy=true;updateButtons();$("progress").hidden=false;$("progress").value=0;
    try{
      status("Applying filters to the full recording…");
      const result=await renderRemaster(buffer,read());
      if(result.buffer.length!==buffer.length)throw Error("The filtered recording must retain its original length.");
      status("Encoding the remastered MP3…");
      const file=await encodeRemaster(result.buffer,value=>{
        $("progress").value=.15+.85*value;
        status("Encoding the remastered MP3… "+Math.round(100*value)+"%");
      });
      status("Saving a new rehearsal…");
      await onSave({...entry,file,title:(entry.title||"Rehearsal")+" (Remastered)"});
      busy=false;dialog.close();
    }catch(e){busy=false;updateButtons();$("progress").hidden=true;status(e?.message||String(e));}
  });
  function clean(){
    if(closed)return;closed=true;stop();ctx?.close().catch(()=>{});buffer=null;dialog.remove();
  }
  $("cancel").addEventListener("click",()=>{if(!busy)dialog.close();});
  dialog.addEventListener("cancel",e=>{if(busy)e.preventDefault();});
  dialog.addEventListener("close",clean,{once:true});
  apply(remasterDefaults);dialog.showModal();
  (async()=>{
    try{
      // 44.1 kHz is supported by the existing MP3 encoder. No changes to speed
      // or musical pitch; resampling only changes the sample representation.
      ctx=new Audio({sampleRate:44100});
      const result=await ctx.decodeAudioData(await entry.file.arrayBuffer());
      if(closed)return;
      if(!result.length||result.numberOfChannels>2)throw Error("Choose a mono or stereo recording.");
      buffer=result;$("start").max=String(Math.max(0,Math.floor(buffer.duration-1)));
      status(clock(buffer.duration)+" recording ready. Set filters and compare the same excerpt.");
      updateButtons();
    }catch(e){status(e?.message||"Could not read the MP3.");}
  })();
  return dialog;
}
