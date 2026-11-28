import presets from '../shared/health-states.json' with {type:'json'};

export const healthStates=presets;
export type HealthStatus=keyof typeof presets;
export const healthOptions=Object.entries(presets).map(([key,value])=>[key,value.label] as [HealthStatus,string]);

export function healthStatus(initial:Record<string,unknown>={}):HealthStatus{
 if(initial.death_state==='dead')return 'dead';
 if(initial.dying_state==='dying'||initial.dying_state==='stable')return initial.dying_state;
 return initial.consciousness==='unconscious'?'unconscious':'normal';
}

/** The convenience control writes ordinary predicates, never a parallel health state. */
export function healthCondition(actor:string,states:HealthStatus[]):any{
 const branches=states.map(state=>{
  const fields=presets[state].initial;
  const keys=state==='dead'?['death_state']:['dying','stable'].includes(state)?['death_state','dying_state']:['death_state','consciousness','dying_state'];
  const items=keys.map(key=>({predicate:'actor_status',actor,key,value:fields[key as keyof typeof fields]}));
  return items.length===1?items[0]:{predicate:'all',items};
 });
 return branches.length===1?branches[0]:{predicate:'any',items:branches};
}

function equal(a:any,b:any):boolean{
 if(a===b)return true;
 if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
 const keys=Object.keys(a);return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&equal(a[k],b[k]));
}

/** Recognize only exact canonical trees; preserve richer author conditions untouched. */
export function readHealthCondition(value:any):{actor:string;states:HealthStatus[]}|null{
 const first=value?.predicate==='any'?value.items?.[0]:value;
 const actor=first?.predicate==='all'?first.items?.[0]?.actor:first?.actor;
 if(typeof actor!=='string'||actor==='self')return null;
 const branches=value.predicate==='any'&&Object.keys(value).length===2?value.items:[value];
 if(!Array.isArray(branches)||!branches.length)return null;
 const states:HealthStatus[]=[];
 for(const branch of branches){
  const state=healthOptions.find(([key])=>equal(branch,healthCondition(actor,[key])))?.[0];
  if(!state||states.includes(state))return null;
  states.push(state);
 }
 return {actor,states};
}
