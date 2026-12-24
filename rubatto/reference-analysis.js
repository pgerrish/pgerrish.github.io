// Compare sounding pitches at their actual octaves. Octave harmonics from a bass
// instrument otherwise look like a second part, especially in a piano recording.
const floorPitch=21, pitches=88, size=4096;
function spectralReader(rate){
  const re=new Float32Array(size),im=new Float32Array(size),mag=new Float32Array(size/2);
  const rev=new Uint16Array(size),cos=new Float32Array(size/2),sin=new Float32Array(size/2);
  const window=Float32Array.from({length:size},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/(size-1)));
  for(let i=1;i<size;i++)rev[i]=(rev[i>>1]>>1)|((i&1)*size/2);
  for(let j=0;j<cos.length;j++){cos[j]=Math.cos(-2*Math.PI*j/size);sin[j]=Math.sin(-2*Math.PI*j/size);}
  return (samples,center,out)=>{
    im.fill(0);let power=0;
    for(let i=0;i<size;i++){const v=(samples[center+i-size/2]||0)*window[i];re[rev[i]]=v;power+=v*v;}
    if(power<1e-9)return 0;
    for(let n=2;n<=size;n*=2){
      const half=n/2,stride=size/n;
      for(let start=0;start<size;start+=n)for(let j=0;j<half;j++){
        const a=start+j,b=a+half,k=j*stride,x=re[b]*cos[k]-im[b]*sin[k],y=re[b]*sin[k]+im[b]*cos[k];
        re[b]=re[a]-x;im[b]=im[a]-y;re[a]+=x;im[a]+=y;
      }
    }
    let max=0;for(let k=1;k<mag.length;k++){mag[k]=Math.hypot(re[k],im[k]);max=Math.max(max,mag[k]);}
    const bins=new Float32Array(128);
    for(let k=Math.max(2,Math.floor(25*size/rate));k<mag.length-1;k++){
      const a=mag[k-1],b=mag[k],c=mag[k+1];if(b<a||b<=c||b<max*.016)continue;
      const l=Math.log(Math.max(1e-9,a/b)),r=Math.log(Math.max(1e-9,c/b));
      const delta=(l-r)/(2*(l+r))||0,midi=69+12*Math.log2((k+delta)*rate/(size*440)),key=Math.round(midi);
      if(key<floorPitch||key>126)continue;
      bins[key]=Math.max(bins[key],b*(1-1.2*Math.abs(midi-key)));
    }
    const partial=[.52,.34,.22,.16,.12],strength=new Float32Array(pitches);
    let loudest=0;
    for(let k=0;k<pitches;k++){
      const p=k+floorPitch,f=bins[p];if(f<max*.018)continue;
      let support=0;
      for(let h=2;h<=6;h++){const j=Math.round(p+12*Math.log2(h));if(j>=bins.length)break;
        support+=Math.min(f,bins[j])*partial[h-2];bins[j]=Math.max(0,bins[j]-.85*f*partial[h-2]);}
      strength[k]=f+.4*support;loudest=Math.max(loudest,strength[k]);
    }
    if(loudest)for(let k=0;k<pitches;k++)out[k]=Math.round(255*Math.sqrt(strength[k]/loudest));
    return Math.sqrt(power/size);
  };
}
function features(samples,rate,progress){
  const hop=Math.round(rate*.08),n=Math.ceil(samples.length/hop),rows=new Uint8Array(n*pitches);
  const energy=new Float32Array(n),read=spectralReader(rate);
  for(let j=0;j<n;j++){energy[j]=read(samples,j*hop,rows.subarray(j*pitches,(j+1)*pitches));if(j%96===0)progress(j/n);}
  const gate=Math.max(.000015,(energy.slice().sort()[Math.floor(n*.93)]||0)*.016);
  let first=0,end=n;
  while(first<end&&energy[first]<gate)first++;while(end>first&&energy[end-1]<gate)end--;
  for(let i=first;i<end;i++)if(energy[i]<gate)rows.fill(0,i*pitches,(i+1)*pitches);
  return {rows:rows.subarray(first*pitches,end*pitches),n:end-first,hop:hop/rate,start:first*hop/rate};
}
function slotGrid(plan){
  const grid=Array.from({length:Math.ceil(plan.total*2)},()=>new Map());
  for(const n of plan.notes)for(let k=Math.floor(n.at*2);k<grid.length&&k/2<n.at+n.duration-.0001;k++){
    const p=n.pitch-floorPitch;if(p<0||p>=pitches)continue;
    const w=(Math.min((k+1)/2,n.at+n.duration)-Math.max(k/2,n.at))*(n.part==="solo"?1.5:1);
    grid[k].set(p,Math.max(grid[k].get(p)||0,w));
  }
  return grid.map(m=>[...m]);
}
// Subsequence dynamic time warping allows a lead-in, free ending and rubato.
// Coarse-to-fine refinement bounds the number of cells for long movements.
function align(slots,audio,beatStep=.5){
  const m=audio.n,n=slots.length;if(!n||m<n)return null;
  let coarse=null;
  if(n*m>1100000&&n>3){
    const pooled=[];
    for(let i=0;i<n;i+=2){const weights=new Map(slots[i]);for(const [k,w] of slots[i+1]||[])weights.set(k,w+(weights.get(k)||0));
      pooled.push([...weights].sort((a,b)=>b[1]-a[1]).slice(0,12));}
    const frames=Math.ceil(m/2),rows=new Uint8Array(frames*pitches);
    for(let i=0;i<frames;i++)for(let k=0;k<pitches;k++){const a=audio.rows[2*i*pitches+k],b=audio.rows[(2*i+1)*pitches+k]??a;rows[i*pitches+k]=(a+b)/2;}
    coarse=align(pooled,{n:frames,rows,hop:audio.hop*2},beatStep*2);if(!coarse)return null;
  }
  const maxStep=Math.ceil(beatStep*2/audio.hop),minStep=Math.max(1,Math.floor(beatStep*.2/audio.hop));
  const expected=Math.max(.38,Math.min(.9,m*audio.hop/(n*beatStep)));
  const penalties=Array.from({length:maxStep+1},(_,d)=>.095*Math.abs(Math.log2(Math.max(.01,d*audio.hop/(beatStep*expected)))));
  const trace=[];let prev=new Float32Array(m),next=new Float32Array(m),prevLo=0,prevHi=m-1;
  for(let i=0;i<n;i++){
    const center=coarse?2*coarse[i>>1]:0,lo=coarse?Math.max(0,center-36):0,hi=coarse?Math.min(m-1,center+36):m-1;
    const back=new Uint8Array(hi-lo+1),slot=slots[i],total=slot.reduce((a,b)=>a+b[1],0);
    for(let j=lo;j<=hi;j++){
      const idx=j*pitches;let sim=0;
      for(const [p,w] of slot){const near=Math.max(p?audio.rows[idx+p-1]:0,p+1<pitches?audio.rows[idx+p+1]:0);
        sim+=w*Math.max(audio.rows[idx+p],near*.50);}
      sim=total?sim/(total*255):.18;
      if(i===0){next[j]=sim;continue;}
      let best=-Infinity,step=0;
      for(let d=Math.max(minStep,j-prevHi);d<=Math.min(maxStep,j-prevLo);d++){
        const v=prev[j-d]-penalties[d];if(v>best){best=v;step=d;}}
      next[j]=best+sim;back[j-lo]=step;
    }
    trace.push({lo,back});[prev,next]=[next,prev];prevLo=lo;prevHi=hi;
  }
  let j=prevLo;for(let k=prevLo+1;k<=prevHi;k++)if(prev[k]>prev[j])j=k;
  if(!Number.isFinite(prev[j]))return null;
  const path=new Int32Array(n);
  for(let i=n-1;i>=0;i--){path[i]=j;j-=trace[i].back[j-trace[i].lo];}
  return path;
}
function frame(beat,path){
  if(path.length===1)return path[0];
  const t=2*beat-.5,i=Math.max(0,Math.min(path.length-2,Math.floor(t)));
  return path[i]+(t-i)*(path[i+1]-path[i]);
}
export function analyzeGuide(samples,rate,plan,progress=()=>{}){
  const noMatch={matched:false,changes:[],checked:0};
  if(new Set(plan.notes.map(n=>n.at)).size<3)return noMatch;
  const audio=features(samples,rate,progress);progress(1);
  const path=align(slotGrid(plan),audio);if(!path)return noMatch;
  const evidence=[],anchors=new Map();
  for(const n of plan.notes){
    const a=frame(n.at,path),b=frame(n.at+n.duration,path),lo=Math.max(0,Math.round(a+.25*(b-a))),hi=Math.min(audio.n-1,Math.round(a+.80*(b-a)));
    if(hi<lo)continue;
    const level=p=>{const k=p-floorPitch;if(k<0||k>=pitches)return 0;let v=0;
      for(let j=lo;j<=hi;j++)v+=audio.rows[j*pitches+k];return v/((hi-lo+1)*255);};
    const [,letter,mark,oct]=/^([A-G])([#b]*)(-?\d+)$/.exec(n.spelling);
    const alt=mark.length*(mark.startsWith("b")?-1:1);
    const opts=[...new Set([-1,0,1,alt])].map(q=>({pitch:n.pitch-alt+q,name:letter+(q<0?"b".repeat(-q):"#".repeat(q))+oct,value:level(n.pitch-alt+q)})).sort((x,y)=>y.value-x.value);
    const original=level(n.pitch),anchor=original>.23&&original>Math.max(level(n.pitch-1),level(n.pitch+1))+.085;
    if(anchor){if(!anchors.has(n.at))anchors.set(n.at,[]);anchors.get(n.at).push(n.pitch%12);}
    evidence.push({n,best:opts[0],gap:opts[0].value-opts[1].value,original,anchor,frames:hi-lo+1,second:audio.start+a*audio.hop});
  }
  const times=[...anchors.keys()],classes=new Set([...anchors.values()].flat());
  if(classes.size<3||times.length<3||times.length<new Set(plan.notes.map(n=>n.at)).size*.48||evidence.filter(e=>e.anchor).length<evidence.length*.34)return noMatch;
  const changes=[];let lo=0,hi=0,active=[],next=0;
  for(const e of evidence){
    const {n,best}=e;
    if(n.tied||best.pitch===n.pitch||e.frames<2||best.value<.33||e.gap<.19||best.value<1.7*e.original)continue;
    while(hi<times.length&&times[hi]<=n.at+4)hi++;while(lo<hi&&times[lo]<n.at-4)lo++;
    if(hi-lo-(anchors.has(n.at)?1:0)<2)continue;
    while(next<plan.notes.length&&plan.notes[next].at<n.at+n.duration*.8)active.push(plan.notes[next++]);
    active=active.filter(v=>v.at+v.duration>n.at+.02);
    if(active.some(v=>v!==n&&v.pitch===best.pitch&&v.at<n.at+n.duration*.8))continue;
    changes.push({bar:n.bar,part:n.part,beat:n.beat,duration:n.duration,from:n.spelling,to:best.name,seconds:Math.max(0,e.second)});
  }
  if(changes.length>Math.max(2,evidence.length*.38))return noMatch;
  return {matched:true,checked:evidence.length,changes};
}

// Full performance analysis is separate from the accidental-review workflow.
export function alignPerformance(samples,rate,plan,progress=()=>{}){
  if(plan.total<2||plan.total>4000||plan.notes.length>40000)throw Error("Choose a complete score of a single movement.");
  const slots=slotGrid(plan);
  if(new Set(plan.notes.map(n=>n.at)).size<6)throw Error("The score needs at least six distinct note attacks.");
  const audio=features(samples,rate,progress);
  const path=align(slots,audio);
  if(!path)throw Error("Could not align the recording. Check that it is the same movement and uses the same repeats.");
  const hits=[0,0,0],counts=[0,0,0],classes=new Set();
  for(let i=0;i<slots.length;i++){
    if(!slots[i].length)continue;
    const region=Math.min(2,Math.floor(3*i/slots.length)),j=path[i]*pitches;
    for(const [p,w] of slots[i]){
      counts[region]+=w;
      if(audio.rows[j+p]>=70){hits[region]+=w;classes.add(p%12);}
    }
  }
  const evidence=hits.reduce((a,b)=>a+b,0)/Math.max(1,counts.reduce((a,b)=>a+b,0));
  const span=(path.at(-1)-path[0])*audio.hop;
  if(classes.size<3||evidence<.50||counts.some((n,i)=>n&&hits[i]/n<.34)||
    span<.55*audio.n*audio.hop)
    throw Error("The score and recording did not match reliably. Use one movement in the original key, with matching repeats.");
  // Include the last boundary, even when the last half-beat is not full.
  const times=Array.from({length:Math.ceil(plan.total*2)+1},(_,i)=>
    Math.max(0,audio.start+frame(i/2,path)*audio.hop));
  return {times,total:plan.total};
}

function alignmentTime(times,beat){
  const x=beat*2,i=Math.max(0,Math.min(times.length-2,Math.floor(x)));
  return times[i]+(x-i)*(times[i+1]-times[i]);
}

// A smoothed tempo contour, normalized so the chosen practice BPM remains
// the mean. Store timing only, never derive independent note articulations.
export function performanceWarp(times,total){
  if(!Array.isArray(times)||!Number.isFinite(total)||total<=0||times.length!==Math.ceil(total*2)+1||
    times.length>8001||!times.every((t,i)=>Number.isFinite(t)&&(!i||t>=times[i-1])))return null;
  const end=alignmentTime(times,total),mean=(end-times[0])/total;
  if(!(mean>.09&&mean<3))return null;
  const integral=[0];
  for(let i=1;i<times.length;i++){
    const lo=Math.max(0,(i-.5)/2-1.25),hi=Math.min(total,(i-.5)/2+1.25);
    const v=(alignmentTime(times,hi)-alignmentTime(times,lo))/((hi-lo)*mean);
    integral.push(integral.at(-1)+.5*Math.max(.45,Math.min(2.2,v||1)));
  }
  const scale=total/alignmentTime(integral,total);
  const point=b=>alignmentTime(integral,b)*scale;
  const elapsed=(origin,beats)=>point(origin+beats)-point(origin);
  return {amount:1,elapsed,inverse(origin,value){
    if(value===0)return 0;
    const target=point(origin)+value;
    let lo=0,hi=integral.length-1;
    while(hi-lo>1){const j=(hi+lo)>>1;if(integral[j]*scale<target)lo=j;else hi=j;}
    return lo/2+(target/scale-integral[lo])/(2*(integral[hi]-integral[lo]))-origin;
  }};
}

const overlap=1024,fftSize=4*overlap;
function fftKernel(){
  const re=new Float32Array(fftSize),im=new Float32Array(fftSize);
  const rev=new Uint16Array(fftSize),cs=new Float32Array(fftSize/2),sn=new Float32Array(fftSize/2);
  const win=Float32Array.from({length:fftSize},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/fftSize));
  for(let i=1;i<fftSize;i++)rev[i]=(rev[i>>1]>>1)|((i&1)*fftSize/2);
  for(let j=0;j<cs.length;j++){cs[j]=Math.cos(-2*Math.PI*j/fftSize);sn[j]=Math.sin(-2*Math.PI*j/fftSize);}
  function transform(inverse){
    for(let n=2;n<=fftSize;n*=2){
      const h=n/2,s=fftSize/n;
      for(let st=0;st<fftSize;st+=n)for(let j=0;j<h;j++){
        const a=st+j,b=a+h,k=j*s,c=cs[k],d=inverse?-sn[k]:sn[k],x=re[b]*c-im[b]*d,y=re[b]*d+im[b]*c;
        re[b]=re[a]-x;im[b]=im[a]-y;re[a]+=x;im[a]+=y;
      }
    }
  }
  return (source,dst,base,mask)=>{
    for(let i=0;i<fftSize;i++){re[rev[i]]=(source[base+i]||0)*win[i];im[rev[i]]=0;}
    transform(false);
    for(let k=0;k<fftSize;k++){
      const g=mask[Math.min(k,fftSize-k)];re[k]*=g;im[k]*=g;
    }
    for(let i=0;i<fftSize;i++)if(rev[i]>i){
      const j=rev[i],r=re[i],v=im[i];re[i]=re[j];im[i]=im[j];re[j]=r;im[j]=v;
    }
    transform(true);
    for(let i=Math.max(0,-base),lim=Math.min(fftSize,source.length-base);i<lim;i++){
      // A periodic Hann squared sums to 1.5 with this fourfold overlap.
      dst[base+i]-=re[i]*win[i]/(1.5*fftSize);
    }
  };
}

function harmonicMask(notes,rate){
  const out=new Float32Array(fftSize/2+1);
  for(const [pitch,activity] of notes){
    const f=440*2**((pitch-69)/12),bin=f*fftSize/rate;
    for(let h=1;h<=32;h++){
      const k=bin*h;if(k>=out.length)break;
      // Wider at higher frequencies to allow for vibrato and small detuning.
      const width=Math.max(2.6,k*.027);
      const peak=activity*Math.max(.23,1/Math.sqrt(h));
      for(let j=Math.max(1,Math.ceil(k-width));j<out.length&&j<k+width;j++)
        out[j]=Math.max(out[j],peak*(.5+.5*Math.cos(Math.PI*(j-k)/width)));
    }
  }
  return out;
}

export function reducePart(channels,rate,plan,times,lane,amount,progress=()=>{},strong=false){
  const segments=plan.notes.map(n=>({...n,start:alignmentTime(times,n.at),end:alignmentTime(times,Math.min(plan.total,n.at+n.duration))}));
  const dst=channels.map(c=>c.slice()),kernel=fftKernel(),mask=new Float32Array(fftSize/2+1);
  let active=[],next=0;
  const padding=.12;
  const start=Math.max(0,Math.floor((times[0]-padding)*rate/overlap)*overlap);
  const end=Math.min(channels[0].length+fftSize/2,(alignmentTime(times,plan.total)+padding)*rate+fftSize/2);
  for(let center=start;center<end;center+=overlap){
    const t=center/rate;
    if((center-start)%(overlap*64)===0)progress((center-start)/Math.max(1,end-start));
    while(next<segments.length&&segments[next].start<=t+padding)active.push(segments[next++]);
    active=active.filter(n=>n.end>t-padding);
    if(!active.some(n=>n.part===lane))continue;
    const mine=new Map(),theirs=new Map();
    for(const n of active){
      const weight=Math.max(0,1-Math.max(n.start-t,t-n.end,0)/padding),dst=n.part===lane?mine:theirs;
      dst.set(n.pitch,Math.max(dst.get(n.pitch)||0,weight));
    }
    const target=harmonicMask(mine,rate),keep=harmonicMask(theirs,rate);
    for(let k=0;k<mask.length;k++){
      const a=target[k],b=keep[k];
      // Don't notch a shared fundamental or partial out of the other parts.
      // The mask intentionally leaves bleed in ambiguous regions.
      const confidence=Math.min(1,a*4),protection=strong?.85:6;
      mask[k]=amount*confidence*(a*a/(a*a+protection*b*b+.0008));
    }
    for(let i=0;i<channels.length;i++)kernel(channels[i],dst[i],center-fftSize/2,mask);
  }
  return dst;
}

export function waveBytes(channels,rate){
  const n=channels.length,length=channels[0].length,w=new DataView(new ArrayBuffer(44+2*n*length));
  const word=(at,s)=>{for(let i=0;i<s.length;i++)w.setUint8(at+i,s.charCodeAt(i));};
  word(0,"RIFF");w.setUint32(4,w.byteLength-8,true);word(8,"WAVE");word(12,"fmt ");
  w.setUint32(16,16,true);w.setUint16(20,1,true);w.setUint16(22,n,true);
  w.setUint32(24,rate,true);w.setUint32(28,rate*n*2,true);w.setUint16(32,n*2,true);w.setUint16(34,16,true);
  word(36,"data");w.setUint32(40,length*n*2,true);
  for(let i=0,j=44;i<length;i++)for(const c of channels){
    w.setInt16(j,Math.round(32767*Math.max(-1,Math.min(1,c[i]))),true);j+=2;
  }
  return w.buffer;
}
