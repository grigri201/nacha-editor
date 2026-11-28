import type { JsonObject } from '../../../packages/contracts/json-data.js';
export function syntheticCatalog():JsonObject {return {
  skills:[{code:'synthetic',name:'Synthetic skill',base:25}],
  occupations:[{key:'synthetic',name:'Synthetic job',credit_min:0,credit_max:99,formula:{kind:'edu4'},slots:{fixed:['synthetic'],choices:[]}}],
  equipment:[{key:'synthetic',name:'Synthetic weapon',weapon:{skill:'synthetic',damage:'1D3',range_mm:1000,rate:{modes:['single']},capacity:3,malfunction:100}}],
  vehicles:[],spells:[],hazards:[],
};}
