import { effectMetadata } from './effect-metadata.js';
import type { AuthoringCatalog } from '../../server-ts/model.js';
export const authoringCatalog:AuthoringCatalog = {...effectMetadata,spells:[],equipment:[],vehicles:[],effects:{...effectMetadata.effects,time:[{name:'minutes',required:true}]},mechanisms:{...effectMetadata.mechanisms,'core.actor':{parameters:[],source:'synthetic.ts',line:1},'core.item':{parameters:[],source:'synthetic.ts',line:1},'core.vehicle':{parameters:[],source:'synthetic.ts',line:1}}};
