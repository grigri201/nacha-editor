import {useEffect,useState} from 'react';
import {ArrowClockwise,WarningCircle} from '@phosphor-icons/react';
import {Button,Modal} from './controls';
import {requestDshRestart,type VersionMismatch} from './version-check';

export function VersionMismatchModal({mismatch,close}:{mismatch:VersionMismatch;close:()=>void}){
 const [restarting,setRestarting]=useState(false);
 const [error,setError]=useState('');
 useEffect(()=>{
  setRestarting(false);
  setError('');
 },[mismatch.uiVersion,mismatch.serverVersion]);
 async function handleRestart(){
  if(restarting)return;
  setRestarting(true);
  setError('');
  const result=await requestDshRestart();
  if(!result.ok){
   setRestarting(false);
   setError(result.message||'无法自动重启 DSH，请手动完全退出并重新打开 DSH。');
  }
 }
 return <div data-version-mismatch-modal="">
  <Modal title="服务与界面版本不一致" close={close}>
   <div className="version-mismatch">
    <p className="version-mismatch-lead"><WarningCircle size={20} aria-hidden/><span>检测到 Nacha 后端服务与当前界面的版本不一致，继续操作可能导致功能异常或保存失败。请重启 DSH 以加载一致的版本。</span></p>
    <dl className="version-mismatch-meta">
     <div><dt>当前界面版本</dt><dd><code>{mismatch.uiVersion}</code></dd></div>
     <div><dt>当前服务版本</dt><dd><code>{mismatch.serverVersion??'旧版本（未上报构建版本）'}</code></dd></div>
    </dl>
    {restarting&&<p className="version-mismatch-status" role="status">正在关闭并重新启动 DSH，请稍候… 如果长时间未自动重启，请手动完全退出并重新打开 DSH。</p>}
    {error&&<p className="error" role="alert">{error}</p>}
    <div className="row end">
     <Button onClick={close}>{restarting?'关闭':'稍后'}</Button>
     <Button icon={ArrowClockwise} variant="primary" disabled={restarting} onClick={()=>void handleRestart()}>{restarting?'正在重启 DSH…':'重启 DSH'}</Button>
    </div>
   </div>
  </Modal>
 </div>;
}
