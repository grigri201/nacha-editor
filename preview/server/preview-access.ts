import {randomBytes,createHmac} from 'node:crypto';
import {equalSecret} from 'solo-source/packages/backend/src/crypto.js';
import {cookies} from 'solo-source/packages/backend/src/http.js';

const secret=()=>randomBytes(32).toString('base64url');
export const privateHeaders={'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'};
const textHeaders={...privateHeaders,'Content-Type':'text/plain; charset=utf-8'};

export type PreviewAccessDecision='grant_cookie_303'|'allow'|'deny_403'|'restarted_409';
export type PreviewAccessReason=
  |'origin_mismatch'
  |'request_origin_mismatch'
  |'cross_site_non_get'
  |'key_method_not_get'
  |'key_mismatch'
  |'invite_accepted'
  |'missing_cookie'
  |'invalid_cookie_format'
  |'invalid_cookie_signature'
  |'session_restarted'
  |'authorized';

export interface PreviewAccessEvent {
  decision:PreviewAccessDecision;
  reason:PreviewAccessReason;
  method:string;
  pathname:string;
  expectedOrigin:string;
  requestOrigin:string;
  host:string|null;
  originHeader:string|null;
  refererOriginPath:string|null;
  secFetchSite:string|null;
  secFetchMode:string|null;
  secFetchDest:string|null;
  userAgent:string|null;
  hasKeyParam:boolean;
  keyLength:number|null;
  keyMatched:boolean|null;
  cookieHeaderPresent:boolean;
  cookieNames:string[];
  hasPreviewCookie:boolean;
  cookieFormatValid:boolean|null;
  cookieSignatureValid:boolean|null;
  reusedExistingSession?:boolean;
}

function safeReferer(raw:string|null):string|null {
  if(!raw)return null;
  try {
    const parsed=new URL(raw);
    return parsed.origin+parsed.pathname;
  } catch {
    return '<invalid>';
  }
}

export function previewAccess(
  origin:string,
  moduleId:string,
  workspaceSecret:string,
  onEvent?:(event:PreviewAccessEvent)=>void,
){
  const invite=secret(),epoch=secret(),cookieName='nacha_preview_'+new URL(origin).port;
  const sign=(id:string)=>createHmac('sha256',workspaceSecret).update(JSON.stringify([origin,moduleId,id])).digest('base64url');
  const denied=()=>new Response('请使用 Nacha 中的模组预览二维码进入。',{status:403,headers:textHeaders});
  function authorize(request:Request):string|Response {
    const url=new URL(request.url);
    const rawCookie=request.headers.get('cookie');
    const parsedCookies=cookies(rawCookie??'');
    const cookieNames=Object.keys(parsedCookies);
    const credential=parsedCookies[cookieName]??'';
    const hasPreviewCookie=credential.length>0;
    const match=hasPreviewCookie?/^([\w-]{43})\.([\w-]{43})$/.exec(credential):null;
    const cookieFormatValid=hasPreviewCookie?Boolean(match):null;
    const cookieSignatureValid=match?equalSecret(match[2]!,sign(match[1]!)):null;
    const id=match&&cookieSignatureValid?match[1]!:null;
    const hasKeyParam=url.searchParams.has('key');
    const keyValue=hasKeyParam?url.searchParams.get('key'):null;
    const emit=(
      decision:PreviewAccessDecision,
      reason:PreviewAccessReason,
      extra:{keyMatched?:boolean|null;reusedExistingSession?:boolean}={},
    )=>{
      if(!onEvent)return;
      try {
        onEvent({
          decision,
          reason,
          method:request.method,
          pathname:url.pathname,
          expectedOrigin:origin,
          requestOrigin:url.origin,
          host:request.headers.get('host'),
          originHeader:request.headers.get('origin'),
          refererOriginPath:safeReferer(request.headers.get('referer')),
          secFetchSite:request.headers.get('sec-fetch-site'),
          secFetchMode:request.headers.get('sec-fetch-mode'),
          secFetchDest:request.headers.get('sec-fetch-dest'),
          userAgent:request.headers.get('user-agent'),
          hasKeyParam,
          keyLength:keyValue===null?null:keyValue.length,
          keyMatched:extra.keyMatched??null,
          cookieHeaderPresent:rawCookie!==null&&rawCookie.length>0,
          cookieNames,
          hasPreviewCookie,
          cookieFormatValid,
          cookieSignatureValid,
          ...(extra.reusedExistingSession!==undefined?{reusedExistingSession:extra.reusedExistingSession}:{}),
        });
      } catch {
        // Logging must never break request authorization.
      }
    };
    const deny=(reason:PreviewAccessReason,extra?:{keyMatched?:boolean|null})=>{
      emit('deny_403',reason,extra);
      return denied();
    };
    if(url.origin!==origin)return deny('origin_mismatch');
    if(request.headers.has('origin')&&request.headers.get('origin')!==origin)return deny('request_origin_mismatch');
    if(request.headers.get('sec-fetch-site')==='cross-site'&&request.method!=='GET')return deny('cross_site_non_get');
    if(url.pathname==='/'&&hasKeyParam){
      const keyMatched=equalSecret(keyValue!,invite);
      if(request.method!=='GET')return deny('key_method_not_get',{keyMatched});
      if(!keyMatched)return deny('key_mismatch',{keyMatched:false});
      const browser=id??secret();
      emit('grant_cookie_303','invite_accepted',{keyMatched:true,reusedExistingSession:Boolean(id)});
      return new Response(null,{status:303,headers:{...privateHeaders,Location:'/',
        'Set-Cookie':cookieName+'='+browser+'.'+sign(browser)+'; HttpOnly; Path=/; SameSite=Lax'}});
    }
    if(!id){
      return deny(!hasPreviewCookie?'missing_cookie':!cookieFormatValid?'invalid_cookie_format':'invalid_cookie_signature');
    }
    if(url.pathname.startsWith('/api/')&&request.headers.get('x-preview-session')!==epoch){
      emit('restarted_409','session_restarted');
      return new Response(null,{status:409,headers:{...privateHeaders,'X-Preview-Restarted':'1'}});
    }
    emit('allow','authorized');
    return id;
  }
  return {epoch,cookieName,url:origin+'/?key='+invite,authorize};
}
