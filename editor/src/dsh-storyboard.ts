import {useLayoutEffect, useMemo, useRef} from 'react';
import {useEditor} from './context';
import {frameParent} from './dsh-frame';
import {imageTargets, prepareImage, applyImage} from '../shared/storyboard-images';
import {readBoard, editBoard} from '../shared/storyboard-tools';

export function useDshStoryboard(phase: string, minute: number, editing: boolean) {
  const {d, ui, change, flushSave, refreshFiles} = useEditor();
  const parent = frameParent();
  const view = useMemo(() => ({id:parent ? crypto.randomUUID() : '', phase, minute, selected:ui.selected}),
    [parent, d, phase, minute, ui.selected, editing]);
  const busy = useRef(false);
  useLayoutEffect(() => {
    if (!parent || editing) return;
    const channel = 'solo-trpg-storyboard';
    const send = (type:string, result?:unknown) => window.parent.postMessage({channel,type,result},parent);
    const receive = async (event:MessageEvent) => {
      if (event.source !== window.parent || event.origin !== parent || event.data?.channel !== channel || event.data?.type !== 'call') return;
      const {id, method, args} = event.data.call;
      if (busy.current) {send('reply',{id,error:'故事板正在保存，请稍后重试'}); return;}
      busy.current = true;
      try {
        let value:unknown;
        if (args?.module_id && args.module_id!==d.id) throw Error('模组已切换，请重新读取');
        if (method === 'read') value = args?.purpose ? imageTargets(d,view,args) : readBoard(d,view);
        else if (method === 'prepare_image') value = prepareImage(d,view,args);
        else if (method === 'apply_image') {
          change(next => {value = applyImage(next,view,args);});
          if (!await flushSave?.()) throw Error('配图尚未保存，请处理故事板的保存提示后重新读取');
          await refreshFiles();
        }
        else if (method === 'edit') {
          change(next => {value = editBoard(next,view,args);});
          if (!await flushSave?.()) throw Error('本次编辑尚未保存，请处理左侧保存提示后重新读取');
        } else throw Error('未知故事板请求');
        send('reply',{id,value});
      } catch (error) {send('reply',{id,error:error instanceof Error ? error.message : String(error)});}
      finally {busy.current = false;}
    };
    window.addEventListener('message',receive);
    send('ready');
    return () => {window.removeEventListener('message',receive); send('idle');};
  },[parent,editing,view,d,change,flushSave,refreshFiles]);
}
