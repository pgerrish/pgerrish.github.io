import {soundingLine,parts} from "./import-score.js";
import {performanceWarp} from "./reference-analysis.js";
import {escapeHtml as esc} from "./dialogs.js";
export function guidePlan(measures,scope){
  const notes=[];let total=0;
  for(const [bar,m] of measures.entries()){
    for(const part of parts){
      if(scope==="solo"&&part!=="solo"||scope==="piano"&&part==="solo")continue;
      for(const n of soundingLine(m,part))notes.push({...n,at:total+n.beat,bar,part});
    }
    total+=m.length;
  }
  return {total,notes:notes.sort((a,b)=>a.at-b.at)};
}
export function replaceGuideNote(m,c,undo=false){
  const from=undo?c.to:c.from,to=undo?c.from:c.to;
  let changed=false;
  const line=m.text[c.part].replace(/\S+/g,token=>{
    const match=/^([^:]+):([^/]+)\/(.+)$/.exec(token);
    if(changed||!match||Math.abs(+match[1]-c.beat)>.001||Math.abs(+match[3]-c.duration)>.001)return token;
    const names=match[2].split("+"),normalize=n=>n.replaceAll("♭","b").replaceAll("♯","#").toUpperCase();
    const idx=names.findIndex(n=>normalize(n)===normalize(from));
    if(idx<0||names.some(n=>normalize(n.replace(/~$/,""))===normalize(to)))return token;
    changed=true;names[idx]=to;return match[1]+":"+names.join("+")+"/"+match[3];
  });
  if(changed)m.text[c.part]=line;
  return changed;
}
export async function compareFile(file,plan,signal,onProgress){
  const stopped=()=>signal.throwIfAborted();
  if(file.size>150*1024*1024)throw Error("Choose a recording under 150 MB or trim it to the imported passage.");
  const Decoder=globalThis.OfflineAudioContext||globalThis.webkitOfflineAudioContext;
  if(!Decoder)throw Error("This browser cannot decode reference audio.");
  const rate=11025,decoder=new Decoder(1,1,rate);
  const bytes=await file.arrayBuffer();stopped();
  let decoded;
  try{decoded=await decoder.decodeAudioData(bytes);}catch{throw Error("The recording could not be decoded. Choose a playable MP3.");}
  stopped();
  const samples=decoded.getChannelData(0).slice();
  // Use one channel if the stereo mix largely cancels in mono.
  if(decoded.numberOfChannels>1){
    const right=decoded.getChannelData(1);let leftEnergy=0,rightEnergy=0,sumEnergy=0;
    for(let i=0;i<samples.length;i+=32){leftEnergy+=samples[i]**2;rightEnergy+=right[i]**2;sumEnergy+=(samples[i]+right[i])**2;}
    if(sumEnergy>.2*(leftEnergy+rightEnergy)){for(let i=0;i<samples.length;i++)samples[i]=(samples[i]+right[i])/2;}
    else if(rightEnergy>leftEnergy)samples.set(right);
  }
  const sampleRate=decoded.sampleRate;decoded=null;
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL("./reference-worker.js",import.meta.url),{type:"module"});
    const close=()=>{worker.terminate();signal.removeEventListener("abort",cancel);};
    const cancel=()=>{close();reject(new DOMException("Cancelled","AbortError"));};
    signal.addEventListener("abort",cancel,{once:true});
    worker.onerror=()=>{close();reject(Error("The recording analysis could not finish. Try a shorter excerpt."));};
    worker.onmessage=({data})=>{
      if("progress" in data){onProgress(data.progress);return;}
      close();if(data.error)reject(Error(data.error));else resolve(data.result);
    };
    worker.postMessage({samples,rate:sampleRate,plan},[samples.buffer]);
  });
}

export function recordingPlan(track,skipRepeats=false){
  const written=skipRepeats&&track.writtenEvents,events=written||track.events;
  const total=written?track.bars.at(-1).end:track.total;
  const notes=events.filter(e=>e.lane!=="click"&&e.pitch!=null&&e.duration>0).map(e=>
    ({at:e.beat,part:e.lane,pitch:e.pitch,duration:e.duration}));
  let hash=2166136261;
  for(const n of notes)for(const c of `${n.part}:${n.pitch}:${n.at.toFixed(4)}:${n.duration.toFixed(4)};`)
    hash=Math.imul(hash^c.charCodeAt(0),16777619);
  return {total,notes,key:`${total.toFixed(4)}:${notes.length}:${hash>>>0}`};
}

export function savedRecordingWarp(track,phrasing){
  if(!phrasing?.enabled||phrasing?.key!==recordingPlan(track).key)return null;
  return performanceWarp(phrasing.times,track.total);
}

async function decodeRecording(file,signal){
  const Decoder=globalThis.OfflineAudioContext||globalThis.webkitOfflineAudioContext;
  if(!Decoder)throw Error("This browser cannot decode the recording.");
  if(file.size>100*1024*1024)throw Error("Choose a single movement under 100 MB.");
  const bytes=await file.arrayBuffer();signal.throwIfAborted();
  let audio;
  try{audio=await new Decoder(1,1,22050).decodeAudioData(bytes);}
  catch{throw Error("This audio could not be decoded. Try a playable MP3 or WAV.");}
  signal.throwIfAborted();
  if(audio.duration>720)throw Error("Trim the recording to one movement, up to 12 minutes.");
  return audio;
}

function recordingWork(payload,transfer,signal,progress){
  return new Promise((resolve,reject)=>{
    signal.throwIfAborted();
    const w=new Worker(new URL("./reference-worker.js",import.meta.url),{type:"module"});
    const close=()=>{w.terminate();signal.removeEventListener("abort",cancel);};
    const cancel=()=>{close();reject(new DOMException("Cancelled","AbortError"));};
    signal.addEventListener("abort",cancel,{once:true});
    w.onerror=()=>{close();reject(Error("Recording analysis stopped. Try a shorter movement."));};
    w.onmessage=({data})=>{
      if("progress" in data){progress(data.progress);return;}
      close();if(data.error)reject(Error(data.error));else resolve(data.result);
    };
    try{w.postMessage(payload,transfer);}catch(e){close();reject(e);}
  });
}

export function recordingDialog(dialogs,{score,track,chosen,phrasing,save}){
  const $=s=>document.querySelector(s);
  const parts=score.chamber??[{id:"guide",name:score.instrument||"Solo"},{id:"piano",name:"Piano"}];
  let job=null,audio=null,aligned=null,inputURL="",outputURL="",file=null,closed=false;
  const stopAudio=el=>{el.pause();el.removeAttribute("src");el.load();};
  const dropOutput=()=>{
    if(outputURL){stopAudio($("#recording-minus"));URL.revokeObjectURL(outputURL);outputURL="";}
    $("#recording-output").hidden=true;
  };
  const matched=phrasing?.key===recordingPlan(track).key&&performanceWarp(phrasing.times,track.total);
  dialogs.show("Import recording",`<p><strong>${esc(score.title)}</strong></p>
    <p>Choose a recording of this movement in the score’s original key. Rubatto estimates where the music speeds up and slows down, and can try reducing one part in the original mix. Audio stays on this device.</p>
    <p>For neural separation and phone conducting, <a href="#orchestra/prepare">open Note Surgeon in Ensemble OR</a>.</p>
    <label class="field">Recording (MP3 or WAV)<input id="performance-file" type="file" accept=".mp3,.wav,audio/mpeg,audio/wav,audio/x-wav"></label>
    ${track.writtenEvents?'<label class="field-row"><input type="checkbox" id="recording-no-repeat"> Recording skips all written repeats</label>':""}
    <div class="modal-actions left"><button type="button" class="btn primary" id="align-recording" disabled>Align to score</button><button type="button" class="btn" id="cancel-recording" hidden>Cancel analysis</button></div>
    <p id="recording-status" role="status"></p>
    <div id="recording-original-box" hidden><h3>Original mix</h3><audio id="recording-original" controls preload="metadata" aria-label="Original mix" style="width:100%"></audio></div>
    <div id="recording-reduce-box" hidden>
      <h3>Reduce one part (experimental)</h3>
      <p>Shared notes and room sound can remain. Reducing one part can also change the sound of the other parts.</p>
      <label class="field">Part to reduce<select id="recording-lane">${parts.map(c=>`<option value="${esc(c.id)}" ${c.id===chosen?"selected":""}>${esc(c.name)}</option>`).join("")}</select></label>
      <label class="field">Reduction style<select id="recording-strength"><option value="protect">Protect other parts</option><option value="strong">Stronger reduction</option></select></label>
      <div class="modal-actions left"><button type="button" class="btn" id="make-minus">Make preview</button></div>
      <div id="recording-output" hidden><audio id="recording-minus" controls preload="metadata" aria-label="Reduced mix" style="width:100%"></audio>
      <div class="modal-actions left"><a class="btn" id="download-minus" download>Download WAV</a></div></div>
    </div>
    <hr><h3>Recorded phrasing</h3>
    <p>Use the recording’s estimated tempo contour in Listen mode, at your chosen BPM, instead of tempo variation. This does not copy bowing or dynamics, or change Follow me.</p>
    <div class="modal-actions left"><button type="button" class="btn" id="use-phrasing" hidden>Use recorded phrasing</button><label class="field-row" id="saved-phrasing" ${matched?"":"hidden"}><input type="checkbox" id="phrasing-enabled" ${matched&&phrasing.enabled?"checked":""}> Use saved phrasing</label></div>`,
    ()=>{
      closed=true;job?.abort();stopAudio($("#recording-original"));stopAudio($("#recording-minus"));
      if(inputURL)URL.revokeObjectURL(inputURL);if(outputURL)URL.revokeObjectURL(outputURL);audio=null;
    });
  const align=$("#align-recording"),cancel=$("#cancel-recording"),status=$("#recording-status"),reduce=$("#make-minus"),
    input=$("#performance-file"),repeat=$("#recording-no-repeat"),lane=$("#recording-lane"),use=$("#use-phrasing"),saved=$("#saved-phrasing"),
    strength=$("#recording-strength"),enabled=$("#phrasing-enabled"),original=$("#recording-original"),minus=$("#recording-minus");
  original.onplay=()=>minus.pause();minus.onplay=()=>original.pause();
  const sync=()=>{
    align.disabled=!file||!!job;input.disabled=!!job;cancel.hidden=!job;reduce.disabled=!!job;
    if(repeat)repeat.disabled=!!job;lane.disabled=!!job;strength.disabled=!!job;use.disabled=!!job;
  };
  function resetAlignment(){
    aligned=null;dropOutput();$("#recording-reduce-box").hidden=true;use.hidden=true;status.textContent="";sync();
  }
  input.onchange=()=>{
    if(!input.files[0])return;
    file=input.files[0];audio=null;
    stopAudio(original);if(inputURL)URL.revokeObjectURL(inputURL);
    inputURL=URL.createObjectURL(file);original.src=inputURL;
    $("#recording-original-box").hidden=false;resetAlignment();
  };
  if(repeat)repeat.onchange=resetAlignment;
  lane.onchange=strength.onchange=dropOutput;
  cancel.onclick=()=>job?.abort();
  async function run(action){
    if(job)return;
    job=new AbortController();const {signal}=job;sync();
    try{await action(signal);}
    catch(e){if(!closed)status.textContent=e.name==="AbortError"?"Cancelled.":e.message;}
    finally{job=null;if(!closed)sync();}
  }
  align.onclick=()=>{
    resetAlignment();void run(async signal=>{
      status.textContent="Reading the recording…";
      audio??=await decodeRecording(file,signal);
      const l=audio.getChannelData(0),r=audio.numberOfChannels>1?audio.getChannelData(1):null;
      let a=0,b=0,c=0;
      if(r)for(let i=0;i<l.length;i+=32){a+=l[i]**2;b+=r[i]**2;c+=(l[i]+r[i])**2;}
      const mono=new Float32Array(Math.floor(l.length/2));
      for(let i=0;i<mono.length;i++){
        const j=2*i,p=(l[j]+l[j+1])/2,q=r?(r[j]+r[j+1])/2:p;
        mono[i]=r&&c>.2*(a+b)?(p+q)/2:b>a?q:p;
      }
      const plan=recordingPlan(track,!!repeat?.checked);
      const result=await recordingWork({task:"align",samples:mono,rate:audio.sampleRate/2,plan},[mono.buffer],signal,
        p=>status.textContent="Reading pitches · "+Math.round(p*100)+"%");
      signal.throwIfAborted();aligned={...result,plan};
      $("#recording-reduce-box").hidden=false;
      use.hidden=!!repeat?.checked||!performanceWarp(result.times,plan.total);
      status.textContent=repeat?.checked?
        "Aligned without repeats. You can reduce a part, but phrasing needs a recording that follows Rubatto’s playback order.":
        "Estimated alignment ready. Compare the original and reduced mixes by ear.";
    });
  };
  reduce.onclick=()=>{
    if(!aligned||!audio)return;dropOutput();
    void run(async signal=>{
      const choice=lane.value,part=parts.find(x=>x.id===choice)?.name??"selected part";
      if(!aligned.plan.notes.some(n=>n.part===choice))throw Error("This part has no sounding notes in the score.");
      status.textContent="Reducing "+part+"…";
      const channels=Array.from({length:Math.min(2,audio.numberOfChannels)},(_,i)=>audio.getChannelData(i).slice());
      const output=await recordingWork({task:"reduce",channels,rate:audio.sampleRate,plan:aligned.plan,times:aligned.times,lane:choice,amount:.96,strong:strength.value==="strong"},
        channels.map(c=>c.buffer),signal,p=>status.textContent="Reducing "+part+" · "+Math.round(p*100)+"%");
      signal.throwIfAborted();
      outputURL=URL.createObjectURL(new Blob([output],{type:"audio/wav"}));
      minus.src=outputURL;
      const dl=$("#download-minus");dl.href=outputURL;dl.download=file.name.replace(/\.[^.]+$/,"")+" - less "+part.replace(/[\\/:*?"<>|]/g,"_")+".wav";
      $("#recording-output").hidden=false;
      status.textContent=part+" reduced, not isolated. Listen for bleed or changes in the other parts.";
    });
  };
  use.onclick=()=>{
    if(!aligned||repeat?.checked)return;
    phrasing={key:aligned.plan.key,times:aligned.times.map(t=>Math.round(t*1000)/1000),enabled:true};
    const durable=save(phrasing);
    enabled.checked=true;saved.hidden=false;
    status.textContent=durable?"Phrasing saved. Select Listen and press Play to hear it.":"Phrasing enabled for now; the browser could not save it.";
  };
  enabled.onchange=()=>{
    phrasing={...phrasing,enabled:enabled.checked};save(phrasing);
    status.textContent=enabled.checked?"Saved phrasing is on in Listen mode.":"Recorded phrasing is off.";
  };
}
