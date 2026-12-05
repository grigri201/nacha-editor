import {test} from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {VERSION_HEADER} from '../shared/build-version';
import {phaseCatalog as catalog} from './fixtures/phases';
import {mount,render,click,button,aria,tick} from './fixtures/storyboard-panel';

const {default:App}=await import('../src/App');
const {api,ApiError}=await import('../src/api');
const {
  getVersionCheckSnapshot,
  resetVersionCheckForTest,
  setUiVersionForTest,
}=await import('../src/version-check');

test('客户端任意操作后检查服务与 UI 版本，不一致时弹窗提示并支持点击重启 DSH',async()=>{
  const originalFetch=globalThis.fetch;
  let serverVersion:string|null='0.2.0+ui111111';
  let healthCalls=0;
  let restartCalls=0;
  let restartStatus=202;
  let restartPayload:any={ok:true,restarting:true};

  const jsonWithVersion=(data:unknown,status=200)=>{
    const headers:Record<string,string>={'content-type':'application/json'};
    if(serverVersion)headers[VERSION_HEADER]=serverVersion;
    return new Response(JSON.stringify(data),{status,headers});
  };

  globalThis.fetch=async(input:any,init?:RequestInit)=>{
    const url=String(input);
    if(url==='/solo-trpg-storyboard/api/catalog')return jsonWithVersion(catalog);
    if(url==='/solo-trpg-storyboard/api/modules')return jsonWithVersion([]);
    if(url==='/solo-trpg-storyboard/api/health'){
      healthCalls++;
      return jsonWithVersion({app:'module-editor',schema_version:1,...(serverVersion?{version:serverVersion}:{})});
    }
    if(url==='/solo-trpg-storyboard/restart-dsh'){
      assert.equal(init?.method,'POST');
      restartCalls++;
      return jsonWithVersion(restartPayload,restartStatus);
    }
    throw Error('unexpected fetch: '+url);
  };

  try{
    resetVersionCheckForTest();
    setUiVersionForTest('0.2.0+ui111111');
    window.history.replaceState(null,'','/solo-trpg-storyboard/panel.html');
    await render(<App key="version-test"/>);
    await tick(0);

    // 1. 初始加载版本一致，不弹窗
    assert.equal(mount.querySelector('[data-version-mismatch-modal]'),null);

    // 2. 版本一致时执行纯前端操作（打开创建弹窗），会检查 /api/health，仍不弹窗
    const beforeHealth=healthCalls;
    await click(button('创建模组'));
    await tick(20);
    assert.ok(healthCalls>beforeHealth,'纯前端操作后应检查服务端版本');
    assert.equal(mount.querySelector('[data-version-mismatch-modal]'),null);

    // 3. 服务端版本变化后，任意操作后应立刻弹出版本不一致提示
    serverVersion='0.2.0+srv222222';
    await click(aria('关闭对话框'));
    await tick(20);
    const modal=mount.querySelector('[data-version-mismatch-modal]');
    assert.ok(modal,'版本不一致时应弹出提示弹窗');
    assert.match(modal.textContent??'',/服务与界面版本不一致/);
    assert.match(modal.textContent??'',/0\.2\.0\+ui111111/);
    assert.match(modal.textContent??'',/0\.2\.0\+srv222222/);

    // 4. 点击「稍后」关闭弹窗本身不会重新触发弹窗
    await click(button('稍后'));
    await tick(20);
    assert.equal(mount.querySelector('[data-version-mismatch-modal]'),null);

    // 5. 再次执行任意客户端操作，仍不一致则再次弹窗
    await click(button('创建模组'));
    await tick(20);
    assert.ok(mount.querySelector('[data-version-mismatch-modal]'));

    // 6. 点击「重启 DSH」，旧服务端无此接口 (404) 时降级提示手动重启
    restartStatus=404;
    restartPayload={detail:'Not Found'};
    await click(button('重启 DSH'));
    await tick(20);
    assert.equal(restartCalls,1);
    assert.match(mount.querySelector('[data-version-mismatch-modal]')?.textContent??'',/手动完全退出并重新打开 DSH/);

    // 7. 服务端支持自动重启时，点击「重启 DSH」进入重启中状态
    restartStatus=202;
    restartPayload={ok:true,restarting:true};
    await click(button('重启 DSH'));
    await tick(20);
    assert.equal(restartCalls,2);
    const restartBtn=mount.querySelector('[data-version-mismatch-modal] button.primary') as HTMLButtonElement|null;
    assert.ok(restartBtn?.disabled);
    assert.match(mount.querySelector('[data-version-mismatch-modal]')?.textContent??'',/正在关闭并重新启动 DSH/);
  }finally{
    await render(null);
    resetVersionCheckForTest();
    globalThis.fetch=originalFetch;
  }
});

test('旧版后端缺少版本头时触发版本不一致，而 403 鉴权失败不误报',async()=>{
  const originalFetch=globalThis.fetch;
  try{
    resetVersionCheckForTest();
    setUiVersionForTest('0.2.0+newbuild');

    // 403 无版本头不应误报版本不一致
    globalThis.fetch=async()=>Response.json({error:'需要 DSH 桌面会话'},{status:403});
    await assert.rejects(()=>api('/modules/x'),err=>err instanceof ApiError&&err.status===403);
    assert.equal(getVersionCheckSnapshot().open,false);

    // 旧版后端返回 405 且无 x-nacha-version 头 -> 触发版本不一致
    globalThis.fetch=async()=>Response.json({detail:'Method Not Allowed'},{status:405});
    await assert.rejects(()=>api('/modules/x',{method:'DELETE'}),err=>err instanceof ApiError&&err.status===405);
    assert.equal(getVersionCheckSnapshot().open,true);
    assert.equal(getVersionCheckSnapshot().mismatch?.serverVersion,null);
    assert.equal(getVersionCheckSnapshot().mismatch?.uiVersion,'0.2.0+newbuild');
  }finally{
    resetVersionCheckForTest();
    globalThis.fetch=originalFetch;
  }
});
