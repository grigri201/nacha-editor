import {test} from 'node:test';
import assert from 'node:assert/strict';
import {previewAccess,type PreviewAccessEvent} from '../server/preview-access.js';
import {syntheticModule} from 'solo-source/packages/backend/tests/fixtures/module-publication.js';
const origin='http://192.0.2.1:17832',scope=String(syntheticModule().key);
test('only a scanned link grants access to the player, assets and API',()=>{
  const events:PreviewAccessEvent[]=[];
  const access=previewAccess(origin,scope,'fixture-secret',event=>events.push(event));
  const check=(url:string,headers:Record<string,string>={})=>access.authorize(new Request(url,{headers}));
  for(const path of ['/','/assets/player.js','/api/modules','/?key=incorrect','/preview-session']){
    const denied=check(origin+path) as Response;
    assert.equal(denied.status,403);
    assert.equal(denied.headers.get('content-type'),'text/plain; charset=utf-8');
  }
  assert.deepEqual(events.map(e=>e.reason),['missing_cookie','missing_cookie','missing_cookie','key_mismatch','missing_cookie']);
  const entry=check(access.url) as Response;
  assert.equal(entry.status,303);assert.equal(entry.headers.get('location'),'/');
  assert.equal(events.at(-1)?.reason,'invite_accepted');
  const setCookie=entry.headers.get('set-cookie')!;
  assert.match(setCookie,/;\s*HttpOnly;\s*Path=\/;\s*SameSite=Lax$/);
  const cookie=setCookie.split(';')[0]!;
  assert.equal(typeof check(origin+'/api/modules',{cookie,'x-preview-session':access.epoch}),'string');
  assert.equal(events.at(-1)?.reason,'authorized');
  assert.equal((check(origin+'/',{cookie,origin:'http://example.org'}) as Response).status,403);
  assert.equal(events.at(-1)?.reason,'request_origin_mismatch');
  const next=previewAccess(origin,scope,'fixture-secret'),other=previewAccess(origin,scope+'2','fixture-secret');
  assert.equal((next.authorize(new Request(access.url)) as Response).status,403);
  assert.equal(typeof next.authorize(new Request(origin,{headers:{cookie}})),'string');
  assert.equal((next.authorize(new Request(origin+'/api/runs',{headers:{cookie,'x-preview-session':access.epoch}})) as Response).status,409);
  assert.equal((other.authorize(new Request(origin,{headers:{cookie}})) as Response).status,403);
});
