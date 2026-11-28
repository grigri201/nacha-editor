/** Controlled validation double for persistence tests, never used in the application. */
import type { Validate } from '../../server-ts/store.js';
import { Invalid } from '../../server-ts/document.js';
import { list,object,text } from '../../../packages/contracts/json-data.js';
export const storeValidator:Validate = doc => {
  if (doc.title === 'reject') throw new Invalid('/title','Synthetic invalid document');
  return {refs:list(doc.sources).map(object).filter(r => r.target).map(r => ({target:text(r.target),path:'/sources/'+text(r.id)+'/target'})),issues:[]};
};
