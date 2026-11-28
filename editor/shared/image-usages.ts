import {managedImageFiles} from './markdown-images.js';
import {description,type Document} from '../src/model.js';

type Usage={id:string;name:string;images:{file_id:string;asset_id:string|null}[];file?:string;body?:string;phase?:string;location?:string;track?:string;at_minute?:number};

export function imageUsages(d:Document):Usage[] {
  const entries:Usage[]=[];
  const assets=new Map(d.assets.map(a=>[a.id,a]));
  const byFile=new Map(d.assets.map(a=>[a.file_id,a]));
  const prefix='/api/modules/'+d.id+'/files/';
  function addText(id:string,name:string,body:string|undefined,context:Partial<Usage>={}){
    if(!body?.includes(prefix))return;
    const files=managedImageFiles(body,d.id);
    // The desktop preview also displays passages that link to a managed attachment.
    entries.push({id,name,body,images:[...files].map(file_id=>({file_id,asset_id:byFile.get(file_id)?.id??null})),...context});
  }
  for(const entity of d.entities){
    const asset=assets.get(entity.portrait_asset??entity.scene_image_asset??entity.item_image_asset);
    if(asset){
      const label=({actor:'角色头像',location:'地点配图',item:'物品图'} as Record<string,string>)[entity.kind]??'配图';
      entries.push({id:entity.id,name:entity.name+' · '+label,file:asset.file_id,images:[{file_id:asset.file_id,asset_id:asset.id}]});
    }
    addText(entity.id+'-body',entity.name+' · 描述',description(d,entity));
  }
  for(const collection of ['information','actions'] as const)for(const row of d[collection]){
    const asset=assets.get(row.image_asset);
    if(asset)entries.push({id:row.id,name:row.name+(collection==='actions'?' · 行动配图':' · 信息配图'),file:asset.file_id,images:[{file_id:asset.file_id,asset_id:asset.id}]});
  }
  const texts=new Map(d.texts.map(r=>[r.id,r.body]));
  for(const phase of d.phases)addText(phase.id,phase.name+' · 幕正文',phase.body_ref?texts.get(phase.body_ref):phase.body);
  for(const row of d.texts)addText(row.id,row.name+' · 共享正文',row.body);
  for(const row of d.answers)addText(row.id,(row.title||'对话回答')+' · 回答',row.body_ref?texts.get(row.body_ref):row.body);
  for(const cue of d.storyboard_cues.filter(c=>c.kind==='scene'&&c.text?.includes(prefix))){
    const node=d.storyboard_nodes.find(n=>n.id===cue.node),board=d.storyboards.find(b=>b.id===node?.storyboard);
    const phase=d.phases.find(p=>p.id===board?.phase),location=d.entities.find(e=>e.id===node?.entity);
    if(phase&&location)addText(cue.id,[phase.name,location.name,cue.track||'主线',cue.at_minute+' 分钟'].join(' · '),cue.text,
      {phase:phase.id,location:location.id,track:cue.track??'',at_minute:cue.at_minute});
  }
  return entries;
}
