import {useState} from 'react';

export type EditorPet='quill'|'blue-whale';
const preferenceKey='solo-trpg-storyboard.pet';

export function useEditorPet(){
 const [pet,setPet]=useState<EditorPet>(()=>{
  try{return window.localStorage.getItem(preferenceKey)==='quill'?'quill':'blue-whale';}
  catch{return 'blue-whale';}
 });
 function choosePet(value:EditorPet){
  setPet(value);
  try{window.localStorage.setItem(preferenceKey,value);}catch{/* Keep the choice for this visit. */}
 }
 return {pet,choosePet};
}
