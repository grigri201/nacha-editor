import sources from '../../packages/contracts/mechanism-sources.json' with {type:'json'};
type Entry = {code:string; source:string; file:string};
export function mechanismSource(code:string):Entry|null {
  return Object.hasOwn(sources,code) ? (sources as Record<string,Entry>)[code]! : null;
}
