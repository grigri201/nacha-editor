import {useState} from 'react';
import {createPortal} from 'react-dom';
import {Modal} from './controls';
import type {Point} from './storyboard-model';
import type {LinkNote} from './storyboard-link-labels';

export function annotationLines(notes:LinkNote[]) {
  const captions=[...new Set(notes.map(n=>n.caption))];
  return captions.length<=3?captions:[...captions.slice(0,3),`另有 ${captions.length-3} 项`];
}

export function StoryboardRelation({line,id,location,object,selected,title,notes,captions}:{
  line:{d:string;middle:Point};id:string;location:string;object?:boolean;selected:boolean;title:string;notes:LinkNote[];captions:string[];
}){
  const [open,setOpen]=useState(false);
  const stroke=<path d={line.d} data-object={object?id:undefined} data-actor={object?undefined:id} data-location={location}
    className={[(selected?'selected':''),notes.length?'conditional':''].filter(Boolean).join(' ')}/>;
  if(!notes.length)return stroke;
  return <><g data-sb-relation="" className="sb-labeled-relation" role="button" tabIndex={0} aria-label={[title,...notes.map(n=>n.detail)].join('。')}
    aria-haspopup="dialog" aria-expanded={open} onClick={()=>setOpen(true)}
    onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setOpen(true);}}}>
    <title>{[title,...notes.map(n=>n.detail)].join('\n')}</title>
    <path className="sb-path-hit" d={line.d}/>
    {stroke}
    <text x={line.middle.x} y={line.middle.y-(captions.length-1)*8-5} textAnchor="middle">
      {captions.map((label,i)=><tspan key={label} x={line.middle.x} dy={i?16:0}>{label}</tspan>)}
    </text>
  </g>{open&&createPortal(<Modal title={title} close={()=>setOpen(false)}>
      <ul className="sb-relation-details">{notes.map(n=><li key={n.detail}>{n.detail}</li>)}</ul>
    </Modal>,document.body)}
  </>;
}
