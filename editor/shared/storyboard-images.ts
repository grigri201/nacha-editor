import {fromMarkdown} from 'mdast-util-from-markdown';
import {record, type Document, type Row} from '../src/model.js';
import {boardFor, ensureNode, validMinute, type TimeMarker} from '../src/storyboard-model.js';
import {storyboardRoute} from './storyboard-route.js';
import {storyboardScene} from './storyboard-scene.js';
import type {BoardView} from './storyboard-tools.js';

const pictures = {
  portrait:{kind:'actor',field:'portrait_asset',label:'角色头像'},
  location:{kind:'location',field:'scene_image_asset',label:'地点配图'},
  item:{kind:'item',field:'item_image_asset',label:'物品图'},
} as const;
type Purpose = keyof typeof pictures|'phase_body'|'shared_body'|'description'|'scene_body'|'answer_body';
export type ImageTarget = {purpose:Purpose;id:string;phase?:string|undefined;minute?:number|undefined;track?:string|undefined};
type Query = {purpose:Purpose;query?:string;phase?:string|undefined;minute?:number|undefined;selected?:boolean;offset?:number};
export type ImageArgs = {view_id:string;target:ImageTarget;after?:string;paragraph?:number;alt?:string};
type FileInfo = {id:string;name:string;mime:string;size:number;status:string};
type Destination = {target:ImageTarget;row:Row;field:string;name:string;label:string;body?:string};

function destinations(d:Document, view:BoardView, q:Query, id?:string):Destination[] {
  const rows=(items:Row[])=>id?items.filter(r=>r.id===id):items;
  if (Object.hasOwn(pictures,q.purpose)) {
    const spec=pictures[q.purpose as keyof typeof pictures];
    return rows(d.entities).filter(r=>r.kind===spec.kind).map(row=>({
      row,field:spec.field,label:spec.label,name:row.name,target:{purpose:q.purpose,id:row.id},
    }));
  }
  if (q.purpose==='scene_body') {
    const phase=q.phase??view.phase, minute=q.minute??view.minute, board=boardFor(d,phase);
    if (!validMinute(minute,board?.origin) || board?.end_minute!=null && minute>board.end_minute) throw Error('场景分钟超出本幕范围');
    const markers=d.storyboard_markers.filter(m=>m.storyboard===board?.id) as TimeMarker[];
    const track=storyboardRoute(markers).trackAt(minute);
    return rows(d.entities).filter(r=>r.kind==='location').flatMap(row=>{
      const scene=storyboardScene(d,phase,minute,row.id);
      if (!scene) return [];
      const node=d.storyboard_nodes.find(n=>n.storyboard===board?.id && n.entity===row.id);
      const exact=node && d.storyboard_cues.find(c=>c.kind==='scene' && c.node===node.id && c.at_minute===minute && (c.track??'')===track);
      return [{row,name:row.name,label:exact?.is_truth?'场景真相':'场景描述',field:'text',body:exact?.text??scene.description,target:{purpose:q.purpose,id:row.id,phase,minute,track}}];
    });
  }
  const prose = {
    phase_body:[d.phases,'body','幕正文'], shared_body:[d.texts,'body','共享正文'],
    description:[d.entities.filter(r=>r.kind==='actor'||r.kind==='location'),'description','对象描述'],
    answer_body:[d.answers,'body','对话回答'],
  } as const;
  if (!Object.hasOwn(prose,q.purpose)) throw Error('未知的配图用途');
  const [items,field,label]=prose[q.purpose as keyof typeof prose];
  return rows(items).map(row=>{
    const ref=row[field+'_ref'];
    const body=ref?d.texts.find(t=>t.id===ref)?.body:row[field] || (row.kind==='location'?row.properties?.public_description:'');
    return {row,field,name:row.name||row.title||row.key||row.id,label,body:String(body??''),target:{purpose:q.purpose,id:row.id}};
  });
}

export function imageTargets(d:Document,view:BoardView,q:Query) {
  const term=q.query?.trim().toLocaleLowerCase()??'',offset=q.offset??0;
  const matches=destinations(d,view,q).filter(({row,name,body})=>(!q.selected||row.id===view.selected) &&
    (!term || [row.id,name,body].some(v=>v?.toLocaleLowerCase().includes(term))));
  const targets=matches.slice(offset,offset+30).map(({target,row,field,name,label,body})=>{
    const pos=term?Math.max(0,(body??'').toLocaleLowerCase().indexOf(term)-50):0;
    const url='/api/modules/'+d.id+'/files/';
    return {target,name,label,selected:row.id===view.selected,
      ...(body===undefined?{asset_id:row[field]??null}:{excerpt:body.slice(pos,pos+240),
        images:d.assets.filter(a=>body.includes(url+a.file_id)).map(a=>({asset_id:a.id,name:a.name}))})};
  });
  return {view_id:view.id,module:{id:d.id,title:d.title},targets,total:matches.length,next_offset:offset+targets.length<matches.length?offset+targets.length:null};
}

function paragraphs(body:string) {
  return fromMarkdown(body).children.map(node=>{
    const start=node.position!.start.offset!,end=node.position!.end.offset!;
    const child=node.type==='paragraph' && node.children.length===1?node.children[0]:undefined;
    return {text:body.slice(start,end),end,image:child?.type==='image'?child.url:undefined};
  });
}
function insertion(body:string,args:ImageArgs) {
  if (!args.after && args.paragraph===undefined) return body.trimEnd().length;
  const parts=paragraphs(body);
  const matches=parts.map((p,i)=>({...p,number:i+1})).filter(p=>(!args.after||!p.image&&p.text.includes(args.after)) &&
    (args.paragraph===undefined || p.number===args.paragraph));
  if(matches.length===1)return matches[0]!.end;
  const candidates=matches.length?matches:parts.map((p,i)=>({...p,number:i+1}));
  throw Error('请核对插图段落，可指定 paragraph 段号：'+candidates.slice(0,20).map(p=>p.number+' '+p.text.trim().slice(0,60)).join('；'));
}
function resolve(d:Document,view:BoardView,args:ImageArgs) {
  if(args.view_id!==view.id)throw Error('故事板已变化，请重新读取并核对原目标');
  const t=args.target;
  if(!t?.id)throw Error('请先读取配图目标');
  const dest=destinations(d,view,t,t.id)[0];
  if(!dest || (t.purpose==='scene_body' && (dest.target.phase!==t.phase||dest.target.track!==t.track||dest.target.minute!==t.minute)))throw Error('配图目标或线路已变化，请重新读取');
  if(dest.body===undefined && (args.after||args.paragraph!==undefined))throw Error('只有正文插图可指定段落');
  const at=dest.body===undefined?0:insertion(dest.body,args);
  return {dest,at};
}
export function prepareImage(d:Document,view:BoardView,args:ImageArgs) {
  resolve(d,view,args);
  return {module_id:d.id};
}

export function applyImage(d:Document,view:BoardView,args:ImageArgs & {module_id:string;file:FileInfo}) {
  if(args.module_id!==d.id)throw Error('模组已切换，请重新读取');
  const {dest,at}=resolve(d,view,args),{file}=args;
  if(!file?.id || !['image/png','image/jpeg','image/gif','image/webp'].includes(file.mime))throw Error('需要受管图片');
  const asset=d.assets.find(a=>a.file_id===file.id)??record('assets',{file_id:file.id,name:file.name,mime:file.mime,size:file.size,status:file.status});
  const receipt={module_id:d.id,target:dest.target,name:dest.name,usage:dest.label,file_name:file.name,asset_id:asset.id,
    ...(dest.body!==undefined?{position:args.after||args.paragraph?'第 '+paragraphs(dest.body.slice(0,at)).length+' 段之后':'正文末尾'}:{})};
  if(dest.body===undefined)dest.row[dest.field]=asset.id;
  else {
    const url='/api/modules/'+d.id+'/files/'+file.id, body=dest.body;
    const alt=(args.alt?.trim()||dest.name).replace(/[\r\n]+/g,' ').replace(/[\\\[\]]/g,'\\$&');
    const tag='!['+alt+']('+url+' "正文插图")';
    const before=body.slice(0,at),after=body.slice(at);
    // A repeated call may arrive after the save response was lost.
    const adjacent=args.after||args.paragraph?paragraphs(after)[0]:paragraphs(before).at(-1);
    const present=adjacent?.image===url;
    const updated=present?body:before+(before?'\n\n':'')+tag+(after && !/^\s*\n\s*\n/.test(after)?'\n\n':'')+after;
    if([...updated].length>8000)throw Error('插图后正文将超过 8000 字符');
    if(dest.target.purpose==='scene_body'){
      const {phase,minute,track}=dest.target;
      const node=ensureNode(d,phase!,dest.row.id);
      const cue=d.storyboard_cues.find(c=>c.kind==='scene'&&c.node===node.id&&c.at_minute===minute&&(c.track??'')===track);
      if(cue)cue.text=updated;
      else d.storyboard_cues.push(record('storyboard_cues',{kind:'scene',node:node.id,at_minute:minute,text:updated,...(track?{track}:{})}));
    }else{
      delete dest.row[dest.field+'_ref'];
      dest.row[dest.field]=updated;
    }
  }
  if(!d.assets.some(a=>a.id===asset.id))d.assets.push(asset);
  return receipt;
}
