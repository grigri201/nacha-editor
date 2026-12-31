import assert from 'node:assert/strict'
import {AsyncLocalStorage} from 'node:async_hooks'
import {mkdtemp,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {test} from 'node:test'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js'
import {mcpSession} from '../../plugin/mcp.js'
import {createWorkspace} from '../server-ts/workspace.ts'
import {PdfFontCache} from '../server-ts/pdf-font-cache.ts'
import {pixel} from './fixtures/generated-image.ts'
import {syntheticPdf} from './fixtures/pdf.ts'
import {offlineFontResponse} from './fixtures/pdf-fonts.ts'

test('MCP negotiates tools and keeps external clients out of DSH desktop sessions', async t => {
  const context = new AsyncLocalStorage()
  const status = {description:'Read status', parameters:{type:'object',properties:{}},
    run:async () => ({content:[{type:'text',text:context.getStore().session}]})}
  const workspace = {context,tools:new Map([['editor_status',status], ['editor_import_asset',status], ['editor_get_panel_state',status]])}
  const server = mcpSession(workspace, 'mcp:synthetic')
  const client = new Client({name:'fixture',version:'1'})
  const [incoming,outgoing] = InMemoryTransport.createLinkedPair()
  await server.connect(incoming)
  t.after(() => client.close())
  await client.connect(outgoing)
  assert.deepEqual((await client.listTools()).tools.map(tool => tool.name), ['editor_status', 'editor_import_asset'])
  const result = await client.callTool({name:'editor_status',arguments:{}})
  assert.equal(result.content[0].text, 'mcp:synthetic')
  assert.equal((await client.callTool({name:'editor_import_asset',arguments:{}})).isError, undefined)
  assert.equal((await client.callTool({name:'editor_get_panel_state',arguments:{}})).isError, true)
})

test('MCP advertises saved storyboard snapshots while DSH retains live views', async t => {
  const modules = await mkdtemp(join(tmpdir(), 'nacha-mcp-views-'))
  const workspace = createWorkspace({database:':memory:', modules}, new PdfFontCache(join(modules, 'fonts'), offlineFontResponse))
  const server = mcpSession(workspace, 'mcp:views')
  const client = new Client({name:'fixture', version:'1'})
  const [incoming,outgoing] = InMemoryTransport.createLinkedPair()
  await server.connect(incoming)
  t.after(async () => {await client.close(); workspace.close(); await rm(modules, {recursive:true, force:true})})
  await client.connect(outgoing)

  const listed = new Map((await client.listTools()).tools.map(tool => [tool.name,tool]))
  const read = listed.get('editor_read_storyboard_view')
  assert.ok(read.inputSchema.required?.includes('module_id'))
  assert.ok(!('panel_id' in read.inputSchema.properties))
  assert.doesNotMatch(read.description, /panel_id/)
  for (const name of ['editor_edit_storyboard', 'editor_apply_storyboard_image']) {
    const view = listed.get(name).inputSchema.properties.view
    assert.ok(view.required?.includes('module_id'))
    assert.ok(view.required?.includes('expected_revision'))
    assert.ok(!('panel_id' in view.properties))
  }

  const live = {panel_id:'d8cf80a2-8977-48cf-9abb-76f34f09ba80'}
  const denied = await client.callTool({name:read.name, arguments:live})
  assert.equal(denied.isError, true)
  assert.ok(workspace.tools.get(read.name).parameters.properties.panel_id)

  const call = async (name, args) => {
    const result = await client.callTool({name,arguments:args})
    assert.ok(!result.isError, result.content[0].text)
    return JSON.parse(result.content[0].text)
  }
  const {module_id} = await call('editor_create_module', {title:'快照测试'})
  const start = await call(read.name, {module_id})
  const {phase} = await call('editor_edit_storyboard', {view:start.view,action:'phase',text:'开场'})
  const cursor = {module_id,phase_id:phase,at_minute:2}
  const {view} = await call(read.name, cursor)
  await call('editor_edit_storyboard', {view,action:'marker',text:'抵达'})
  const stale = await client.callTool({name:'editor_edit_storyboard',arguments:{view,action:'marker',text:'过期'}})
  assert.equal(stale.isError, true)
  assert.match(stale.content[0].text, /409/)
  const saved = await call(read.name, cursor)
  assert.equal(saved.markers[0].name, '抵达')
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

test('MCP supports uploading local assets via editor_import_asset and editor_apply_storyboard_image', async t => {
  const root = await mkdtemp(join(tmpdir(), 'nacha-mcp-upload-'))
  const modules = join(root, 'modules')
  const workspace = createWorkspace({database:':memory:', modules}, new PdfFontCache(join(root, 'fonts'), offlineFontResponse))
  const server = mcpSession(workspace, 'mcp:upload-check')
  const client = new Client({name:'fixture', version:'1'})
  const [incoming,outgoing] = InMemoryTransport.createLinkedPair()
  await server.connect(incoming)
  t.after(async () => {await client.close(); workspace.close(); await rm(root, {recursive:true, force:true})})
  await client.connect(outgoing)

  const listed = (await client.listTools()).tools.map(tool => tool.name)
  assert.ok(listed.includes('editor_import_asset'))
  assert.ok(listed.includes('editor_apply_storyboard_image'))
  assert.ok(!listed.includes('editor_get_panel_state'))

  const callJson = async (name, args) => {
    const res = await client.callTool({name, arguments:args})
    return {isError:Boolean(res.isError), content:res.content, text:res.content[0].text, json:res.isError ? null : JSON.parse(res.content[0].text)}
  }

  const created = await callJson('editor_create_module', {title:'MCP 上传测试模组', location:'旧码头'})
  assert.equal(created.isError, false)
  const {module_id} = created.json
  let revision = created.json.revision

  // Prepare local fixture files outside the managed modules directory.
  const imgPath = join(root, 'dock.png')
  const gifPath = join(root, 'scene.gif')
  const pdfPath = join(root, 'handout.pdf')
  const secretPath = join(root, 'secret.txt')
  const tinyGif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64')
  await writeFile(imgPath, pixel)
  await writeFile(gifPath, tinyGif)
  await writeFile(pdfPath, syntheticPdf())
  await writeFile(secretPath, 'top-secret-plain-text')

  // Reject relative path, missing file, directory, and unsupported file type.
  const relErr = await callJson('editor_import_asset', {module_id, expected_revision:revision, path:'dock.png'})
  assert.equal(relErr.isError, true)
  assert.match(relErr.text, /绝对文件路径/)

  const missingErr = await callJson('editor_import_asset', {module_id, expected_revision:revision, path:join(root, 'missing.png')})
  assert.equal(missingErr.isError, true)
  assert.match(missingErr.text, /找不到/)

  const dirErr = await callJson('editor_import_asset', {module_id, expected_revision:revision, path:root})
  assert.equal(dirErr.isError, true)
  assert.match(dirErr.text, /普通文件/)

  const unsupportedErr = await callJson('editor_import_asset', {module_id, expected_revision:revision, path:secretPath})
  assert.equal(unsupportedErr.isError, true)
  assert.match(unsupportedErr.text, /PDF|PNG/)
  assert.doesNotMatch(unsupportedErr.text, /top-secret-plain-text/)

  // Import a PDF via editor_import_asset and read back extracted text.
  const importedPdf = await callJson('editor_import_asset', {module_id, expected_revision:revision, path:pdfPath, name:'线索档案.pdf'})
  assert.equal(importedPdf.isError, false)
  assert.equal(importedPdf.json.asset.name, '线索档案.pdf')
  assert.equal(importedPdf.json.asset.mime, 'application/pdf')
  revision = importedPdf.json.revision
  const pdfPage = await callJson('editor_read_asset', {module_id, asset_id:importedPdf.json.asset.id})
  assert.equal(pdfPage.isError, false)
  assert.match(pdfPage.text, /Synthetic PDF text/)

  // Import an image via editor_import_asset and read it back with inline image content.
  const importedImg = await callJson('editor_import_asset', {module_id, expected_revision:revision, path:imgPath})
  assert.equal(importedImg.isError, false)
  assert.equal(importedImg.json.asset.mime, 'image/png')
  revision = importedImg.json.revision
  const readImg = await callJson('editor_read_asset', {module_id, asset_id:importedImg.json.asset.id})
  assert.equal(readImg.isError, false)
  assert.equal(readImg.content[1]?.type, 'image')
  assert.equal(readImg.content[1]?.mimeType, 'image/png')

  // Apply a brand-new local image directly via editor_apply_storyboard_image using path.
  const targets = await callJson('editor_read_storyboard_view', {module_id, purpose:'location'})
  assert.equal(targets.isError, false)
  assert.equal(targets.json.targets.length, 1)
  const applied = await callJson('editor_apply_storyboard_image', {
    view:targets.json.view,
    target:targets.json.targets[0].target,
    path:gifPath,
  })
  assert.equal(applied.isError, false)
  assert.equal(applied.json.file_name, 'scene.gif')
  assert.notEqual(applied.json.asset_id, importedImg.json.asset.id)
  const updatedDoc = (await callJson('editor_read_module', {module_id})).json.document
  const dock = updatedDoc.entities.find(entity => entity.kind === 'location')
  assert.equal(dock.scene_image_asset, applied.json.asset_id)
  assert.equal(updatedDoc.assets.length, 3)

  // Enforce upload size limit in MCP readFile scope.
  const limitContext = new AsyncLocalStorage()
  const readWithLimit = {description:'Read file with limit', parameters:{type:'object', properties:{path:{type:'string'}, limit:{type:'number'}}},
    run:async ({path, limit}) => ({content:[{type:'text', text:String((await limitContext.getStore().readFile(path, limit)).length)}]})}
  const limitServer = mcpSession({context:limitContext, tools:new Map([['read_limit', readWithLimit]])}, 'mcp:limit')
  const limitClient = new Client({name:'fixture', version:'1'})
  const [limitIn, limitOut] = InMemoryTransport.createLinkedPair()
  await limitServer.connect(limitIn)
  t.after(() => limitClient.close())
  await limitClient.connect(limitOut)
  const overLimit = await limitClient.callTool({name:'read_limit', arguments:{path:imgPath, limit:4}})
  assert.equal(overLimit.isError, true)
  assert.match(overLimit.content[0].text, /上传上限/)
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
