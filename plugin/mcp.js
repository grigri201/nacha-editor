import {createServer} from 'node:http'
import {randomBytes, randomUUID} from 'node:crypto'
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import {open, stat} from 'node:fs/promises'
import {homedir} from 'node:os'
import {isAbsolute, join} from 'node:path'
import {Server} from '@modelcontextprotocol/sdk/server/index.js'
import {StreamableHTTPServerTransport} from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import {CallToolRequestSchema, ListToolsRequestSchema} from '@modelcontextprotocol/sdk/types.js'
import manifest from './package.json' with {type:'json'}

const desktopTools = new Set(['editor_get_panel_state', 'editor_navigate_panel',
  'editor_control_playback', 'editor_manage_panel_edits'])

function fileReadError(error) {
  if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return Error('找不到指定的本地文件')
  if (error?.code === 'EISDIR') return Error('请选择本地普通文件')
  if (error?.code === 'EACCES' || error?.code === 'EPERM') return Error('没有权限读取指定文件')
  return error
}

async function readLocalFile(path, limit, signal) {
  signal?.throwIfAborted()
  if (typeof path !== 'string' || !isAbsolute(path) || path.includes('\0')) throw Error('需要本地绝对文件路径')
  let info
  try {
    info = await stat(path)
  } catch (error) {
    throw fileReadError(error)
  }
  if (!info.isFile()) throw Error('请选择本地普通文件')
  if (info.size > limit) throw Error('单个资料超过配置的上传上限')
  let handle
  try {
    handle = await open(path, 'r')
  } catch (error) {
    throw fileReadError(error)
  }
  try {
    const opened = await handle.stat()
    if (!opened.isFile()) throw Error('请选择本地普通文件')
    if (opened.size > limit) throw Error('单个资料超过配置的上传上限')
    const chunks = []
    const chunkSize = 256 * 1024
    let total = 0
    while (true) {
      signal?.throwIfAborted()
      const remaining = limit - total
      const buffer = Buffer.allocUnsafe(Math.min(chunkSize, remaining + 1))
      const {bytesRead} = await handle.read(buffer, 0, buffer.length, null)
      if (bytesRead === 0) break
      total += bytesRead
      if (total > limit) throw Error('单个资料超过配置的上传上限')
      chunks.push(buffer.subarray(0, bytesRead))
    }
    return Buffer.concat(chunks, total)
  } finally {
    await handle.close()
  }
}

function readToken() {
  const directory = join(homedir(), '.dsh', 'nacha')
  const file = join(directory, 'mcp-token')
  mkdirSync(directory, {recursive:true, mode:0o700})
  try {
    writeFileSync(file, randomBytes(32).toString('hex'), {flag:'wx', mode:0o600})
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
  }
  const token = readFileSync(file, 'utf8').trim()
  if (!/^[0-9a-f]{64}$/.test(token)) throw Error('Nacha MCP token file is invalid')
  return token
}

export function mcpSession(workspace, sessionId) {
  const server = new Server({name:'nacha', version:manifest.version}, {capabilities:{tools:{}}})
  const tools = new Map([...workspace.tools].filter(([name]) => !desktopTools.has(name)))
  server.setRequestHandler(ListToolsRequestSchema, () => ({tools:[...tools].map(([name,tool]) => {
    const {description,parameters} = tool.mcp ?? tool
    return {name, description, inputSchema:parameters, ...(tool.annotations ? {annotations:tool.annotations} : {})}
  })}))
  server.setRequestHandler(CallToolRequestSchema, async ({params}, {signal}) => {
    const tool = tools.get(params.name)
    try {
      if (!tool) throw Error('未知的 Nacha MCP 工具')
      const scope = {session:sessionId, signal,
        readFile(path, limit) {return readLocalFile(path, limit, signal)},
        panelCall() {throw Error('请使用 module_id 读取故事板快照；实时窗口工具需要 DSH 会话')},
      }
      return await workspace.context.run(scope, () => tool.run(params.arguments ?? {}))
    } catch (error) {
      return {isError:true, content:[{type:'text', text:error.message}]}
    }
  })
  return server
}

function listener(workspace, port, token) {
  const sessions = new Map()
  const pending = new Set()
  const host = '127.0.0.1:' + port
  const http = createServer(async (req, res) => {
    const fail = (status, message) => {
      res.writeHead(status, {'content-type':'application/json'}).end(JSON.stringify({
        jsonrpc:'2.0', id:null, error:{code:-32000, message},
      }))
    }
    if (req.headers.host !== host || (req.headers.origin !== undefined && req.headers.origin !== 'http://' + host))
      return fail(403, 'Invalid MCP origin')
    if (req.url !== '/mcp') return fail(404, 'Unknown path')
    if (req.headers.authorization !== 'Bearer ' + token) return fail(401, 'Nacha bearer token required')
    const id = req.headers['mcp-session-id']
    let transport = sessions.get(id)
    try {
      if (!transport) {
        if (id !== undefined) return fail(404, 'Unknown MCP session')
        if (req.method !== 'POST') return fail(400, 'Initialize an MCP session first')
        const key = randomUUID()
        const server = mcpSession(workspace, 'mcp:' + key)
        transport = new StreamableHTTPServerTransport({
          sessionIdGenerator:() => key, enableJsonResponse:true,
          onsessioninitialized:() => {sessions.set(key, transport); pending.delete(transport)},
        })
        pending.add(transport)
        server.onclose = () => {
          pending.delete(transport)
          sessions.delete(key)
          workspace.releaseSession('mcp:' + key)
        }
        await server.connect(transport)
      }
      await transport.handleRequest(req,res)
    } catch {
      if (!res.headersSent) fail(500, 'Nacha MCP request failed')
      else res.destroy()
    } finally {
      if (pending.has(transport)) await transport.close()
    }
  })
  return {http, close() {
    http.close()
    http.closeAllConnections()
    for (const transport of [...pending, ...sessions.values()]) void transport.close()
  }}
}

export function mcpListener(workspace) {
  let active
  let status = {state:'off'}
  function close() {
    const previous = active
    active = undefined
    status = {state:'off'}
    previous?.close()
  }
  function configure(enabled, port) {
    close()
    if (!enabled) return
    status = {state:'starting', port}
    try {
      const next = listener(workspace, port, readToken())
      active = next
      next.http.once('error', error => {
        if (active !== next) return
        close()
        status = {state:'error', port, error:error.code || error.message}
      })
      next.http.listen(port, '127.0.0.1', () => {
        if (active === next) status = {state:'ready', port, url:'http://127.0.0.1:' + port + '/mcp'}
        else next.close()
      })
    } catch (error) {
      close()
      status = {state:'error', port, error:error.code || error.message}
    }
  }
  return {configure, close, status:() => status}
}
