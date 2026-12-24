const nearest=(roots,pitch)=>roots.reduce((a,b)=>Math.abs(b-pitch)<Math.abs(a-pitch)?b:a);

const recorded=(id,name,roots,options={})=>({
  id,name,folder:id,root:p=>nearest(roots,p),hold:1,level:.59,attack:.012,tail:.15,...options
});

export const instruments=Object.freeze({
  percussive:{id:"percussive",name:"Percussive piano",folder:"piano",
    root:p=>Math.max(32,Math.min(92,32+4*Math.round((p-32)/4))),hold:1,level:.62},
  lyrical:{id:"lyrical",name:"Lyrical piano",folder:"lyrical-piano",
    root:p=>nearest(Array.from({length:30},(_,i)=>21+i*3),p),hold:1,level:.62,attack:.018,tail:.42},
  violin:{id:"violin",name:"Violin",folder:"violin",
    root:p=>nearest([55,57,60,64,67,69,72,76,79,81,84,88,91,93,96],p),hold:1,level:.58,attack:.017,tail:.14},
  viola:recorded("viola","Viola",[48,51,55,58,62,65,69,72,76,79,83,86,89,93],{preview:[48,55,60]}),
  cello:recorded("cello","Cello",[36,39,42,45,48,51,54,57,60,63,66,69,72,75,78,81,84],{preview:[36,43,48]}),
  harpsichord:recorded("harpsichord","Harpsichord",[26,32,34,36,38,40,42,44,46,48,50,52,54,56,58,60,62,64,66,68,70,72,74,76,78,80,82,84],{preview:[48,55,60],attack:.004,tail:.10}),
  oboe:recorded("oboe","Oboe",[58,62,65,70,74,77,82,86,89,92],{preview:[58,65,70]}),
  clarinet:recorded("clarinet","Clarinet",[50,53,58,62,65,70,74,77,82,86,89,93],{preview:[50,57,62]}),
});
export const instrumentFor=id=>Object.hasOwn(instruments,id)?instruments[id]:instruments.percussive;
// The MusicXML solo part name is independent of the sound chosen for playback.
export function soloInstrumentFor(name){
  const label=String(name??"").normalize("NFD").replace(/\p{M}/gu,"").toLowerCase();
  for(const [id,pattern] of [
    ["cello",/\b(?:violoncello|violoncelle|violonchelo|cello)\b/],
    ["viola",/\b(?:viola|bratsche)\b/],
    ["oboe",/\b(?:oboe|hautbois)\b/],
    ["clarinet",/\b(?:clarinet\w*|klarinette)\b/],
    ["harpsichord",/\b(?:harpsichord|clavecin|cembalo|clavicembalo)\b/],
  ])if(pattern.test(label))return id;
  return "violin";
}
export function laneInstrument(prefs,lane,guideDefault="violin"){
  const preferred=lane==="guide"?prefs.soloInstrument:prefs.accompanimentInstrument;
  return Object.hasOwn(instruments,preferred)?preferred:lane==="guide"?guideDefault:"percussive";
}
