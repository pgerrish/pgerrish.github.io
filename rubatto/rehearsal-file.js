// Version 1 contains timings + MP3. Version 2 inserts the MXL before the MP3.
// Files remain Blobs throughout so even a full concerto needs no base64 copy.
import {measureMXL} from "./musicxml-range.mjs";
export const maxMeta=16*1024*1024;
const invalid=()=>{throw Error("Choose an intact Rubatto rehearsal or a saved library entry.")};
export function checkMap(map){
  const ordered=(list,get)=>Array.isArray(list)&&list.every((n,i)=>{
    const x=get(n);
    return Number.isFinite(x)&&x>=0&&x<=map.duration&&(!i||x>=get(list[i-1]));
  });
  if(!Number.isFinite(map?.duration)||map.duration<=0||!Number.isFinite(map.tuning)||
     !ordered(map.bars,n=>n?.at)||!map.bars.every(n=>typeof n.num==="string"&&n.num.length<=128)||
     !ordered(map.quarters,x=>x)||!ordered(map.notes,n=>n?.at)||
     !map.notes.every(n=>Number.isInteger(n.pitch)&&n.pitch>=0&&n.pitch<=127&&Number.isFinite(n.duration)&&n.duration>0))invalid();
  return map;
}
export async function asMXL(score){
  if(!score?.size)invalid();
  if(/\.mxl$/i.test(score.name))return score;
  if(!/\.(xml|musicxml)$/i.test(score.name))invalid();
  const file=measureMXL(await score.text());
  return new File([file],score.name.replace(/\.(xml|musicxml)$/i,".mxl"),{type:file.type});
}
export function saveRehearsal({title,instrument,file,sync,score,kind,part}){
  if(!file?.size||typeof title!=="string"||typeof instrument!=="string")invalid();
  const data={title,instrument,sync:checkMap(sync)};
  if(score)Object.assign(data,{scoreName:score.name,scoreSize:score.size,fileSize:file.size,kind,part});
  const meta=new TextEncoder().encode(JSON.stringify(data));
  if(meta.length>maxMeta)throw Error("This score is too large to save as a rehearsal. Use Download MP3 in Note Surgeon.");
  const size=new DataView(new ArrayBuffer(4));
  size.setUint32(0,meta.length);
  return new Blob(score?["RUBATTO2",size,meta,score,file]:["RUBATTO1",size,meta,file],{type:"application/octet-stream"});
}
export function decodeHeader(text,length){
  const m=JSON.parse(text);
  if(typeof m?.title!=="string"||typeof m.instrument!=="string"||!Number.isSafeInteger(m.scoreSize)||m.scoreSize<1||
    !Number.isSafeInteger(m.fileSize)||m.fileSize<1||m.fileSize+m.scoreSize!==length||
    typeof m.scoreName!=="string"||!/^[^/\\\x00-\x1f]+\.mxl$/i.test(m.scoreName)||
    !["full","piano","solo"].includes(m.kind)||!Number.isInteger(m.part)||m.part<0)invalid();
  checkMap(m.sync);return m;
}
export async function openRehearsal(blob){
  const magic=await blob.slice(0,8).text();
  if(blob.size<13||!["RUBATTO1","RUBATTO2"].includes(magic))invalid();
  const size=new DataView(await blob.slice(8,12).arrayBuffer()).getUint32(0);
  let at=12+size;
  if(size>maxMeta||at>=blob.size)invalid();
  const text=await blob.slice(12,at).text();
  if(magic==="RUBATTO2"){
    let m;
    try{m=decodeHeader(text,blob.size-at)}catch{invalid()}
    const {title,instrument,sync,kind,part}=m;
    const score=new File([blob.slice(at,at+m.scoreSize)],m.scoreName,{type:"application/vnd.recordare.musicxml"});
    at+=m.scoreSize;
    return {title,instrument,sync,kind,part,score,file:blob.slice(at,blob.size,"audio/mpeg")};
  }
  let meta;
  try{meta=JSON.parse(text)}catch{invalid()}
  if(typeof meta?.title!=="string"||typeof meta.instrument!=="string")invalid();
  return {title:meta.title,instrument:meta.instrument,sync:checkMap(meta.sync),file:blob.slice(at,blob.size,"audio/mpeg")};
}
