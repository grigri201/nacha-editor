import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,writeFile,readFile,stat,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {JSDOM} from 'jsdom'
import React, {act} from 'react'
import {BoardChannel} from '../../plugin/channel.js'
import {apply as registerPreset} from '../../plugin/preset.js'
import {apply as installInstructions} from '../../plugin/instructions.js'
import {dshWorkspace} from './fixtures/dsh-workspace.mjs'
import {helpSuggestions} from '../src/help-suggestions.ts'
import {storyboardFixture} from './fixtures/storyboard.ts'
import App from '../src/App.tsx'

test('help prompts follow the selected session, draft and focus without submitting the composer', async t => {
  const {get,host,mount,toggle,change,select,frameMessage,window} = await dshWorkspace(t)
  host.catalog.byId.alpha.blank = true
  await mount()
  await toggle()
  const buttons = () => [...window.document.querySelectorAll('.trpg-suggestions button')]
  const show = (draft, selected = '') => frameMessage({type:'page',page:draft ? 'storyboard' : 'home',
    suggestions:helpSuggestions([],draft,{page:'storyboard',selected})})
  const doc = storyboardFixture()
  const actor = doc.entities.find(e => e.kind === 'actor')
  await show(doc,actor.id)
  assert.deepEqual(buttons().map(b => b.textContent),['现在我们应该做什么？'])
  await act(async () => buttons()[0].click())
  assert.match(get('textarea').value,/Nacha help/)
  await change(() => {
    const byId = {...host.catalog.byId,alpha:{...host.catalog.byId.alpha,blank:false}}
    host.catalog = {...host.catalog,byId}
  })
  assert.ok(buttons().every(b => b.textContent.includes(actor.name)))
  await show(doc)
  assert.ok(buttons().some(b => b.textContent.includes('排练')))
  await show({...doc,storyboard_cues:[]})
  assert.ok(buttons().some(b => b.textContent.includes('先做什么')))
  const place = doc.entities.find(e => e.kind === 'location')
  const item = doc.entities.find(e => e.kind === 'item')
  await show(doc, place.id)
  assert.ok(buttons().every(b => !b.textContent.includes('热区')))
  const withSceneImage = {
    ...doc,
    entities: doc.entities.map(e => e.id === place.id ? {...e, scene_image_asset:'scene-img-1'} : e.id === item.id ? {...e, initial:{...e.initial, location:place.id}} : e),
  }
  await show(withSceneImage, place.id)
  assert.ok(buttons().some(b => b.textContent === `为「${place.name}」的背景图摆放交互热区坐标`))
  await show(withSceneImage, item.id)
  assert.ok(buttons().some(b => b.textContent === `把「${item.name}」标注在场景背景图的什么位置？`))
  await select('beta')
  assert.equal(get('textarea').value,'')
  await show(undefined)
  assert.ok(buttons().some(b => b.textContent.includes('原稿')))
  assert.ok(buttons().every(b => !b.textContent.includes(actor.name)))
})

test('the storyboard preset keeps the standard composition and appends instructions in its own scope', async () => {
  const plugins = [
    {name:'@deepseek-ai/dsh-persona', config:{prefix:'Original {{model}}', suffix:'Existing instructions'}},
    {name:'fixture-tool', disabled:{__jsExpr:'condition'}},
  ]
  const options = {name:'@deepseek-ai/dsh-agent-preset', config:{id:'standard', plugins}}
  const instructions = '附加规则一\n附加规则二'
  let preset, section
  const dispose = () => {}
  assert.equal(await registerPreset({
    loader:{entries:() => [{options}]},
    agentPresets:{register:async value => {preset = value; return dispose}},
  }, {instructions}), dispose)
  assert.equal(preset.id, 'solo-trpg-storyboard')
  assert.ok(preset.description.trim())
  assert.equal(plugins.length, 2)
  assert.deepEqual(preset.plugins.slice(0,-1), plugins)
  assert.notEqual(preset.plugins[0].config, plugins[0].config)
  const added = preset.plugins.at(-1)
  assert.equal(added.name, 'nacha/instructions')
  installInstructions({systemPrompt:{
    getSectionOrder:key => {assert.equal(key,'DEPLOYMENT_PERSONA_SUFFIX'); return 10200},
    section:value => {section = value},
  }}, added.config)
  const guide = await readFile(new URL('../../plugin/preset-guide.md', import.meta.url), 'utf8')
  assert.equal(section.text, instructions + '\n\n' + guide.trimEnd())
  assert.ok(section.order > 10200)
  assert.ok(!section.complete)
})

test('chat pets follow the DSH session and keep a completed run unread until inspected', async testContext => {
  const {window,get,mount,publish,select,toggle} = await dshWorkspace(testContext)
  function check(state, pet='quill') {
    assert.equal(get('.trpg-chat').dataset.state, state)
    assert.equal(get('.trpg-chat').dataset.pet, pet)
    assert.equal(Boolean(get('.trpg-quill')), pet === 'quill')
    assert.equal(Boolean(get('.trpg-quill-ink')), pet === 'quill' && state === 'writing')
    assert.equal(Boolean(get('.trpg-quill-alert')), pet === 'quill' && state === 'attention')
    if (pet === 'blue-whale' && state === 'writing') {
      assert.ok(get('.trpg-whale img').getAttribute('src').endsWith('/'+state+'.avif'))
      assert.ok(get('.trpg-whale source').srcset.endsWith(state+'-still.avif'))
    } else if (pet === 'blue-whale') {
      const sprite = get('.trpg-whale-cels')
      assert.equal(sprite.dataset.clip, state)
      const pause = parseFloat(sprite.style.getPropertyValue('--trpg-pause'))
      assert.ok(pause >= 20000 && pause <= 30000)
    }
    assert.equal(get('.trpg-chat-toggle').textContent, '')
    assert.equal(get('.trpg-chat-toggle').hasAttribute('title'), false)
  }
  await mount()
  assert.ok(get('.trpg-chat-body').hidden)
  check('idle','blue-whale')
  async function finishCycle(nextRandom, expectedDelay) {
    const sprite = get('.trpg-whale-cels')
    const random = testContext.mock.method(Math,'random',() => nextRandom)
    try {
      await act(async () => sprite.dispatchEvent(new window.Event('animationend',{bubbles:true})))
    } finally { random.mock.restore() }
    const next = get('.trpg-whale-cels')
    assert.notEqual(next,sprite)
    assert.equal(next.style.getPropertyValue('--trpg-pause'),expectedDelay+'ms')
  }
  await finishCycle(0,20000)
  await finishCycle(0.99999,30000)
  await publish('alpha', {running:true})
  check('writing','blue-whale')
  assert.equal(get('.trpg-whale-cels'),null)
  await publish('alpha', {running:true, pendingInteraction:{key:'confirm'}})
  check('attention','blue-whale')
  await finishCycle(0.5,25000)
  window.localStorage.setItem('solo-trpg-storyboard.pet','quill')
  await act(async () => window.dispatchEvent(new window.MessageEvent('message', {
    origin:window.location.origin, source:get('iframe').contentWindow,
    data:{channel:'solo-trpg-storyboard', type:'page', page:'storyboard', pet:'quill'},
  })))
  check('attention')
  await publish('alpha', {running:false})
  await toggle()
  await toggle()
  check('idle')
  await publish('beta', {running:true})
  check('idle')
  await publish('alpha', {running:true})
  check('writing')
  await publish('alpha', {running:true, pendingInteraction:{key:'confirm'}})
  check('attention')
  await toggle()
  assert.equal(get('.trpg-chat-body').hidden, false)
  check('attention')
  get('textarea').value = '草稿'
  await toggle()
  await publish('alpha', {running:true})
  check('writing')
  await publish('alpha', {running:false, completionUnread:false})
  check('attention')
  // The workspace has a sidebar offset. Dragging a reminder must not mark it read.
  const chat = get('.trpg-chat'), handle = get('.trpg-chat-toggle')
  get('.trpg-workspace').getBoundingClientRect = () => ({left:150, top:40, width:852, height:652})
  chat.getBoundingClientRect = () => ({left:930, top:610, width:52, height:52})
  handle.setPointerCapture = () => {}
  const point = (type, x, y) => act(async () => handle.dispatchEvent(new window.PointerEvent(type, {
    bubbles:true, pointerId:1, isPrimary:true, button:0, clientX:x, clientY:y,
  })))
  const pointerClick = () => act(async () => handle.dispatchEvent(new window.MouseEvent('click', {bubbles:true, detail:1})))
  await point('pointerdown',940,620)
  await point('pointermove',360,350)
  assert.equal(chat.style.left,'25%')
  assert.equal(chat.style.top,'50%')
  await point('pointerup',360,350)
  await pointerClick()
  assert.ok(get('.trpg-chat-body').hidden)
  check('attention')
  await point('pointerdown',940,620)
  await point('pointermove',-20,900)
  assert.equal(chat.style.left,'0%')
  assert.equal(chat.style.top,'100%')
  await point('pointercancel',-20,900)
  assert.equal(chat.style.left,'25%')
  await point('pointerdown',940,620)
  await point('pointerup',942,621)
  await pointerClick()
  assert.equal(get('.trpg-chat-body').hidden,false)
  check('idle')
  assert.equal(get('textarea').value, '草稿')
  await publish('alpha', {running:true})
  await select('beta')
  check('writing')
  assert.equal(get('.trpg-chat').style.left,'25%')
  assert.equal(get('.trpg-chat').style.top,'50%')
  await publish('alpha', {running:false})
  await select('alpha')
  check('attention')
  await act(async () => get('.trpg-chat-body').dispatchEvent(new window.WheelEvent('wheel', {deltaY:60, bubbles:true})))
  check('idle')
  await publish('alpha', {running:true})
  await publish('alpha', {running:false, completionUnread:true})
  check('attention')
  await act(async () => get('.trpg-chat-body').dispatchEvent(new window.WheelEvent('wheel', {deltaY:60, bubbles:true})))
  check('idle')
  await select('beta')
  await select('alpha')
  check('idle')
  let seatAvailable = false
  Object.defineProperty(window.navigator,'locks',{value:{
    request:async (name, options, use) => {
      assert.equal(name,'solo-trpg-storyboard?session=shared')
      assert.equal(options.ifAvailable,true)
      return use(seatAvailable ? {name} : null)
    },
  }})
  const frame = get('iframe')
  await select('shared')
  assert.equal(frame.hidden,true)
  assert.equal(get('textarea'),null)
  assert.match(get('[role="alert"]').textContent,/另一个窗口/)
  seatAvailable = true
  await act(async () => get('[role="alert"] button').click())
  assert.equal(get('iframe'),frame)
  assert.equal(frame.hidden,false)
  assert.equal(get('textarea').dataset.session,'shared')
  assert.equal(get('[role="alert"]'),null)
})

test('the chat pet keeps writing while the selected session has running subagents', async t => {
  const {get,host,mount,publish,select,toggle,change} = await dshWorkspace(t)
  const {byId} = host.catalog
  byId.alpha.running = false
  byId.beta.running = false
  byId.shared.origin = 'subagent'
  byId.shared.running = true
  const children = {values:{subagentCatalog:[{id:'shared'}, {id:'second-child'}]}}
  const state = () => get('.trpg-chat').dataset.state
  await mount()
  assert.equal(state(),'idle')
  // A child can already be running when its parent's catalog projection arrives.
  await change(() => {host.catalog = {...host.catalog, projectionsBySession:{alpha:children}}})
  assert.equal(state(),'writing')
  assert.ok(get('.trpg-whale img').src.endsWith('/writing.avif'))
  await toggle()
  await select('beta')
  assert.equal(state(),'idle')
  await select('alpha')
  assert.equal(state(),'writing')
  await toggle()
  await publish('alpha',{running:true})
  await publish('alpha',{running:false, completionUnread:true})
  assert.equal(state(),'writing')
  await publish('alpha',{running:false, pendingInteraction:{kind:'question'}})
  assert.equal(state(),'attention')
  await publish('alpha',{running:false})
  await publish('second-child',{running:true})
  // A live stop overrides the older running catalog row.
  await publish('shared',{running:false})
  assert.equal(state(),'writing')
  await publish('second-child',{running:false})
  assert.equal(state(),'attention')
  await toggle()
  assert.equal(state(),'idle')
})

test('the picker puts only its selected blank first and shows it in history after the first prompt', async t => {
  const {window,get,host,mount,toggle,change} = await dshWorkspace(t,['main','history','saved'])
  host.catalog.byId.main.blank = true
  host.catalog.byId.history.title = '   '
  host.catalog.byId.saved.blank = true
  window.localStorage.setItem('solo-trpg-storyboard.session','saved')
  await mount()
  await toggle()
  const options = () => Array.from(get('select').options, option => [option.value,option.textContent])
  assert.equal(get('select').value,'saved')
  assert.deepEqual(options(),[['saved','新会话'],['history','未命名']])
  await change(() => {
    const saved = {...host.catalog.byId.saved, blank:false, title:'  第一条消息  '}
    host.catalog = {...host.catalog, byId:{...host.catalog.byId, saved}}
  })
  assert.equal(get('select').value,'saved')
  assert.deepEqual(options(),[['history','未命名'],['saved','第一条消息']])
})

test('storyboard creates a distinct scoped chat, restores the selection and keeps the same live board', async t => {
  const {window,get,host,held,streams,mount,leave,select,toggle,frameMessage,change} = await dshWorkspace(t)
  Object.assign(host.catalog.byId.alpha,{blank:true, displayTitle:'useless news'})
  host.catalog.byId.beta.title = '先前的对话'
  host.catalog.byId.shared.origin = 'subagent'
  const replies = []
  t.mock.method(globalThis,'fetch',async (path,init) => {
    replies.push([path,JSON.parse(init.body).id])
    return new Response(null,{status:200})
  })
  await mount()
  await toggle()
  const picker = () => get('select[aria-label="选择会话"]')
  const newChat = () => get('.trpg-chat-sessions button')
  assert.equal(picker().value,'alpha')
  assert.deepEqual(Array.from(picker().options,o => o.value),['alpha','beta'])
  assert.equal(picker().selectedOptions[0].textContent,'新会话')
  assert.equal(newChat().disabled,true)
  await change(() => {
    const alpha = {...host.catalog.byId.alpha, projectionValues:{agentPreset:'standard'}}
    host.catalog = {...host.catalog, byId:{...host.catalog.byId, alpha}}
  })
  assert.equal(newChat().disabled,false)
  assert.equal(picker().options[1].textContent,'先前的对话')
  await select('beta')
  assert.deepEqual(Array.from(picker().options,o => o.value),['beta'])
  assert.equal(newChat().disabled,false)
  const oldInput = get('textarea')
  oldInput.value = '留在旧会话的草稿'
  await act(async () => oldInput.dispatchEvent(new window.Event('input',{bubbles:true})))
  const frame = get('iframe'), oldStream = streams.at(-1), calls = []
  frame.contentWindow.postMessage = message => calls.push(message.call.id)
  await frameMessage({type:'page',page:'storyboard'})
  await frameMessage({type:'ready'})
  function call(stream,id) {stream.onmessage({data:JSON.stringify({id,method:'read',args:{}})})}
  call(oldStream,'from-beta')

  let complete
  const requests = []
  host.create = options => {requests.push(options); return new Promise(resolve => {complete = resolve})}
  await act(async () => {newChat().click(); newChat().click()})
  assert.equal(newChat().disabled,true)
  assert.deepEqual(requests,[{workspaceId:'project',agentPreset:'solo-trpg-storyboard'}])
  assert.equal(get('textarea'),oldInput)
  await act(async () => complete(host.add('fresh')))
  assert.equal(picker().value,'fresh')
  assert.equal(picker().selectedOptions[0].textContent,'新会话')
  assert.equal(newChat().disabled,true)
  await change(() => {
    host.catalog = {...host.catalog, projectionsBySession:{fresh:{values:{agentPreset:'solo-trpg-storyboard'}}}}
  })
  assert.equal(newChat().disabled,true)
  await act(async () => newChat().click())
  assert.equal(requests.length,1)
  assert.equal(get('textarea').dataset.session,'fresh')
  assert.equal(get('textarea').value,'')
  assert.equal(get('.trpg-chat-body').hidden,false)
  assert.equal(get('iframe'),frame)
  assert.equal(get('.trpg-workspace').dataset.page,'storyboard')
  assert.equal(oldStream.closed,true)
  assert.deepEqual([...held],['fresh'])
  assert.equal(streams.at(-1).id,'fresh')
  call(oldStream,'after-close')
  call(streams.at(-1),'from-fresh')
  await frameMessage({type:'reply',result:{id:'from-beta',value:'old'}})
  await frameMessage({type:'reply',result:{id:'from-fresh',value:'new'}})
  assert.deepEqual(calls,['from-beta','from-fresh'])
  assert.deepEqual(replies,[['/solo-trpg-storyboard/reply?session=fresh','from-fresh']])

  await select('beta')
  assert.equal(get('textarea').value,'留在旧会话的草稿')
  await change(() => host.add('more-recent'))
  await toggle()
  await toggle()
  assert.equal(picker().value,'beta')
  await leave()
  assert.equal(held.size,0)
  window.sessionStorage.clear()
  await mount()
  await toggle()
  assert.equal(picker().value,'beta')
  assert.equal(get('textarea').dataset.session,'beta')
})

test('empty and stale selections can create a chat, and a failed or superseded create preserves the chosen one', async t => {
  const {window,get,host,held,streams,mount,toggle,select,change} = await dshWorkspace(t,[])
  window.localStorage.setItem('solo-trpg-storyboard.session','missing')
  host.add('unselected-blank')
  host.catalog.phase = 'pending'
  await mount()
  await toggle()
  const create = () => act(async () => get('.trpg-chat-sessions button').click())
  assert.equal(get('.trpg-chat-sessions button').disabled,true)
  await change(() => {host.catalog = {...host.catalog,phase:'ready'}})
  assert.equal(get('select').value,'')
  assert.equal(get('select').disabled,true)
  assert.equal(streams.length,0)
  assert.ok(get('iframe'))
  host.create = async options => {assert.deepEqual(options,{agentPreset:'solo-trpg-storyboard'}); return host.add('first')}
  await create()
  assert.equal(get('textarea').dataset.session,'first')
  const composer = get('textarea')
  assert.equal(get('.trpg-chat-sessions button').disabled,true)
  await change(() => {
    const first = {...host.catalog.byId.first, blank:false, title:'已发送第一条消息'}
    host.catalog = {...host.catalog, byId:{...host.catalog.byId, first}}
  })
  assert.equal(get('select').selectedOptions[0].textContent,'已发送第一条消息')
  assert.equal(get('.trpg-chat-sessions button').disabled,false)
  host.create = async options => {assert.deepEqual(options,{cwd:'/synthetic',agentPreset:'solo-trpg-storyboard'}); throw Error('offline')}
  await create()
  assert.match(get('[role="alert"]').textContent,/新建会话失败.*offline/)
  assert.equal(get('textarea'),composer)
  assert.equal(get('.trpg-chat-sessions button').disabled,false)

  await change(() => {host.add('older',{blank:false}); host.add('archived',{blank:false}); host.workspaces = {...host.workspaces,archivedSessionIds:['archived']}})
  assert.equal(get('select option[value="archived"]'),null)
  let complete
  host.create = () => new Promise(resolve => {complete = resolve})
  await create()
  await select('older')
  await act(async () => complete(host.add('late')))
  assert.equal(get('select').value,'older')
  assert.equal(get('select option[value="late"]'),null)
  assert.deepEqual([...held],['older'])
  assert.equal(get('[role="alert"]'),null)
  await change(() => {host.workspaces = {...host.workspaces,archivedSessionIds:['archived','older']}})
  assert.equal(held.size,0)
  assert.equal(get('textarea'),null)
  assert.equal(get('select').value,'')
  await select('first')
  assert.equal(get('textarea').dataset.session,'first')
})

test('session disconnect rejects outstanding calls and late replies cannot reach the next panel', async () => {
  const channel = new BoardChannel()
  let call
  const detach = channel.attach('a', 'first', value => {call = value})
  assert.throws(() => channel.attach('a', 'other', () => {}))
  const signal = new AbortController().signal
  const result = channel.call('a', 'read', {}, signal)
  await assert.rejects(channel.call('b', 'read', {}, signal), /打开/)
  assert.equal(channel.reply('b', 'first', call.id, {}), false)
  assert.equal(channel.reply('a', 'other', call.id, {}), false)
  detach()
  await assert.rejects(result, /关闭/)
  channel.attach('a', 'second', value => {call = value})
  assert.equal(channel.reply('a', 'second', call.id, {}), false)
  const next = channel.call('a', 'read', {}, signal)
  assert.equal(channel.reply('a', 'first', call.id, {}), false)
  assert.equal(channel.reply('a', 'second', call.id, {value:'ok'}), true)
  assert.equal(await next,'ok')
})

test('the session routes a newly saved draft to its home frame before storyboard tools are ready', async t => {
  const {get,streams,mount,frameMessage} = await dshWorkspace(t)
  const replies = []
  t.mock.method(globalThis,'fetch',async (path,init) => {
    replies.push([path,JSON.parse(init.body)])
    return new Response(null,{status:200})
  })
  await mount()
  const forwarded = []
  get('iframe').contentWindow.postMessage = msg => forwarded.push(msg)
  const call = {id:'open',method:'open_created_module',args:{module_id:'saved'}}
  const dispatch = () => streams.at(-1).onmessage({data:JSON.stringify(call)})
  await frameMessage({type:'page',page:'home'})
  dispatch()
  assert.deepEqual(forwarded,[{channel:'solo-trpg-storyboard',type:'open_created_module',call}])
  await frameMessage({type:'reply',result:{id:'open',value:{opened:true}}})
  await frameMessage({type:'page',page:'storyboard'})
  dispatch()
  assert.equal(forwarded.length,1)
  assert.deepEqual(replies.map(([path,r]) => [path,r.value.opened]),[
    ['/solo-trpg-storyboard/reply?session=alpha',true],['/solo-trpg-storyboard/reply?session=alpha',false],
  ])
})

test('DSH panel only serves packaged resources and refuses a standalone document', async () => {
  const {servePanel} = await import('../../plugin/panel-host.js')
  const req = {method:'GET', headers:{'sec-fetch-dest':'document'}}
  const res = {writeHead(status) {this.status=status; return this}, end() {}}
  for (const path of ['index.html','modules/example/storyboard','assets/../index.js','index.js']) {
    assert.equal(await servePanel(path,req,res),false)
  }
  assert.equal(await servePanel('panel.html',req,res),true)
  assert.equal(res.status,403)
})

test('DSH route auth uses connection.requestRejection on 0.2.2 and switches to webServer.register auth on 0.2.3', async () => {
  const {inject, registerStoryboardRoute} = await import('../../plugin/index.js')
  const manifest = JSON.parse(await readFile(new URL('../../plugin/package.json', import.meta.url), 'utf8'))
  assert.equal(manifest.engines.dsh, '>=0.2.2')
  assert.ok(inject.includes('webServer'))
  assert.ok(inject.includes('connection'))
  assert.ok(!inject.includes('connection.authentication'))

  const callRoute = async (route, headers, peer) => {
    const req = {method:'GET', url:'/solo-trpg-storyboard/mcp-status', headers}
    let status, body = ''
    const res = {
      headersSent:false, destroyed:false,
      writeHead(code) {status = code; this.headersSent = true; return this},
      end(chunk = '') {body += chunk},
    }
    await route.handler(req, res, peer)
    return {status, body: body ? JSON.parse(body) : null}
  }
  const deps = () => ({
    channel: new BoardChannel(),
    workspace: {fetch: async () => new Response(null, {status:404})},
    mcp: {status: () => ({state:'off'})},
    streams: new Set(),
  })
  const baseHeaders = {host:'127.0.0.1:4321', origin:'http://127.0.0.1:4321', 'sec-fetch-site':'same-origin'}

  // 1. DSH 0.2.2: no connection.authentication, uses connection.requestRejection
  {
    let registered, rejection = undefined, seen = 0
    const ctx = {
      webServer: {protocol:'http:', port:4321, register(route) {registered = route; return () => {}}},
      connection: {requestRejection() {seen++; return rejection}},
      tools: {get: () => undefined},
      get: () => undefined,
    }
    registerStoryboardRoute(ctx, deps())
    assert.equal(registered.kind, 'prefix')
    assert.equal(registered.path, '/solo-trpg-storyboard')
    assert.equal('auth' in registered, false)
    assert.equal((await callRoute(registered, {...baseHeaders, cookie:'dsh-auth-abc=1'})).status, 200)
    assert.equal(seen, 1)
    rejection = 401
    assert.equal((await callRoute(registered, baseHeaders)).status, 401)
    rejection = 403
    assert.equal((await callRoute(registered, baseHeaders)).status, 403)
    const beforeBadOrigin = seen
    assert.equal((await callRoute(registered, {...baseHeaders, origin:'https://evil.example'})).status, 403)
    assert.equal(seen, beforeBadOrigin)
  }

  // 2. DSH 0.2.3: connection.authentication available, switches to webServer.register({auth: 'required'})
  {
    let registered, legacyCalled = 0
    const desktopPeer = {id:'desktop-peer'}
    const auth = {
      authenticate({headers}) {
        return headers.cookie === 'dsh-desktop-session=valid_token-1' ? {peer: desktopPeer} : {rejection: 401}
      },
    }
    const ctx = {
      webServer: {protocol:'http:', port:4321, register(route) {registered = route; return () => {}}},
      connection: {requestRejection() {legacyCalled++; return undefined}},
      tools: {get: () => undefined},
      get: key => key === 'connection.authentication' ? auth : undefined,
    }
    registerStoryboardRoute(ctx, deps())
    assert.equal(registered.kind, 'prefix')
    assert.equal(registered.path, '/solo-trpg-storyboard')
    assert.equal(registered.auth, 'required')
    assert.equal((await callRoute(registered, {...baseHeaders, cookie:'dsh-desktop-session=valid_token-1'}, desktopPeer)).status, 200)
    assert.equal((await callRoute(registered, {...baseHeaders, cookie:'dsh-desktop-session=valid_token-1'}, undefined)).status, 403)
    assert.equal((await callRoute(registered, {...baseHeaders, cookie:'dsh-auth-abc=1'}, desktopPeer)).status, 403)
    assert.equal((await callRoute(registered, {...baseHeaders, cookie:'dsh-desktop-session=other'}, desktopPeer)).status, 403)
    assert.equal(legacyCalled, 0)
  }

  // 3. Unsupported host with neither auth mechanism fails closed
  {
    let registered
    const ctx = {
      webServer: {protocol:'http:', port:4321, register(route) {registered = route; return () => {}}},
      connection: {},
      tools: {get: () => undefined},
      get: () => undefined,
    }
    registerStoryboardRoute(ctx, deps())
    assert.equal((await callRoute(registered, baseHeaders)).status, 403)
  }
})

test('DSH route exposes server version header and authenticated restart-dsh endpoint', async () => {
  const {registerStoryboardRoute} = await import('../../plugin/index.js')
  const {forwardEditorApi} = await import('../../plugin/panel-host.js')
  const {detectDshDesktopTarget, createDshRestarter} = await import('../../plugin/restart-dsh.js')

  // Platform target detection & detached restarter
  assert.equal(detectDshDesktopTarget({connected:false, platform:'darwin', ppid:1234, execPath:'/Applications/DeepSeek Harness.app/Contents/Resources/node', exists:() => true}), null)
  assert.deepEqual(
    detectDshDesktopTarget({connected:true, platform:'darwin', ppid:1234, execPath:'/Applications/DeepSeek Harness.app/Contents/Resources/runtime/node/bin/node', exists:p => p === '/Applications/DeepSeek Harness.app'}),
    {platform:'darwin', ppid:1234, appPath:'/Applications/DeepSeek Harness.app'},
  )
  assert.deepEqual(
    detectDshDesktopTarget({
      connected:true, platform:'darwin', ppid:4321, execPath:'/usr/local/bin/node',
      execFile:() => '/Custom/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness\n',
      exists:p => p === '/Custom/DeepSeek Harness.app',
    }),
    {platform:'darwin', ppid:4321, appPath:'/Custom/DeepSeek Harness.app'},
  )
  assert.deepEqual(
    detectDshDesktopTarget({
      connected:true, platform:'win32', ppid:5678,
      execPath:'C:\\Users\\a\\AppData\\Local\\DeepSeek\\resources\\runtime\\node\\node.exe',
      exists:p => p.endsWith('DeepSeek Harness.exe'),
    }),
    {platform:'win32', ppid:5678, appPath:'C:\\Users\\a\\AppData\\Local\\DeepSeek/DeepSeek Harness.exe'},
  )

  const spawned = []
  let unreffed = 0
  let clock = 1000
  const restarter = createDshRestarter({
    detect: () => ({platform:'darwin', ppid:999, appPath:'/Applications/DeepSeek Harness.app'}),
    spawnProcess: (cmd, args, opts) => {
      spawned.push({cmd, args, opts})
      return {unref() {unreffed++}}
    },
    nodePath: '/path/to/node',
    now: () => clock,
  })
  assert.deepEqual(restarter(), {ok:true, restarting:true})
  assert.equal(spawned.length, 1)
  assert.equal(unreffed, 1)
  assert.equal(spawned[0].cmd, '/path/to/node')
  assert.equal(spawned[0].args[0], '-e')
  assert.deepEqual(spawned[0].args.slice(2), ['darwin', '999', '/Applications/DeepSeek Harness.app'])
  assert.equal(spawned[0].opts.detached, true)
  // Deduplicate repeated clicks within lock window
  assert.deepEqual(restarter(), {ok:true, restarting:true, alreadyInProgress:true})
  assert.equal(spawned.length, 1)
  clock += 31000
  assert.deepEqual(restarter(), {ok:true, restarting:true})
  assert.equal(spawned.length, 2)

  const unsupportedRestarter = createDshRestarter({detect: () => null})
  assert.equal(unsupportedRestarter().ok, false)
  assert.equal(unsupportedRestarter().supported, false)

  // Route version header + /version + /restart-dsh
  let registered
  let restartCalls = 0
  let restartResult = {ok:true, restarting:true}
  const desktopPeer = {id:'desktop-peer'}
  const auth = {authenticate: ({headers}) => headers.cookie === 'dsh-desktop-session=ok' ? {peer:desktopPeer} : {rejection:401}}
  const ctx = {
    webServer: {protocol:'http:', port:4321, register(route) {registered = route; return () => {}}},
    connection: {},
    tools: {get: () => undefined},
    get: key => key === 'connection.authentication' ? auth : undefined,
  }
  registerStoryboardRoute(ctx, {
    channel: new BoardChannel(),
    workspace: {version:'0.2.0+build123', fetch: async () => new Response(JSON.stringify({ok:true}), {status:200, headers:{'content-type':'application/json'}})},
    mcp: {status: () => ({state:'off'})},
    streams: new Set(),
    restartDsh: () => {restartCalls++; return restartResult},
  })
  const callRoute = async (method, path, peer = desktopPeer) => {
    const req = {method, url:'/solo-trpg-storyboard/' + path, headers:{host:'127.0.0.1:4321', origin:'http://127.0.0.1:4321', 'sec-fetch-site':'same-origin', cookie:'dsh-desktop-session=ok'}}
    let status, headers = {}, body = ''
    const res = {
      headersSent:false, destroyed:false,
      once() {}, off() {},
      writeHead(code, h = {}) {status = code; headers = h; this.headersSent = true; return this},
      end(chunk = '') {body += chunk},
    }
    await registered.handler(req, res, peer)
    return {status, headers, body: body ? JSON.parse(body) : null}
  }

  const ver = await callRoute('GET', 'version')
  assert.equal(ver.status, 200)
  assert.equal(ver.headers['x-nacha-version'], '0.2.0+build123')
  assert.deepEqual(ver.body, {version:'0.2.0+build123'})

  const getRestart = await callRoute('GET', 'restart-dsh')
  assert.equal(getRestart.status, 405)
  assert.equal(getRestart.headers.allow, 'POST')
  assert.equal(restartCalls, 0)

  const unauthRestart = await callRoute('POST', 'restart-dsh', null)
  assert.equal(unauthRestart.status, 403)
  assert.equal(restartCalls, 0)

  const postRestart = await callRoute('POST', 'restart-dsh')
  assert.equal(postRestart.status, 202)
  assert.equal(postRestart.headers['x-nacha-version'], '0.2.0+build123')
  assert.deepEqual(postRestart.body, {ok:true, restarting:true})
  assert.equal(restartCalls, 1)

  restartResult = {ok:false, supported:false, message:'请手动重启'}
  const failRestart = await callRoute('POST', 'restart-dsh')
  assert.equal(failRestart.status, 501)
  assert.equal(failRestart.body.ok, false)

  // forwardEditorApi forwards x-nacha-version and fills fallback when missing
  let forwardedHeaders
  const resMock = {
    once() {}, off() {},
    writeHead(_status, h) {forwardedHeaders = h},
    end() {},
  }
  await forwardEditorApi(async () => new Response(null, {status:204, headers:{'x-nacha-version':'0.2.0+upstream'}}), '/api/health', {method:'GET', headers:{}}, resMock, '0.2.0+fallback')
  assert.equal(forwardedHeaders['x-nacha-version'], '0.2.0+upstream')
  await forwardEditorApi(async () => new Response(null, {status:204}), '/api/health', {method:'GET', headers:{}}, resMock, '0.2.0+fallback')
  assert.equal(forwardedHeaders['x-nacha-version'], '0.2.0+fallback')
})

test('SSE events disable timeouts, send keepalives, recover half-open reconnects, and forward SSE headers', async () => {
  const {EventEmitter} = await import('node:events')
  const {registerStoryboardRoute} = await import('../../plugin/index.js')
  const {forwardEditorApi} = await import('../../plugin/panel-host.js')

  let registered
  const desktopPeer = {id:'desktop-peer'}
  const auth = {authenticate: ({headers}) => headers.cookie === 'dsh-desktop-session=ok' ? {peer:desktopPeer} : {rejection:401}}
  const ctx = {
    webServer: {protocol:'http:', port:4321, register(route) {registered = route; return () => {}}},
    connection: {},
    tools: {get: () => undefined},
    get: key => key === 'connection.authentication' ? auth : undefined,
  }
  const channel = new BoardChannel()
  const streams = new Set()
  registerStoryboardRoute(ctx, {
    channel,
    workspace: {fetch: async () => new Response(null, {status:404})},
    mcp: {status: () => ({state:'off'})},
    streams,
    heartbeatMs: 25,
  })

  function openEvents(query) {
    const reqTimeouts = [], resTimeouts = [], sockTimeouts = [], chunks = []
    let status, headers = {}, flushed = false, ended = false
    const req = {
      method:'GET',
      url:'/solo-trpg-storyboard/events?' + query,
      headers:{host:'127.0.0.1:4321', origin:'http://127.0.0.1:4321', 'sec-fetch-site':'same-origin', cookie:'dsh-desktop-session=ok'},
      setTimeout(ms) {reqTimeouts.push(ms)},
    }
    const res = Object.assign(new EventEmitter(), {
      headersSent:false, destroyed:false, writableEnded:false,
      socket:{setTimeout(ms) {sockTimeouts.push(ms)}},
      setTimeout(ms) {resTimeouts.push(ms)},
      flushHeaders() {flushed = true},
      writeHead(code, h = {}) {status = code; headers = h; this.headersSent = true; return this},
      write(chunk) {chunks.push(String(chunk)); return true},
      end(chunk = '') {
        if (chunk) chunks.push(String(chunk))
        ended = true
        this.writableEnded = true
        this.emit('finish')
        this.emit('close')
      },
    })
    return {
      run: () => registered.handler(req, res, desktopPeer),
      req, res, chunks,
      get status() {return status},
      get headers() {return headers},
      get flushed() {return flushed},
      get ended() {return ended},
      reqTimeouts, resTimeouts, sockTimeouts,
    }
  }

  const first = openEvents('session=alpha&client=win-1')
  await first.run()
  assert.equal(first.status, 200)
  assert.equal(first.headers['content-type'], 'text/event-stream')
  assert.equal(first.headers['connection'], 'keep-alive')
  assert.equal(first.headers['x-accel-buffering'], 'no')
  assert.equal(first.flushed, true)
  assert.deepEqual(first.reqTimeouts, [0])
  assert.deepEqual(first.resTimeouts, [0])
  assert.deepEqual(first.sockTimeouts, [0])
  assert.match(first.chunks[0], /^retry: 1000\nevent: owner\ndata: [0-9a-f-]+\n\n$/)

  // Wait for at least one keepalive comment.
  await new Promise(resolve => setTimeout(resolve, 75))
  assert.ok(first.chunks.some(c => c === ': keepalive\n\n'))

  // A different window for the same session is still rejected as occupied.
  const other = openEvents('session=alpha&client=win-2')
  await other.run()
  assert.equal(other.ended, true)
  assert.equal(other.chunks.join(''), 'event: occupied\ndata: 1\n\n')
  assert.equal(channel.panels.has('alpha'), true)

  // Reconnect from the same window replaces a half-open connection cleanly.
  const reconnected = openEvents('session=alpha&client=win-1')
  await reconnected.run()
  assert.equal(first.ended, true)
  assert.equal(reconnected.ended, false)
  assert.match(reconnected.chunks[0], /^retry: 1000\nevent: owner\ndata: [0-9a-f-]+\n\n$/)
  assert.notEqual(reconnected.chunks[0], first.chunks[0])
  assert.equal(streams.size, 1)

  // An error on the response tears down the panel and stops heartbeats.
  reconnected.res.emit('error', new Error('ECONNRESET'))
  assert.equal(channel.panels.has('alpha'), false)
  assert.equal(streams.size, 0)
  const countAfterError = reconnected.chunks.length
  await new Promise(resolve => setTimeout(resolve, 60))
  assert.equal(reconnected.chunks.length, countAfterError)

  // forwardEditorApi disables timeouts and sets keep-alive headers for SSE responses.
  let sseHeaders, sseFlushed = false, sseReqTimeout, sseResTimeout, sseSockTimeout
  const sseRes = Object.assign(new EventEmitter(), {
    socket:{setTimeout(ms) {sseSockTimeout = ms}},
    setTimeout(ms) {sseResTimeout = ms},
    flushHeaders() {sseFlushed = true},
    writeHead(_status, h) {sseHeaders = h},
    end() {},
  })
  await forwardEditorApi(
    async () => new Response(null, {status:200, headers:{'content-type':'text/event-stream'}}),
    '/api/module-changes',
    {method:'GET', headers:{}, setTimeout(ms) {sseReqTimeout = ms}},
    sseRes,
  )
  assert.equal(sseFlushed, true)
  assert.equal(sseReqTimeout, 0)
  assert.equal(sseResTimeout, 0)
  assert.equal(sseSockTimeout, 0)
  assert.equal(sseHeaders['connection'], 'keep-alive')
  assert.equal(sseHeaders['x-accel-buffering'], 'no')
})

test('transient EventSource reconnects do not flash a banner, and persistent disconnects use a non-reflowing overlay', async t => {
  const {window, get, streams, mount, toggle} = await dshWorkspace(t)
  await mount()
  await toggle()
  const stream = streams.at(-1)
  assert.ok(stream.clientId && stream.clientId.length > 0)
  assert.equal(get('[role="alert"]'), null)
  const frame = get('iframe')
  assert.ok(frame)
  assert.equal(get('textarea').dataset.session, 'alpha')

  // Transient disconnect while EventSource is automatically reconnecting (CONNECTING):
  // no immediate alert banner and chat stays mounted if owner recovers quickly.
  stream.readyState = window.EventSource.CONNECTING
  await act(async () => {stream.onerror()})
  assert.equal(get('[role="alert"]'), null)
  assert.equal(get('textarea').dataset.session, 'alpha')

  stream.readyState = window.EventSource.OPEN
  await act(async () => {stream.dispatchEvent(new window.MessageEvent('owner', {data:'key-alpha-2'}))})
  assert.equal(get('[role="alert"]'), null)
  assert.equal(get('textarea').dataset.session, 'alpha')

  // Permanent disconnect (CLOSED): overlay alert appears immediately without hiding the iframe.
  stream.readyState = window.EventSource.CLOSED
  await act(async () => {stream.onerror()})
  const alert = get('[role="alert"]')
  assert.ok(alert)
  assert.ok(alert.classList.contains('trpg-note--overlay'))
  assert.match(alert.textContent, /连接中断/)
  assert.equal(get('iframe'), frame)
  assert.equal(frame.hidden, false)
  assert.equal(get('textarea'), null)

  // Recovery clears the overlay and restores the chat.
  stream.readyState = window.EventSource.OPEN
  await act(async () => {stream.dispatchEvent(new window.MessageEvent('owner', {data:'key-alpha-3'}))})
  assert.equal(get('[role="alert"]'), null)
  assert.equal(get('textarea').dataset.session, 'alpha')
})
