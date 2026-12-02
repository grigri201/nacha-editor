import assert from 'node:assert/strict'
import {AsyncLocalStorage} from 'node:async_hooks'
import {test} from 'node:test'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js'
import {mcpSession} from '../../plugin/mcp.js'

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
