import {useId,useMemo,useState} from 'react';
import {MapPin,Path,Plus} from '@phosphor-icons/react';
import {Button,Field,Input,Select} from './controls';
import {boardNodes} from './storyboard-model';
import {type Document,type Row,record} from './model';
import {entityName,obstacleNames,routeEnds,type Chase} from '../shared/encounters';
import {options} from './encounter-outcomes';

type Direction={path:Row;reverse:boolean;id:string;from:string;to:string};
function directions(paths:Row[],places:Set<string>):Direction[]{
  return paths.filter(p=>places.has(p.from)&&places.has(p.to)).flatMap(path=>(path.direction==='both'?[false,true]:[false]).map(reverse=>({
    path,reverse,id:path.id+(reverse?'-back':'-out'),...routeEnds(path,reverse)
  })));
}
export function EncounterRoute({doc,enc,skills,onRoute,onNewPath}:{doc:Document;enc:Chase;skills:[string,string][];onRoute:(route:Chase['route'])=>void;onNewPath:(p:Row)=>void}){
  const [picked,pick]=useState(''),[from,setFrom]=useState(enc.location),[to,setTo]=useState('');
  const marker=useId().replace(/[^\w-]/g,'');
  const locations=useMemo(()=>boardNodes(doc,enc.phase).filter(n=>n.entity.kind==='location'),[doc,enc.phase]);
  const places=new Set(locations.map(n=>n.entity.id));
  const edges=directions(doc.paths,places);
  const selected=edges.find(e=>e.id===picked)??edges.find(e=>enc.route.some(s=>s.path===e.path.id&&s.reverse===e.reverse))??edges[0];
  const segment=selected&&enc.route.find(s=>s.path===selected.path.id&&s.reverse===selected.reverse);
  const participants=new Set(enc.participants.map(p=>p.start));
  const included=(e:Direction)=>enc.route.some(s=>s.path===e.path.id&&s.reverse===e.reverse);
  const label=(e:Direction)=>entityName(doc,e.from)+' → '+entityName(doc,e.to);
  const patch=(fields:Partial<Chase['route'][number]>)=>onRoute(enc.route.map(s=>s===segment?{...s,...fields}:s));
  const existing=edges.find(e=>e.from===from&&e.to===to);
  // Keep the phase canvas ordering, with a readable minimum spacing between cards.
  const axes=(values:number[])=>[...new Set(values)].sort((a,b)=>a-b);
  const xs=axes(locations.map(n=>Math.round(n.node.position.x/80))),ys=axes(locations.map(n=>Math.round(n.node.position.y/80)));
  const occupied=new Set<string>();
  const points=new Map(locations.map(n=>{
    const x=xs.indexOf(Math.round(n.node.position.x/80));let y=ys.indexOf(Math.round(n.node.position.y/80));
    while(occupied.has(x+','+y))y++;
    occupied.add(x+','+y);return [n.entity.id,{x:104+220*x,y:75+125*y}];
  }));
  const width=Math.max(480,...[...points.values()].map(p=>p.x+110)),height=Math.max(230,...[...points.values()].map(p=>p.y+75));
  function addPath(){
    if(!from||!to||from===to||existing||enc.route.length>=32)return;
    const path=record('paths',{from,to,direction:'one'});
    onNewPath(path);pick(path.id+'-out');
  }
  return <section className="enc-route" aria-label="追逐路线画布">
    <header><Path size={22}/><h3>追逐路线</h3><small>已选 {enc.route.length} 段</small></header>
    <div className="enc-map-scroll"><svg aria-label="地点与有向通道" viewBox={'0 0 '+width+' '+height} style={{minWidth:Math.min(width,locations.length*135),minHeight:Math.min(height,310),aspectRatio:width+'/'+height}}>
      <defs><marker id={marker} orient="auto" markerWidth="8" markerHeight="8" refX="7" refY="4"><path d="M0,0 L8,4 L0,8" fill="none" stroke="currentColor"/></marker></defs>
      {edges.map(edge=>{
        const a=points.get(edge.from)!,b=points.get(edge.to)!,dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy)||1;
        const cut=Math.min(70/Math.max(Math.abs(dx)/len,.01),26/Math.max(Math.abs(dy)/len,.01));
        const offset=edges.some(other=>other.from===edge.to&&other.to===edge.from)?16:0;
        const d='M '+(a.x+dx/len*cut)+' '+(a.y+dy/len*cut)+' Q '+((a.x+b.x)/2-dy/len*offset*2)+' '+((a.y+b.y)/2+dx/len*offset*2)+' '+(b.x-dx/len*(cut+3))+' '+(b.y-dy/len*(cut+3));
        return <g key={edge.id} role="button" tabIndex={0} aria-label={label(edge)} aria-pressed={selected?.id===edge.id} className={'enc-edge'+(included(edge)?' included':'')+(selected?.id===edge.id?' picked':'')} onClick={()=>pick(edge.id)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();pick(edge.id);}}}>
          <title>{label(edge)}{included(edge)?'（已加入路线）':''}</title><path className="enc-edge-hit" d={d}/><path className="enc-edge-line" markerEnd={'url(#'+marker+')'} d={d}/>
        </g>;
      })}
      {locations.map(({entity})=>{
        const {x,y}=points.get(entity.id)!,people=enc.participants.filter(p=>p.start===entity.id);
        return <g className={'enc-place'+(participants.has(entity.id)?' start':'')} key={entity.id} transform={'translate('+x+' '+y+')'}>
          <title>{entity.name}{people.length?' · '+people.map(p=>entityName(doc,p.actor)).join('、'):''}</title><rect x="-70" y="-25" width="140" height="50" rx="7"/>
          <text y={people.length?-2:5} textAnchor="middle">{String(entity.name).slice(0,9)}</text>
          {people.length>0&&<text className="enc-start" y="15" textAnchor="middle">{people.map(p=>p.role==='pursuer'?'追方':'逃方').filter((v,i,a)=>a.indexOf(v)===i).join('、')}起点</text>}
        </g>;
      })}
    </svg></div>
    {edges.length>0&&selected?<div className="enc-segment">
      <Field label="选中通道"><Select empty={false} options={edges.map(e=>[e.id,label(e)+(included(e)?'（已加入）':'')])} value={selected.id} onChange={pick}/></Field>
      {segment?<><div className="enc-pair"><Field label="路段障碍"><Select empty={false} options={Object.entries(obstacleNames)} value={segment.kind} onChange={kind=>patch({kind:kind as typeof segment.kind,...(kind==='clear'?{skill:''}:{})})}/></Field>
        {segment.kind!=='clear'&&<Field label="通行检定"><Select empty="敏捷（默认）" options={skills} value={segment.skill} onChange={skill=>patch({skill})}/></Field>}</div>
        <Field label="路段名称"><Input maxLength={200} value={segment.label} placeholder="例如：拥挤的人群" onChange={label=>patch({label})}/></Field>
        <Button onClick={()=>onRoute(enc.route.filter(s=>s!==segment))}>移出追逐路线</Button></>:
        <Button icon={Plus} disabled={enc.route.length>=32} onClick={()=>onRoute([...enc.route,{path:selected.path.id,reverse:selected.reverse,kind:'clear',skill:'',label:''}])}>加入追逐路线</Button>}
    </div>:<p className="enc-help"><MapPin size={17}/> 先连接两个本幕地点，再配置路段障碍。</p>}
    <details className="enc-new-path"><summary>新建地点通道</summary><div className="enc-pair">{(['from','to'] as const).map(side=><Field key={side} label={side==='from'?'通道起点':'通道终点'}><Select value={side==='from'?from:to} options={options(locations.map(n=>n.entity))} onChange={side==='from'?setFrom:setTo}/></Field>)}</div>
      {existing?<Button onClick={()=>pick(existing.id)}>选择已有通道</Button>:<Button disabled={!from||!to||from===to||enc.route.length>=32} onClick={addPath}>新建单向通道并加入路线</Button>}
    </details>
  </section>;
}
