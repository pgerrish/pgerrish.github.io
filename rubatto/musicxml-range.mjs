// Measure-range extraction works on the original XML DOM, not the reduced
// playback representation. All original note/notation elements are retained.
const kids=(node,name)=>Array.from(node?.children||[]).filter(n=>n.localName===name);
const first=(node,name)=>kids(node,name)[0];
function parse(root){
  if(!root?.sourceXML)throw Error("Original MusicXML is unavailable.");
  const doc=new DOMParser().parseFromString(root.sourceXML,"application/xml");
  if(doc.getElementsByTagName("parsererror").length)throw Error("The source MusicXML cannot be parsed for extraction.");
  return doc;
}
function sequences(doc){
  const root=doc.documentElement;
  if(root.localName==="score-partwise"){
    const parts=kids(root,"part"),rows=parts.map(p=>kids(p,"measure"));
    if(!rows.length||!rows[0].length||rows.some(r=>r.length!==rows[0].length))throw Error("Parts have different measure counts. Align them before extracting a range.");
    const numbers=rows[0].map(m=>m.getAttribute("number")||"");
    if(rows.some(r=>r.some((m,i)=>m.getAttribute("number")&&numbers[i]&&m.getAttribute("number")!==numbers[i])))throw Error("Parts have different measure numbering. Align them before extracting a range.");
    return {root,rows,numbers,timewise:false};
  }
  if(root.localName==="score-timewise"){
    const bars=kids(root,"measure"),ids=kids(bars[0],"part").map(p=>p.getAttribute("id"));
    if(!bars.length||!ids.length||bars.some(m=>ids.length!==kids(m,"part").length||ids.some(id=>!kids(m,"part").some(p=>p.getAttribute("id")===id))))throw Error("Timewise score has inconsistent parts.");
    return {root,rows:ids.map(id=>bars.map(m=>kids(m,"part").find(p=>p.getAttribute("id")===id))),numbers:bars.map(m=>m.getAttribute("number")||""),timewise:true,bars};
  }
  throw Error("Unsupported MusicXML score type.");
}
export function measureLabels(root){return sequences(parse(root)).numbers.map((n,i)=>n||String(i+1));}
const attrOrder=["divisions","key","time","staves","part-symbol","instruments","clef","staff-details","transpose","for-part","directive","measure-style"];
const persistent=new Set(["divisions","key","time","staves","part-symbol","instruments","clef","staff-details","transpose","for-part"]);
// Retain effective persistent attributes and tempo from preceding measures;
// leave all directions/notation within the selected measures intact.
function restoreContext(doc,row,start){
  if(!start)return;
  const current=new Map();let tempo=null;
  for(let i=0;i<start;i++){
    for(const el of Array.from(row[i].children)){
      if(el.localName==="attributes")for(const a of Array.from(el.children)){
        if(!persistent.has(a.localName))continue;
        const number=a.getAttribute("number")||(["clef","staff-details"].includes(a.localName)?"1":"");
        if(!number)for(const key of current.keys())if(key.startsWith(a.localName+":"))current.delete(key);
        current.set(a.localName+":"+number,a);
      }
      const sound=el.localName==="sound"?el:el.localName==="direction"?first(el,"sound"):null;
      const t=sound?.getAttribute("tempo");
      if(t&&Number(t)>0)tempo=t;
    }
  }
  const bar=row[start],initial=Array.from(bar.children).find(n=>!["print","attributes"].includes(n.localName));
  const leading=Array.from(bar.children).filter(n=>n.localName==="attributes"&&(!initial||(n.compareDocumentPosition(initial)&4)));
  const present=leading.flatMap(a=>Array.from(a.children));
  const scope=a=>a.getAttribute("number")||(["clef","staff-details"].includes(a.localName)?"1":"");
  const missing=[...current.values()].filter(a=>!present.some(b=>b.localName===a.localName&&(!scope(b)||scope(b)===scope(a))));
  const ns=bar.namespaceURI;
  if(missing.length){
    const attrs=doc.createElementNS(ns,"attributes");
    missing.sort((a,b)=>attrOrder.indexOf(a.localName)-attrOrder.indexOf(b.localName));
    for(const a of missing)attrs.append(a.cloneNode(true));
    const before=Array.from(bar.children).find(n=>n.localName!=="print");
    bar.insertBefore(attrs,before||null);
  }
  if(tempo){
    const sound=doc.createElementNS(ns,"sound");sound.setAttribute("tempo",tempo);
    const before=Array.from(bar.children).find(n=>!["print","attributes"].includes(n.localName));
    bar.insertBefore(sound,before||null);
  }
}
export function extractMeasureXML(root,firstIndex,lastIndex){
  const doc=parse(root),s=sequences(doc),count=s.numbers.length;
  if(!Number.isInteger(firstIndex)||!Number.isInteger(lastIndex)||firstIndex<1||lastIndex<firstIndex||lastIndex>count)throw Error("Choose an inclusive measure range.");
  const start=firstIndex-1;
  for(const row of s.rows)restoreContext(doc,row,start);
  if(s.timewise){for(const [i,m] of s.bars.entries())if(i<start||i>=lastIndex)m.remove();}
  else for(const row of s.rows)for(const [i,m] of row.entries())if(i<start||i>=lastIndex)m.remove();
  // Serialize only the root so an old external DTD or encoding declaration
  // cannot conflict with UTF-8 output. The music elements remain intact.
  return '<?xml version="1.0" encoding="UTF-8"?>\n'+new XMLSerializer().serializeToString(doc.documentElement);
}
// Standard uncompressed ZIP container. The mimetype is the first entry.
// Keeping entries uncompressed avoids a new runtime/library dependency.
export function measureMXL(xml){
  const enc=new TextEncoder();
  const entries=[["mimetype","application/vnd.recordare.musicxml"],["META-INF/container.xml",'<?xml version="1.0" encoding="UTF-8"?><container><rootfiles><rootfile full-path="score.musicxml" media-type="application/vnd.recordare.musicxml+xml"/></rootfiles></container>'],["score.musicxml",xml]];
  const crc32=bytes=>{let crc=0xffffffff;for(const b of bytes){crc^=b;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return(crc^0xffffffff)>>>0;};
  const chunks=[],directory=[];let offset=0,size=0;
  for(const [name,value] of entries){
    const n=enc.encode(name),data=enc.encode(value),crc=crc32(data);
    const a=new Uint8Array(30),v=new DataView(a.buffer);
    v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(12,0x21,true);v.setUint32(14,crc,true);v.setUint32(18,data.length,true);v.setUint32(22,data.length,true);v.setUint16(26,n.length,true);
    const b=new Uint8Array(46),w=new DataView(b.buffer);
    w.setUint32(0,0x02014b50,true);w.setUint16(4,20,true);w.setUint16(6,20,true);w.setUint16(14,0x21,true);w.setUint32(16,crc,true);w.setUint32(20,data.length,true);w.setUint32(24,data.length,true);w.setUint16(28,n.length,true);w.setUint32(42,offset,true);
    chunks.push(a,n,data);directory.push(b,n);offset+=a.length+n.length+data.length;size+=b.length+n.length;
  }
  const end=new Uint8Array(22),v=new DataView(end.buffer);
  v.setUint32(0,0x06054b50,true);v.setUint16(8,entries.length,true);v.setUint16(10,entries.length,true);v.setUint32(12,size,true);v.setUint32(16,offset,true);
  if(offset+size+end.length>64*1024*1024)throw Error("Extract a smaller MXL measure range.");
  return new Blob([...chunks,...directory,end],{type:"application/vnd.recordare.musicxml"});
}
