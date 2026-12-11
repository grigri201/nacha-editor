import test from 'node:test'
import assert from 'node:assert/strict'
import {nativeEditor} from './fixtures/native-editor.mjs'
import {moduleCreationFixture} from './fixtures/module-creation.ts'
import {pixel} from './fixtures/generated-image.ts'
import {syntheticPdf} from './fixtures/pdf.ts'
import {encode,JsonFloat} from '../../packages/contracts/codec.ts'

test('native tools share saved drafts, isolate window handles and undo, and close subscriptions',async t=>{
  const {call,channel,fetchEditor,close,tools}=await nativeEditor(t)
  assert.equal(tools.size,40)
  assert.ok(tools.has('editor_set_action_hotspot'))
  assert.ok(tools.get('storyboard_edit').parameters.properties.action.enum.includes('hotspot'))
  assert.equal((await call('editor_get_schema')).rule_id,'rule-coc7')
  const {module_id,revision,document}=await call('editor_create_module',moduleCreationFixture)
  const modified=await call('editor_apply_changes',{module_id,expected_revision:revision,
    operations:'[{"op":"set_module","fields":{"summary":"更新"}}]'})
  const read=await call('editor_read_module',{module_id},'second')
  assert.equal(read.document.summary,'更新')
  await assert.rejects(call('editor_undo',{module_id,expected_revision:modified.revision},'second'),/没有可撤销/)
  const restored=await call('editor_replace_module',{module_id,expected_revision:modified.revision,document:encode(document)})
  assert.equal(restored.revision,revision)
  const note=await call('editor_record_template',{collection:'notes',fields:{name:'待删笔记',body:'内容'}})
  const withNote=await call('editor_apply_changes',{module_id,expected_revision:restored.revision,
    operations:[{op:'put_record',collection:'notes',record:note}]})
  const locationId=document.entities[0].id
  const desk=await call('editor_record_template',{collection:'entities',fields:{kind:'object',name:'书桌抽屉',initial:{location:locationId}}})
  const withDesk=await call('editor_apply_changes',{module_id,expected_revision:withNote.revision,
    operations:[{op:'put_record',collection:'entities',record:desk}]})
  const withHotspot=await call('editor_set_action_hotspot',{module_id,expected_revision:withDesk.revision,
    object_id:desk.id,location_id:locationId,hotspot:{x:42.5,y:63},label:'书桌抽屉'})
  assert.deepEqual(withHotspot.hotspot,{x:new JsonFloat(42.5),y:63})
  assert.deepEqual(withHotspot.visibility,{predicate:'at',location:locationId})
  const clearedHotspot=await call('editor_set_action_hotspot',{module_id,expected_revision:withHotspot.revision,
    action_id:withHotspot.action_id,hotspot:null})
  assert.equal(clearedHotspot.hotspot,null)
  await assert.rejects(call('editor_apply_changes',{module_id,expected_revision:clearedHotspot.revision,
    operations:[{op:'delete_record',collection:'notes',id:note.id}]}),/手动确认/)
  await assert.rejects(call('editor_replace_module',{module_id,expected_revision:clearedHotspot.revision,
    document:encode(document)}),/手动确认/)
  const afterRecordDelete=await call('editor_apply_changes',{module_id,expected_revision:clearedHotspot.revision,
    user_confirmed:true,operations:[{op:'delete_record',collection:'notes',id:note.id}]})
  await assert.rejects(call('editor_delete_module',{module_id,expected_revision:afterRecordDelete.revision,
    confirm_title:document.title,user_confirmed:false}),/手动确认/)
  await assert.rejects(call('editor_delete_module',{module_id,expected_revision:afterRecordDelete.revision,
    confirm_title:'错误名称',user_confirmed:true}),/名称不匹配/)
  const deleted=await call('editor_delete_module',{module_id,expected_revision:afterRecordDelete.revision,
    confirm_title:document.title,user_confirmed:true})
  assert.equal(deleted.deleted,true)
  assert.deepEqual((await call('editor_list_modules')).modules,[])
  const detach=channel.attach('first','key',request=>channel.reply('first','key',request.id,{value:{state_id:'saved'}}))
  const shared=await call('storyboard_share_window',{},'first')
  await assert.rejects(call('editor_get_panel_state',{panel_id:shared.panel_id},'second'),/窗口不属于/)
  detach()
  await assert.rejects(call('editor_get_panel_state',{panel_id:shared.panel_id},'first'),/窗口不属于/)
  const events=await fetchEditor('http://nacha.internal/api/module-changes')
  const stream=events.body.getReader()
  assert.match(new TextDecoder().decode((await stream.read()).value),/data: list/)
  close()
  assert.equal((await stream.read()).done,true)
})

test('workspace files, image projections, ranged reads and manuscript downloads use the native host',async t=>{
  const files=new Map([['/work/pixel.png',pixel],['/work/page.pdf',syntheticPdf()]])
  const imageRef={id:'fixture-image'}
  const services={
    workingDirectory:{ensure:async()=>'/work'},
    fs:{
      resolve:async(path,{cwd})=>{assert.equal(cwd,'/work');return path},
      stat:async path=>files.has(path)?{type:'file'}:undefined,
      readBytes:async(path,signal,limit)=>{signal.throwIfAborted();assert.ok(files.get(path).length<=limit);return files.get(path)},
    },
    attachments:{saveImages:async images=>{assert.deepEqual(images,[{mediaType:'image/png',data:pixel}]);return [imageRef]}},
    llm:{resolveModelInfo:async()=>({inputModalities:['image']})},
  }
  const {call,tools,fetchEditor}=await nativeEditor(t,services)
  const draft=await call('editor_create_module',moduleCreationFixture),module_id=draft.module_id
  const upload=async(path,expected_revision)=>call('editor_import_asset',{module_id,expected_revision,path})
  await assert.rejects(upload('/work/absent.png',draft.revision),/文件/)
  const img=await upload('/work/pixel.png',draft.revision)
  const pdf=await upload('/work/page.pdf',img.revision)
  const page=await call('editor_read_asset',{module_id,asset_id:pdf.asset.id})
  assert.match(JSON.stringify(page),/Synthetic PDF text/)
  const tool=tools.get('editor_read_asset'),exec={name:tool.name,agent:{session:{id:'first'},options:{provider:'fake',model:'fixture'}},signal:new AbortController().signal}
  const value=await tool.execute({module_id,asset_id:img.asset.id},exec)
  const content=tool.output.render(exec,value)
  assert.deepEqual(tool.projectContent(exec,{value,content}),[...content,{type:'image',attachment:imageRef}])
  const get=(url,options)=>fetchEditor('http://nacha.internal'+url.replace('/solo-trpg-storyboard',''),options)
  const part=await get(img.file_url,{headers:{range:'bytes=0-7'}})
  assert.equal(part.status,206)
  assert.deepEqual(Buffer.from(await part.arrayBuffer()),pixel.subarray(0,8))
  for(const format of ['markdown','pdf']){
    if(format==='pdf'){
      await assert.rejects(call('editor_export_manuscript',{module_id,expected_revision:pdf.revision,format}),/下载字体/)
      assert.equal((await (await get('/api/pdf-fonts')).json()).ready,false)
      assert.equal((await (await get('/api/pdf-fonts',{method:'POST'})).json()).ready,true)
    }
    const receipt=await call('editor_export_manuscript',{module_id,expected_revision:pdf.revision,format})
    const response=await get(receipt.download_url)
    assert.equal(response.status,200)
    const bytes=Buffer.from(await response.arrayBuffer())
    assert.equal(bytes.length,receipt.bytes)
    assert.ok(format==='pdf'?bytes.subarray(0,5).equals(Buffer.from('%PDF-')):bytes.subarray(0,2).equals(Buffer.from('PK')))
  }
})
