import {open} from 'node:fs/promises'
import {Readable} from 'node:stream'
import {pipeline} from 'node:stream/promises'

const types = {html:'text/html; charset=utf-8', js:'text/javascript', css:'text/css', woff2:'font/woff2', avif:'image/avif'}
const dist = new URL('./dist/', import.meta.url)

// The packaged panel and its assets are delivered through the authenticated DSH host.
export async function servePanel(path, req, res) {
  const whale = /^assets\/blue-whale-[a-f0-9]{10}\/[\w-]+\.avif$/.test(path)
  if (!whale && path !== 'panel.html' && !/^assets\/[\w.-]+\.(js|css|woff2)$/.test(path)) return false
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, {Allow:'GET, HEAD'}).end()
    return true
  }
  if (path === 'panel.html' && req.headers['sec-fetch-dest'] === 'document') {
    res.writeHead(403).end()
    return true
  }
  let file
  try {file = await open(new URL(path, whale ? import.meta.url : dist))}
  catch (error) {
    if (error.code !== 'ENOENT') throw error
    res.writeHead(404).end('找不到 DSH 编辑器资源，请重新构建插件')
    return true
  }
  try {
    const {size} = await file.stat()
    res.writeHead(200, {'content-type':types[path.split('.').pop()], 'content-length':size,
      'cache-control':path === 'panel.html' ? 'no-store' : 'private, max-age=31536000, immutable',
      'x-content-type-options':'nosniff', 'referrer-policy':'no-referrer',
      'content-security-policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'self'"})
    if (req.method === 'HEAD') res.end()
    else await pipeline(file.createReadStream(), res)
  } finally {await file.close()}
  return true
}

// The DSH route has authenticated the desktop peer. Only forward editor headers.
export async function forwardEditorApi(dispatch, path, req, res, serverVersion) {
  const headers = new Headers()
  for (const key of ['content-type','content-length','if-match','range','x-file-name']) {
    if (typeof req.headers[key] === 'string') headers.set(key, req.headers[key])
  }
  const abort = new AbortController()
  const cancel = () => abort.abort()
  res.once('close', cancel)
  try {
    const init = {method:req.method,headers,signal:abort.signal}
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      init.body = Readable.toWeb(req)
      init.duplex = 'half'
    }
    const response = await dispatch(new Request(new URL(path,'http://nacha.internal'),init))
    const output = {'cache-control':'no-store','x-content-type-options':'nosniff','content-security-policy':"sandbox; default-src 'none'"}
    for (const key of ['content-type','content-length','accept-ranges','content-range','content-disposition','allow','x-nacha-version']) {
      if (response.headers.has(key)) output[key]=response.headers.get(key)
    }
    if (serverVersion && !output['x-nacha-version']) output['x-nacha-version'] = serverVersion
    const isEventStream = typeof output['content-type'] === 'string' && output['content-type'].toLowerCase().startsWith('text/event-stream')
    if (isEventStream) {
      req.setTimeout?.(0)
      res.setTimeout?.(0)
      res.socket?.setTimeout?.(0)
      output['connection'] = 'keep-alive'
      output['x-accel-buffering'] = 'no'
    }
    res.writeHead(response.status,output)
    if (isEventStream) res.flushHeaders?.()
    if (response.body) await pipeline(Readable.fromWeb(response.body),res,{signal:abort.signal})
    else res.end()
  } catch (error) {
    if (!abort.signal.aborted) throw error
  } finally { res.off('close',cancel) }
}
