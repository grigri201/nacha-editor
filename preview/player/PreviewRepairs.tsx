import React,{useRef,useState} from 'react';
import {previewEpoch} from './session';
import type {repairReport} from '../server/preview-repairs';

type Report=ReturnType<typeof repairReport> & {draftId?:string};
function readReport():Report|null{
  if(!previewEpoch())return null;
  const raw=document.getElementById('nacha-preview-repairs')?.textContent;
  if(!raw)return null;
  try{
    const data=JSON.parse(raw);
    if(Array.isArray(data?.issues) && data.issues.length && data.issues.every((issue:Report['issues'][number])=>
      typeof issue?.path==='string' && typeof issue?.advice==='string'))return data;
  }catch{/* An unreadable optional report must not block module selection. */}
  return null;
}

export function PreviewRepairs({title}:{title:string}){
  const [report]=useState(readReport);
  const [status,setStatus]=useState('');
  const field=useRef<HTMLTextAreaElement>(null);
  if(!report)return null;
  const remaining=report.omitted>0?'另有 '+report.omitted+' 条诊断，请在 Nacha 中继续校验。':'';
  const prompt=[
    '请在 Nacha 中修复模组草稿 '+(report.draftId??JSON.stringify(title))+'。本次预览只载入了基础试玩。',
    '先读取当前版本的草稿，核实下列快照诊断。如果记录已移动，请按关联关系重新定位。',
    ...report.issues.map(({path,advice})=>path+' · '+advice),remaining,
    '先修复被引用的记录，再修复依赖它们的字段。保留原有剧情、玩家可见范围和互动；涉及剧情取舍时请向作者确认。',
    '修改后运行完整校验，列出修改的位置和待作者确认的问题。重新生成预览快照，确认完整模组可以载入。',
  ].filter(Boolean).join('\n');
  async function copy(){
    try{
      await navigator.clipboard.writeText(prompt);
      setStatus('已复制提示词。');
    }catch{
      field.current?.focus();
      field.current?.select();
      let copied=false;
      try{copied=document.execCommand?.('copy')??false;}catch{/* Keep the text selected for manual copy. */}
      setStatus(copied?'已复制提示词。':'已选中提示词，可长按或使用系统复制。');
    }
  }
  return <section className="preview-repairs" aria-label="完整模组修复提示">
    <h4>完整模组暂时无法载入</h4>
    <p>仍可进入基础试玩。要体验完整内容，请作者在 Nacha 中检查以下问题。</p>
    <ul>{report.issues.map(({path,advice})=><li key={path+' '+advice}><code>{path==='/'?'模组根目录 /':path}</code>{advice}</li>)}</ul>
    {remaining && <p>{remaining}</p>}
    <details><summary>给 AI 的修复提示词</summary>
      <textarea ref={field} aria-label="AI 修复提示词" readOnly rows={6} value={prompt}/>
      <button type="button" onClick={()=>void copy()}>复制提示词</button>
      <span role="status">{status}</span>
    </details>
  </section>;
}
