import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {SCHEMA} from 'solo-source/db/manage.js';
import {syntheticCatalog} from 'solo-source/packages/backend/tests/fixtures/rule-publication.js';
import {phaseData} from 'solo-source/packages/backend/tests/fixtures/phases.js';
import {list,object} from 'solo-source/packages/backend/src/json-data.js';
import {syntheticModule} from 'solo-source/packages/backend/tests/fixtures/module-publication.js';
import {openPreviewGame} from '../server/preview-game.js';

async function enter(game:ReturnType<typeof openPreviewGame>,origin:string){
    const headers:Record<string,string>={'content-type':'application/json',origin};
    const call=async(path:string,data?:unknown)=>{
      const response=await game.fetch(new Request(origin+'/api'+path,{method:data?'POST':'GET',headers,...(data?{body:JSON.stringify(data)}:{})}));
      assert.equal(response.status,200,await response.clone().text());return response.json();
    };
    const client=await call('/clients',{});
    Object.assign(headers,{'x-client-id':client.clientId,'x-client-credential':client.credential});
    const take=await call('/control/takeover',{requestKey:'fixture-takeover'});
    headers['x-control-epoch']=String(take.controlEpoch);
    return {call,client};
  }

test('in-memory publication keeps player credentials, module selection and runs isolated',async()=>{
  const origin='http://192.0.2.1:17832',module=syntheticModule();
  module.phases=phaseData.phases; module.endings=[]; object(module.start).phase=phaseData.start.phase;
  const snapshot={catalog:JSON.stringify(syntheticCatalog()),module:JSON.stringify(module),files:new Map(),scenes:[]};
  const open=()=>openPreviewGame(snapshot,origin,readFileSync(SCHEMA,'utf8'),'a'.repeat(64));
  const first=open();
  try{
    const {call,client}=await enter(first,origin);
    const release=(await call('/modules')).items[0];
    assert.equal(release.title,module.title);
    await call('/runs',{releaseId:release.id,name:'合成人物',requestKey:'fixture-create'});
    assert.equal((await call('/runs')).items.length,1);
    const second=open();
    try{
      const fresh=await enter(second,origin);
      assert.notEqual(fresh.client.accountCacheId,client.accountCacheId);
      assert.deepEqual((await fresh.call('/runs')).items,[]);
    }finally{await second.close();}
  }finally{await first.close();}
});

test('preview validates repairs, preserves a working interaction and skips a broken scene',async()=>{
  const pkg=syntheticModule(),actions=list(pkg.actions);
  actions.push({key:'invalid',label:'错误行动',plan:{steps:[]}});
  object(object(list(pkg.entities)[0]).initial).skills={unknown_fixture:50};
  const game=openPreviewGame({module:JSON.stringify(pkg),catalog:'{}',files:new Map(),
    scenes:[{key:'room',name:'缺失图片',file:'missing'}]},'http://192.0.2.1:17832',readFileSync(SCHEMA,'utf8'),'a'.repeat(64));
  try{
    const {notes,resolved,basicMode}=game.publication;
    assert.equal(basicMode,false);
    assert.equal(game.publication.report,null);
    assert.deepEqual(JSON.parse(resolved.module).actions.map((r:{key:string})=>r.key),['inspect']);
    assert.deepEqual(resolved.scenes,[]);
    for(const clue of ['规则目录','unknown_fixture','错误行动','缺失图片'])assert.ok(notes.some(note=>note.includes(clue)),clue);
  }finally{await game.close();}
});

test('irreparable data opens a playable basic module and creates a run through the usual client API',async()=>{
  const origin='http://192.0.2.1:17832',basic=syntheticModule();
  const game=openPreviewGame({module:JSON.stringify({title:basic.title,opening:'{{content:private}}',entities:null}),catalog:JSON.stringify(syntheticCatalog()),
    repairIssues:[{path:'/actions/1/subject/author-private',code:'DRAFT_REFERENCE'}],
    files:new Map(),scenes:[]},origin,readFileSync(SCHEMA,'utf8'),'a'.repeat(64));
  try{
    assert.equal(game.publication.basicMode,true);
    const report=game.publication.report!;
    assert.match(report.issues[0]!.advice,/MODULE_FORMAT/);
    assert.equal(report.issues[1]!.path,'/actions/1/subject');
    assert.match(report.issues[1]!.advice,/引用目标/);
    assert.doesNotMatch(JSON.stringify(report),/private/);
    assert.ok(!game.publication.resolved.module.includes('{{content:private}}'));
    const {call}=await enter(game,origin),release=(await call('/modules')).items[0];
    assert.equal(release.title,basic.title);
    await call('/runs',{releaseId:release.id,name:'合成调查员',requestKey:'basic-create'});
    assert.equal((await call('/runs')).items.length,1);
  }finally{await game.close();}
});
