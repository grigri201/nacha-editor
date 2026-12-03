import {useRef,useState} from 'react';
import {Button} from './controls';

export interface PreviewAdjustment {note:string;advice?:string}

// Compiler notes start with a field path. Runtime notes may only identify a record by name.
function snapshotAdvice(note:string){
  const [path='']=note.split(' · ',1);
  if(/^\/endings\/\d+\/priority$/.test(path))
    return '按结局名称在最新草稿中核对 priority，请作者确认触发顺序，填写互不重复的整数。预览临时分配的数值仅供试玩。';
  if(path.startsWith('/entities/') && path.includes('/initial/skills'))
    return '核对该角色的技能代码是否在当前规则目录中，并检查技能值。根据已有角色卡修正对应条目。';
  return '根据记录中的字段、名称或校验原因，定位被替代或跳过的内容。先核实它依赖的记录，再修复原字段及其引用。';
}

export function PreviewRepairSuggestion({moduleId,adjustment}:{moduleId:string;adjustment:PreviewAdjustment}){
  const [feedback,setFeedback]=useState('');
  const field=useRef<HTMLTextAreaElement>(null);
  const prompt=[
    '请在 Nacha 中读取模组 '+moduleId+' 的最新草稿，核对这条预览兼容调整。',
    '调整记录 '+JSON.stringify(adjustment.note),
    adjustment.advice??snapshotAdvice(adjustment.note),
    '只处理这一项。保留已有剧情与玩家可见范围，需要作者决定的内容请先询问。完成后重新校验草稿，并说明如何在下次预览中确认这条调整已消失。',
  ].join('\n');
  async function copy(){
    try{
      await navigator.clipboard.writeText(prompt);
      setFeedback('已复制提示词');
    }catch{
      const area=field.current;
      if(!area)return;
      area.focus();area.select();
      setFeedback('已选中提示词，可使用系统复制。');
    }
  }
  return <details className="preview-repair-suggestion">
    <summary>修复建议</summary>
    <textarea ref={field} readOnly rows={5} aria-label="AI 修复提示词" value={prompt}/>
    <Button onClick={()=>void copy()}>复制提示词</Button>
    <span role="status">{feedback}</span>
  </details>;
}
