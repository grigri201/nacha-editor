import {DatabaseSync} from 'node:sqlite';
import {randomBytes} from 'node:crypto';
import {LocalStore} from 'solo-source/packages/database/src/local.js';
import {createServices} from 'solo-source/packages/backend/src/services.js';
import {createApp} from 'solo-source/packages/backend/src/application.js';
import {publishPreviewSnapshot} from './preview-publication.js';
import {MechanismRegistry} from 'solo-source/packages/backend/src/mechanisms/registry.js';
import {text} from 'solo-source/packages/backend/src/json-data.js';
import {issueSession,SESSION_COOKIE} from 'solo-source/packages/backend/src/auth.js';
import {bundledProse} from 'solo-source/packages/backend/src/prose.js';
import {enrichSnapshot} from 'solo-source/packages/backend/src/presentation.js';
import {mediaType} from 'solo-source/packages/backend/src/images.js';
import {AppError} from 'solo-source/packages/backend/src/errors.js';

import type {PreviewRepairIssue} from './preview-repairs.js';

export interface PreviewSnapshot {
  module:string;
  basicMode?:boolean;
  repairIssues?:PreviewRepairIssue[];
  catalog:string;
  files:Map<string,Uint8Array>;
  scenes:{key:string;file:string;name:string}[];
}

/** A fresh player database owns the published snapshot and every resulting run. */
export function openPreviewGame(snapshot:PreviewSnapshot,origin:string,schema:string,engineHash:string) {
  const uri='file:'+randomBytes(24).toString('hex')+'?mode=memory&cache=shared';
  const db=new DatabaseSync(uri);
  let store:LocalStore;
  try {db.exec(schema);store=new LocalStore(uri);} finally {db.close();}
  const read=(key:unknown)=>{
    const bytes=snapshot.files.get(text(key));
    if(!bytes)throw new AppError('ASSET_NOT_FOUND','快照中缺少附件',404);
    return bytes;
  };
  try {
    const codes=new MechanismRegistry().codes();
    const publication=publishPreviewSnapshot(store,snapshot,engineHash,codes,read);
    const services=createServices(store,{adapters:{reportError:()=>console.error('模组预览后台操作失败')}});
    const format=bundledProse({}),jwtSecret=randomBytes(32).toString('hex');
    const config={username:'',jwtSecret,accountCacheId:randomBytes(32).toString('hex'),origins:[origin],downloadsEnabled:false};
    const app=createApp(config,store,services.control,{
      verifyPassword:async()=>false,peer:()=>origin,nowSeconds:()=>Date.now()/1000,monotonicSeconds:()=>performance.now()/1000,
      modelEnabled:false,engine:services.engine,view:services.engine,changes:services.changes,format,
      enrichView:(c,view)=>enrichSnapshot(c,view,key=>format.load(key)),
      readAsset:async asset=>read(asset.path),
      readImage:async row=>{const content=read(row.local_path);return {content,mime:mediaType(content)};},
    });
    services.recover();services.start();
    return {
      publication,
      async fetch(request:Request){
        if(new URL(request.url).pathname.startsWith('/api/auth/'))return new Response(null,{status:404});
        const state=store.read(c=>services.control.state(c));
        const token=await issueSession(state.user_key,state.auth_version,jwtSecret);
        const headers=new Headers(request.headers);
        headers.delete('authorization');headers.set('cookie',SESSION_COOKIE+'='+token);
        return app.fetch(new Request(request,{headers}));
      },
      async close(){await services.stop();store.close();},
    };
  } catch(error){store.close();throw error;}
}
