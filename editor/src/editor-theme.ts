import {useLayoutEffect,useState} from 'react';

export const editorThemes = [{value:'coc', label:'CoC'}, {value:'dsh', label:'DSH'}] as const;
export type EditorTheme = typeof editorThemes[number]['value'];
const preferenceKey='solo-trpg-storyboard.theme';
const hostTokens=['--dsw-font-family',...[
 'bg-base','bg-layer-1','bg-layer-2','label-primary','label-secondary','label-primary-inverted',
 'border-l3','border-l4','interactive-bg-hover','button-primary-fill','button-primary-hover',
 'state-business-primary','state-success-primary','state-warn-primary','state-error-primary',
].map(name=>'--dsw-alias-'+name)];

// CSS custom properties stop at the iframe boundary. Use the resolved colors of this DSH client.
function followHostPalette(root:HTMLElement){
 const frame=window.frameElement;
 const host=frame?.ownerDocument;
 const view=host?.defaultView;
 if(!frame||!host||!view)return;
 const sync=()=>{
  const style=view.getComputedStyle(frame);
  for(const name of hostTokens)root.style.setProperty(name,style.getPropertyValue(name));
  root.style.colorScheme=host.body.hasAttribute('data-ds-dark-theme')?'dark':'light';
 };
 sync();
 const observer=new view.MutationObserver(sync);
 observer.observe(host.documentElement,{attributes:true});
 observer.observe(host.body,{attributes:true});
 observer.observe(host.head,{childList:true,subtree:true,characterData:true});
 return ()=>{
  observer.disconnect();
  for(const name of hostTokens)root.style.removeProperty(name);
  root.style.removeProperty('color-scheme');
 };
}

export function useEditorTheme(){
 const [theme,setTheme]=useState<EditorTheme>(()=>{
  try{return window.localStorage.getItem(preferenceKey)==='dsh'?'dsh':'coc';}catch{return 'coc';}
 });
 useLayoutEffect(()=>{
  const root=document.documentElement;
  root.dataset.editorTheme=theme;
  const detach=theme==='dsh'?followHostPalette(root):undefined;
  return ()=>{detach?.();delete root.dataset.editorTheme;};
 },[theme]);
 function chooseTheme(value:EditorTheme){
  setTheme(value);
  try{window.localStorage.setItem(preferenceKey,value);}catch{/* Apply the choice for this visit. */}
 }
 return {theme,chooseTheme};
}
