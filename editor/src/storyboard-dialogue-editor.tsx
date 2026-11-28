import {useId,useState} from 'react';
import {useEditor} from './context';
import {Button,Field,Input,NumberField,Select,Textarea} from './controls';
import {DialogueMinuteField,validDialogueMinute} from './dialogue-minute';
import {record,type Row} from './model';
import {boardFor,boardNodes,ensureNode} from './storyboard-model';

import {DIALOGUE_MINUTES,validDuration} from '../shared/action-timing';

type Props={trackAt:(at:number)=>string;phase:string;actor:string;minute:number;cue?:Row;createMode?:'automatic'|'branch';close:()=>void};
export function StoryboardDialogueEditor({phase,actor,minute,cue,createMode,trackAt,close}:Props){
 const {d,change}=useEditor();
 const list=useId();
 const board=boardFor(d,phase);
 const nodes=boardNodes(d,phase).filter(n=>n.entity.kind==='actor');
 const actors=nodes.map(n=>n.entity);
 const [speaker,setSpeaker]=useState(actor);
 const [at,setAt]=useState<number|undefined>(cue?.at_minute??minute);
 const [scene,setScene]=useState<string>(cue?.scene??'');
 const [branch,setBranch]=useState<string>(cue?.branch??'');
 const [chosenRound,setRound]=useState<number|undefined>(cue?.round??(createMode?undefined:1));
 const [listeners,setListeners]=useState<string[]>(cue?.listeners??[]);
 const [body,setBody]=useState<string>(cue?.text??'');
 const [duration,setDuration]=useState<number|undefined>(cue?.duration_minutes??DIALOGUE_MINUTES);
 const [extraLines,setExtraLines]=useState<{id:string;actor:string;text:string;duration:number|undefined}[]>([]);
 const [error,setError]=useState('');
 const ids=new Set(nodes.map(n=>n.node.id));
 const track=trackAt(at??minute);
 const peers=d.storyboard_cues.filter(c=>c.kind==='dialogue'&&(c.track??'')===track&&ids.has(c.node)&&c.at_minute===at);
 const nextRound=1+Math.max(0,...peers.filter(c=>c.branch===branch.trim()).map(c=>Number(c.round)));
 const round=chosenRound??(createMode?nextRound:undefined);
 const sceneNames=[...new Set(peers.filter(c=>c.branch===branch.trim()).map(c=>String(c.scene)))];
 const valid=validDialogueMinute(at,board)&&round!==undefined&&Number.isInteger(round)&&round>=1&&round+extraLines.length<=9999&&scene.trim()&&body.trim()
  &&speaker&&validDuration(duration,1)&&extraLines.every(line=>line.actor&&line.text.trim()&&validDuration(line.duration,1))&&(createMode!=='branch'||branch.trim());
 const roundFields=<><NumberField label="发言轮次（同轮同时出现）" min={1} max={9999} value={round} onChange={setRound}/>
  <div className="row"><Button onClick={()=>setRound(Math.max(1,nextRound-1))}>同时发言</Button><Button onClick={()=>setRound(nextRound)}>下一轮发言</Button></div></>;
 const actorOptions=actors.map(a=>[a.id,a.name] as [string,string]);
 return <form className={createMode?'dialogue-edit-form':'sb-cue-edit'} aria-label="编排对白" onSubmit={e=>{
  e.preventDefault();if(!valid)return;
  try{
   change(doc=>{
    if(!validDialogueMinute(at,boardFor(doc,phase)))throw Error('请选择当前幕范围内的整数分钟。');
    const current=cue&&doc.storyboard_cues.find(c=>c.id===cue.id);
    if(cue&&!current)throw Error('记录已被删除');
    for(const id of listeners)ensureNode(doc,phase,id);
    const lines=[{actor:speaker,text:body,duration},...extraLines];
    lines.forEach((line,i)=>{
     const node=ensureNode(doc,phase,line.actor);
     const number=round+i;
     if(doc.storyboard_cues.some(c=>c.id!==cue?.id&&c.kind==='dialogue'&&(c.track??'')===track&&c.node===node.id&&c.at_minute===at&&c.branch===branch.trim()&&c.round===number))throw Error(`该角色在第 ${number} 轮已有台词，请调整发言轮次。`);
     const fields={...(track?{track}:{}),kind:'dialogue',node:node.id,at_minute:at,scene:scene.trim(),branch:branch.trim(),round:number,listeners:listeners.filter(id=>id!==line.actor),text:line.text.trim(),duration_minutes:line.duration};
     if(current){delete current.track;Object.assign(current,fields);}else doc.storyboard_cues.push(record('storyboard_cues',fields));
    });
   });close();
  }catch(e){setError(e instanceof Error?e.message:String(e));}
 }}>
  <Field label="交谈名称"><Input list={list} placeholder="选择已有交谈或输入新名称" maxLength={200} value={scene} onChange={setScene}/><datalist id={list}>{sceneNames.map(s=><option key={s} value={s}/>)}</datalist></Field>
  <div className={createMode?'grid two':undefined}><DialogueMinuteField board={board} value={at} onChange={setAt}/>
   <Field label="说话角色"><Select disabled={!!cue} value={speaker} empty={false} options={actorOptions} onChange={id=>{setSpeaker(id);setListeners(v=>v.filter(x=>x!==id));}}/></Field></div>
  {createMode!=='automatic'&&<Field label={createMode==='branch'?'玩家选项':'分支名称（共同经过留空）'}><Input list={list+'-branches'} maxLength={200} value={branch} onChange={setBranch}/><datalist id={list+'-branches'}>{[...new Set(peers.map(c=>String(c.branch)).filter(Boolean))].map(s=><option key={s} value={s}/>)}</datalist></Field>}
  {createMode&&track&&<small>时间线 · {track}</small>}
  <details><summary>其他在场角色 · {listeners.length}</summary>{actors.filter(a=>a.id!==speaker).map(a=><label className="toggle" key={a.id}><input type="checkbox" checked={listeners.includes(a.id)} onChange={e=>setListeners(e.target.checked?[...listeners,a.id]:listeners.filter(id=>id!==a.id))}/>{a.name}</label>)}</details>
  {createMode?<details><summary>起始轮次 · {round}</summary>{roundFields}</details>:roundFields}
  <Field label="台词"><Textarea rows={3} maxLength={8000} value={body} onChange={setBody}/></Field>
  <NumberField label="对白耗时（分钟）" min={1} value={duration} onChange={setDuration}/>
  {extraLines.map((line,i)=><fieldset key={line.id}><legend>第 {(round??1)+i+1} 轮</legend>
   <Field label="说话角色"><Select value={line.actor} empty={false} options={actorOptions} onChange={actor=>setExtraLines(rows=>rows.map(r=>r.id===line.id?{...r,actor}:r))}/></Field>
   <Field label="台词"><Textarea rows={3} maxLength={8000} value={line.text} onChange={text=>setExtraLines(rows=>rows.map(r=>r.id===line.id?{...r,text}:r))}/></Field>
   <NumberField label="对白耗时（分钟）" min={1} value={line.duration} onChange={duration=>setExtraLines(rows=>rows.map(r=>r.id===line.id?{...r,duration}:r))}/>
   <Button onClick={()=>setExtraLines(rows=>rows.filter(r=>r.id!==line.id))}>移除这句</Button>
  </fieldset>)}
  {createMode&&<Button onClick={()=>setExtraLines(rows=>[...rows,{id:crypto.randomUUID(),actor:actors.find(a=>a.id!==(rows.at(-1)?.actor??speaker))?.id??speaker,text:'',duration:DIALOGUE_MINUTES}])}>添加下一句</Button>}
  {error&&<p role="alert">{error}</p>}<div className="row"><Button type="submit" variant="primary" disabled={!valid}>{createMode?'创建对话':'保存对白'}</Button><Button onClick={close}>取消</Button></div>
 </form>;
}
