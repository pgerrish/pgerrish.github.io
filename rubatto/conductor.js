import {clamp} from "./music.js";
import {ScoreFollower} from "./follower.js";

// All public positions are seconds in the exported MP3. Represent one second
// by two follower beats so its timing windows stay the same at 120 BPM.
export function floorAt(list,at,value=x=>x.at){
  let lo=0,hi=list.length;
  while(lo<hi){
    const i=(lo+hi)>>>1;
    if(value(list[i])<=at)lo=i+1;
    else hi=i;
  }
  return lo-1;
}
function median(values){
  const a=[...values].sort((x,y)=>x-y),i=a.length>>1;
  return a.length%2?a[i]:(a[i-1]+a[i])/2;
}
export function quarterLength(q,position){
  const i=floorAt(q,position,x=>x),intervals=[];
  if(i<0||position>q.at(-1)+1.5)return null;
  for(let j=Math.max(1,i-2);j<=Math.min(i+3,q.length-1);j++){
    const d=q[j]-q[j-1];
    if(d>=.12&&d<=2.5)intervals.push(d);
  }
  return intervals.length?median(intervals):null;
}

export class Conductor {
  constructor(sync=null){
    this.quarters=sync?.quarters||[];
    this.tuning=sync?.tuning||0;
    this.notes=(sync?.notes||[]).map(n=>({pitch:n.pitch,beat:2*n.at,duration:2*n.duration}));
    this.duration=sync?.duration||0;
    this.follower=new ScoreFollower();
    this.group=1;
    this.bpm=120;
    this.reset(0,1);
  }
  reset(position,base=this.base){
    this.base=this.target=clamp(base,.5,1.5);
    this.times=[];
    this.lastBeat=this.lastMatch=-Infinity;
    this.armed=true;
    this.follower.reset(this.notes,position*2,this.duration*2,120*this.base);
  }
  steer(rate){
    this.target=clamp(rate,Math.max(.5,this.base*.70),Math.min(1.5,this.base*1.30));
  }
  onset(reading,at,now,position,rate){
    if(!Number.isFinite(reading?.midi)||!Number.isFinite(at)||at<=this.lastMatch||
       now-at>350||at>now+30)return false;
    const played=position-Math.max(0,now-at)*rate/1000;
    const match=this.follower.match(reading.midi+(reading.cents||0)/100,played*2,at/1000,this.tuning);
    if(!match)return false;
    this.lastMatch=at;
    // A soloist ahead of the recording asks for a small additional speedup.
    // Never jump the playhead or repeat a note in response to a match.
    this.steer(match.tempo/120+clamp(.22*match.error,-.14,.14));
    return true;
  }
  beat(at,position){
    const interval=(at-this.lastBeat)/1000;
    if(!Number.isFinite(at)||interval<.23)return false;
    if(interval>2.6)this.times=[];
    this.lastBeat=at;
    this.times.push(at);
    if(this.times.length>5)this.times.shift();
    if(this.times.length<2)return false;
    const reference=this.quarters.length>=2?
      quarterLength(this.quarters,position)*this.group:60*this.group/this.bpm;
    if(!(reference>0))return false;
    const seconds=median(this.times.slice(1).map((t,i)=>(t-this.times[i])/1000));
    this.steer(reference/seconds);
    return true;
  }
  motion(s,position){
    if(s.sensor!=="gyro"||!s.valid||s.backedUp||!s.aligned||s.missing||!Number.isFinite(s.time))return false;
    const velocity=Math.hypot(s.x,s.y,s.z);
    if(velocity<.55)this.armed=true;
    if(!this.armed||!(velocity>1.55))return false;
    this.armed=false;
    return this.beat(s.time,position);
  }
  rate(now,current,dt){
    const age=now-Math.max(this.lastMatch,this.lastBeat);
    const target=age>3000?this.base:this.target;
    const delta=target-current;
    if(Math.abs(delta)<.003)return target;
    // Smooth transitions and bound the size of corrections after a stalled tab.
    return current+delta*(1-Math.exp(-clamp(dt,0,150)/(age>3000?700:290)));
  }
}
