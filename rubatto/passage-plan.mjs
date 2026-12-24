// Pure selection geometry, shared by preview and temporary PDF generation.
export function orderMarkers(a,b){return a.page-b.page||a.system-b.system||a.x-b.x;}
export function pagePlan(page,systems,begin,end,keepHeader=true){
  if(!begin||!end||orderMarkers(begin,end)>=0)throw Error("Place BEGIN before END.");
  if(page<begin.page||page>end.page)return [];
  if(page>begin.page&&page<end.page)return null; // complete intervening page
  if(!systems?.length)throw Error("No system boundaries on page "+page+". Adjust staves per system or mark systems manually.");
  const first=page===begin.page?begin.system:0,last=page===end.page?end.system:systems.length-1;
  if(first<0||last>=systems.length||first>last)throw Error("The selected system no longer exists. Reset the markers.");
  const rows=[];
  for(let i=first;i<=last;i++){
    const s=systems[i],start=page===begin.page&&i===first?Math.max(s.left,begin.x):s.left;
    const stop=page===end.page&&i===last?Math.min(s.right,end.x):s.right;
    if(stop-start<.003)continue;
    const header=keepHeader&&start>=s.header&&start>s.left+.003&&s.header>s.left+.003?{left:s.left,right:s.header}:null;
    rows.push({top:s.top,bottom:s.bottom,left:start,right:stop,header});
  }
  if(!rows.length)throw Error("The marked passage is empty.");
  return rows;
}
// A small, dependency-free PDF writer for JPEG page images. The original PDF
// remains untouched; coordinates and UI overlays are never embedded.
export function imagePDF(pages){
  if(!pages.length)throw Error("No selected pages.");
  const enc=new TextEncoder(),chunks=[],offsets=[0];let length=0;
  const push=value=>{const b=typeof value==="string"?enc.encode(value):value;chunks.push(b);length+=b.length;};
  const object=(id,body,stream)=>{
    offsets[id]=length;push(id+" 0 obj\n"+body);
    if(stream){push("\nstream\n");push(stream);push("\nendstream");}
    push("\nendobj\n");
  };
  push("%PDF-1.4\n% Cadenza passage\n");
  object(1,"<< /Type /Catalog /Pages 2 0 R >>");
  object(2,"<< /Type /Pages /Count "+pages.length+" /Kids ["+pages.map((_,i)=>(3+3*i)+" 0 R").join(" ")+"] >>");
  for(const [i,p] of pages.entries()){
    const id=3+3*i,w=612,h=+(612*p.height/p.width).toFixed(3);
    object(id,"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 "+w+" "+h+"] /Resources << /XObject << /Im0 "+(id+1)+" 0 R >> >> /Contents "+(id+2)+" 0 R >>");
    object(id+1,"<< /Type /XObject /Subtype /Image /Width "+p.width+" /Height "+p.height+" /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length "+p.jpeg.length+" >>",p.jpeg);
    const drawing=enc.encode("q\n"+w+" 0 0 "+h+" 0 0 cm\n/Im0 Do\nQ\n");
    object(id+2,"<< /Length "+drawing.length+" >>",drawing);
  }
  const xref=length;push("xref\n0 "+offsets.length+"\n0000000000 65535 f \n");
  for(let i=1;i<offsets.length;i++)push(String(offsets[i]).padStart(10,"0")+" 00000 n \n");
  push("trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n");
  return new Blob(chunks,{type:"application/pdf"});
}

// Fallback guides are intentionally approximate and visible in the viewer.
export function approximateSystems(count=3){
  count=Math.max(1,Math.min(12,Math.round(Number(count)||3)));
  return Array.from({length:count},(_,i)=>({top:i/count,bottom:(i+1)/count,left:0,right:1,header:0,bars:[],approximate:true}));
}
export function markerAt(page,systems,p,snap=true){
  if(!systems.length)return null;
  // A click in the white space between systems belongs to the closest system.
  const distance=s=>Math.max(s.top-p.y,0,p.y-s.bottom);
  let system=0;
  for(let i=1;i<systems.length;i++)if(distance(systems[i])<distance(systems[system]))system=i;
  const s=systems[system],raw=Math.max(s.left,Math.min(s.right,p.x));
  let x=raw;
  if(snap&&s.bars?.length){
    const candidates=[s.left,...s.bars,s.right].filter(v=>v>=s.left&&v<=s.right);
    if(candidates.length){
      const nearest=candidates.reduce((a,b)=>Math.abs(b-raw)<Math.abs(a-raw)?b:a);
      // Never jump to a faraway barline when detection is incomplete.
      if(Math.abs(nearest-raw)<=.025)x=nearest;
    }
  }
  return {page,system,x};
}


// Four-click passage selection. Coordinates are normalized to the original
// displayed page; no staff detection or inferred measure boundaries are used.
export function rectangle(page,a,b){
  const clamp=x=>Math.min(1,Math.max(0,x));
  const r={page,left:clamp(Math.min(a.x,b.x)),right:clamp(Math.max(a.x,b.x)),top:clamp(Math.min(a.y,b.y)),bottom:clamp(Math.max(a.y,b.y))};
  if(!Number.isInteger(page)||page<1||![r.left,r.right,r.top,r.bottom].every(Number.isFinite)||r.right-r.left<.003||r.bottom-r.top<.003)throw Error("Choose two distinct corners of a musical passage.");
  return r;
}
export function rectangleRange(mode,begin,end,pageCount){
  if(mode==="full")return {first:1,last:pageCount};
  if(!begin)throw Error("Select the BEGIN rectangle.");
  if(begin.page>pageCount)throw Error("BEGIN is outside the PDF.");
  if(mode==="single")return {first:begin.page,last:begin.page};
  if(!end)throw Error("Select the END rectangle.");
  if(end.page>pageCount||end.page<begin.page)throw Error("END must be on or after the BEGIN page.");
  if(end.page===begin.page&&end.top<begin.bottom-.000001)throw Error("For two rectangles on one page, END must be below BEGIN. For a single system, choose One rectangle instead.");
  return {first:begin.page,last:end.page};
}
export function rectanglePagePlan(page,mode,begin,end,pageCount,header=null){
  const {first,last}=rectangleRange(mode,begin,end,pageCount);
  if(page<first||page>last)return [];
  if(mode==="full"||(page>first&&page<last))return null;
  const rows=[];
  const row=(left,top,right,bottom,context=null)=>{
    if(right-left>.000001&&bottom-top>.000001)rows.push({left,top,right,bottom,header:context});
  };
  const opening=header&&header.page===begin.page&&header.left< header.right&&header.right<=begin.left
    ?{left:header.left,right:header.right}:null;
  if(mode==="single"){
    row(begin.left,begin.top,begin.right,begin.bottom,opening);
  }else if(first===last){
    row(begin.left,begin.top,begin.right,begin.bottom,opening);
    row(0,begin.bottom,1,end.top);
    row(end.left,end.top,end.right,end.bottom);
  }else if(page===first){
    row(begin.left,begin.top,begin.right,begin.bottom,opening);
    row(0,begin.bottom,1,1);
  }else{
    row(0,0,1,end.top);
    row(end.left,end.top,end.right,end.bottom);
  }
  return rows;
}


// Two-point reading-order selection. The user's x/y coordinates remain exact;
// inferred system boundaries supply only the missing opposite vertical edge.
export function endpoint(page,p,systems,kind){
  if(!systems?.length)throw Error("System guides are not available on this page.");
  const distance=s=>Math.abs(p.y-(kind==="begin"?s.top:s.bottom));
  let index=0;
  for(let i=1;i<systems.length;i++)if(distance(systems[i])<distance(systems[index]))index=i;
  const s=systems[index],clamp=x=>Math.max(0,Math.min(1,x));
  return {page,x:clamp(p.x),y:clamp(p.y),system:index,top:kind==="begin"?clamp(p.y):Math.min(s.top,clamp(p.y)),bottom:kind==="end"?clamp(p.y):Math.max(s.bottom,clamp(p.y)),left:s.left,right:s.right,header:s.header,approximate:!!s.approximate};
}
export function pointRange(begin,end,pageCount){
  if(!begin||!end)throw Error("Click the beginning and end of the passage.");
  if(begin.page<1||end.page>pageCount||end.page<begin.page)throw Error("END must be on or after the BEGIN page.");
  if(begin.page===end.page){
    if(end.system<begin.system||end.y<=begin.y)throw Error("END must follow BEGIN in reading order.");
    if(end.system===begin.system&&end.x<=begin.x)throw Error("END must be to the right of BEGIN in the same system.");
    if(end.system!==begin.system&&end.top<begin.bottom-.000001)throw Error("Boundary systems overlap. Adjust their vertical edges.");
  }
  return {first:begin.page,last:end.page};
}
export function pointPagePlan(page,begin,end,pageCount,keepHeader=true){
  const {first,last}=pointRange(begin,end,pageCount);
  if(page<first||page>last)return [];
  if(page>first&&page<last)return null;
  const rows=[];
  const row=(left,top,right,bottom,header=null)=>{
    if(right-left>.000001&&bottom-top>.000001)rows.push({left,top,right,bottom,header});
  };
  const header=keepHeader&&Number.isFinite(begin.header)&&begin.header>begin.left&&begin.header<=begin.x
    ?{left:begin.left,right:begin.header}:null;
  if(first===last&&begin.system===end.system){
    row(begin.x,begin.y,end.x,end.y,header);
  }else{
    if(page===first)row(begin.x,begin.y,Math.max(begin.right,begin.x),begin.bottom,header);
    const top=page===first?begin.bottom:0,bottom=page===last?end.top:1;
    row(0,top,1,bottom);
    if(page===last)row(Math.min(end.left,end.x),end.top,end.x,end.y);
  }
  if(!rows.length)throw Error("The selected passage is empty.");
  return rows;
}
