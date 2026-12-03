// The LAN host stamps each page with the lifetime of its in-memory snapshot.
export function previewEpoch(){
  return typeof document==='undefined'?'':document.querySelector<HTMLMetaElement>('meta[name="nacha-preview"]')?.content??'';
}
export function previewHeaders():Record<string,string>{
  const epoch=previewEpoch();
  return epoch?{'X-Preview-Session':epoch}:{};
}
export function watchPreview(){
  const epoch=previewEpoch();
  if(!epoch)return;
  if(sessionStorage.getItem('nacha-preview-epoch')!==epoch){
    for(const key of Object.keys(sessionStorage)){
      if(key==='solo-last-run'||key.startsWith('solo-pending-operation-'))sessionStorage.removeItem(key);
    }
    sessionStorage.setItem('nacha-preview-epoch',epoch);
  }
  const abort=new AbortController();
  let pending=false;
  async function check(){
    if(pending||document.hidden)return;
    pending=true;
    try{
      const r=await fetch('/preview-session',{signal:abort.signal,cache:'no-store'});
      if(!abort.signal.aborted&&(r.status===403||r.ok&&(await r.text())!==epoch))window.location.replace('/');
    }catch{/* The editor may still be starting the next snapshot. */}
    finally{pending=false;}
  }
  const interval=window.setInterval(check,4000);
  window.addEventListener('pageshow',check);
  document.addEventListener('visibilitychange',check);
  return ()=>{abort.abort();window.clearInterval(interval);window.removeEventListener('pageshow',check);document.removeEventListener('visibilitychange',check);};
}
