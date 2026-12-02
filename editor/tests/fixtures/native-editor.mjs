import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {PdfFontCache} from '../../server-ts/pdf-font-cache.ts'
import {offlineFontResponse} from './pdf-fonts.ts'
import {createWorkspace} from '../../server-ts/workspace.ts'
import {decode} from '../../../packages/contracts/json-wire.ts'
import {BoardChannel} from '../../../plugin/channel.js'
import {registerTools} from '../../../plugin/tools.js'

export async function nativeEditor(t,services={}) {
  const modules=await mkdtemp(join(tmpdir(),'nacha-files-'))
  const workspace=createWorkspace({database:':memory:',modules},new PdfFontCache(join(modules,'fonts'),offlineFontResponse))
  const tools=new Map(),channel=new BoardChannel()
  registerTools({get:name=>services[name],...services,tools:{register(tool){assert.ok(!tools.has(tool.name));tools.set(tool.name,tool)}}},channel,workspace)
  t.after(async()=>{workspace.close();await rm(modules,{recursive:true,force:true})})
  async function call(name,args={},session='synthetic-session'){
    return decode(await tools.get(name).execute(args,{name,agent:{session:{id:session}},signal:new AbortController().signal}))
  }
  const error=(name,args,pattern)=>assert.rejects(call(name,args),pattern)
  return {call,error,tools,channel,fetchEditor:workspace.fetch,close:workspace.close}
}
