import {useEffect,useMemo,useState} from 'react';
import {imageUsages} from '../shared/image-usages';
import {pluginPath} from './dsh-frame';
import {editorResource} from './api';
import {inspectResponseVersion,markApiRequestStarted} from './version-check';
import {useEditor} from './context';
import {Field,Markdown,Modal,Select} from './controls';

export function ImagePreview({close}:{close:()=>void}){
 const {d}=useEditor();
 const [selected,select]=useState('');
 const [available,setAvailable]=useState<boolean>();
 useEffect(()=>{
  const controller=new AbortController();
  markApiRequestStarted();
  fetch(pluginPath+'image-tool',{signal:controller.signal}).then(async response=>{inspectResponseVersion(response);return response.ok && (await response.json()).available===true;})
   .then(setAvailable).catch(()=>{if(!controller.signal.aborted)setAvailable(false);});
  return ()=>controller.abort();
 },[]);
 const entries=useMemo(()=>imageUsages(d),[d]);
 const prefix='/api/modules/'+d.id+'/files/';
 const current=entries.find(e=>e.id===selected)??entries[0];
 return <Modal title="模组配图预览" close={close}>{available!==undefined&&<p role="status">{available?'DSH 配图工具已连接':'DSH 配图工具未连接，请重新加载故事板插件。'}</p>}{current?<><Field label="配图位置"><Select empty={false} value={current.id} options={entries.map(e=>[e.id,e.name])} onChange={select}/></Field>
  {current.file?<img className="sb-scene-image" src={editorResource(prefix+current.file)} alt={current.name}/>:<Markdown text={current.body??''}/>}</>:<p>模组尚无已配置的图片。</p>}</Modal>;
}
