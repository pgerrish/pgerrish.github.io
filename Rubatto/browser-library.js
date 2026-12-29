// Web edition: recording pairs are persisted exclusively in this browser.
// Metadata and blobs are separate stores so library browsing never reads audio.
import {asMXL,checkMap,openRehearsal,saveRehearsal} from "./rehearsal-file.js";
const DB="rubatto-pages-recording-library-v1";
const missing=()=>Error("This recording and score are no longer in your browser library.");
let opening;
function database(){
  if(!opening)opening=new Promise((resolve,reject)=>{
    if(!globalThis.indexedDB){reject(Error("Browser storage is unavailable. Download your MP3 and rehearsal instead."));return;}
    const request=indexedDB.open(DB,1);
    request.onupgradeneeded=()=>{
      request.result.createObjectStore("entries",{keyPath:"id"});
      request.result.createObjectStore("files");
    };
    request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>{db.close();opening=null};resolve(db)};
    request.onerror=()=>reject(request.error);
    request.onblocked=()=>reject(Error("Close other Rubatto tabs and try saving again."));
  }).catch(e=>{opening=null;throw e});
  return opening;
}
async function transaction(stores,mode,work){
  const db=await database();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(stores,mode);
    let result,request;
    try{request=work(tx);if(request)request.onsuccess=()=>{result=request.result}}
    catch(error){tx.abort();reject(error);return}
    tx.oncomplete=()=>resolve(result);
    tx.onerror=tx.onabort=()=>reject(tx.error||Error("Unable to save in this browser."));
  }).catch(error=>{
    if(error?.name==="QuotaExceededError")throw Error("Browser storage is full. Download a rehearsal backup, remove unused entries and try again.");
    throw error;
  });
}
// Public repertoire is explicit and immutable; never export personal IndexedDB entries.
const packId=/^pack-[a-z0-9][a-z0-9-]{0,79}$/;
async function bundledRows(){
  const response=await fetch("./assets/ensembles/manifest.json",{cache:"no-store"});
  if(!response.ok)throw Error("Bundled repertoire unavailable.");
  const rows=await response.json();
  if(!Array.isArray(rows)||rows.some(r=>!packId.test(r.id)||typeof r.title!=="string"||
    typeof r.instrument!=="string"||typeof r.scoreName!=="string"||
    !Number.isFinite(r.duration)||r.duration<=0||!Number.isInteger(r.bars)||r.bars<=0||
    (r.chunks!==undefined&&(!Number.isInteger(r.chunks)||r.chunks<1||r.chunks>512||!Number.isInteger(r.size)||r.size<1||r.size>2**31))))
    throw Error("Invalid bundled repertoire.");
  return rows.map(r=>({...r,bundled:true}));
}
export async function browserLibrary(action,data={}){
  if(action==="list"){
    const [rows,bundled]=await Promise.all([
      transaction(["entries"],"readonly",tx=>tx.objectStore("entries").getAll()).catch(()=>[]),
      bundledRows()
    ]);
    return [...bundled,...rows.sort((a,b)=>b.created-a.created)];
  }
  if(action==="save"){
    if(!(data.file instanceof Blob)||!data.file.size||!(data.score instanceof Blob))throw Error("Finish processing the MP3 before saving.");
    if(!["solo","piano","full"].includes(data.kind)||!Number.isInteger(data.part)||data.part<0)throw Error("Choose the part to reduce.");
    const score=await asMXL(data.score),sync=checkMap(data.sync);
    const title=String(data.title||"Rehearsal").slice(0,512),instrument=String(data.instrument||"Solo").slice(0,128);
    const file=saveRehearsal({...data,title,instrument,score,sync});
    if(file.size>2**31)throw Error("Choose a recording and MXL under 2 GB.");
    await openRehearsal(file);
    const id=crypto.randomUUID();
    const row={id,title,instrument,scoreName:score.name,duration:sync.duration,bars:sync.bars.length,created:Date.now(),size:file.size};
    await transaction(["entries","files"],"readwrite",tx=>{tx.objectStore("entries").add(row);tx.objectStore("files").add(file,id)});
    return row;
  }
  if(packId.test(data.id)){
    if(action!=="open")throw missing();
    const row=(await bundledRows()).find(row=>row.id===data.id);
    if(!row)throw missing();
    const base="./assets/ensembles/"+data.id.slice(5);
    if(row.chunks){
      const blobs=[];
      // Bound concurrent requests while keeping the original byte order.
      for(let i=0;i<row.chunks;i+=4){
        blobs.push(...await Promise.all(Array.from({length:Math.min(4,row.chunks-i)},async(_,j)=>{
          const response=await fetch(base+"."+String(i+j).padStart(3,"0")+".part");
          if(!response.ok)throw missing();
          return response.blob();
        })));
      }
      const blob=new Blob(blobs,{type:"application/octet-stream"});
      if(blob.size!==row.size)throw Error("The bundled rehearsal did not download completely. Try again.");
      return openRehearsal(blob);
    }
    const response=await fetch(base+".rubatto");
    if(!response.ok)throw missing();
    return openRehearsal(await response.blob());
  }
  if(!/^[a-f0-9-]{36}$/.test(data.id))throw missing();
  if(action==="open"){
    const blob=await transaction(["files"],"readonly",tx=>tx.objectStore("files").get(data.id));
    if(!blob)throw missing();
    return openRehearsal(blob);
  }
  if(action==="remove"){
    await transaction(["entries","files"],"readwrite",tx=>{tx.objectStore("entries").delete(data.id);tx.objectStore("files").delete(data.id)});
    return {removed:true};
  }
  throw Error("Unknown library action.");
}
