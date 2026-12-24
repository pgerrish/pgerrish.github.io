import {durationText,pitchName,lowerBeat} from "./music.js";
import {escapeHtml as esc} from "./dialogs.js";
import {saveRehearsal} from "./rehearsal-file.js";

export const sourcePicker=`<label class="pair-source">Accompaniment
  <select id="pair-source"><option value="recording">Recording</option>
  <option value="synth">Synthesized instruments</option></select></label>`;

export const rehearsalTools=`<div class="pair-tools">
  <label>Measure <select id="pair-measure" aria-label="Go to measure"></select></label>
  <input type="range" id="pair-seek" min="0" step=".01" aria-label="Rehearsal position">
  <label>Practice tempo <input id="pair-rate" type="range" min="50" max="150" step="1">
    <output for="pair-rate" id="pair-percent"></output></label>
  <button class="text-btn" type="button" id="pair-reset" title="Restore original tempo">Reset</button>
  <span class="pair-live" title="Live tempo · Pitch preserved">Live <strong id="pair-live"></strong></span>
  <span class="pair-next" id="pair-next"></span>
</div>`;

export const conductTools=`<div class="conduct-tools" hidden>
  <label>One gesture per <select id="conduct-group">
    <option value="1">quarter note</option><option value="2">half note</option>
    <option value="1.5">dotted quarter</option><option value="3">dotted half</option>
  </select></label>
  <button class="btn" id="conduct-tap" type="button">Tap beat</button>
  <span role="status" id="conduct-status"></span>
</div>`;

const $=s=>document.getElementById(s);
export function bindRehearsal({score,player,prefs,seek,seekTime,setTempo,source,persist}){
  $("conduct-group").value=String(prefs.group||1);
  $("conduct-group").onchange=e=>{
    player.pulse.group=prefs.group=Number(e.target.value);player.resetPulse();persist();
  };
  $("conduct-tap").onclick=()=>player.conduct();
  if(!score.paired)return;
  const {sync}=player.track;
  $("pair-source").onchange=e=>source(e.target.value);
  $("pair-source").options[1].disabled=!score.chamber.some(c=>c.part!==score.removedPart);
  const measure=$("pair-measure");
  measure.replaceChildren(new Option("Beginning","-1"),...sync.bars.map((b,i)=>
    new Option(b.num+" · "+durationText(b.at),String(i))));
  measure.onchange=()=>+measure.value<0?seekTime(0):seek(+measure.value);
  $("pair-seek").max=sync.duration;
  $("pair-seek").oninput=e=>seekTime(+e.target.value);
  $("pair-seek").onchange=()=>document.querySelector(".measure.current")?.scrollIntoView({block:"nearest",behavior:"instant"});
  $("pair-rate").oninput=e=>setTempo(score.bpm*Number(e.target.value)/100);
  $("pair-reset").onclick=()=>setTempo(score.bpm);
}

export function updateRehearsal(score,player,prefs,locked){
  const conducting=prefs.mode==="conduct";
  $("conduct-group").closest(".conduct-tools").hidden=!conducting;
  $("conduct-tap").disabled=!player.running;
  if(!score.paired)return;
  const recorded=prefs.source==="recording";
  $("pair-source").value=prefs.source;
  $("pair-source").disabled=locked;
  $("pair-rate").value=Math.round(prefs.tempo/score.bpm*100);
  $("pair-percent").textContent=$("pair-rate").value+"%";
  $("pair-rate").title=recorded?"Change speed while preserving pitch":"Practice tempo";
  $("pair-rate").disabled=recorded&&!player.recording.pitch;
  const listen=document.querySelector('[data-act="listen"]');
  listen.hidden=recorded;
  listen.title="Hear all the written parts, including yours";
  const chair=$("my-chair");
  chair.disabled=chair.disabled||recorded;
  chair.title=recorded?"The recording has your selected part removed. Switch to synthesized instruments to play another part.":"";
}

export function rehearsalFrame(score,player,prefs,at,index){
  if(prefs.mode==="conduct"){
    const status=$("conduct-status"),pulse=player.pulse;
    const text=!player.running?"Press Play, then conduct with your phone or tap the beat.":
      performance.now()-pulse.lastBeat<3000?(pulse.times.length<2?"First beat received":"Following your beat"):"Holding practice tempo";
    if(status.textContent!==text)status.textContent=text;
  }
  if(!score.paired)return;
  const track=player.track,sec=at/track.scale;
  const measure=$("pair-measure"),target=sec<track.sync.bars[0].at?-1:index;
  if(document.activeElement!==measure&&measure.value!==String(target))measure.value=String(target);
  if(!$("pair-seek").matches(":active"))$("pair-seek").value=sec;
  const live=Math.round((player.running?player.liveTempo:prefs.tempo)*100/score.bpm)+"%";
  if($("pair-live").textContent!==live)$("pair-live").textContent=live;
  const cue=track.solo[lowerBeat(track.solo,at-.05*track.scale)];
  const next=cue?"Next  "+pitchName(cue.pitch+prefs.transpose):"";
  if($("pair-next").textContent!==next)$("pair-next").textContent=next;
}

export function rehearsalFiles(dialogs,entry,open,prepare){
  dialogs.show("Rehearsal files",`<p>${esc(entry.title)}</p>
    <div class="pair-files">
      <button class="btn" id="pair-download">Download MXL</button>
      <button class="btn" id="pair-save">Save rehearsal</button>
      <button class="btn" id="pair-open">Open MP3 or rehearsal</button>
      <input id="pair-file" type="file" accept=".mp3,audio/mpeg,.rubatto" hidden>
      <button class="btn" id="pair-prepare">Return to Note Surgeon</button>
    </div>`);
  function download(blob,name){
    const a=document.createElement("a");
    a.href=URL.createObjectURL(blob);a.download=name;a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),60000);
  }
  $("pair-download").onclick=()=>download(entry.score,entry.score.name);
  $("pair-save").onclick=()=>download(saveRehearsal(entry),entry.title.replace(/[\\/:*?"<>|]/g,"-")+".rubatto");
  $("pair-prepare").onclick=()=>{dialogs.close();prepare()};
  $("pair-open").onclick=()=>$("pair-file").click();
  $("pair-file").onchange=e=>{const file=e.target.files[0];if(file){dialogs.close();open(file)}};
}
