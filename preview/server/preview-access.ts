import {randomBytes,createHmac} from 'node:crypto';
import {equalSecret} from 'solo-source/packages/backend/src/crypto.js';
import {cookies} from 'solo-source/packages/backend/src/http.js';

const secret=()=>randomBytes(32).toString('base64url');
export const privateHeaders={'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'};

export function previewAccess(origin:string,moduleId:string,workspaceSecret:string){
  const invite=secret(),epoch=secret(),cookieName='nacha_preview_'+new URL(origin).port;
  const sign=(id:string)=>createHmac('sha256',workspaceSecret).update(JSON.stringify([origin,moduleId,id])).digest('base64url');
  const denied=()=>new Response('请使用 Nacha 中的模组预览二维码进入。',{status:403,headers:privateHeaders});
  function authorize(request:Request):string|Response {
    const url=new URL(request.url);
    if(url.origin!==origin||(request.headers.has('origin')&&request.headers.get('origin')!==origin)||
      (request.headers.get('sec-fetch-site')==='cross-site'&&request.method!=='GET'))return denied();
    const credential=cookies(request.headers.get('cookie')??'')[cookieName]??'';
    const match=/^([\w-]{43})\.([\w-]{43})$/.exec(credential);
    const id=match&&equalSecret(match[2]!,sign(match[1]!))?match[1]!:null;
    if(url.pathname==='/'&&url.searchParams.has('key')){
      if(request.method!=='GET'||!equalSecret(url.searchParams.get('key')!,invite))return denied();
      const browser=id??secret();
      return new Response(null,{status:303,headers:{...privateHeaders,Location:'/',
        'Set-Cookie':cookieName+'='+browser+'.'+sign(browser)+'; HttpOnly; Path=/; SameSite=Strict'}});
    }
    if(!id)return denied();
    if(url.pathname.startsWith('/api/')&&request.headers.get('x-preview-session')!==epoch)
      return new Response(null,{status:409,headers:{...privateHeaders,'X-Preview-Restarted':'1'}});
    return id;
  }
  return {epoch,url:origin+'/?key='+invite,authorize};
}
