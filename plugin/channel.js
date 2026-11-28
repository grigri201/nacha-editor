import {randomUUID} from 'node:crypto'

// A call belongs to one live panel. Disconnected calls are never replayed.
export class BoardChannel {
  panels = new Map()
  owns(session, key) {
    return typeof key === 'string' && this.panels.get(session)?.key === key
  }
  attach(session, key, send) {
    if (this.panels.has(session)) throw Error('当前会话已在另一个窗口打开故事板')
    const lifetime = new AbortController()
    const panel = {handle:randomUUID(), key, send, signal:lifetime.signal, pending: new Map()}
    this.panels.set(session, panel)
    return () => {
      if (this.panels.get(session) !== panel) return
      this.panels.delete(session)
      lifetime.abort()
      for (const finish of panel.pending.values()) finish({error: '故事板已关闭。请重新读取以确认保存状态。'})
    }
  }
  async call(session, method, args, signal) {
    const panel = this.panels.get(session)
    if (!panel) throw Error('请在本 DSH 会话中打开「模组故事板」')
    signal.throwIfAborted()
    const id = randomUUID()
    return new Promise((resolve, reject) => {
      const finish = ({value, error}) => {
        panel.pending.delete(id)
        clearTimeout(timer)
        signal.removeEventListener('abort', abort)
        if (error) reject(Error(error))
        else resolve(value)
      }
      const abort = () => finish({error: '调用已中断。请重新读取以确认保存状态。'})
      const timer = setTimeout(() => finish({error: '故事板响应超时。请重新读取以确认保存状态。'}), 20000)
      signal.addEventListener('abort', abort, {once: true})
      panel.pending.set(id, finish)
      try { panel.send({id, method, args}) } catch (error) { finish({error: String(error)}) }
    })
  }
  reply(session, key, id, result) {
    if (!this.owns(session, key)) return false
    const finish = this.panels.get(session)?.pending.get(id)
    if (!finish) return false
    finish(result)
    return true
  }
}
