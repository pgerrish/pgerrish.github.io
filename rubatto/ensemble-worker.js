import {ensembleNotes} from "./ensemble-score.js";
import {pairedScore} from "./paired-score.js?v=seating-1";
self.onmessage=async({data})=>{
  try{self.postMessage(data.reader?{score:await pairedScore(data)}:{notes:await ensembleNotes(data)})}
  catch(e){self.postMessage({error:e.message})}
};
