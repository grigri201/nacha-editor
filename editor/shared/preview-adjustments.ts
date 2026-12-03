export function previewAdjustments(issues:readonly {path:string;code?:string}[],rows:readonly Record<string,unknown>[],attributeKeys:readonly string[]) {
  const phases:number[]=[],entities:number[]=[];
  for(const issue of issues){
    const index=Number(issue.path.split('/')[2]);
    if(issue.code==='PHASE_EXIT_REQUIRED') phases.push(index);
    if(issue.code==='INITIAL_PLACEMENT_REQUIRED') entities.push(index);
  }
  const actors:{index:number;missing:string[]}[]=[];
  const dependents=new Map<unknown,number[]>();
  rows.forEach((row,i)=>{
    const initial=row.initial as Record<string,unknown>|undefined;
    if(row.kind==='actor'){
      const attributes=initial?.attributes??{};
      const missing=attributeKeys.filter(key=>!Object.hasOwn(attributes,key));
      if(missing.length)actors.push({index:i,missing});
    }
    if(!initial || (initial.spawn===false && !initial.spawn_with_holder))return;
    for(const parent of [initial.holder,initial.owner]){
      if(typeof parent!=='string')continue;
      const children=dependents.get(parent)??[];
      children.push(i);dependents.set(parent,children);
    }
  });
  const deferred=new Set(entities),unplaced=new Set(entities);
  for(const index of deferred){
    for(const child of dependents.get(rows[index]?.id)??[])deferred.add(child);
  }
  return {phases,entities,actors,dependents:[...deferred].filter(index=>!unplaced.has(index))};
}

export function adjustmentCounts({phases,entities,actors,dependents}:ReturnType<typeof previewAdjustments>){
  return {placeholderActors:actors.length,manualExits:phases.length,unplaced:entities.length,dependents:dependents.length};
}
