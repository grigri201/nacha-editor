import type { ContractMetadata } from '../../server-ts/effect-validation.js';
export const effectMetadata:ContractMetadata = {
  skills:[{code:'synthetic'}],
  effects:{mechanism:[{name:'code',required:true},{name:'parameters',required:false,default:{}}]},
  mechanisms:{'synthetic.operation':{source:'synthetic.ts',line:1,parameters:[{name:'actor',required:true},{name:'enabled',required:false,default:false},{name:'bonus',required:false,default:0},{name:'skill',required:false},{name:'effects',required:false},{name:'conditions',required:false}]}},
};
