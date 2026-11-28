import {fromMarkdown} from 'mdast-util-from-markdown';
import type {Nodes,PhrasingContent} from 'mdast';
import type {Content,Style,TDocumentDefinitions} from 'pdfmake/interfaces.js';
import type {ExportAsset} from './export-bundle.js';

function inline(node:PhrasingContent):Content {
 switch(node.type){
  case 'text': case 'inlineCode':return node.value;
  case 'break':return '\n';
  case 'image': case 'imageReference':return node.alt??'';
  case 'html':return '';
  default:{
   if(!('children' in node))return '';
   const text=node.children.map(inline);
   if(node.type==='strong')return {text,bold:true};
   if(node.type==='emphasis')return {text,italics:true};
   if(node.type==='link'&&/^https?:\/\//i.test(node.url))return {text,link:node.url,decoration:'underline'};
   return {text};
  }
 }
}

const green='#245147', muted='#52635c';
const body:Style={font:'Serif',fontSize:11,lineHeight:1.18,color:'#242925'};
const label:Style={font:'Sans',fontSize:10,bold:true,color:green};
const reading:Style={font:'Kai',fontSize:13.5,lineHeight:1.25};
function plain(n:Nodes):string{
 if('value' in n)return n.value;
 return 'children' in n?n.children.map(plain).join(''):'';
}
function band(name:string,value:string):Content {
 return {table:{widths:[64,'*'],body:[[{text:name,...label},{text:value,font:'Sans',fontSize:10.5,color:green}]]},
   layout:{fillColor:()=>'#eff4ef',hLineWidth:()=>0,vLineWidth:()=>0,paddingLeft:()=>8,paddingRight:()=>8,
     paddingTop:()=>4,paddingBottom:()=>4},margin:[0,2,0,5]};
}
type Block={kind:string;content:Content};
/** Turn the manuscript into selectable text; image data is supplied only by the local editor. */
export async function pdfLayout(markdown:string,assets:ReadonlyMap<string,ExportAsset>,encodeImage:(asset:ExportAsset)=>Promise<string>):Promise<TDocumentDefinitions>{
 const root=fromMarkdown(markdown);
 const images:Record<string,string>={};
 const definitions=new Map(root.children.flatMap(n=>n.type==='definition'?[[n.identifier,n.url] as const]:[]));
 async function blocks(nodes:Nodes[]):Promise<Content[]>{
  const out:Content[]=[];
  for(const n of nodes){
   switch(n.type){
    case 'heading':out.push({text:n.children.map(inline),headlineLevel:n.depth,bold:true,fontSize:[23,18,14][n.depth-1]??12,margin:[0,10,0,5]});break;
    case 'paragraph':{
     let run:Content[]=[];
     const flush=()=>{if(run.length){out.push({text:run,margin:[0,0,0,5],...(n.children.length===1&&n.children[0]?.type==='strong'?{headlineLevel:4}:{})});run=[];}};
     for(const child of n.children){
      if(child.type!=='image'&&child.type!=='imageReference'){run.push(inline(child));continue;}
      const path=child.type==='image'?child.url:definitions.get(child.identifier);
      const file=path?assets.get(path):undefined;
      if(!file?.mime.startsWith('image/')){run.push(child.alt??'');continue;}
      flush();
      const key='image-'+file.id;
      images[key]??=await encodeImage(file);
      out.push({image:key,fit:[460,190],margin:[0,2,0,8]});
     }
     flush();break;
    }
    case 'blockquote':out.push({stack:await blocks(n.children),margin:[16,2,0,5],color:'#364b46'});break;
    case 'list':{
     const items=await Promise.all(n.children.map(async item=>({stack:await blocks(item.children)})));
     out.push(n.ordered?{ol:items,start:n.start??1}:{ul:items});break;
    }
    case 'code':out.push({text:n.value,fontSize:9,margin:[8,2,0,5]});break;
    case 'thematicBreak':out.push({canvas:[{type:'line',x1:0,y1:0,x2:460,y2:0,lineWidth:0.5,lineColor:'#abb7b0'}],margin:[0,6,0,6]});break;
   }
  }
  return out;
 }
 const flow:Block[]=[];
 let role='',actionStart=-1;
 const keep=new Map<number,number>();
 const push=(kind:string,content:Content)=>flow.push({kind,content});
 function endAction(){
   if(actionStart<0)return;
   const first=flow.findIndex((block,i)=>i>actionStart&&block.kind==='result');
   const target=first>actionStart?first:flow.findIndex((b,i)=>i>actionStart&&b.kind==='automatic');
   if(target>actionStart)keep.set(actionStart,target);
   actionStart=-1;
 }
 const docTitle=plain(root.children.find(n=>n.type==='heading')??root.children[0]??root);
 const nodes=root.children;
 for(let i=0;i<nodes.length;i++){
   const n=nodes[i]!;
   if(n.type==='html'){
     const tag=/^<!-- pdf:([a-z-]+) -->$/.exec(n.value)?.[1];
     if(tag){if(tag==='action-end')endAction();role=tag==='end'||tag==='action-end'?'':tag;}
     continue;
   }
   const value=plain(n);
   const wholeBold=n.type==='paragraph'&&n.children.length===1&&n.children[0]!.type==='strong';
   const split=value.indexOf(' · ');
   const prefix=split<0?'':value.slice(0,split),detail=value.slice(split+3);
   if(role==='scene'||role==='person'||role==='object'){
     const scene=role==='scene';
     const name=scene?value:detail;
     const heading:Content[]=[{text:scene?'场景':prefix,...label},{text:name,font:scene?'Serif':'Sans',bold:true,fontSize:scene?29:role==='object'?18:16}];
     // Generated heading ends before the optional illustration. Consume only its own named image.
     const note=nodes[i+2];
     const hasNote=note?.type==='paragraph'&&/^(?:发现条件|出现条件|出场条件) · /.test(plain(note));
     const pictureIndex=i+(hasNote?3:2),picture=nodes[pictureIndex];
     if(nodes[i+1]?.type==='html'&&picture?.type==='paragraph'&&picture.children.length===1&&
       picture.children[0]?.type==='image'&&picture.children[0].alt===name.split('｜')[0]){
       const img=picture.children[0],asset=assets.get(img.url);
       if(asset?.mime.startsWith('image/')){
         const key='image-'+asset.id;images[key]??=await encodeImage(asset);
         let last=pictureIndex;
         if(hasNote){const value=plain(note);heading.push(band(value.slice(0,4),value.slice(7)));}
         // Set the first descriptive paragraph next to its illustration; rich or longer continuations flow below.
         const desc=nodes[pictureIndex+2];
         if(nodes[pictureIndex+1]?.type==='html'&&plain(nodes[pictureIndex+1]!)==='<!-- pdf:description -->'&&desc?.type==='paragraph'&&
           desc.children.every(c=>c.type!=='image'&&c.type!=='imageReference')&&plain(desc).length<=220){
           heading.push({text:desc.children.map(inline),...body,margin:[0,4,0,0]});
           last=pictureIndex+2;
         }
         const width=scene?162:role==='object'?75:65,height=scene?98:width;
         const photo={image:key,fit:[width,height] as [number,number],width};
         const column={stack:heading,width:'*' as const};
         push(last>pictureIndex?'illustrated':'heading',{columns:role==='person'?[photo,column]:[column,photo],columnGap:14,margin:[0,10,0,6]});
         role='';i=last;continue;
       }
     }
     push('heading',{stack:heading,margin:[0,9,0,4]});continue;
   }
   if(role==='results'&&n.type==='list'){
     for(const item of n.children){
       const [first,...rest]=item.children;
       if(first?.type!=='paragraph'||first.children[0]?.type!=='strong'){
         push('result',{stack:await blocks(item.children)});continue;
       }
       const [key,...children]=first.children;
       const textNodes=children.map((child,index)=>index===0&&child.type==='text'?{...child,value:child.value.trimStart()}:child);
       const result=await blocks([{...first,children:textNodes},...rest]);
       push('result',{columns:[{width:88,text:plain(key!),...label,fontSize:10.5},{width:'*',stack:result}],columnGap:8,margin:[8,3,3,1]});
     }
     continue;
   }
   if(n.type==='heading'){
     if(n.depth===1&&i===0)continue; // The running title already names the manuscript.
     const change=prefix==='场景变化';
     if(change)push('heading',{stack:[{text:'场景变化',...label},{text:detail,font:'Serif',bold:true,fontSize:32,color:green}],margin:[0,12,0,4]});
     else push('heading',{text:n.children.map(inline),font:n.depth<4?'Serif':'Sans',fontSize:[30,21,18][n.depth-1]??10.5,
       bold:true,color:n.depth>=4?green:body.color!,margin:[0,9,0,4]});
     continue;
   }
   if(role==='reading'){
     const first=flow.at(-1)?.kind!=='reading';
     push('reading',{stack:[...(first?[{text:'朗读',...label,margin:[0,1,0,3] as [number,number,number,number]}]:[]),...await blocks([n])],...reading});
     continue;
   }
   if(n.type==='blockquote'){
     const lines:Content[]=[];
     for(const part of n.children){
       if(part.type==='paragraph'&&part.children[0]?.type==='strong'){
         const [speaker,...rest]=part.children;
         lines.push({text:plain(speaker),...label,fontSize:12},{text:rest.map(inline),...reading,margin:[0,2,0,6]});
       }else lines.push(...await blocks([part]));
     }
     push('speech',{table:{widths:['*'],body:[[{stack:lines,...reading}]]},layout:{hLineWidth:()=>0,vLineWidth:i=>i===0?1.4:0,
       vLineColor:()=>green,paddingLeft:()=>11},margin:[0,4,0,6]});continue;
   }
   if(role==='action'||wholeBold&&['操作','行动'].includes(prefix)){
     const timed=/^(.*)（预估(\d+)分钟）$/s.exec(detail);
     if(role==='action'){endAction();actionStart=flow.length;}
     push('heading',{columns:[{width:'*',text:timed?.[1]??detail,font:'Sans',bold:true,fontSize:13},
       {width:'auto',text:timed?timed[2]+' 分钟':'',font:'Sans',fontSize:9.5,color:muted}],margin:[0,8,0,3]});continue;
   }
   if(wholeBold&&prefix==='检定'){push('check',band(prefix,detail));continue;}
   if(n.type==='paragraph'&&['触发条件','出场条件','可行动条件','发现条件'].includes(prefix)){
     push('condition',band(prefix,detail));continue;
   }
   if(wholeBold&&['物件','物品','容器','信息','事件','对话','对话检定','物品交互'].includes(prefix)){
     push('heading',{text:detail,font:'Sans',bold:true,fontSize:prefix.includes('检定')||prefix==='对话'?13:18,margin:[0,9,0,3]});continue;
   }
   for(const c of await blocks([n]))push(role==='automatic'?'automatic':'body',c);
 }
 endAction();
 const content=flow.map((b,i)=>({id:'block-'+i,stack:[b.content]}));
 // Keep a heading with its first usable content, propagating through adjacent headings
 // and any explicit action -> first outcome spans.
 for(let i=flow.length-2;i>=0;i--){
   if(flow[i]!.kind==='check'){
     let next=i+1;
     while(next<flow.length&&flow[next]!.kind==='body')next++;
     if(flow[next]?.kind==='result')keep.set(i,next);
   }
   if(flow[i]!.kind==='heading'||flow[i]!.kind==='check'){
     const next=keep.get(i)??i+1;
     keep.set(i,keep.get(next)??next);
   }
 }
 return {pageSize:'A4',pageMargins:[46,58,46,53],defaultStyle:body,content,images,
   header:{stack:[{text:docTitle,font:'Serif',bold:true,fontSize:11,color:green},
     {canvas:[{type:'line',x1:0,y1:4,x2:503,y2:4,lineWidth:.6,lineColor:'#b5c3bb'}]}],margin:[46,21,46,0]},
   footer:(page,total)=>({text:page+'  /  '+total,alignment:'right',font:'Sans',fontSize:9,color:muted,margin:[46,13,46,0]}),
   pageBreakBefore:(node,near)=>{
     if(!node.id?.startsWith('block-'))return false;
     const i=Number(node.id.slice(6)),target=keep.get(i);
     const divided=(flow[i]?.kind==='result'||flow[i]?.kind==='illustrated')&&node.pageNumbers.length>1;
     if(!divided&&target===undefined)return false;
     if(!near.getPreviousNodesOnPage().some(n=>n.id?.startsWith('block-')))return false;
     if(divided)return true;
     const next=near.getFollowingNodesOnPage().find(n=>n.id===content[target!]!.id);
     return !next||flow[target!]?.kind==='result'&&next.pageNumbers.length>1;
   }};
}
