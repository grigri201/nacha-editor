window.__ModuleLoader__.load({
  id: 'nacha',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const panel = 'solo-trpg-storyboard'
    const chatSlot = panel + '.chat'
    const panelOrigin = window.location.protocol === 'dsh-app:' ? 'dsh-app://app' : window.location.origin
    const base = '/solo-trpg-storyboard/'
    const tag = 'solo-trpg-storyboard'
    const HelpSuggestions = React.createContext(null)
    const dictionaries = {
      zh: {title:'Nacha', sidebarLabel:'模组编辑器', chat:'DSH 会话', collapse:'收起 DSH 会话', expand:'展开 DSH 会话', retry:'重新连接', select:'选择会话', create:'新建会话', creating:'正在新建…', newSession:'新会话', untitled:'未命名', loading:'正在载入会话…', createFailed:'新建会话失败', openFailed:'打开会话失败', disconnected:'故事板工具连接中断。', occupied:'此会话的故事板已在另一个窗口打开。请选择其他会话，或关闭那里的故事板后重新连接。',
        mcpHelp:'开启 MCP 后，你可以通过本机的其他 agent 控制模组编辑器。',
        mcpEnable:'开启 MCP', mcpPort:'MCP 端口', mcpSave:'保存', mcpBusy:'正在连接…',
        mcpDenied:'无法保存配置，请检查当前设置后重试。', mcpFailed:'MCP 未就绪', mcpOccupied:'端口已被占用，请换一个端口。',
        mcpPrompt:'给其他 agent 的配置提示', mcpCopy:'复制提示', mcpCopied:'已复制', mcpManual:'请选中下方提示并复制。',
        mcpText:'请在本机将名为 nacha 的 MCP 服务添加到你的客户端，传输方式为 Streamable HTTP，地址为 {url}。从当前用户主目录的 .dsh/nacha/mcp-token 读取令牌，为请求设置 Authorization: Bearer <令牌>，并将令牌保存在客户端的本地凭据配置中。连接后列出工具，调用 editor_status 确认连接。',
        idle:'会话空闲', writing:'正在书写', attention:'需要用户交互',
        suggestions:'Nacha 帮助', nextStep:'现在我们应该做什么？', nextStepPrompt:'Nacha help：请根据当前草稿和我所在的位置，建议一个现在可以做的下一步。', current:'当前内容',
        resumeDraft:'《…》接下来写什么？', planOpening:'怎样把点子写成开场？', useSource:'手头有原稿，从哪里开始整理？',
        planFirstPhase:'《…》的第一幕怎么安排？', firstClue:'「…」可以从哪条线索入手？', traceClues:'「…」的线索会引向哪里？',
        firstAction:'调查员在「…」能先做什么？', rehearse:'「…」的行动和对白该怎样排练？',
        actorAction:'…此刻在做什么？', actorDialogue:'调查员可以向…打听什么？',
        sceneArrival:'抵达「…」时能看到什么？', sceneClue:'在「…」可以怎样发现线索？', sceneHotspots:'为「…」的背景图摆放交互热区坐标',
        objectAction:'调查员可以怎样使用「…」？', objectClue:'检查「…」能发现什么？', objectHotspot:'把「…」标注在场景背景图的什么位置？',
        findClue:'「…」可以怎样获得？', followClue:'获得「…」后能追查什么？',
        passage:'这条通道的通行条件是什么？', passageOutcome:'怎样安排通行失败的后果？'},
      en: {title:'Nacha', sidebarLabel:'Module Editor', chat:'DSH chat', collapse:'Collapse DSH chat', expand:'Expand DSH chat', retry:'Reconnect', select:'Select a session', create:'New session', creating:'Creating…', newSession:'New Session', untitled:'Untitled', loading:'Loading sessions…', createFailed:'Could not create session', openFailed:'Could not open session', disconnected:'Storyboard tools disconnected.', occupied:'This session’s storyboard is open in another window. Choose another session or close the storyboard there and reconnect.',
        mcpHelp:'Enable MCP to control the module editor through other agents on this computer.',
        mcpEnable:'Enable MCP', mcpPort:'MCP port', mcpSave:'Save', mcpBusy:'Connecting…',
        mcpDenied:'Could not save. Check the current settings and try again.', mcpFailed:'MCP unavailable', mcpOccupied:'Port already in use. Choose another port.',
        mcpPrompt:'Setup prompt for another agent', mcpCopy:'Copy prompt', mcpCopied:'Copied', mcpManual:'Select and copy the prompt below.',
        mcpText:'Add a local MCP server named nacha to your client using Streamable HTTP at {url}. Read the bearer token from .dsh/nacha/mcp-token in the current user’s home directory, set the Authorization: Bearer <token> header, and store the token in your client’s local credential settings. List tools and call editor_status to verify the connection.',
        idle:'Session idle', writing:'Writing', attention:'Needs your attention',
        suggestions:'Nacha help', nextStep:'What should we do now?', nextStepPrompt:'Nacha help: looking at my draft and current view, suggest one thing I can work on next.', current:'the current selection',
        resumeDraft:'What comes next in “…”?', planOpening:'How can I turn my idea into an opening?', useSource:'How should I start with existing material?',
        planFirstPhase:'How should I structure the first act of “…”?', firstClue:'What could be the first clue in “…”?', traceClues:'Where do the clues in “…” lead?',
        firstAction:'What can investigators do first in “…”?', rehearse:'How can I rehearse the actions and dialogue in “…”?',
        actorAction:'What is … doing right now?', actorDialogue:'What could investigators ask …?',
        sceneArrival:'What do investigators see when they reach “…”?', sceneClue:'How might investigators find a clue at “…”?', sceneHotspots:'Place interactive hotspots on the background image of “…”',
        objectAction:'How can investigators use “…”?', objectClue:'What could inspecting “…” reveal?', objectHotspot:'Where should “…” be placed on the scene background?',
        findClue:'How can investigators discover “…”?', followClue:'What can investigators follow up after finding “…”?',
        passage:'What are the conditions for using this passage?', passageOutcome:'What could happen if passage is blocked?'},
    }
    const inkStroke = 'M6 35 C8 35 11 28.5 12 30 S8.6 36.4 10.6 35.5 S16.8 29.5 16.6 32 S14.4 36.2 16.6 35.2 S19.8 32.8 21 33.4'
    // The nib follows this shallow arc backwards, with the same endpoints as the ink stroke.
    const returnArc = 'M6 35 Q13.5 31.5 21 33.4'
    const whaleAssets = '/solo-trpg-storyboard/assets/blue-whale-0d16865d99/'
    // Durations in milliseconds from the original 32-cel animations, in reading order on each 8×4 sheet.
    const whaleClips = {
      idle:{sheet:'idle-sheet-e0f45bd1a0.avif', frames:[
        750,95,95,95,95,95,95,95, 95,95,95,95,95,95,95,180,
        440,290,95,95,95,95,95,200, 95,95,190,95,95,95,95,420,
      ]},
      attention:{sheet:'attention-sheet-1b5dbd1f61.avif', frames:[
        440,70,70,70,70,70,70,70, 70,70,70,155,70,70,70,70,
        70,70,70,175,70,70,70,70, 70,70,70,70,70,70,160,280,
      ]},
    }
    function whaleAnimation(state, {frames}) {
      const duration = frames.reduce((sum, ms) => sum + ms, 0)
      let elapsed = 0
      const stops = frames.map((ms, index) => {
        const offset = elapsed / duration * 100
        elapsed += ms
        return `${offset}%{background-position:${index % 8 / 7 * 100}% ${Math.floor(index / 8) / 3 * 100}%}`
      })
      return `@keyframes trpg-whale-${state}{${stops.join('')}100%{background-position:100% 100%}}
        .trpg-whale-cels[data-clip="${state}"]{animation-name:trpg-whale-${state};animation-duration:${duration}ms}`
    }
    const css = `
      .trpg-workspace{
        --trpg-gutter:clamp(16px,2%,32px);--trpg-chat-bottom:16px;container-type:size;
        position:relative;height:100%;width:100%;min-height:0;overflow:hidden}
      .trpg-workspace[data-page="storyboard"]{--trpg-chat-bottom:calc(var(--trpg-footer-height,78px) + 16px)}
      .trpg-board{position:relative;display:flex;flex-direction:column;width:100%;height:100%;min-height:0;overflow:hidden}
      .trpg-board iframe{width:100%;flex:1;border:0;min-height:0;background:#222}
      .trpg-chat{
        position:absolute;z-index:1;right:var(--trpg-gutter);bottom:var(--trpg-chat-bottom);
        display:flex;flex-direction:column;width:clamp(340px,36%,460px);max-width:calc(100% - 2 * var(--trpg-gutter));
        height:min(68%,580px);max-height:calc(100% - var(--trpg-chat-bottom) - 16px);box-sizing:border-box;border:1px solid var(--dsw-alias-border-l3,#89929c66);
        border-radius:16px;color:var(--dsw-alias-label-primary,CanvasText);box-shadow:0 8px 32px #0003;
      }
      /* Leave the two storyboard storage buttons accessible alongside the conversation. */
      @container (min-height:680px){
        .trpg-workspace[data-page="storyboard"] .trpg-chat{max-height:calc(100% - var(--trpg-chat-bottom) - 280px)}
      }
      @container (max-height:679px) and (min-width:621px){
        .trpg-workspace[data-page="storyboard"] .trpg-chat:not([data-collapsed]){right:calc(var(--trpg-gutter) + 84px)}
      }
      .trpg-chat::before{
        content:'';position:absolute;inset:0;z-index:-1;border-radius:inherit;pointer-events:none;
        background:color-mix(in srgb,var(--dsw-alias-bg-base,Canvas) 76%,transparent);
        backdrop-filter:blur(7px);
      }
      .trpg-chat[data-collapsed]{
        width:52px;height:52px;max-height:none;border-radius:50%;border-color:#ad976b;color:#f2d8a1;
        background:linear-gradient(145deg,#35493c,#192d26 80%);box-shadow:inset 0 0 0 3px #26372e,0 3px 12px #0b171958}
      .trpg-chat[data-collapsed]::before{display:none}
      .trpg-workspace[data-editor-theme="dsh"] .trpg-chat[data-collapsed]{
        background:var(--dsw-alias-button-floating-fill,Canvas);color:var(--dsw-alias-state-business-primary,LinkText);
        border-color:var(--dsw-alias-border-l3);box-shadow:0 3px 12px #0002}
      .trpg-chat-header{display:flex;align-items:center;flex:none;min-width:0}
      .trpg-chat[data-collapsed] .trpg-chat-header{height:100%}
      .trpg-chat-toggle{
        display:flex;align-items:center;gap:4px;flex:none;min-height:44px;padding:0 8px;
        font:inherit;font-size:13px;font-weight:600;color:inherit;background:transparent;border:0;
        border-radius:16px 16px 0 0;cursor:grab;touch-action:none;user-select:none;
      }
      .trpg-chat[data-collapsed] .trpg-chat-toggle{justify-content:center;width:100%;height:100%;padding:0;border-radius:50%}
      .trpg-chat-toggle:active{cursor:grabbing}
      .trpg-chat-toggle:hover{background:var(--dsw-alias-interactive-bg-hover,#8882)}
      .trpg-chat-toggle:focus-visible{outline:2px solid currentColor;outline-offset:-3px}
      .trpg-chat-chevron{margin-inline-start:auto}
      .trpg-chat-sessions{flex:1;min-width:0;display:flex;align-items:center;gap:6px;padding-inline-end:10px}
      .trpg-chat-sessions select,.trpg-chat-sessions button{font:inherit;font-size:13px;color:inherit;background:var(--dsw-alias-bg-base,Canvas);
        border:1px solid var(--dsw-alias-border-l3,#89929c66);border-radius:6px;min-height:30px;padding:2px 6px}
      .trpg-chat-sessions select{flex:1;min-width:0;text-overflow:ellipsis}
      .trpg-chat-sessions button{flex:none;cursor:pointer}
      .trpg-chat-sessions :disabled{opacity:.6;cursor:default}
      .trpg-quill{width:30px;height:30px;flex:none;overflow:visible}
      .trpg-chat[data-collapsed] .trpg-quill{width:42px;height:42px}
      .trpg-whale,.trpg-whale img{display:block;width:36px;height:36px;pointer-events:none}
      .trpg-whale-cels{background:var(--trpg-still) 0 0/contain no-repeat}
      .trpg-workspace .trpg-chat[data-collapsed][data-pet="blue-whale"]{
        width:78px;height:78px;border:0;background:transparent;box-shadow:none}
      .trpg-chat[data-collapsed] .trpg-whale,.trpg-chat[data-collapsed] .trpg-whale img{width:100%;height:100%}
      .trpg-quill-nib{transform:translate(11px,36px)}
      .trpg-chat[data-state="writing"] .trpg-quill-nib{
        transform:none;transform-box:view-box;offset-path:path("${inkStroke}");
        offset-anchor:0 0;offset-position:0 0;offset-rotate:0deg;offset-distance:100%}
      .trpg-quill-feather{transform-origin:0 0}
      .trpg-chat-status{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
      @media (prefers-reduced-motion:no-preference){
        .trpg-whale-cels{background-image:var(--trpg-sheet);background-size:800% 400%;
          animation-timing-function:step-end;animation-delay:var(--trpg-pause);animation-iteration-count:1}
        ${Object.entries(whaleClips).map(([state, clip]) => whaleAnimation(state, clip)).join('')}
        .trpg-chat[data-state="writing"] .trpg-quill-nib{animation:trpg-quill-travel 2.8s ease-in-out infinite}
        .trpg-chat[data-state="writing"] .trpg-quill-feather{animation:trpg-quill-sway 2.8s ease-in-out infinite}
        .trpg-quill-ink{animation:trpg-quill-draw 2.8s ease-in-out infinite}
        .trpg-chat[data-state="attention"] .trpg-quill-feather{animation:trpg-quill-shiver 2.2s ease-in-out infinite}
      }
      @keyframes trpg-quill-travel{
        0%,8%{offset-path:path("${inkStroke}");offset-distance:0%}
        72%{offset-path:path("${inkStroke}");offset-distance:100%;animation-timing-function:step-end}
        79%{offset-path:path("${returnArc}");offset-distance:100%}
        100%{offset-path:path("${returnArc}");offset-distance:0%}}
      @keyframes trpg-quill-draw{
        0%,8%{stroke-dashoffset:1;opacity:1}72%,79%{stroke-dashoffset:0;opacity:1}100%{stroke-dashoffset:0;opacity:0}}
      @keyframes trpg-quill-sway{
        0%,8%,100%{transform:rotate(-5deg)}26%,70%,79%{transform:rotate(5deg)}48%{transform:rotate(-4deg)}}
      @keyframes trpg-quill-shiver{
        0%,30%,100%{transform:rotate(0)}5%,15%,25%{transform:rotate(-6deg)}10%,20%{transform:rotate(6deg)}}
      .trpg-chat-body{display:flex;flex:1;flex-direction:column;min-height:0;min-width:0;border-top:1px solid var(--dsw-alias-border-l3,#89929c66);border-radius:0 0 15px 15px;overflow:hidden}
      .trpg-chat-body[hidden]{display:none}
      .trpg-suggestions{display:flex;flex-wrap:wrap;box-sizing:border-box;gap:8px;padding:12px 16px 8px}
      .trpg-suggestions button{border:1px solid var(--dsw-alias-border-l3,#89929c66);border-radius:20px;background:var(--dsw-alias-bg-base,Canvas);color:inherit;font:inherit;font-size:13px;line-height:1.4;min-height:32px;max-width:100%;padding:6px 12px;overflow-wrap:anywhere;cursor:pointer}
      .trpg-suggestions button:enabled:hover{background:var(--dsw-alias-interactive-bg-hover,#8882)}
      .trpg-suggestions button:focus-visible{outline:2px solid currentColor;outline-offset:1px}
      .trpg-suggestions button:disabled{opacity:.5;cursor:default}
      .trpg-note{margin:auto;padding:16px}.trpg-note button{margin-inline-start:8px}
      .trpg-note--overlay{
        position:absolute;z-index:2;top:12px;left:50%;transform:translateX(-50%);
        margin:0;padding:8px 14px;border-radius:10px;
        border:1px solid var(--dsw-alias-border-l3,#89929c66);
        background:color-mix(in srgb,var(--dsw-alias-bg-base,Canvas) 92%,transparent);
        color:var(--dsw-alias-label-primary,CanvasText);
        box-shadow:0 4px 18px #0004;backdrop-filter:blur(7px);
        display:flex;align-items:center;gap:8px;max-width:calc(100% - 32px);
      }
    `
    function Board({sessionId, onOwnerChange, onPageChange, onThemeChange, onPetChange, onFooterHeight, t}) {
      const frame = React.useRef(null)
      const page = React.useRef(null)
      const ready = React.useRef(false)
      const [error, setError] = React.useState('')
      const [opened, setOpened] = React.useState(false)
      const [attempt, retry] = React.useReducer(n => n + 1, 0)
      React.useLayoutEffect(() => {
        const controller = new AbortController()
        const {signal} = controller
        const session = '?session=' + encodeURIComponent(sessionId)
        const pending = new Set()
        let events
        let key
        let hasConnected = false
        let disconnectTimer
        const clearDisconnectTimer = () => {
          if (disconnectTimer) {clearTimeout(disconnectTimer); disconnectTimer = undefined}
        }
        setError('')
        onOwnerChange(null)
        const reply = result => fetch(base + 'reply' + session, {
          method:'POST', headers:{'content-type':'application/json','x-storyboard-panel':key}, body:JSON.stringify(result), signal,
        }).then(response => {
          if (!signal.aborted && !response.ok && response.status !== 410) setError('disconnected')
        }).catch(() => {if (!signal.aborted) setError('disconnected')})
        const receive = event => {
          if (event.origin !== panelOrigin || !frame.current || event.source !== frame.current.contentWindow || event.data?.channel !== tag) return
          if (event.data.type === 'page') {
            page.current = ['home','storyboard'].includes(event.data.page) ? event.data.page : null
            onPageChange({page:page.current, suggestions:event.data.suggestions ?? []})
            onThemeChange(event.data.theme === 'dsh' ? 'dsh' : 'coc')
            onPetChange(event.data.pet === 'quill' ? 'quill' : 'blue-whale')
          }
          if (event.data.type === 'footer' && Number.isSafeInteger(event.data.height) && event.data.height >= 0)
            onFooterHeight(event.data.height)
          if (event.data.type === 'ready') ready.current = true
          if (event.data.type === 'idle') ready.current = false
          if (event.data.type === 'reply' && key && pending.delete(event.data.result?.id)) void reply(event.data.result)
        }
        window.addEventListener('message', receive)
        function occupied() {
          clearDisconnectTimer()
          onOwnerChange(null)
          setError('occupied')
        }
        function connect() {
          const clientId = window.crypto?.randomUUID?.() ?? (Date.now().toString(36) + '-' + Math.random().toString(36).slice(2))
          events = new EventSource(base + 'events' + session + '&client=' + encodeURIComponent(clientId))
          events.addEventListener('owner', event => {
            if (signal.aborted) return
            clearDisconnectTimer()
            hasConnected = true
            key = event.data
            setError('')
            setOpened(true)
            onOwnerChange(sessionId)
          })
          events.addEventListener('occupied', () => {if (!signal.aborted) {events.close(); occupied()}})
          events.onerror = () => {
            if (signal.aborted) return
            key = undefined
            pending.clear()
            // Allow transient automatic EventSource reconnects to recover without flashing the UI.
            if (hasConnected && events.readyState === (EventSource.CONNECTING ?? 0)) {
              if (!disconnectTimer) {
                disconnectTimer = setTimeout(() => {
                  disconnectTimer = undefined
                  if (signal.aborted || key) return
                  onOwnerChange(null)
                  setError('disconnected')
                }, 2500)
              }
              return
            }
            clearDisconnectTimer()
            onOwnerChange(null)
            setError('disconnected')
          }
          events.onmessage = event => {
            if (!key || signal.aborted) return
            const call = JSON.parse(event.data)
            const openCreated = call.method === 'open_created_module'
            const windowCall = ['panel_state','navigate_panel','playback','panel_edits'].includes(call.method)
            if (openCreated && page.current !== 'home') void reply({id:call.id, value:{opened:false}})
            else if (windowCall ? !page.current : !openCreated && !ready.current) void reply({id:call.id, error:'请先打开模组故事板'})
            else {
              pending.add(call.id)
              frame.current.contentWindow.postMessage({channel:tag, type:openCreated ? 'open_created_module' : windowCall ? 'window_call' : 'call', call}, panelOrigin)
            }
          }
        }
        // Hold the window's seat through automatic EventSource reconnects.
        if (!sessionId) {
          if (sessionId === null) setOpened(true)
        } else if (window.navigator.locks) {
          window.navigator.locks.request(panel + session, {ifAvailable:true}, lock => {
            if (signal.aborted) return
            if (!lock) return occupied()
            connect()
            return new Promise(resolve => signal.addEventListener('abort', resolve, {once:true}))
          }).catch(() => {if (!signal.aborted) setError('disconnected')})
        } else {
          connect()
        }
        return () => {clearDisconnectTimer(); controller.abort(); events?.close(); window.removeEventListener('message', receive)}
      }, [sessionId, attempt, onOwnerChange, onPageChange, onThemeChange, onPetChange, onFooterHeight])
      const overlay = opened && error === 'disconnected'
      return h('section', {className:'trpg-board', 'aria-label':t('title')},
        error ? h('div', {className:overlay ? 'trpg-note trpg-note--overlay' : 'trpg-note', role:'alert'}, t(error), h('button', {onClick:retry}, t('retry'))) : null,
        opened && h('iframe', {ref:frame, hidden:error === 'occupied', src:base + 'panel.html', title:t('title')}))
    }
    const Chat = ({renderSlot}) => renderSlot('conversation.session', {view:'chat'})
    function SuggestedPrompts({inputActions, input, session, useComposerBlock, focusInput, t}) {
      const suggestions = React.useContext(HelpSuggestions)
      const blocked = useComposerBlock(block => block !== undefined)
      if (!suggestions?.length) return null
      const disabled = blocked || session.removed || session.openState !== 'open' || input.phase !== 'plain'
      function insert(prompt) {
        const selection = inputActions.captureInsertion()
        if (inputActions.insertText(prompt, selection)) focusInput()
      }
      return h('div', {className:'trpg-suggestions', role:'group', 'aria-label':t('suggestions')},
        suggestions.map(({key,subject}) => {
          const label = t(key).replace('…', () => subject || t('current'))
          const prompt = key === 'nextStep' ? t('nextStepPrompt') : label
          return h('button', {key, type:'button', disabled, title:prompt,
            onMouseDown:event => event.preventDefault(), onClick:() => insert(prompt)}, label)
        }))
    }
    function Quill({state}) {
      return h('svg', {className:'trpg-quill', viewBox:'0 0 44 44', 'aria-hidden':true, focusable:false},
        state === 'writing' && h('path', {className:'trpg-quill-ink', d:inkStroke, pathLength:1,
          fill:'none', stroke:'currentColor', strokeWidth:1.6, strokeLinecap:'round', strokeDasharray:'1 2'}),
        h('g', {className:'trpg-quill-nib'}, h('g', {className:'trpg-quill-feather', stroke:'currentColor', strokeLinejoin:'round', strokeLinecap:'round'},
          h('path', {d:'M2-6C.3-14 4-23 19.8-29.8C20.2-25.7 19.2-22.4 17.1-19.1L13.6-16.6L16.3-17.3C13.6-11 9.4-6.6 2-6Z',
            fill:'currentColor', fillOpacity:.3, strokeWidth:1.5}),
          h('path', {d:'M0 0C2.8-8.7 8.8-18.9 17.4-26.6M6-13.4L5.9-18.8M8.8-17.5L13.1-19.1',
            fill:'none', strokeWidth:1.6}))),
        state === 'attention' && h('g', {className:'trpg-quill-alert'},
          h('circle', {cx:34, cy:31, r:7.5, fill:'#f1c97e', stroke:'#29392e', strokeWidth:1.2}),
          h('path', {d:'M34 26.8v4.6', stroke:'#302a1e', strokeWidth:1.9, strokeLinecap:'round'}),
          h('circle', {cx:34, cy:34.6, r:1.1, fill:'#302a1e'})))
    }
    function useQuillStatus(sessionId, catalog, useSessionStatus) {
      const status = useSessionStatus(snapshot => snapshot.get(sessionId))
      // Match the DSH sidebar: a child can keep working after its parent's turn ends.
      const childRunning = useSessionStatus(snapshot => {
        const children = catalog.projectionsBySession[sessionId]?.values.subagentCatalog
        return children?.some(({id}) => snapshot.get(id)?.running ?? catalog.byId[id]?.running)
      })
      const running = childRunning || (status?.running ?? catalog.byId[sessionId]?.running)
      const hostUnread = status?.completionUnread
      const key = sessionId && panel + '.review.' + sessionId
      const read = () => key ? window.sessionStorage.getItem(key) : null
      const [lastKey, setLastKey] = React.useState(key)
      const [review, setReview] = React.useState(read)
      if (lastKey !== key) {
        setLastKey(key)
        setReview(read())
      }
      // DSH considers the selected session viewed even while our chat is collapsed.
      // Remember its run until the reader actually opens or interacts with the chat.
      React.useLayoutEffect(() => {
        if (running) setReview('running')
        else if (running === false || hostUnread) setReview(previous => {
          if (previous === 'running' || (hostUnread && previous !== 'seen')) return 'unread'
          if (previous === 'seen' && !hostUnread) return null
          return previous
        })
      }, [key, running, hostUnread])
      React.useLayoutEffect(() => {
        if (!key) return
        if (review) window.sessionStorage.setItem(key, review)
        else window.sessionStorage.removeItem(key)
      }, [key, review])
      function inspect() {
        if (review === 'unread') setReview(hostUnread ? 'seen' : null)
      }
      if (status?.pendingInteraction) return ['attention', inspect]
      if (running) return ['writing', inspect]
      return [review === 'unread' ? 'attention' : 'idle', inspect]
    }
    const quillPositionKey = panel + '.quill-position'
    function readQuillPosition() {
      try {
        const point = JSON.parse(window.localStorage.getItem(quillPositionKey))
        if (point && [point.x, point.y].every(n => Number.isFinite(n) && n >= 0 && n <= 1)) return point
      } catch { /* Storage may be unavailable on this client. */ }
      return null
    }
    function useQuillDrag(toggle) {
      const [saved, setSaved] = React.useState(readQuillPosition)
      const [preview, setPreview] = React.useState(null)
      const gesture = React.useRef(null)
      const skipClick = React.useRef(false)
      function start(event) {
        if (event.button !== 0 || !event.isPrimary || gesture.current) return
        const chat = event.currentTarget.closest('.trpg-chat')
        const box = chat.getBoundingClientRect()
        gesture.current = {id:event.pointerId, chat, startX:event.clientX, startY:event.clientY,
          grabX:event.clientX - box.left, grabY:event.clientY - box.top, moved:false}
        skipClick.current = false
        event.currentTarget.setPointerCapture(event.pointerId)
      }
      function positionAt(event, drag) {
        if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 5) return null
        drag.moved = true
        const area = drag.chat.parentElement.getBoundingClientRect()
        const box = drag.chat.getBoundingClientRect()
        const fraction = (offset, travel, fallback) => travel > 0 ? Math.max(0, Math.min(1, offset / travel)) : fallback
        return {
          x:fraction(event.clientX - area.left - drag.grabX, area.width - box.width, saved?.x ?? 0.5),
          y:fraction(event.clientY - area.top - drag.grabY, area.height - box.height, saved?.y ?? 0.5),
        }
      }
      function move(event) {
        const drag = gesture.current
        if (drag?.id !== event.pointerId) return
        const point = positionAt(event, drag)
        if (point) setPreview(point)
      }
      function finish(event) {
        const drag = gesture.current
        if (drag?.id !== event.pointerId) return
        const point = positionAt(event, drag)
        gesture.current = null
        setPreview(null)
        if (!point) return
        skipClick.current = true
        setSaved(point)
        try { window.localStorage.setItem(quillPositionKey, JSON.stringify(point)) } catch { /* Keep the in-memory position. */ }
      }
      function cancel(event) {
        if (gesture.current?.id !== event.pointerId) return
        skipClick.current = gesture.current.moved
        gesture.current = null
        setPreview(null)
      }
      const point = preview ?? saved
      // Percentages of the workspace minus the same percentages of the panel keep it inside both edges on resize.
      const left = point && point.x * 100 + '%'
      const top = point && point.y * 100 + '%'
      return {
        style:point ? {left, top, right:'auto', bottom:'auto', transform:'translate(-' + left + ', -' + top + ')'} : undefined,
        events:{onPointerDown:start, onPointerMove:move, onPointerUp:finish, onPointerCancel:cancel, onLostPointerCapture:cancel,
          onClick:event => {
            if (!skipClick.current || event.detail === 0) toggle()
            skipClick.current = false
          }},
      }
    }
    const randomWhalePause = () => 20000 + Math.floor(Math.random() * 10001)
    function IntermittentWhale({state}) {
      const [cycle, setCycle] = React.useState(() => ({id:0, pause:randomWhalePause()}))
      return h('span', {key:cycle.id, className:'trpg-whale trpg-whale-cels', 'aria-hidden':true, 'data-clip':state,
        style:{'--trpg-sheet':`url("${whaleAssets}${whaleClips[state].sheet}")`,
          '--trpg-still':`url("${whaleAssets}${state}-still.avif")`, '--trpg-pause':cycle.pause + 'ms'},
        onAnimationEnd:() => setCycle({id:cycle.id + 1, pause:randomWhalePause()})})
    }
    function BlueWhale({state}) {
      if (state !== 'writing') return h(IntermittentWhale, {key:state, state})
      const src = whaleAssets + state
      return h('picture', {className:'trpg-whale', 'aria-hidden':true},
        h('source', {media:'(prefers-reduced-motion: reduce)', srcSet:src + '-still.avif'}),
        h('img', {src:src + '.avif', alt:'', draggable:false}))
    }
    function FloatingChat({state, inspect, pet, controls, t, children}) {
      const [collapsed, setCollapsed] = React.useState(true)
      const drag = useQuillDrag(() => {inspect(); setCollapsed(value => !value)})
      const bodyId = React.useId()
      const statusId = React.useId()
      const label = t(collapsed ? 'expand' : 'collapse')
      return h('aside', {className:'trpg-chat', style:drag.style, 'data-pet':pet, 'data-state':state, 'data-collapsed':collapsed ? '' : undefined, 'aria-label':t('chat')},
        h('div', {className:'trpg-chat-header'}, h('button', {type:'button', className:'trpg-chat-toggle', 'aria-label':label,
          'aria-controls':bodyId, 'aria-expanded':!collapsed, 'aria-describedby':statusId, ...drag.events},
          h(pet === 'quill' ? Quill : BlueWhale, {state}),
          !collapsed && h('svg', {className:'trpg-chat-chevron', width:16, height:16, viewBox:'0 0 24 24', 'aria-hidden':true},
            h('path', {d:'m6 9 6 6 6-6', fill:'none', stroke:'currentColor', strokeWidth:1.8, strokeLinecap:'round', strokeLinejoin:'round'}))),
          !collapsed && controls),
        h('span', {id:statusId, className:'trpg-chat-status', role:'status'}, t(state)),
        h('div', {id:bodyId, className:'trpg-chat-body', hidden:collapsed,
          onPointerDownCapture:inspect, onKeyDownCapture:inspect, onWheelCapture:inspect}, children))
    }
    const sessionPreference = panel + '.session'
    function readSessionPreference() {
      try {return window.sessionStorage.getItem(sessionPreference) ?? window.localStorage.getItem(sessionPreference)}
      catch {return null}
    }
    function sessionLabel(row, t) {
      if (row.blank) return t('newSession')
      return row.title?.trim() || t('untitled')
    }
    function useStoryboardSession(catalog, {useWorkspaces, retainSession, createSession, t}) {
      const workspaces = useWorkspaces(state => state)
      const ready = catalog.phase === 'ready' && workspaces.phase === 'ready'
      const [preferred, setPreferred] = React.useState(readSessionPreference)
      const {main, selected, choices} = React.useMemo(() => {
        const archived = new Set(workspaces.archivedSessionIds)
        const sessions = catalog.ids.map(id => catalog.byId[id]).filter(row => row && !archived.has(row.id) && row.origin !== 'subagent')
        const main = sessions.find(row => row.retainedBy.mainView)
        const selected = preferred ? sessions.find(row => row.id === preferred) : main
        const choices = sessions.filter(row => !row.blank)
        if (selected?.blank) choices.unshift(selected)
        return {main, selected, choices}
      }, [catalog.ids, catalog.byId, workspaces.archivedSessionIds, preferred])
      const id = selected?.id
      const [reference, setReference] = React.useState(null)
      const [error, setError] = React.useState('')
      const [creating, setCreating] = React.useState(false)
      const selectedPreset = catalog.projectionsBySession[id]?.values.agentPreset ?? selected?.projectionValues?.agentPreset
      const canCreate = ready && !creating && (!selected?.blank || (selectedPreset !== undefined && selectedPreset !== panel))
      const pending = React.useRef(null)
      React.useLayoutEffect(() => () => {pending.current = null}, [])
      React.useLayoutEffect(() => {
        setReference(null)
        if (!id) return
        let held
        try {held = retainSession(id)}
        catch (reason) {setError(t('openFailed') + ' · ' + reason.message); return}
        setReference(held)
        setPreferred(id)
        try {
          window.sessionStorage.setItem(sessionPreference, id)
          window.localStorage.setItem(sessionPreference, id)
        } catch { /* The current selection still lives in this window. */ }
        return () => held.release()
      }, [id, retainSession, t])

      function select(id) {
        pending.current = null
        setCreating(false)
        setError('')
        setPreferred(id)
      }
      async function create() {
        if (!canCreate || pending.current) return
        const request = Symbol()
        pending.current = request
        setCreating(true)
        setError('')
        const from = selected ?? main
        const workspace = from && workspaces.items.find(item => item.sessionIds.includes(from.id))
        const cwd = from && (catalog.projectionsBySession[from.id]?.values.workingDirectory ?? from.projectionValues?.workingDirectory ?? from.cwd)
        try {
          const location = workspace ? {workspaceId:workspace.workspaceId} : cwd ? {cwd} : {}
          const id = await createSession({...location, agentPreset:panel})
          if (pending.current === request) setPreferred(id)
        } catch (reason) {
          if (pending.current === request) setError(t('createFailed') + ' · ' + reason.message)
        } finally {
          if (pending.current === request) {pending.current = null; setCreating(false)}
        }
      }
      return {id, reference:reference?.sessionId === id ? reference : null, choices, ready, canCreate, creating, create, select, error}
    }
    function McpSettings({useMcpConfig, save, t}) {
      const config = useMcpConfig(state => state)
      const [draft, setDraft] = React.useState(null)
      const [saving, setSaving] = React.useState(false)
      const [message, setMessage] = React.useState('')
      const [status, setStatus] = React.useState(null)
      const enabled = config.value?.mcpEnabled
      const port = config.value?.mcpPort
      React.useEffect(() => {
        setStatus(null)
        if (!enabled) return
        const abort = new AbortController()
        let timer
        async function check() {
          try {
            const response = await fetch(base + 'mcp-status', {signal:abort.signal, cache:'no-store'})
            if (!response.ok) throw Error('HTTP ' + response.status)
            const next = await response.json()
            if (abort.signal.aborted) return
            if (next.port === port && ['error','ready'].includes(next.state)) setStatus(next)
            else timer = setTimeout(check, 400)
          } catch (error) {
            if (!abort.signal.aborted) setStatus({state:'error',port,error:error.message})
          }
        }
        check()
        return () => {abort.abort(); clearTimeout(timer)}
      }, [enabled,port,config.revision])
      if (config.status !== 'ready') return null
      const fields = draft ?? {enabled, port:String(port), revision:config.revision}
      function edit(change) {
        setDraft({...fields,...change})
        setMessage('')
      }
      async function submit(event) {
        event.preventDefault()
        setSaving(true)
        try {
          if (!await save(fields.enabled,Number(fields.port),fields.revision)) throw Error()
          setMessage('')
        } catch {setMessage(t('mcpDenied'))}
        finally {setDraft(null); setSaving(false)}
      }
      const live = enabled && status?.port === port ? status : null
      const prompt = live?.state === 'ready' && t('mcpText').replace('{url}',live.url)
      return h('section',{style:{display:'grid',gap:10,maxWidth:640}},
        h('p',{style:{margin:0}},t('mcpHelp')),
        h('form',{onSubmit:submit,style:{display:'flex',alignItems:'center',flexWrap:'wrap',gap:14}},
          h('label',null,h('input',{type:'checkbox',checked:fields.enabled,disabled:saving || !config.writable,
            onChange:e => edit({enabled:e.target.checked})}), ' ', t('mcpEnable')),
          h('label',null,t('mcpPort'),' ',h('input',{type:'number',min:1,max:65535,step:1,required:true,
            value:fields.port,disabled:saving || !config.writable,onChange:e => edit({port:e.target.value})})),
          h('button',{type:'submit',disabled:!draft || saving || !config.writable},t('mcpSave'))),
        enabled && !live && h('p',{role:'status'},t('mcpBusy')),
        live?.state === 'error' && h('p',{role:'alert'},live.error === 'EADDRINUSE' ? t('mcpOccupied') : t('mcpFailed') + ' · ' + live.error),
        prompt && h('label',null,t('mcpPrompt'),h('textarea',{readOnly:true,value:prompt,rows:5,style:{display:'block',width:'100%'}})),
        prompt && h('button',{type:'button',style:{justifySelf:'start'},onClick:async () => {
          try {await navigator.clipboard.writeText(prompt); setMessage(t('mcpCopied'))}
          catch {setMessage(t('mcpManual'))}
        }},t('mcpCopy')),
        message && h('span',{role:'status'},message))
    }
    function Workspace(props) {
      const {useSessions, useSessionStatus, SessionProvider, renderSlot, t} = props
      const catalog = useSessions(state => state)
      const session = useStoryboardSession(catalog, props)
      const [state, inspect] = useQuillStatus(session.id, catalog, useSessionStatus)
      const [owner, setOwner] = React.useState(null)
      const [view, setView] = React.useState(null)
      const page = view?.page
      const suggestions = catalog.byId[session.id]?.blank ? [{key:'nextStep'}] : page ? view.suggestions : []
      const [theme, setTheme] = React.useState('coc')
      const [pet, setPet] = React.useState(() => {
        try {return window.localStorage.getItem(panel + '.pet') === 'quill' ? 'quill' : 'blue-whale'}
        catch {return 'blue-whale'}
      })
      const [footerHeight, setFooterHeight] = React.useState(78)
      const controls = h('div', {className:'trpg-chat-sessions'},
        h('select', {'aria-label':t('select'), value:session.id ?? '', disabled:!session.choices.length,
          onChange:event => session.select(event.target.value)},
          !session.id && h('option', {value:'', disabled:true}, t(session.ready ? 'select' : 'loading')),
          session.choices.map(row => h('option', {key:row.id, value:row.id}, sessionLabel(row, t)))),
        h('button', {type:'button', disabled:!session.canCreate, onClick:session.create}, t(session.creating ? 'creating' : 'create')))
      return h('div', {className:'trpg-workspace', 'data-page':page, 'data-editor-theme':theme, style:{'--trpg-footer-height':footerHeight+'px'}}, h('style', null, css),
        h(Board, {sessionId:session.id ?? (session.ready ? null : undefined), onOwnerChange:setOwner,
          onPageChange:setView, onThemeChange:setTheme, onPetChange:setPet, onFooterHeight:setFooterHeight, t}),
        h(FloatingChat, {state, inspect, pet, controls, t},
          session.error && h('div', {className:'trpg-note', role:'alert'}, session.error),
          session.reference && owner === session.id && h(HelpSuggestions.Provider, {value:suggestions},
            h(SessionProvider, {session:session.reference}, renderSlot(chatSlot, {})))))
    }
    return {
      inject:['slots','locale','sessions','conversation','configForms'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(panel, dictionaries))
        const t = ctx.locale.bind(panel)
        ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
          name:'plugins.bundle.config', key:'nacha', locale:panel,
          inject:() => {
            const form = ctx.configForms.get('nacha')
            return {hooks:{mcpConfig:form},save:(enabled,port,revision) => form.mutate([
              {op:'set',path:['mcpEnabled'],value:enabled}, {op:'set',path:['mcpPort'],value:port},
            ],revision)}
          },
        }, props => props.view === 'summary' ? null : h(McpSettings,props)))
        ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({
          name:'conversation.input.dock', id:panel + '.prompts', order:30, locale:panel,
          inject:sessionId => ({
            hooks:{composerBlock:ctx.conversation.blocks.storeFor(sessionId)},
            focusInput:() => {
              const scope = ctx.sessions.scope(sessionId)
              if (scope) ctx.conversation.input.for(scope).focus()
            },
          }),
        }, SuggestedPrompts))
        ctx.slots.inject('main', function* () {
          yield ctx.slots.register({name:'main', key:panel, locale:panel, children:{[chatSlot]:{kind:'single', scope:'session'}},
            inject:() => ({
              retainSession:id => ctx.sessions.retain(id, {source:panel, facets:{conversation:true}}),
              createSession:options => ctx.sessions.create(options),
            })}, Workspace)
          yield ctx.slots.register({name:chatSlot}, ({renderFactorySlot}) => renderFactorySlot('conversation.content',
            {variant:'embedded', phase:'active', hero:false}, {slots:{views:Chat}}))
        })
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name:'sidebar.panellist', id:panel, order:1, label:() => t('sidebarLabel'),
        }, ({size}) => h('img',{
          width:size, height:size, alt:'', src:'/plugins/nacha/assets/nacha-icon.png',
          style:{filter:'drop-shadow(1px 0 0 white) drop-shadow(-1px 0 0 white) drop-shadow(0 1px 0 white) drop-shadow(0 -1px 0 white)'},
        })))
      },
    }
  },
})
