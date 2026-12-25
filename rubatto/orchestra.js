import {answerLibraryRequest,libraryRequest} from "./orchestra-library.js?v=repertoire-4";
import {clamp,durationText,pitchName} from "./music.js";
import {Conductor,floorAt} from "./conductor.js";
import {mappedBeatCues} from "./virtual-conductor.js?v=beethoven-1";
import {EnsemblePlayer,prepareEnsemble} from "./ensemble-playback.js?v=seating-1";
import {asMXL,checkMap,openRehearsal,saveRehearsal} from "./rehearsal-file.js";

const panel=`
<div class="page-head orch-top">
  <div><h1>Ensemble Design</h1><p id="orch-intro"><strong>Web edition.</strong> Bring your own MP3 and matching MusicXML (MXL), or try a sample below. Audio processing stays on this device; saved pairs are stored in this browser. <a href="#library">Browse repertoire</a> for score practice.</p></div>
  <div class="orch-actions">
    <button class="btn" id="orch-switch" hidden>Return to Note Surgeon</button>
    <a class="btn" href="#import">Import score only</a><button class="btn" id="orch-open">Open MP3 or rehearsal</button>
    <input type="file" hidden id="orch-file" accept=".mp3,audio/mpeg,.rubatto">
  </div>
</div>
<p id="orch-loading" role="status" hidden>Opening the score and recording…</p>
<p id="orch-error" role="alert" hidden></p>
<section class="orch-deck" aria-label="Ensemble Design rehearsal" hidden>
  <div class="orch-copy">
    <div class="orch-actions"><span class="orch-kicker" id="orch-instrument"></span>
      <a class="btn" id="orch-score" hidden>Download MXL</a><button class="btn" id="orch-save">Save rehearsal</button></div>
    <h2 id="orch-title"></h2>
    <div class="orch-rail">
      <span id="orch-position">0:00</span>
      <input type="range" min="0" max="1" step=".01" value="0" aria-label="Rehearsal position" id="orch-seek">
      <span id="orch-length">0:00</span>
    </div>
    <div class="orch-actions">
      <button class="btn primary" id="orch-play">Play</button>
      <button class="btn" id="orch-start">Restart</button><span class="vc-controls" hidden><button type="button" class="btn" id="orch-visual-conductor" aria-pressed="true" hidden>Conductor</button><select aria-label="Choose conductor" title="Choose your conductor"></select></span>
      <label id="orch-bars">Go to measure <select id="orch-bar"></select></label>
      <span id="orch-next"></span>
    </div>
  </div>
  <div class="orch-settings">
    <div class="orch-actions orch-source">
      <label>Accompaniment
        <select id="orch-source" aria-describedby="orch-source-note">
          <option value="recording">Recording</option>
          <option id="orch-synth" value="synth">Synthesized instruments</option>
        </select>
      </label>
      <span id="orch-source-note" role="status"></span>
    </div>
    <div class="orch-tempo">
      <div><label for="orch-rate">Practice tempo</label>
        <div class="orch-rail"><input id="orch-rate" type="range" min="50" max="150" value="100"><output for="orch-rate" id="orch-rate-label">100%</output></div>
        <button class="text-btn" id="orch-normal">Restore original tempo</button>
      </div>
      <div class="orch-meter"><span class="orch-kicker">Live tempo</span><strong id="orch-speed">100%</strong><span id="orch-pitch">Pitch preserved</span></div>
    </div>
    <div class="orch-modes" role="group" aria-label="How should the ensemble play?">
      <button class="btn" data-mode="steady" aria-pressed="true">Steady</button>
      <button class="btn" data-mode="conduct" aria-pressed="false">Conduct</button>
      <button class="btn" data-mode="follow" aria-pressed="false">Follow me</button>
    </div>
    <p id="orch-help"></p>
    <div class="orch-actions" id="orch-cues" hidden>
      <label id="orch-group-label">One gesture per <select id="orch-group">
        <option value="1">quarter note</option><option value="2">half note</option>
        <option value="1.5">dotted quarter</option><option value="3">dotted half</option>
      </select></label>
      <label id="orch-bpm-label">Original BPM <input id="orch-bpm" type="number" min="24" max="260" value="120"></label>
      <button id="orch-tap" class="btn">Tap beat</button>
    </div>
    <p id="orch-feedback" role="status"></p>
  </div>
</section>`;

export function createOrchestra({sound,source,phoneReady,connected,onSaved,onPair,onEdit,visualConductor}){
  const url=document.querySelector('meta[name="rubatto-tool"]')?.content;
  const tool=url?new URL(url,document.baseURI):null;
  const recording=new Audio();
  let media=recording,synth=null,loading=null;
  const scalable=()=>media!==recording||!!pitchKey;
  const pitchKey=["preservesPitch","webkitPreservesPitch","mozPreservesPitch"].find(k=>k in media);
  if(pitchKey)media[pitchKey]=true;
  media.preload="metadata";
  let root,frame,visible=false,preparing=true,track,conductor,mode="steady";
  let running=false,waiting=false,ticket=0,ownsInput=false,clock,previous=0,base=1;
  let status="",readTicket=0,reading;
  function cancelRead(){reading?.abort();reading=null;++readTicket}
  const el=id=>root.querySelector("#orch-"+id);
  const active=()=>running||waiting;
  const now=()=>performance.now();
  function report(message=""){
    el("error").hidden=!message;
    el("error").textContent=message;
  }
  function reset(){
    conductor?.reset(media.currentTime,base);
    status="";
  }
  function pause(){
    ++ticket;
    running=waiting=false;
    media.pause();
    if(ownsInput){sound.closeInput();ownsInput=false}
    if(root&&track){el("play").textContent="Play";reset();media.playbackRate=base;refresh()}
  }
  function cancelSource(){
    loading?.abort();loading=null;
    el("play").disabled=false;
    el("source").value=media===recording?"recording":"synth";
    el("source-note").textContent=media!==recording?"Your part is omitted.":el("synth").disabled?
      "Synthesized instruments need a score with other parts.":"";
  }
  async function changeSource(){
    const useScore=el("source").value==="synth";
    pause();report();cancelSource();
    if(useScore&&el("synth").disabled)return;
    if(useScore&&!synth){
      const controller=loading=new AbortController();
      el("source").value="synth";
      el("play").disabled=true;
      el("source-note").textContent="Reading the other parts…";
      try{
        const notes=await prepareEnsemble(track,controller.signal);
        if(controller.signal.aborted)return;
        synth=new EnsemblePlayer(sound,notes,track.sync.duration);
        synth.onended=pause;
      }catch(e){
        if(!controller.signal.aborted){cancelSource();report(e.message)}
        return;
      }
    }
    const at=media.currentTime;
    media=useScore?synth:recording;
    media.currentTime=at;
    cancelSource();
    if(!scalable())changeSpeed(100);
    setMode(scalable()?mode:"steady");
  }
  function show(prepare){
    el("loading").hidden=true;
    preparing=prepare||!track;
    if(preparing){pause();cancelSource();visualConductor?.detach()}
    else {silenceEditor();visualConductor?.attach({button:el("visual-conductor"),cues:mappedBeatCues(track.sync),sync:track.sync,file:track.file,recorded:()=>media===recording,duration:track.sync?.duration,time:()=>media.currentTime,playing:()=>running});}
    root.querySelector(".orch-deck").hidden=preparing;
    el("intro").hidden=!preparing;
    el("switch").hidden=!track||!tool;
    el("switch").textContent=preparing?"Back to rehearsal":"Return to Note Surgeon";
    if(frame)frame.hidden=!preparing;
    if(!tool&&preparing)el("intro").textContent="Start Rubatto with Start-Rubatto.command to prepare a new recording. You can open an existing rehearsal here.";
    if(!preparing){refresh();el("play").focus({preventScroll:true})}
    window.scrollTo(0,0);
  }
  function silenceEditor(){
    if(frame)frame.contentWindow.postMessage({type:"rubatto-stop"},tool.origin);
  }
  function post(data){
    if(frame?.contentWindow)frame.contentWindow.postMessage(data,tool.origin);
  }
  function sendTheme(){post({type:"rubatto-theme",dark:document.documentElement?.dataset.theme==="dark"})}
  async function openLibrary(id){
    cancelRead();const ticket=readTicket;
    pause();silenceEditor();report();
    el("loading").hidden=false;
    el("intro").hidden=root.querySelector(".orch-deck").hidden=true;
    if(frame)frame.hidden=true;
    try{
      const entry=await libraryRequest("open",{id});
      if(ticket===readTicket&&visible)await load(entry,id);
    }catch(e){if(ticket===readTicket&&visible){cancelSource();show(preparing);report(e.message)}}
  }
  async function receive(event){
    if(!frame||event.source!==frame.contentWindow||event.origin!==tool.origin)return;
    const data=event.data;
    // A full render may finish while the user is browsing the library.
    if(data?.type==="rubatto-library"&&data.action==="save"){
      await answerLibraryRequest(data,result=>{
        post(result);
        if(!result.error)onSaved?.();
      });
      return;
    }
    if(!visible||!preparing)return;
    if(data?.type==="rubatto-library"){void answerLibraryRequest(data,post);return}
    if(data?.type==="rubatto-edit-v1"&&onEdit&&["remaster","score"].includes(data.edit)){
      try{
        if(!(data.file instanceof Blob)||!data.file.size||!(data.score instanceof Blob))throw Error("Choose a prepared score and accompaniment.");
        if(!["solo","piano","full"].includes(data.kind)||!Number.isInteger(data.part)||data.part<0)throw Error("Invalid saved part.");
        pause();silenceEditor();report();
        const entry={score:await asMXL(data.score),kind:data.kind,part:data.part,title:String(data.title||"Rehearsal"),
          instrument:String(data.instrument||"Solo"),file:data.file,sync:checkMap(data.sync)};
        if(visible&&preparing)await onEdit(entry,data.edit);
      }catch(e){if(visible)report(e.message)}
      return;
    }
    if(data?.type!=="rubatto-track-v1"||!(data.file instanceof Blob)||!data.file.size)return;
    try{
      cancelRead();
      const id=readTicket;
      const pair=data.score instanceof Blob?{score:await asMXL(data.score),kind:data.kind,part:data.part}:{};
      if(id!==readTicket||!visible||!preparing)return;
      await load({...pair,title:String(data.title||"Rehearsal"),instrument:String(data.instrument||"Solo"),file:data.file,sync:checkMap(data.sync)});
    }catch{report("The timing map could not be read. Try a new export or open the MP3 here.")}
  }
  async function load(next,libraryId){
    pause();report();
    let warning="";
    if(next.score&&onPair){
      const id=readTicket;
      reading?.abort();
      const controller=reading=new AbortController();
      el("loading").hidden=false;
      el("intro").hidden=root.querySelector(".orch-deck").hidden=true;
      if(frame)frame.hidden=true;
      try{
        await onPair(next,libraryId,controller.signal);
        return;
      }catch(e){
        if(controller.signal.aborted||id!==readTicket||!visible)return;
        warning="Could not display the sheet music. "+e.message;
      }
    }
    media=recording;synth=null;
    el("synth").disabled=!next.score||!next.sync?.bars.length||next.sync.partCount===1;
    cancelSource();
    if(media.src)URL.revokeObjectURL(media.src);
    track=next;
    conductor=new Conductor(next.sync);
    base=1;
    media.playbackRate=1;
    media.src=URL.createObjectURL(next.file);
    el("title").textContent=next.title;
    el("instrument").textContent=next.sync?next.instrument+"  ·  "+next.sync.bars.length+" measures":"Recorded accompaniment";
    el("rate").value=100;
    el("rate-label").textContent="100%";
    el("group").value="1";
    el("bpm").value=120;
    el("bar").replaceChildren(...(next.sync?.bars||[]).map(({num,at},i)=>new Option(num+" · "+durationText(at),i)));
    el("bar").insertBefore(new Option("Beginning","-1"),el("bar").firstChild);
    el("bars").hidden=!next.sync?.bars.length;
    el("save").hidden=!next.sync;
    const download=el("score");
    if(download){
      if(download.href)URL.revokeObjectURL(download.href);
      download.hidden=!next.score;
      if(next.score){download.href=URL.createObjectURL(next.score);download.download=next.score.name}
      else download.removeAttribute("href");
    }
    const aligned=next.sync?.quarters.length>=2;
    el("group-label").hidden=!aligned;
    el("bpm-label").hidden=aligned;
    setMode("steady");show(false);if(warning)report(warning);
  }
  async function open(file){
    if(!file)return;
    pause();report();
    cancelRead();const id=readTicket;
    try{
      const next=/\.rubatto$/i.test(file.name)?await openRehearsal(file):
        {file,title:file.name.replace(/\.mp3$/i,""),sync:null,instrument:""};
      if(id===readTicket&&visible)await load(next);
    }catch(e){if(id===readTicket&&visible){show(preparing);report(e.message)}}
  }
  function save(){
    try{
      const link=document.createElement("a");
      link.href=URL.createObjectURL(saveRehearsal(track));
      link.download=track.title.replace(/[\\/:*?"<>|]/g,"-")+".rubatto";
      link.click();setTimeout(()=>URL.revokeObjectURL(link.href),60000);
    }catch(e){report(e.message)}
  }
  function setMode(next){
    pause();mode=next;report();
    el("normal").disabled=el("rate").disabled=!scalable();
    el("pitch").textContent=scalable()?"Pitch preserved":"Tempo locked at 100%";
    const mapped=!!track.sync?.notes.length;
    for(const b of root.querySelectorAll("[data-mode]")){
      b.setAttribute("aria-pressed",String(mode===b.dataset.mode));
      b.disabled=(!scalable()&&b.dataset.mode!=="steady")||(!mapped&&b.dataset.mode==="follow");
    }
    el("cues").hidden=mode!=="conduct";
    el("help").textContent=!scalable()?"Open Rubatto in Chrome to change tempo with pitch preservation.":
      mode==="steady"?"Set your preferred speed. The ensemble follows the saved timing."+
        (mapped?"":" For Follow me, prepare a recording with a score in Note Surgeon."):
      mode==="conduct"?"Connect your phone, press Play and mark a steady pulse with distinct wrist movements. Let the phone slow between beats. You can also use Tap beat.":
      "Play your solo line with the selected accompaniment. Use headphones so the microphone hears you clearly. Choose your microphone in Connect phone before pressing Play.";
    refresh();
  }
  function changeSpeed(value){
    base=clamp(+value/100,.5,1.5);
    el("rate").value=Math.round(base*100);
    el("rate-label").textContent=el("rate").value+"%";
    if(!running)media.playbackRate=base;
    reset();refresh();
  }
  function seek(at){
    if(!Number.isFinite(media.duration))return;
    media.currentTime=clamp(at,0,media.duration);
    reset();media.playbackRate=base;refresh();
  }
  async function play(){
    if(loading)return;
    if(active()){pause();return}
    report();
    if(media.ended||media.currentTime>=media.duration)seek(0);
    const id=++ticket;
    waiting=true;
    el("play").textContent="Cancel";
    try{
      if(mode==="follow"){
        if(source()==="phone"){
          if(!phoneReady())throw Error("Open Connect phone and check Share mic + motion, or choose Mac mic.");
        }else{
          await sound.ready();
          if(id!==ticket)return;
          ownsInput=true;
          await sound.input((p,on,t)=>{
            if(id===ticket)note(p,on,now()-1000*Math.max(0,t-(p.onsetTime??t)),"mac");
          },true);
        }
      }
      if(id!==ticket)return;
      media.playbackRate=base;
      await media.play();
      if(id!==ticket)return;
      reset();running=true;waiting=false;previous=now();el("play").textContent="Pause";
    }catch(e){if(id===ticket){pause();report(e.message||"Playback could not start.")}}
  }
  function note(reading,onset,at,input){
    if(!running||mode!=="follow"||source()!==input||!onset||media.seeking)return;
    if(conductor.onset(reading,at,now(),media.currentTime,media.playbackRate))status="Matched "+pitchName(reading.midi);
  }
  function motion(sample){
    if(!running||mode!=="conduct"||media.seeking)return;
    if(conductor.motion(sample,media.currentTime))status="Following phone beats";
  }
  function feedback(t){
    if(mode==="steady")return track.sync?"Save rehearsal keeps the MP3 and score timings together for your next session.":"Open an MP3 or a saved .rubatto rehearsal at any time.";
    if(mode==="follow"){
      const mic=source()==="phone"?"Phone mic":"Mac mic";
      if(source()==="phone"&&!phoneReady())return "Waiting for the phone microphone"+(running?". Holding practice tempo.":".");
      return mic+" · "+(!running?"Ready":t-conductor.lastMatch<3000?status:"Listening for your solo");
    }
    if(running&&t-conductor.lastBeat<3000)return status||"First beat received";
    return (connected()?"Phone connected":"Connect phone or use Tap beat")+(running?" · Holding practice tempo":"");
  }
  function refresh(){
    if(!track||!visible||preparing)return;
    const at=media.currentTime,t=now();visualConductor?.refresh();
    if(running){
      const rate=conductor.rate(t,media.playbackRate,t-previous);
      if(Math.abs(rate-media.playbackRate)>.0005)media.playbackRate=rate;
      previous=t;
    }
    el("tap").disabled=!running;
    el("position").textContent=durationText(at);
    el("length").textContent=durationText(media.duration);
    el("seek").max=Number.isFinite(media.duration)?media.duration:1;
    el("seek").value=at;
    el("speed").textContent=Math.round(media.playbackRate*100)+"%";
    if(track.sync){
      const {bars,notes}=track.sync;
      const i=floorAt(bars,at);
      if(document.activeElement!==el("bar"))el("bar").value=String(i);
      const next=notes[floorAt(notes,at-.05)+1];
      el("next").textContent=next?"Next solo note  "+pitchName(next.pitch):"";
    }else el("next").textContent="";
    const text=feedback(t);
    if(el("feedback").textContent!==text)el("feedback").textContent=text;
  }
  function setup(main){
    // Keep the editor attached while navigating so a finished mix or an
    // in-progress training run survives a trip to the score library.
    root=document.createElement("section");
    root.className="orch-page";
    root.tabIndex=-1;root.id="orchestra-page";root.setAttribute("role","main");
    root.innerHTML=panel;
    main.after(root);
    if(tool){
      frame=document.createElement("iframe");
      frame.title="Note Surgeon · Prepare recorded accompaniment";
      frame.className="orch-editor";
      frame.onload=sendTheme;
      window.addEventListener("rubatto-theme",sendTheme);
      frame.src=tool.href;
      root.append(frame);
      window.addEventListener("message",receive);
    }
    el("source").onchange=changeSource;
    el("switch").onclick=()=>{cancelRead();report();show(!preparing)};
    el("open").onclick=()=>el("file").click();
    el("file").onchange=e=>{open(e.target.files[0]);e.target.value=""};
    el("save").onclick=save;
    el("play").onclick=play;
    el("start").onclick=()=>seek(0);
    el("seek").oninput=e=>seek(+e.target.value);
    el("bar").onchange=e=>seek(track.sync.bars[+e.target.value]?.at??0);
    el("normal").onclick=()=>changeSpeed(100);
    el("rate").oninput=e=>changeSpeed(e.target.value);
    el("group").onchange=e=>{conductor.group=+e.target.value;reset()};
    el("bpm").onchange=e=>{conductor.bpm=clamp(+e.target.value||120,24,260);e.target.value=conductor.bpm;reset()};
    el("tap").onclick=()=>{status=conductor.beat(now(),media.currentTime)?"Following tapped beats":"First beat received"};
    for(const b of root.querySelectorAll("[data-mode]"))b.onclick=()=>setMode(b.dataset.mode);
    recording.onended=()=>{if(media===recording)pause()};
    recording.onpause=()=>{if(media===recording&&running&&recording.paused)pause()};
    recording.onerror=()=>{if(media===recording){pause();report("Cannot play this recording. Check the MP3 or open another rehearsal.")}};
    recording.onloadedmetadata=()=>{if(media===recording)refresh()};
  }
  function mount(main,prepare=false){
    if(!root)setup(main);
    main.replaceChildren();visible=true;main.hidden=true;root.hidden=false;
    show(prepare||preparing);clock=setInterval(refresh,60);
    return ()=>{
      clearInterval(clock);cancelRead();cancelSource();
      pause();visualConductor?.detach();silenceEditor();visible=false;root.hidden=true;main.hidden=false;
    };
  }
  return {mount,active,pause,motion,note,reset,openLibrary,open};
}
