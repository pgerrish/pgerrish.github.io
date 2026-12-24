import {analyzePage,detectScoreSystems} from "./optical.js?v=scroll-bars-1";
self.onmessage=({data:{gray,width,height,length,headerOnly,layout,staffsPerSystem}})=>{
  try {self.postMessage({result:layout?detectScoreSystems(gray,width,height,staffsPerSystem):analyzePage(gray,width,height,length,headerOnly)});}
  catch(e){self.postMessage({error:e.message});}
};
