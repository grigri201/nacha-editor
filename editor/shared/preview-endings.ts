type Ending = Record<string,unknown>;

export function lacksEndingConditions(ending:Ending):boolean {
  return ending.conditions === undefined || Array.isArray(ending.conditions) && ending.conditions.length === 0;
}

export function endingLabel(ending:Ending,index:number):string {
  return typeof ending.name === 'string' && ending.name.trim() ? ending.name : `未命名结局（第 ${index+1} 项）`;
}

export function previewEndings(endings:Ending[]) {
  const skipped=endings.flatMap((ending,index)=>lacksEndingConditions(ending)?[endingLabel(ending,index)]:[]);
  return {skipped,playable:endings.length-skipped.length};
}
