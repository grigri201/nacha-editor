import {basename,isAbsolute} from 'node:path'

// Desktop tool results can carry a durable image attachment alongside the text receipt.
async function attachImage(ctx,exec,block) {
  const attachments=ctx.get('attachments'), llm=ctx.get('llm')
  const route=exec.agent.session.requestHeader?.()?.config ?? {}
  const provider=route.provider ?? exec.agent.options?.provider
  const model=route.model ?? exec.agent.options?.model
  if (!attachments || !llm || !provider || !model) return
  const info=await llm.resolveModelInfo(provider,model,exec.signal)
  if(!info.inputModalities?.includes('image')) return
  exec.signal.throwIfAborted()
  const [image]=await attachments.saveImages([{mediaType:block.mimeType,data:Buffer.from(block.data,'base64')}])
  return image
}

export function registerTools(ctx,channel,workspace) {
  function scope(exec) {
    const session=exec.agent?.session?.id
    if(!session) throw Error('需要 DSH 聊天会话')
    return {
      session,signal:exec.signal,
      async readFile(path,limit) {
        if(!isAbsolute(path)) throw Error('需要工作区中的绝对路径')
        const cwd=await ctx.workingDirectory.ensure(exec.agent,exec.signal)
        const target=await ctx.fs.resolve(path,{cwd,signal:exec.signal})
        const stat=await ctx.fs.stat(target,exec.signal)
        if(stat?.type!=='file') throw Error('请选择工作区中的文件')
        return ctx.fs.readBytes(target,exec.signal,limit)
      },
      panelCall(handle,method,args) {
        const panel=channel.panels.get(session)
        if(!panel || panel.handle!==handle) throw Error('窗口不属于当前会话或已关闭')
        return channel.call(session,method,args,exec.signal)
      },
    }
  }
  for(const [name,tool] of workspace.tools) {
    const projections=new WeakMap()
    ctx.tools.register({
      name,description:tool.description,parameters:tool.parameters,
      output:{schema:{type:'string'},render:(_,value)=>[{type:'text',text:value}]},
      async execute(args,exec) {
        if(exec.name!==name) throw Error('工具名称不匹配')
        const call=scope(exec)
        const result=await workspace.context.run(call,()=>tool.run(args))
        const text=result.content.filter(block=>block.type==='text').map(block=>block.text).join('\n')
        const picture=result.content.find(block=>block.type==='image')
        if(picture) {
          try {
            const image=await attachImage(ctx,exec,picture)
            if(image) projections.set(exec,{text,image})
          } catch {
            exec.signal.throwIfAborted()
            // The text receipt still includes the authenticated preview URL.
          }
        }
        if(name==='editor_create_module' && channel.panels.has(call.session)) {
          const {module_id}=JSON.parse(text)
          try {await channel.call(call.session,'open_created_module',{module_id},exec.signal)}
          catch { /* Creation already committed before the optional navigation. */ }
        }
        return text
      },
      projectContent(exec,result) {
        const projection=projections.get(exec)
        projections.delete(exec)
        if(projection && !result.isError && projection.text===result.value &&
           result.content?.length===1 && result.content[0].type==='text' && result.content[0].text===projection.text)
          return [{type:'text',text:projection.text},{type:'image',attachment:projection.image}]
      },
    })
  }

  const string={type:'string'}
  const purpose={type:'string',enum:['portrait','location','item','phase_body','shared_body','description','scene_body','answer_body']}
  const position={phase:string,minute:{type:'integer',minimum:0}}
  function panelTool(name,description,properties,required,execute) {
    ctx.tools.register({name,description,parameters:{type:'object',properties,required,additionalProperties:false},
      output:{schema:{type:'string'},render:(_,text)=>[{type:'text',text}]},
      async execute(args,exec) {
        if(exec.name!==name) throw Error('工具名称不匹配')
        const current=scope(exec), panel=channel.panels.get(current.session)
        if(!panel) throw Error('请在当前会话打开 Nacha 故事板')
        const call=(method,params)=>current.panelCall(panel.handle,method,params)
        return JSON.stringify(await execute(args,call,panel.handle,current))
      },
    })
  }
  panelTool('storyboard_share_window','取得当前会话的模组目录或故事板窗口。',{},[],async(_,call,id)=>{
    const state=await call('panel_state',{})
    return {...state,panel_id:id,window:{panel_id:id,state_id:state.state_id}}
  })
  panelTool('storyboard_read','读取当前故事板或查询配图目标。',{share_view:{type:'boolean'},purpose,...position,query:string,selected:{type:'boolean'},offset:{type:'integer',minimum:0}},[],
    async({share_view,...args},call,id)=>{
      const state=await call('read',args)
      return share_view?{...state,panel_id:id,view:{panel_id:id,module_id:state.module.id,view_id:state.view_id}}:state
    })
  panelTool('storyboard_edit','编辑当前会话的幕、时间点、角色位置与状态，以及可交互对象在 16:9 场景背景图上的热区坐标（action="hotspot"，x/y 为 0–100 百分比或 null 清除）。',{
    view_id:string,action:{type:'string',enum:['phase','marker','action','location','storage','move','status','hotspot']},
    entity:string,text:string,location:{type:['string','null']},hidden:{type:'boolean'},x:{type:['number','null']},y:{type:['number','null']},status:{type:'string',enum:['normal','abnormal','dead']},
  },['view_id','action'],(args,call)=>call('edit',args))
  panelTool('storyboard_apply_image','将工作区图片应用到当前视图的配图目标。',{
    view_id:string,path:string,target:{type:'object',properties:{purpose,id:string,...position,track:string},required:['purpose','id'],additionalProperties:false},
    alt:string,after:string,paragraph:{type:'integer',minimum:1},
  },['view_id','path','target'],async({path,...args},call,handle,current)=>{
    const {module_id}=await call('prepare_image',args)
    const bytes=await current.readFile(path,workspace.maxUpload)
    const response=await workspace.fetch(new URL('/api/modules/'+encodeURIComponent(module_id)+'/images','http://nacha.internal'),{
      method:'POST',body:bytes,headers:{'content-type':'application/octet-stream','x-file-name':encodeURIComponent(basename(path))},signal:current.signal,
    })
    const file=await response.json()
    if(!response.ok) throw Error(file.message || '图片导入失败')
    return call('apply_image',{...args,module_id,file})
  })
}
