export type ActionTiming = {duration_minutes?:number;push_minutes?:number};

/** The push is a second attempt. Both costs are expressed in whole game minutes. */
export function validActionTiming(row:Record<string,unknown>,remaining=Number.MAX_SAFE_INTEGER) {
  const normal = row.duration_minutes===undefined ? 0 : row.duration_minutes;
  const push = row.push_minutes===undefined ? 0 : row.push_minutes;
  return typeof normal==='number' && Number.isSafeInteger(normal) && normal>=0 &&
    typeof push==='number' && Number.isSafeInteger(push) && push>=0 && normal<=remaining-push;
}

export const ACTION_MINUTES=10;
export const DIALOGUE_MINUTES=2;

export function validDuration(value:unknown,min:number):value is number {
  return typeof value==='number' && Number.isSafeInteger(value) && value>=min;
}

export function storyboardDuration(cue:Record<string,unknown>){
  if(cue.kind==='action')return validDuration(cue.duration_minutes,ACTION_MINUTES)?cue.duration_minutes:ACTION_MINUTES;
  return validDuration(cue.duration_minutes,1)?cue.duration_minutes:DIALOGUE_MINUTES;
}
