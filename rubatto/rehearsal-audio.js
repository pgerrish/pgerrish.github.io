// Keep the MP3 on the same master output as the metronome and the take
// recorder. The element's own playhead is authoritative, even during a stall.
export class RehearsalAudio{
  constructor(file,onError){
    const media=this.media=new Audio();
    this.url=URL.createObjectURL(file);
    this.pitch=["preservesPitch","webkitPreservesPitch","mozPreservesPitch"].find(k=>k in media);
    if(this.pitch)media[this.pitch]=true;
    media.preload="metadata";media.src=this.url;
    this.onError=onError;this.generation=0;
  }
  async start(sound,at,rate,mute){
    if(!this.pitch&&rate!==1)throw Error("Open Rubatto in Chrome to change tempo without changing pitch.");
    if(!this.node){
      this.node=sound.ctx.createMediaElementSource(this.media);
      this.node.connect(sound.master);
    }
    const id=++this.generation;
    this.media.muted=mute;
    this.media.currentTime=at;
    this.rate=rate;
    try{await this.media.play()}catch(e){
      if(id===this.generation)throw e;
    }
  }
  get time(){return this.media.currentTime}
  set time(at){this.media.currentTime=at}
  get rate(){return this.media.playbackRate}
  set rate(value){
    if(this.pitch&&Math.abs(this.rate-value)>.0001)this.media.playbackRate=value;
  }
  stop(){++this.generation;this.media.pause()}
  dispose(){
    this.stop();this.node?.disconnect();this.media.removeAttribute("src");this.media.load();
    URL.revokeObjectURL(this.url);
  }
}
