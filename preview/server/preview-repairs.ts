// QR players can see this report. Only schema locations and known validator guidance
// belong here. Author notes, record names, values and raw exceptions stay on the host.
export interface PreviewRepairIssue {path:string;code:string}
const advice:Record<string,string>={
  MODULE_FORMAT:'检查草稿根字段，将 format_version 设为 1，并使用规则标识 rule-coc7。',
  RECORD_ID:'为该记录使用有效且唯一的 UUID，并同步修复指向旧 ID 的引用。',
  CONTENT_KEYS:'检查同一集合中的稳定 key，修复重复、保留或无效的值，同时核对引用。',
  DRAFT_REFERENCE:'引用目标不存在于当前模组。先恢复目标记录，再重新选择该字段的引用。',
  REFERENCE_TYPE:'引用目标类型不匹配。核对字段要求，重新选择对应类型的记录。',
  MISSING_REFERENCE:'为必填引用选择当前模组中已存在的目标记录。',
  UNKNOWN_FIELD:'对照 Nacha 草稿结构核对根字段，确认未知字段的用途后再迁移。',
  COLLECTION_SHAPE:'检查集合是否为记录数组，且每个集合最多包含 10000 条记录。',
  DESCRIPTION_CONFLICT:'核对实体描述与公开描述，确认哪段文字应对玩家可见。',
  DIALOGUE_DEFINITION_CONFLICT:'核对实体属性和对话编辑器中的两份对话，合并为同一份定义。',
  DIALOGUE_CHECK_CONTEXT:'将回答检定放回所属对话，并核对关键字与回答之间的关联。',
  ENCOUNTER_STATE_CONFLICT:'检查遭遇生成的状态是否与地点已有状态重名，并同步更新使用该状态的位置。',
  START_ACTOR:'将开局调查员指向当前模组中有效的角色实体。',
  START_LOCATION:'将开局地点指向当前模组中有效的地点实体。',
  START_TIME:'填写开局日期和当天的分钟数，核对两项的有效范围。',
  START_TIME_CONFLICT:'统一开局时间与日历设置中的日期和分钟数。',
  OPENING_VARIABLE:'检查公开开场中的模板变量，开场仅支持 actor_name。',
  INCOMPLETE_DRAFT:'根据草稿校验提示补齐此处的必填值，再校验依赖它的记录。',
  INVALID_DRAFT:'在 Nacha 中校验此处的数据结构、字段类型和引用，按编辑器给出的具体错误修复。',
  DEPENDENT_RECORDS:'多轮调整后仍有阻塞。先修复目标记录，再校验引用它们的条件、行动和结局。',
  RULE_CATALOG:'校验模组的规则目录，再核对角色和检定使用的技能。',
  UNREADABLE_PACKAGE:'模组包无法解析。检查草稿结构并重新生成预览快照。',
  CONDITION:'补齐条件类型、参数和引用，并检查嵌套条件是否完整。',
  ACTION_HOTSPOT:'检查行动的 hotspot 字段：仅允许 {x, y}（0–100 有限数字）或 null，不得用于移动类行动，且 visibility 须限定在对应地点。',
  JSON_OBJECT:'检查要求填写对象的位置，修复空值、数组或其他类型的值。',
  JSON_ARRAY:'检查记录集合与列表字段，将数据恢复为对应的数组结构。',
  JSON_STRING:'核对文本字段与引用键的值，恢复为有效字符串。',
  ENGINE_VALIDATION:'游戏引擎未能定位到单条草稿记录。请在 Nacha 运行完整校验，先处理首个错误，再重新校验。',
};
const schemaParts=new Set(('entities placements paths texts information routes actions events endings keywords answers dialogue_links checks annotations notes sources assets investigators actor_schedules phases storyboards storyboard_nodes storyboard_cues storyboard_markers encounters '+
  'id format_version rule_id title summary opening start rule_config rule_catalog revision name description description_ref epilogue_ref conditions condition priority actor location phase time characters presets initial attributes skills properties plan steps branches key kind body body_ref from to subject source target information entity item items holder states value text text_ref trigger effects args exit interlude card custom scene_image_asset portrait_asset item_image_asset hotspot day minute_of_day predicate phase_scope phase_ids').split(' '));
function schemaPath(path:string){
  const parts:string[]=[];
  for(const part of path.split('/').slice(1)){
    if(!schemaParts.has(part) && !/^\d{1,5}$/.test(part))break;
    parts.push(part);
  }
  return '/'+parts.join('/');
}
export function repairReport(issues:PreviewRepairIssue[],engineIssue?:PreviewRepairIssue){
  const unique=new Map<string,{path:string;advice:string}>();
  for(const issue of engineIssue?[engineIssue,...issues]:issues){
    const {code:reason,path}=issue;
    const location=schemaPath(path);
    const guidance=Object.hasOwn(advice,reason)?advice[reason]!:
      reason.endsWith('_REFERENCE')?'核对该校验涉及的目标记录和引用类型，修复失效关联后重新校验。':
      reason.startsWith('ENDING_PRIORITY')?'明确填写每个可触发结局的优先级，并消除重复值。':
      advice.ENGINE_VALIDATION!;
    // Engine codes are supplied by our validators. Unknown editor input never becomes page content.
    const message=guidance+(issue===engineIssue && reason!=='ENGINE_VALIDATION' && /^[A-Z][A-Z0-9_]{1,60}$/.test(reason)?'（'+reason+'）':'');
    unique.set(location+' '+message,{path:location,advice:message});
  }
  if(!unique.size)unique.set('/',{path:'/',advice:advice.ENGINE_VALIDATION!});
  return {issues:[...unique.values()].slice(0,60),omitted:Math.max(0,unique.size-60)};
}
