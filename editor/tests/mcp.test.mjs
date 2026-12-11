import assert from 'node:assert/strict'
import {AsyncLocalStorage} from 'node:async_hooks'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {test} from 'node:test'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js'
import {mcpSession} from '../../plugin/mcp.js'
import {createWorkspace} from '../server-ts/workspace.ts'
import {PdfFontCache} from '../server-ts/pdf-font-cache.ts'
import {offlineFontResponse} from './fixtures/pdf-fonts.ts'

test('MCP negotiates tools and keeps external clients out of DSH desktop sessions', async t => {
  const context = new AsyncLocalStorage()
  const status = {description:'Read status', parameters:{type:'object',properties:{}},
    run:async () => ({content:[{type:'text',text:context.getStore().session}]})}
  const workspace = {context,tools:new Map([['editor_status',status], ['editor_import_asset',status]])}
  const server = mcpSession(workspace, 'mcp:synthetic')
  const client = new Client({name:'fixture',version:'1'})
  const [incoming,outgoing] = InMemoryTransport.createLinkedPair()
  await server.connect(incoming)
  t.after(() => client.close())
  await client.connect(outgoing)
  assert.deepEqual((await client.listTools()).tools.map(tool => tool.name), ['editor_status'])
  const result = await client.callTool({name:'editor_status',arguments:{}})
  assert.equal(result.content[0].text, 'mcp:synthetic')
  assert.equal((await client.callTool({name:'editor_import_asset',arguments:{}})).isError, true)
})

test('MCP exposes editor_delete_module and enforces manual user confirmation for all deletions', async t => {
  const modules = await mkdtemp(join(tmpdir(), 'nacha-mcp-'))
  const workspace = createWorkspace({database:':memory:', modules}, new PdfFontCache(join(modules, 'fonts'), offlineFontResponse))
  const server = mcpSession(workspace, 'mcp:delete-check')
  const client = new Client({name:'fixture', version:'1'})
  const [incoming,outgoing] = InMemoryTransport.createLinkedPair()
  await server.connect(incoming)
  t.after(async () => {await client.close(); workspace.close(); await rm(modules, {recursive:true, force:true})})
  await client.connect(outgoing)

  const listed = (await client.listTools()).tools
  const deleteTool = listed.find(tool => tool.name === 'editor_delete_module')
  assert.ok(deleteTool)
  assert.equal(deleteTool.annotations?.destructiveHint, true)
  assert.equal(deleteTool.annotations?.readOnlyHint, false)

  const callJson = async (name, args) => {
    const res = await client.callTool({name, arguments:args})
    return {isError:Boolean(res.isError), text:res.content[0].text, json:res.isError ? null : JSON.parse(res.content[0].text)}
  }
  const created = await callJson('editor_create_module', {title:'MCP 待删模组', location:'起始大厅'})
  assert.equal(created.isError, false)
  const {module_id, revision} = created.json
  const noteTemplate = (await callJson('editor_record_template', {collection:'notes', fields:{name:'临时笔记', body:'正文'}})).json
  const withNote = (await callJson('editor_apply_changes', {
    module_id, expected_revision:revision, operations:[{op:'put_record', collection:'notes', record:noteTemplate}],
  })).json

  // Deleting a record via editor_apply_changes requires user_confirmed: true.
  const deniedRecordDelete = await callJson('editor_apply_changes', {
    module_id, expected_revision:withNote.revision,
    operations:[{op:'delete_record', collection:'notes', id:noteTemplate.id}],
  })
  assert.equal(deniedRecordDelete.isError, true)
  assert.match(deniedRecordDelete.text, /手动确认/)

  // Removing a record via editor_replace_module also requires user_confirmed: true.
  const fullDoc = (await callJson('editor_read_module', {module_id})).json.document
  const deniedReplaceDelete = await callJson('editor_replace_module', {
    module_id, expected_revision:withNote.revision, document:{...fullDoc, notes:[]},
  })
  assert.equal(deniedReplaceDelete.isError, true)
  assert.match(deniedReplaceDelete.text, /手动确认/)

  const deletedRecord = await callJson('editor_apply_changes', {
    module_id, expected_revision:withNote.revision, user_confirmed:true,
    operations:[{op:'delete_record', collection:'notes', id:noteTemplate.id}],
  })
  assert.equal(deletedRecord.isError, false)

  // Deleting the module requires user_confirmed: true AND the exact full confirm_title.
  const deniedFlag = await callJson('editor_delete_module', {
    module_id, expected_revision:deletedRecord.json.revision, confirm_title:'MCP 待删模组', user_confirmed:false,
  })
  assert.equal(deniedFlag.isError, true)
  assert.match(deniedFlag.text, /手动确认/)

  const deniedTitle = await callJson('editor_delete_module', {
    module_id, expected_revision:deletedRecord.json.revision, confirm_title:'MCP 待删', user_confirmed:true,
  })
  assert.equal(deniedTitle.isError, true)
  assert.match(deniedTitle.text, /名称不匹配/)

  const deletedModule = await callJson('editor_delete_module', {
    module_id, expected_revision:deletedRecord.json.revision, confirm_title:'MCP 待删模组', user_confirmed:true,
  })
  assert.equal(deletedModule.isError, false)
  assert.equal(deletedModule.json.deleted, true)
  assert.deepEqual((await callJson('editor_list_modules', {})).json.modules, [])
})

test('MCP supports setting, reading, validating and clearing interactive object hotspots via editor_set_action_hotspot and editor_edit_storyboard', async t => {
  const modules = await mkdtemp(join(tmpdir(), 'nacha-mcp-hotspot-'))
  const workspace = createWorkspace({database:':memory:', modules}, new PdfFontCache(join(modules, 'fonts'), offlineFontResponse))
  const server = mcpSession(workspace, 'mcp:hotspot-check')
  const client = new Client({name:'fixture', version:'1'})
  const [incoming,outgoing] = InMemoryTransport.createLinkedPair()
  await server.connect(incoming)
  t.after(async () => {await client.close(); workspace.close(); await rm(modules, {recursive:true, force:true})})
  await client.connect(outgoing)

  const listed = (await client.listTools()).tools
  assert.ok(listed.some(tool => tool.name === 'editor_set_action_hotspot'))

  const callJson = async (name, args) => {
    const res = await client.callTool({name, arguments:args})
    return {isError:Boolean(res.isError), text:res.content[0].text, json:res.isError ? null : JSON.parse(res.content[0].text)}
  }

  const created = await callJson('editor_create_module', {title:'热区测试模组', location:'钟表匠书房'})
  const {module_id, revision, document} = created.json
  const locationId = document.entities[0].id
  const phase = (await callJson('editor_record_template', {collection:'phases', fields:{name:'第一幕'}})).json
  const clock = (await callJson('editor_record_template', {collection:'entities', fields:{kind:'object', name:'停止的座钟', initial:{location:locationId}}})).json
  const added = await callJson('editor_apply_changes', {
    module_id, expected_revision:revision,
    operations:[
      {op:'put_record', collection:'phases', record:phase},
      {op:'put_record', collection:'entities', record:clock},
    ],
  })
  assert.equal(added.isError, false)

  // Set hotspot directly by interactive object ID: auto-creates action, scopes visibility, reports missing scene image warning
  const placed = await callJson('editor_set_action_hotspot', {
    module_id, expected_revision:added.json.revision,
    object_id:clock.id, location_id:locationId,
    hotspot:{x:71, y:46}, label:'停止的座钟', body:'指针停在 11:45。',
  })
  assert.equal(placed.isError, false)
  assert.equal(placed.json.created, true)
  assert.deepEqual(placed.json.hotspot, {x:71, y:46})
  assert.deepEqual(placed.json.visibility, {predicate:'at', location:locationId})
  assert.ok(placed.json.warnings.some(w => w.includes('背景图')))

  // Read storyboard view includes hotspots and object operation hotspot
  const viewRead = await callJson('editor_read_storyboard_view', {module_id, phase_id:phase.id, at_minute:0})
  assert.equal(viewRead.isError, false)
  assert.deepEqual(viewRead.json.hotspots, [{
    id:placed.json.action_id, label:'停止的座钟', subject:clock.id, location:locationId, hotspot:{x:71, y:46},
  }])

  // Update hotspot via editor_edit_storyboard(action="hotspot") and verify safe-margin warning
  const moved = await callJson('editor_edit_storyboard', {
    view:viewRead.json.view, action:'hotspot', entity:clock.id, location:locationId, x:4, y:46,
  })
  assert.equal(moved.isError, false)
  assert.deepEqual(moved.json.hotspot, {x:4, y:46})
  assert.ok(moved.json.warnings.some(w => w.includes('安全边距')))

  // Clear hotspot via editor_edit_storyboard with x=null, y=null
  const reread = await callJson('editor_read_storyboard_view', {module_id, phase_id:phase.id, at_minute:0})
  const cleared = await callJson('editor_edit_storyboard', {
    view:reread.json.view, action:'hotspot', entity:placed.json.action_id, x:null, y:null,
  })
  assert.equal(cleared.isError, false)
  assert.equal(cleared.json.hotspot, null)

  // Rejects setting hotspot on a movement action
  const moveAction = (await callJson('editor_record_template', {
    collection:'actions',
    fields:{
      name:'离开书房', subject:locationId, visibility:{predicate:'at', location:locationId},
      plan:{format_version:1, steps:[{key:'step_1', label:'', branches:{automatic:{text:'离开', effects:[{op:'move', args:{destination:locationId}}]}}}]},
    },
  })).json
  const withMove = await callJson('editor_apply_changes', {
    module_id, expected_revision:cleared.json.revision,
    operations:[{op:'put_record', collection:'actions', record:moveAction}],
  })
  const deniedMove = await callJson('editor_set_action_hotspot', {
    module_id, expected_revision:withMove.json.revision,
    action_id:moveAction.id, location_id:locationId, hotspot:{x:50, y:50},
  })
  assert.equal(deniedMove.isError, true)
  assert.match(deniedMove.text, /移动类行动/)
})
