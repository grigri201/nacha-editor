import {basename,isAbsolute} from 'node:path';
import {object} from '../../packages/contracts/json-data.js';
import {EditorBridge,identifier} from './bridge.js';
import {currentTool} from './tool-scope.js';

export async function uploadLocalAsset(bridge:EditorBridge,moduleId:string,path:string,imageOnly:boolean,name?:string|null) {
  const mid=identifier(moduleId);
  if (!isAbsolute(path)) throw Error('需要工作区中的绝对文件路径');
  const bytes=await currentTool().readFile(path,bridge.maxUpload);
  return object(await bridge.request('POST','/modules/'+mid+(imageOnly?'/images':'/files'),{
    content:bytes,headers:{'x-file-name':encodeURIComponent(name || basename(path)),'content-type':'application/octet-stream'}
  }));
}
