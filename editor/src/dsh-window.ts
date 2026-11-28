import {useLayoutEffect,useRef} from 'react';
import {navigationCommand,panelEditAction,playbackCommand,type BoardControls} from '../shared/panel-commands';
import {frameParent} from './dsh-frame';

type PanelAction='flush'|'retry'|'undo'|'redo';
type WindowControls={
  epoch:string;board:React.RefObject<BoardControls|null>;
  status:()=>{module_id:string|null;pending_buffers:number;busy:boolean;editing_form:boolean;[key:string]:unknown};
  navigate:(id:string|undefined)=>Promise<boolean|undefined>;edit:(action:PanelAction)=>Promise<void>;
};
export function useDshWindow(controls:WindowControls){
  const running=useRef(false),serial=useRef(0);
  useLayoutEffect(()=>{
    const parent=frameParent(),channel='solo-trpg-storyboard';
    if(!parent)return;
    function state(){
      const board=controls.board.current;
      return {...controls.status(),state_id:[controls.epoch,board?.viewId??'home',serial.current].join('.'),board:board?.state()??null};
    }
    async function execute(method:string,args:Record<string,unknown>){
      const current=state();
      if(method==='panel_state')return current;
      if(running.current||current.busy)throw Error('窗口正在处理另一个操作');
      if(current.state_id!==args.state_id)throw Error('窗口已变化，请重新读取窗口状态');
      const board=controls.board.current;
      const buffers=current.pending_buffers>0;
      const modal=current.editing_form||Boolean(document.querySelector('dialog[open]'));
      running.current=true;
      serial.current++;
      try{
        if(method==='panel_edits'){
          const action=panelEditAction.parse(args.action);
          if(buffers||modal&&(action==='undo'||action==='redo'))throw Error('请先处理窗口中尚未提交的输入');
          await controls.edit(action);
        }else{
          if(buffers||modal)throw Error('请先完成或关闭窗口中的编辑');
          if(method==='navigate_panel'){
            const command=navigationCommand.parse(args.command);
            if(command.action==='home'||command.action==='open'){
              if(!await controls.navigate(command.action==='home'?undefined:command.module_id))throw Error('窗口未完成切换，请查看保存或载入提示');
            }else{
              if(!board)throw Error('请先打开模组故事板');
              board.navigate(command);
            }
          }else if(method==='playback'){
            if(!board)throw Error('请先打开模组故事板');
            board.playback(playbackCommand.parse(args.command));
          }else throw Error('未知窗口操作');
        }
        const {module_id,revision}=controls.status();
        return {applied:true,module_id,revision};
      }finally{running.current=false;}
    }
    const receive=async(event:MessageEvent)=>{
      if(event.source!==window.parent||event.origin!==parent||event.data?.channel!==channel||event.data?.type!=='window_call')return;
      const {id,method,args}=event.data.call;
      try{
        const value=await execute(method,args);
        window.parent.postMessage({channel,type:'reply',result:{id,value}},parent!);
      }catch(error){window.parent.postMessage({channel,type:'reply',result:{id,error:error instanceof Error?error.message:String(error)}},parent!);}
    };
    window.addEventListener('message',receive);
    return ()=>window.removeEventListener('message',receive);
  },[controls]);
}
