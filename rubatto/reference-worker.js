import {analyzeGuide,alignPerformance,reducePart,waveBytes} from "./reference-analysis.js";
self.onmessage=({data:{samples,rate,plan,task,channels,times,lane,amount,strong}})=>{
  const report=progress=>self.postMessage({progress});
  try{
    if(task==="reduce"){
      const wave=waveBytes(reducePart(channels,rate,plan,times,lane,amount,report,strong),rate);
      self.postMessage({result:wave},[wave]);
    }else self.postMessage({result:task==="align"?alignPerformance(samples,rate,plan,report):analyzeGuide(samples,rate,plan,report)});
  }catch(e){self.postMessage({error:e.message});}
};
