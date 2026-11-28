export type ExportFormat = 'markdown'|'pdf';
export type Layout = 'whole'|'phases';
export const fileStem = (value:string) => [...value.replace(/[<>:"/\\|?*\p{Cc}]/gu,' ').trim()].slice(0,40).join('').replace(/^[. -]+|[. ]+$/g,'') || '未命名';

/** Keep the local calendar day even for exports just before or after midnight. */
export function exportName(title:string,date:Date){
 const day=[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('');
 const safe=title.replace(/[<>:"/\\|?*\p{Cc}]/gu,' ').trim().replace(/^[. ]+|[. ]+$/g,'')||'未命名';
 // Leave room for the date and extension within a 255-byte filename.
 const encoder=new TextEncoder();
 let stem='',bytes=0;
 for(const char of safe){
  bytes+=encoder.encode(char).length;
  if(bytes>242)break;
  stem+=char;
 }
 return stem+'_'+day;
}
