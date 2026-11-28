/** Explicit metadata shared with runtime dispatch, independent of Python and source introspection. */
import { METADATA,OPERATIONS,PREDICATES } from '../../packages/contracts/contracts.js';
import { catalog } from '../../packages/coc7/catalog.js';
import { DEFAULTS } from '../../packages/coc7/config.js';
import { object,list,text,type JsonObject } from '../../packages/contracts/json-data.js';
import { copy } from './document.js';
import { forDocument } from './catalog-snapshot.js';
import type { AuthoringCatalog } from './model.js';
export function metadata():JsonObject {
  const data = catalog(),effects:JsonObject = {},mechanisms:JsonObject = {};
  for (const op of [...OPERATIONS].sort()) {
    const entry = METADATA.operations[op]; if (!entry) throw new Error('Effect metadata missing: '+op);
    effects[op] = (entry.authoringParameters ?? entry.parameters).map(p => ({...p}));
  }
  for (const [code,entry] of Object.entries(METADATA.mechanisms)) if (entry.authoring) mechanisms[code] = {parameters:entry.parameters.map(p => ({...p})),source:entry.authoring.source,line:entry.authoring.line};
  for (const code of ['core.actor','core.item','core.vehicle']) mechanisms[code] = {parameters:[],source:'src/profiles.ts',line:1};
  return copy({...data,skills:data.skills.map(s => ({...s})),weapons:[],armor:[],options:{...DEFAULTS},predicates:[...PREDICATES].sort(),effects,mechanisms});
}
export function documentMetadata(doc?:JsonObject):JsonObject {return forDocument(doc,metadata());}
export function authoringCatalog(doc:JsonObject):AuthoringCatalog {
  const data = documentMetadata(doc);
  // Construct the typed view instead of changing the public catalog response shape.
  return {
    skills:list(data.skills).map(object).map(r => ({code:text(r.code)})),
    spells:list(data.spells).map(object).map(r => ({key:text(r.key)})),
    equipment:list(data.equipment).map(object).map(r => ({key:text(r.key)})),
    vehicles:list(data.vehicles).map(object).map(r => ({key:text(r.key)})),
    effects:Object.fromEntries(Object.entries(object(data.effects)).map(([code,parameters]) => [code,list(parameters).map(object).map(p => ({name:text(p.name),required:p.required === true,...('default' in p ? {default:p.default!} : {})}))])),
    mechanisms:Object.fromEntries(Object.entries(object(data.mechanisms)).map(([code,value]) => {const entry = object(value); return [code,{source:text(entry.source),line:Number(entry.line),parameters:list(entry.parameters).map(object).map(p => ({name:text(p.name),required:p.required === true,...('default' in p ? {default:p.default!} : {})}))}];})),
  };
}
