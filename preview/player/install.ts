import {playerHost,type PlayerHost} from 'solo-source/apps/web-ui/src/player-host';
import {PreviewRepairs} from './PreviewRepairs';
import {previewEpoch,watchPreview,previewHeaders} from './session';
import './repairs.css';

Object.assign(playerHost,{
  onMount:watchPreview,
  headers:previewHeaders,
  onResponse(response){
    if(response.headers.get('X-Preview-Restarted')){
      window.location.replace('/');
      throw new DOMException('预览已重启','AbortError');
    }
  },
  allowInlineImage:url=>Boolean(previewEpoch()) && /^\/preview-files\/[\w-]{43}$/.test(url),
  ModuleNotice:PreviewRepairs,
} satisfies PlayerHost);
