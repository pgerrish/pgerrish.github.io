import {browserLibrary} from "./browser-library.js?v=scoreviews-2";
import {asMXL,checkMap,openRehearsal,saveRehearsal} from "./rehearsal-file.js";

export async function libraryRequest(action,data={}){
  const token=document.querySelector('meta[name="score-engine-token"]')?.content;
  if(!token)return browserLibrary(action,data);
  const headers={"X-Score-Token":token};
  const path="/orchestra-library";
  let response;
  if(action==="save"){
    if(!(data.file instanceof Blob)||!data.file.size||!(data.score instanceof Blob))throw Error("Finish processing the MP3 before saving.");
    const score=await asMXL(data.score);
    const body=saveRehearsal({...data,score,sync:checkMap(data.sync)});
    response=await fetch(path,{method:"POST",headers,body});
  }else if(action==="list")response=await fetch(path,{headers});
  else if(action==="open"||action==="remove"){
    if(!/^[a-f0-9-]{36}$/.test(data.id)&&!(action==="open"&&/^pack-[a-z0-9][a-z0-9-]{0,79}$/.test(data.id)))throw Error("Select a library entry.");
    response=await fetch(path+"/"+data.id,{method:action==="open"?"GET":"DELETE",headers});
  }else throw Error("Unknown library action.");
  if(!response.ok)throw Error((await response.json()).error||"Could not access the music library.");
  return action==="open"?openRehearsal(await response.blob()):response.json();
}

// Only the parent talks to the local disk service. The editor never receives
// a studio token, local path or permission to remove library files.
export async function answerLibraryRequest(data,reply){
  const {action,request}=data;
  if(!["save","list","open"].includes(action)||!Number.isSafeInteger(request))return;
  const response={type:"rubatto-library-result",request,action};
  try{response.value=await libraryRequest(action,data)}
  catch(e){response.error=e.message}
  reply(response);
}

// Keep large blobs on disk until the player actually opens a card.
export function pairCard(row){
  return {id:"pair-"+row.id,pairId:row.id,title:row.title,instrument:row.instrument,
    period:"Score + MP3",composer:"Score + MP3 · "+row.bars+" measures",edition:row.scoreName,
    bundled:!!row.bundled,duration:row.duration};
}
