import {test} from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {mount,q,render,click,button,tick} from './fixtures/storyboard-panel';

const {ModulePreview}=await import('../src/module-preview');

test('手机试玩预览未下载时展示按需下载入口，下载过程实时展示 Progress 并在完成后切换启动界面',async()=>{
  const originalFetch=globalThis.fetch;
  let pollCount=0;
  let downloadCalls=0;
  let failOnce=true;
  let runtimeState={
    ready:false,
    available:true,
    phase:'missing' as 'missing'|'downloading'|'verifying'|'extracting'|'ready'|'error',
    directory:'/Users/test/.dsh/nacha/preview',
    totalBytes:12_000_000,
    downloadedBytes:0,
    percent:0 as number|null,
    error:undefined as string|undefined,
  };

  globalThis.fetch=async(input:any,init?:RequestInit)=>{
    const url=String(input);
    if(url==='/solo-trpg-storyboard/api/modules/mod-1/preview'){
      return Response.json({
        url:null,
        addresses:['192.168.1.20'],
        notes:[],
        adjustments:null,
        endings:null,
        runtime:{...runtimeState},
      });
    }
    if(url==='/solo-trpg-storyboard/api/preview-runtime'){
      if(init?.method==='POST'){
        downloadCalls++;
        pollCount=0;
        runtimeState={...runtimeState,ready:false,phase:'downloading',downloadedBytes:3_000_000,percent:25,error:undefined};
        return Response.json({...runtimeState},{status:202});
      }
      pollCount++;
      if(failOnce && pollCount===1){
        failOnce=false;
        runtimeState={...runtimeState,ready:false,phase:'error',downloadedBytes:3_000_000,percent:25,error:'下载试玩预览组件失败（网络中断），请检查网络后重试。'};
        return Response.json({...runtimeState});
      }
      if(pollCount===1){
        runtimeState={...runtimeState,phase:'downloading',downloadedBytes:9_000_000,percent:75};
      }else if(pollCount===2){
        runtimeState={...runtimeState,phase:'extracting',downloadedBytes:12_000_000,percent:100};
      }else{
        runtimeState={...runtimeState,ready:true,phase:'ready',downloadedBytes:12_000_000,percent:100};
      }
      return Response.json({...runtimeState});
    }
    throw Error('unexpected fetch: '+url);
  };

  try{
    await render(<ModulePreview
      id="mod-1"
      entities={[]}
      issues={[]}
      endings={[]}
      prepare={async()=>({revision:'1'})}
    />);
    await tick(0);

    // 1. 初始未下载状态：提示体积并提供「下载预览组件」按钮，不显示「启动」
    assert.match(mount.textContent??'',/12\.0 MB/);
    assert.ok(button('下载预览组件'));
    assert.equal([...mount.querySelectorAll('button')].find(b=>b.textContent==='启动'),undefined);

    // 2. 点击下载 -> 显示 progress 进度条与百分比
    await click(button('下载预览组件'));
    assert.equal(downloadCalls,1);
    const bar=q('progress.preview-progress-bar') as HTMLProgressElement;
    assert.equal(bar.value,25);
    assert.match(q('.preview-progress').textContent??'',/25%（3\.0 \/ 12\.0 MB）/);

    // 3. 首次模拟网络中断 -> 展示错误提示与「重试下载」按钮
    await tick(200);
    assert.match(q('[role=alert]').textContent??'',/网络中断/);
    assert.ok(button('重试下载'));

    // 4. 点击重试 -> 实时更新进度到 75% -> 解压 -> 就绪并显示「启动」按钮
    await click(button('重试下载'));
    assert.equal(downloadCalls,2);
    await tick(200);
    assert.equal((q('progress.preview-progress-bar') as HTMLProgressElement).value,75);
    assert.match(q('.preview-progress').textContent??'',/75%（9\.0 \/ 12\.0 MB）/);

    await tick(200);
    assert.match(q('.preview-progress').textContent??'',/正在解压预览组件/);

    await tick(200);
    assert.equal(mount.querySelector('progress.preview-progress-bar'),null);
    assert.ok(button('启动'));
  }finally{
    await render(null);
    globalThis.fetch=originalFetch;
  }
});
