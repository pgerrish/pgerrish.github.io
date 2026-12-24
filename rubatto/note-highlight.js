import {read,write} from "./storage.js";

const colors=["blue","red","green","purple","amber","teal"];
const key="note-highlight-color";
export const normalizeNoteHighlight=value=>colors.includes(value)?value:"blue";
export const noteHighlightPicker=`<label class="note-highlight-picker"><span>Note color</span><span class="note-highlight-swatch" aria-hidden="true"></span><select id="note-highlight-color" aria-label="Note highlight color">${colors.map(color=>`<option value="${color}">${color[0].toUpperCase()+color.slice(1)}${color==="blue"?" (default)":""}</option>`).join("")}</select></label>`;

export function initializeNoteHighlight(root){
  root.dataset.noteHighlight=normalizeNoteHighlight(read(key,"blue"));
}

export function bindNoteHighlight(select,root){
  select.value=normalizeNoteHighlight(root.dataset.noteHighlight);
  select.onchange=()=>{
    const color=normalizeNoteHighlight(select.value);
    select.value=root.dataset.noteHighlight=color;
    write(key,color);
  };
}
