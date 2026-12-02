import {forwardEditorApi, servePanel} from './panel-host.js'
import {BoardChannel} from './channel.js'
import {registerTools} from './tools.js'
import {openWorkspace} from './host/workspace.js'
import {randomUUID} from 'node:crypto'
import Schema from '@deepseek-ai/schemastery'
import {mcpListener} from './mcp.js'

export const Config = Schema.object({
  mcpEnabled: Schema.boolean().default(false).volatile(),
  mcpPort: Schema.number().min(1).max(65535).step(1).default(17831).volatile(),
})

export const name = 'nacha'
export const inject = ['webServer', 'tools', 'connection', 'connection.authentication', 'fs', 'workingDirectory']
const prefix = '/solo-trpg-storyboard/'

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
      const dispose = ctx.webServer.register({kind: 'prefix', path: prefix.slice(0,-1), auth:'required', async handler(req, res, peer) {
        const parent = ctx.webServer.protocol + '//127.0.0.1:' + ctx.webServer.port
        const url = new URL(req.url, parent)
        const json = (status, value) => {
          res.writeHead(status, {'content-type': 'application/json', 'cache-control': 'no-store'})
          res.end(JSON.stringify(value))
        }
        if (req.headers.host !== new URL(parent).host ||
            (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') || (req.headers.origin && req.headers.origin !== parent)) {
          return json(403, {error: '需要本机 DSH 会话'})
        }
        // Desktop forwards a private cookie. Other authenticated DSH clients can also be owners.
        const cookie = req.headers.cookie
        if (!peer || !/^dsh-desktop-session=[A-Za-z0-9_-]+$/.test(cookie ?? '')) return json(403, {error:'需要 DSH 桌面会话'})
        const desktop = ctx.connection.authentication.authenticate({headers:{cookie}})
        if (desktop.peer !== peer) return json(403, {error:'需要 DSH 桌面会话'})
        try {
          const path = url.pathname.slice(prefix.length)
          if (path === 'mcp-status' && req.method === 'GET') return json(200,mcp.status())
          if (path === 'image-tool' && req.method === 'GET') {
            return json(200,{available:Boolean(ctx.tools.get('storyboard_apply_image'))})
          }
          if (path.startsWith('api/')) return await forwardEditorApi(workspace.fetch, '/' + path + url.search, req, res)
          if (await servePanel(path, req, res)) return
          const session = url.searchParams.get('session')
          if (!session || session.length > 200) return json(400, {error: '缺少会话'})
          if (url.pathname === prefix + 'events' && req.method === 'GET') {
            res.writeHead(200, {'content-type': 'text/event-stream', 'cache-control': 'no-store'})
            if (channel.panels.has(session)) return res.end('event: occupied\ndata: 1\n\n')
            const key = randomUUID()
            const detach = channel.attach(session, key, call => res.write('data: ' + JSON.stringify(call) + '\n\n'))
            streams.add(res)
            res.on('close', () => {detach(); streams.delete(res)})
            res.write('event: owner\ndata: ' + key + '\n\n')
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
      }})
      return () => {mcp.close(); for (const stream of streams) stream.end(); dispose(); workspace.close()}
    } catch (error) {
      mcp.close()
      workspace.close()
      throw error
    }
  })
}
