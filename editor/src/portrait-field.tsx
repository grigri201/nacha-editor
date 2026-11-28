import {useState} from 'react';
import {UploadSimple} from '@phosphor-icons/react';
import {useEditor} from './context';
import {api} from './api';
import {record} from './model';
import {Field,Select} from './controls';

export function PortraitField({value,onChange,scene=false,label=scene?'场景配图':'角色头像',empty}:{value?:string|null;onChange:(id:string|null)=>void;scene?:boolean;label?:string;empty?:string}){
 const portrait=label==='角色头像';
 const {d,files,change,refreshFiles,storyboardSupported}=useEditor();const [busy,setBusy]=useState(false);const [error,setError]=useState('');
 const options=d.assets.filter(a=>files.some(f=>f.id===a.file_id&&f.mime?.startsWith('image/'))).map(a=>[a.id,a.name||'图片'] as [string,string]);
 async function upload(file:File){setBusy(true);setError('');try{
  const result=await api(`/modules/${d.id}/files`,{method:'POST',headers:{'X-File-Name':encodeURIComponent(file.name),'Content-Type':'application/octet-stream'},body:file});
  if(!result.mime?.startsWith('image/'))throw Error(label+'只接受图片');
  const asset=record('assets',{file_id:result.id,name:result.name,mime:result.mime,size:result.size,status:result.status});
  change(n=>n.assets.push(asset));await refreshFiles();onChange(asset.id);
 }catch(e){setError(e instanceof Error?e.message:String(e));}finally{setBusy(false);}}
 if(storyboardSupported===false)return null;
 return <div><Field label={label}><Select aria-label={label} value={value||''} empty={empty??(portrait?'缺省头像':'无配图')} options={options} onChange={v=>onChange(v||null)}/></Field><label className="btn"><UploadSimple size={18}/>{busy?'上传中…':portrait?'上传头像':'上传配图'}<input className="file-input" type="file" disabled={busy} accept="image/png,image/jpeg,image/gif,image/webp" onChange={e=>{if(e.target.files?.[0])void upload(e.target.files[0]);e.target.value='';}}/></label>{error&&<p role="alert" className="error">{error}</p>}</div>;
}
