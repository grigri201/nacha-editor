import {record,editorDocument} from '../../src/model';
import {fixture} from './workspace';
export function phaseFixture(){
 const d=editorDocument(fixture());d.opening='合成开场正文';
 d.phases=['prologue','act','interlude','act','interlude'].map((type,i)=>record('phases',{type,name:'合成阶段 '+(i+1),summary:'合成概要',body:'合成正文'}));
 d.start.phase=d.phases[0].id;
 d.texts.push(record('texts',{name:'合成共享阶段正文',body:'合成共享内容'}));
 d.entities[0].description='合成基础描述';
 d.entities[0].phase_scope={mode:'selected',phase_ids:d.phases.slice(0,2).map(p=>p.id)};
 d.entities[1].phase_scope={mode:'selected',phase_ids:d.phases.slice(0,2).map(p=>p.id)};
 return d;
}
export const phaseCatalog={skills:[{code:'listen',name:'聆听'}],predicates:['always','at','phase'],options:{},equipment:[],occupations:[],vehicles:[],spells:[],effects:{time:[{name:'minutes',required:true}]},mechanisms:{'character.development':{parameters:[{name:'actor',default:'self',required:false}]}}};
