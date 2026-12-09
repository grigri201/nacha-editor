import assert from 'node:assert/strict'
import {JSDOM} from 'jsdom'
import React, {act} from 'react'

const h = React.createElement
let pluginFactory

// In-process equivalents of the DSH catalog, scoped conversation slot and panel event stream.
export async function dshWorkspace(test, ids = ['alpha','beta','shared']) {
  const dom = new JSDOM('<main></main>', {url:'http://dsh.local/', pretendToBeVisual:true})
  const {window} = dom
  const streams = []
  class Events extends window.EventTarget {
    static CONNECTING = 0
    static OPEN = 1
    static CLOSED = 2
    constructor(url) {
      super()
      const parsed = new URL(url,window.location.origin)
      this.url = url
      this.id = parsed.searchParams.get('session')
      this.clientId = parsed.searchParams.get('client')
      this.readyState = Events.CONNECTING
      streams.push(this)
      queueMicrotask(() => {
        if (!this.closed) {
          this.readyState = Events.OPEN
          this.dispatchEvent(new window.MessageEvent('owner',{data:'key-' + this.id}))
        }
      })
    }
    close() {this.closed = true; this.readyState = Events.CLOSED}
  }
  window.EventSource = Events
  const originals = new Map()
  for (const [key,value] of Object.entries({window, document:window.document, IS_REACT_ACT_ENVIRONMENT:true, EventSource:Events})) {
    originals.set(key, Object.getOwnPropertyDescriptor(globalThis,key))
    Object.defineProperty(globalThis,key,{configurable:true,writable:true,value})
  }
  const get = selector => window.document.querySelector(selector)
  // React detects animation and input event support when its DOM renderer loads.
  window.AnimationEvent ??= window.Event
  const {createRoot} = await import('react-dom/client')
  const root = createRoot(get('main'))
  test.after(async () => {
    await act(async () => root.unmount())
    window.close()
    for (const [key,descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis,key,descriptor)
      else delete globalThis[key]
    }
  })
  window.__ModuleLoader__ = {load:({factory}) => {pluginFactory = factory}}
  if (!pluginFactory) await import('../../../plugin/client.js')

  const listeners = new Set()
  const subscribe = fn => {listeners.add(fn); return () => listeners.delete(fn)}
  const hook = snapshot => select => React.useSyncExternalStore(subscribe, () => select(snapshot()))
  const notify = () => {for (const fn of listeners) fn()}
  const statuses = new Map(), held = new Set()
  const row = (id, blank = false) => ({id, displayTitle:'合成项目', cwd:'/synthetic', retainedBy:{}, blank})
  const host = {
    catalog:{ids, byId:Object.fromEntries(ids.map(id => [id,row(id)])), projectionsBySession:{}, phase:'ready'},
    workspaces:{items:[{workspaceId:'project', sessionIds:[...ids]}], archivedSessionIds:[], phase:'ready'},
    add(id, {blank = true} = {}) {
      this.catalog = {...this.catalog, ids:[id,...this.catalog.ids], byId:{...this.catalog.byId,[id]:row(id, blank)}}
      notify()
      return id
    },
    async create() { throw Error('unexpected session creation') },
  }
  if (ids.length) host.catalog.byId[ids[0]].retainedBy = {mainView:1}
  const registrations = new Map()
  let dictionary
  const t = key => dictionary[key]
  pluginFactory(() => React).apply({
    effect:install => install(),
    locale:{register:(_, locales) => {dictionary = locales.zh}, bind:() => t},
    sessions:{
      retain(id,options) {
        assert.deepEqual(options,{source:'solo-trpg-storyboard',facets:{conversation:true}})
        assert.ok(host.catalog.byId[id])
        held.add(id)
        return {sessionId:id, release:() => held.delete(id)}
      },
      create:options => host.create(options),
    },
    slots:{
      inject:(_, install) => {const effect = install(); if (effect?.next) Array.from(effect)},
      register:(entry, component) => registrations.set(entry.name,{entry,component}),
    },
  })
  const main = registrations.get('main')
  const scope = React.createContext(null)
  const drafts = new Map()
  function Composer() {
    const id = React.useContext(scope)
    assert.ok(held.has(id))
    const field = React.useRef(null)
    const dock = registrations.get('conversation.input.dock')
    return h(React.Fragment,null,h(dock.component,{t, session:{openState:'open'}, input:{phase:'plain'},
      useComposerBlock:select => select(undefined), focusInput:() => field.current.focus(),
      inputActions:{captureInsertion:() => field.current.selectionStart, insertText:(text,offset) => {
        field.current.setRangeText(text,offset,offset,'end')
        drafts.set(id,field.current.value)
        return true
      }}}),h('textarea',{key:id, ref:field, 'data-session':id, defaultValue:drafts.get(id) ?? '',
      onInput:event => drafts.set(id,event.currentTarget.value)}))
  }
  const props = {
    ...main.entry.inject(), t, useSessions:hook(() => host.catalog), useWorkspaces:hook(() => host.workspaces), useSessionStatus:hook(() => statuses),
    SessionProvider:({session,children}) => h(scope.Provider,{value:session.sessionId},children),
    renderSlot:name => {
      assert.equal(main.entry.children[name].scope,'session')
      return h(registrations.get(name).component,{renderFactorySlot:factory => {
        assert.equal(factory,'conversation.content')
        return h(Composer)
      }})
    },
  }
  return {window,get,host,held,streams,
    mount:() => act(async () => root.render(h(main.component,props))),
    leave:() => act(async () => root.render(null)),
    change:fn => act(async () => {fn(); notify()}),
    publish:(id,status) => act(async () => {statuses.set(id,status); notify()}),
    toggle:() => act(async () => get('.trpg-chat-toggle').click()),
    select:id => act(async () => {
      const select = get('select')
      select.value = id
      select.dispatchEvent(new window.Event('change',{bubbles:true}))
    }),
    frameMessage:data => act(async () => window.dispatchEvent(new window.MessageEvent('message',{
      origin:window.location.origin, source:get('iframe').contentWindow, data:{channel:'solo-trpg-storyboard', ...data},
    }))),
  }
}
