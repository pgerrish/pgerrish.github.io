// Stable custom abstract cover per library item; no uploads or external image service.
export function shortTitle(title){
  const clean=String(title||"Imported score").replace(/\.(?:mxl|musicxml|xml|mp3|pdf)$/i,"").replace(/_/g," ").replace(/\s+/g," ").trim();
  if(clean.length<=48)return clean;
  const suffix=clean.match(/ · (?:Remastered|Edited score)$/)?.[0]||"";
  const base=suffix?clean.slice(0,-suffix.length):clean, limit=45-suffix.length;
  const words=base.split(" ");let text=words[0].slice(0,limit);
  for(const w of words.slice(1)){if(text.length+w.length+1>limit)break;text+=" "+w}
  return text+"…"+suffix;
}
export function cardArt(id){
  let hash=2166136261;
  for(const c of String(id))hash=Math.imul(hash^c.charCodeAt(0),16777619);
  const h=hash>>>0, hue=h%360, tilt=h%57-28;
  const colors=[`hsl(${hue} 35% 18%)`,`hsl(${(hue+35)%360} 40% 38%)`,`hsl(${(hue+125)%360} 58% 74%)`];
  const lines=Array.from({length:9},(_,i)=>`<path d="M-70 ${i*29+33} Q240 ${-130+i*33+(h%50)},470 ${i*35+5} T850 ${i*27+86}" fill="none" stroke="${colors[2]}" stroke-opacity="${.22+i*.05}" stroke-width="2"/>`).join("");
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 764 337"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="${colors[0]}"/><stop offset="1" stop-color="${colors[1]}"/></linearGradient></defs><rect width="764" height="337" fill="url(#g)"/><g transform="rotate(${tilt} 382 168)">${lines}<circle cx="${247+h%260}" cy="168" r="73" fill="none" stroke="${colors[2]}" stroke-width="3"/><circle cx="${247+h%260}" cy="168" r="94" fill="none" stroke="${colors[2]}" stroke-opacity=".35"/></g></svg>`;
  return "data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg);
}
