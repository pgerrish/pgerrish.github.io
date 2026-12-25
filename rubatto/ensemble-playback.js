// Parse large scores off the playback thread. Never send the recording to
// the worker. Only the score, the omitted part and the shared timeline matter.
export async function prepareEnsemble({score,part,sync,title,instrument},signal,reader=false){
  if(typeof Worker==="undefined"){
    if(reader){
      const {pairedScore}=await import("./paired-score.js?v=seating-1");
      return pairedScore({score,part,sync,title,instrument});
    }
    const {ensembleNotes}=await import("./ensemble-score.js");
    return ensembleNotes({score,part,sync});
  }
  const worker=new Worker(new URL("./ensemble-worker.js?v=seating-1",import.meta.url),{type:"module"});
  let abort;
  try{
    return await new Promise((resolve,reject)=>{
      abort=()=>reject(signal.reason);
      signal.addEventListener("abort",abort,{once:true});
      worker.onerror=()=>reject(Error("Could not read the score for synthesized playback."));
      worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(reader?data.score:data.notes);
      worker.postMessage({score,part,sync,reader,title,instrument});
    });
  }finally{
    signal.removeEventListener("abort",abort);
    worker.terminate();
  }
}

// Use the same seconds, tempo and cue positions as the recorded player. Only
// the Web Audio clock runs here, so no muted copy of the recording is needed.
export class EnsemblePlayer{
  constructor(sound,notes,duration){
    this.sound=sound;this.notes=notes;this.duration=duration;
    this.position=0;this.rate=1;this.paused=true;this.ticket=0;
    this.pitches=new Map();
    for(const {pitch,instrument} of notes){
      if(!this.pitches.has(instrument))this.pitches.set(instrument,new Set());
      this.pitches.get(instrument).add(pitch);
    }
    this.level=.52/Math.sqrt(new Set(notes.map(n=>n.lane)).size);
  }
  get currentTime(){
    return this.paused?this.position:Math.min(this.duration,
      this.position+(this.sound.ctx.currentTime-this.anchor)*this.rate);
  }
  set currentTime(value){
    this.position=Math.max(0,Math.min(this.duration,value));
    if(!this.paused){this.sound.hush();this.startAtPosition()}
  }
  get ended(){return this.currentTime>=this.duration}
  get playbackRate(){return this.rate}
  set playbackRate(value){
    this.position=this.currentTime;
    if(!this.paused)this.anchor=this.sound.ctx.currentTime;
    this.rate=value;
  }
  async play(){
    const id=++this.ticket;
    await this.sound.ready();
    if(id!==this.ticket)return;
    await Promise.all([...this.pitches].map(([id,pitches])=>this.sound.warm([...pitches],id)));
    if(id!==this.ticket)return;
    this.paused=false;
    this.timer=setInterval(()=>this.pump(),25);
    this.startAtPosition();
  }
  startAtPosition(){
    this.anchor=this.sound.ctx.currentTime;
    // Include notes still sounding at a measure jump, without replaying
    // any earlier attacks that have already ended.
    this.cursor=0;
    while(this.cursor<this.notes.length&&this.notes[this.cursor].end<=this.position)this.cursor++;
    this.pump();
  }
  pause(){
    ++this.ticket;
    clearInterval(this.timer);
    if(this.paused)return;
    this.position=this.currentTime;this.paused=true;this.sound.hush();
  }
  pump(){
    if(this.paused)return;
    const at=this.currentTime,now=this.sound.ctx.currentTime;
    if(at>=this.duration){this.pause();this.onended?.();return}
    while(this.cursor<this.notes.length){
      const n=this.notes[this.cursor];
      if(n.at>at+.085*this.rate)break;
      this.cursor++;
      const from=Math.max(at,n.at);
      if(n.end<=from)continue;
      this.sound.voice(n.pitch,now+(from-at)/this.rate,(n.end-from)/this.rate,this.level,"piano",n.instrument);
    }
  }
}
