import {forwardEditorApi, servePanel} from './panel-host.js'
import {BoardChannel} from './channel.js'
import {registerTools} from './tools.js'
import {openWorkspace} from './host/workspace.js'
import {randomUUID} from 'node:crypto'
import Schema from '@deepseek-ai/schemastery'
import {mcpListener} from './mcp.js'
import {createDshRestarter} from './restart-dsh.js'

export const Config = Schema.object({
  mcpEnabled: Schema.boolean().default(false).volatile(),
  mcpPort: Schema.number().min(1).max(65535).step(1).default(17831).volatile(),
})

export const name = 'nacha'
export const inject = ['webServer', 'tools', 'connection', 'fs', 'workingDirectory']
const prefix = '/solo-trpg-storyboard/'

function getAuthentication(ctx) {
  const auth = typeof ctx.get === 'function' ? ctx.get('connection.authentication') : ctx.connection?.authentication
  return typeof auth?.authenticate === 'function' ? auth : undefined
}

export function registerStoryboardRoute(ctx, {channel, workspace, mcp, streams, restartDsh = createDshRestarter(), heartbeatMs = 15000}) {
  const authentication = getAuthentication(ctx)
  const useWebServerAuth = Boolean(authentication)
  const serverVersion = typeof workspace?.version === 'string' && workspace.version ? workspace.version : undefined
  const connections = new Map()
  const handler = async (req, res, peer) => {
    const parent = ctx.webServer.protocol + '//127.0.0.1:' + ctx.webServer.port
    const url = new URL(req.url, parent)
    const json = (status, value, extraHeaders = {}) => {
      res.writeHead(status, {
        'content-type': 'application/json',
        'cache-control': 'no-store',
        ...(serverVersion ? {'x-nacha-version': serverVersion} : {}),
        ...extraHeaders,
      })
      res.end(JSON.stringify(value))
    }
    if (req.headers.host !== new URL(parent).host ||
        (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') || (req.headers.origin && req.headers.origin !== parent)) {
      return json(403, {error: '需要本机 DSH 会话'})
    }
    if (useWebServerAuth) {
      // DSH >= 0.2.3: webServer.register({auth: 'required'}) admits peer; verify the Desktop session cookie.
      // Desktop forwards a private cookie. Other authenticated DSH clients can also be owners.
      const cookie = req.headers.cookie
      if (!peer || !/^dsh-desktop-session=[A-Za-z0-9_-]+$/.test(cookie ?? '')) return json(403, {error:'需要 DSH 桌面会话'})
      const desktop = authentication.authenticate({headers:{cookie}})
      if (desktop.peer !== peer) return json(403, {error:'需要 DSH 桌面会话'})
    } else if (typeof ctx.connection.requestRejection === 'function') {
      // DSH 0.2.2: route auth relies on connection.requestRejection(req).
      const rejection = ctx.connection.requestRejection(req)
      if (rejection != null) return json(rejection, {error: rejection === 401 ? '需要 DSH 桌面会话' : '需要本机 DSH 会话'})
    } else {
      return json(403, {error:'需要 DSH 桌面会话'})
    }
    try {
      const path = url.pathname.slice(prefix.length)
      if (path === 'mcp-status' && req.method === 'GET') return json(200,mcp.status())
      if (path === 'version' && req.method === 'GET') return json(200,{version:serverVersion ?? null})
      if (path === 'restart-dsh') {
        if (req.method !== 'POST') return json(405, {detail: 'Method Not Allowed'}, {allow: 'POST'})
        const result = restartDsh()
        return json(result.ok ? 202 : 501, result)
      }
      if (path === 'image-tool' && req.method === 'GET') {
        return json(200,{available:Boolean(ctx.tools.get('storyboard_apply_image'))})
      }
      if (path.startsWith('api/')) return await forwardEditorApi(workspace.fetch, '/' + path + url.search, req, res, serverVersion)
      if (await servePanel(path, req, res)) return
      const session = url.searchParams.get('session')
      if (!session || session.length > 200) return json(400, {error: '缺少会话'})
      if (url.pathname === prefix + 'events' && req.method === 'GET') {
        req.setTimeout?.(0)
        res.setTimeout?.(0)
        res.socket?.setTimeout?.(0)
        res.writeHead(200, {
          'content-type': 'text/event-stream',
          'cache-control': 'no-store',
          'connection': 'keep-alive',
          'x-accel-buffering': 'no',
        })
        res.flushHeaders?.()
        const clientId = url.searchParams.get('client')
        if (channel.panels.has(session)) {
          const existing = connections.get(session)
          if (clientId && clientId.length <= 200 && existing && existing.clientId === clientId) {
            existing.cleanup()
            try { existing.res.end() } catch {}
          } else {
            return res.end('event: occupied\ndata: 1\n\n')
          }
        }
        const key = randomUUID()
        let cleaned = false
        let heartbeat
        let detach = () => {}
        const cleanup = () => {
          if (cleaned) return
          cleaned = true
          if (heartbeat) {clearInterval(heartbeat); heartbeat = undefined}
          if (connections.get(session)?.res === res) connections.delete(session)
          detach()
          streams.delete(res)
        }
        const write = chunk => {
          if (cleaned || res.destroyed || res.writableEnded) {
            cleanup()
            return false
          }
          try {
            res.write(chunk)
            return true
          } catch {
            cleanup()
            return false
          }
        }
        detach = channel.attach(session, key, call => {
          if (!write('data: ' + JSON.stringify(call) + '\n\n')) throw Error('故事板连接已中断')
        })
        connections.set(session, {clientId: clientId && clientId.length <= 200 ? clientId : null, cleanup, res})
        streams.add(res)
        res.on?.('close', cleanup)
        res.on?.('finish', cleanup)
        res.on?.('error', cleanup)
        if (heartbeatMs > 0) {
          heartbeat = setInterval(() => {write(': keepalive\n\n')}, heartbeatMs)
          heartbeat.unref?.()
        }
        write('retry: 1000\nevent: owner\ndata: ' + key + '\n\n')
        return
      }
      if (url.pathname === prefix + 'reply' && req.method === 'POST') {
        const key = req.headers['x-storyboard-panel']
        if (!channel.owns(session, key)) return json(403, {error:'需要当前故事板窗口'})
        const result = await readBody(req)
        return json(channel.reply(session, key, result.id, result) ? 200 : 410, {})
      }
      json(404, {})
    } catch (error) { if (!res.headersSent && !res.destroyed) json(502, {error: error.message || '无法连接编辑器'}) }
  }
  const route = useWebServerAuth
    ? {kind: 'prefix', path: prefix.slice(0,-1), auth: 'required', handler}
    : {kind: 'prefix', path: prefix.slice(0,-1), handler}
  return ctx.webServer.register(route)
}

async function readBody(req) {
  const chunks = []
  let bytes = 0
  for await (const chunk of req) {
    bytes += chunk.length
    if (bytes > 4 * 1024 * 1024) throw Error('故事板响应过大')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString())
}

export function apply(ctx, config) {
  const channel = new BoardChannel()
  ctx.effect(() => {
    const workspace = openWorkspace()
    const mcp = mcpListener(workspace)
    const streams = new Set()
    try {
      registerTools(ctx, channel, workspace)
      const configure = () => mcp.configure(config.mcpEnabled.get(), config.mcpPort.get())
      ctx.on('loader/volatile-update', configure)
      configure()
      const dispose = registerStoryboardRoute(ctx, {channel, workspace, mcp, streams})
      return () => {mcp.close(); for (const stream of streams) stream.end(); dispose(); workspace.close()}
    } catch (error) {
      mcp.close()
      workspace.close()
      throw error
    }
  })
}
