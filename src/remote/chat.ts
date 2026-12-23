import { ask, confirmAction } from './dialog.js'
import * as React from 'react'
import { marked } from 'marked'
import { useStore, useLoad, useAction, value, cacheText, cachedText, label, type Host } from './common.js'
import { Icon } from './icons.js'
import { Picker } from './picker.js'
import { callRemote, chatContent, pendingInteraction, CapabilityNotice, missingCapabilities } from './host.js'
const h = React.createElement
/**
 * Where an image written as a file path in a reply can be loaded from: the Host's authenticated
 * file route, as its own chat does. A relative path is taken from the session's working folder.
 */
function imageResolver(cwd: string | undefined) {
  return { resolve(value: string): string | undefined {
    let path: string
    try { path = decodeURIComponent(value.split(/[?#]/u)[0] ?? '') } catch { return undefined }
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(path) || path.startsWith('data:')) return undefined   // a web address: the renderer handles it
    const absolute = /^[a-zA-Z]:[\\/]/.test(path) || path.startsWith('/')
    if (!absolute) { if (!cwd) return undefined; path = `${cwd.replace(/[\\/]+$/, '')}/${path.replace(/^\.[\\/]/, '')}` }
    // No network shares, no control characters.
    if (/^[\\/]{2}/.test(path) || [...path].some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) return undefined
    return new URL(`api/file?path=${encodeURIComponent(path)}`, document.baseURI).href
  } }
}
/** URLs that are safe to place in a reply rendered on the phone. Raw HTML is never injected. */
function markdownUrl(href: unknown, image = false): string | undefined {
  const value = String(href ?? '').trim()
  if (/^(https?:|mailto:|#|\/|\.\/|\.\.\/)/i.test(value)) return value
  if (image && /^data:image\/(?:png|jpe?g|gif|webp);base64,/i.test(value)) return value
  return undefined
}
/** Render marked's inline tokens as React text nodes and elements (no HTML strings). */
function inlineTokens(tokens: any[] | undefined, keyPrefix: string): React.ReactNode[] {
  return (tokens ?? []).map((token: any, index: number) => {
    const key = `${keyPrefix}:i${index}`
    switch (token.type) {
      case 'text':
      case 'escape': return token.tokens?.length ? h(React.Fragment, { key }, ...inlineTokens(token.tokens, key)) : (token.text ?? token.raw ?? '')
      case 'strong': return h('strong', { key }, ...inlineTokens(token.tokens, key))
      case 'em': return h('em', { key }, ...inlineTokens(token.tokens, key))
      case 'del': return h('del', { key }, ...inlineTokens(token.tokens, key))
      case 'codespan': return h('code', { key, className: 'rc-md-code-inline' }, token.text)
      case 'br': return h('br', { key })
      case 'checkbox': return h('input', { key, type: 'checkbox', checked: !!token.checked, readOnly: true, disabled: true, className: 'rc-md-task', 'aria-label': token.checked ? '已完成' : '未完成' })
      case 'link': {
        const href = markdownUrl(token.href)
        const children = inlineTokens(token.tokens, key)
        return href ? h('a', { key, href, title: token.title ?? undefined, target: href.startsWith('#') ? undefined : '_blank', rel: 'noopener noreferrer' }, ...children) : h('span', { key, title: token.href }, ...children)
      }
      case 'image': {
        const src = markdownUrl(token.href, true)
        return src ? h('img', { key, src, alt: token.text ?? '', title: token.title ?? undefined, loading: 'lazy', className: 'rc-md-image' }) : h('span', { key }, token.text || token.href)
      }
      case 'html': return token.text ?? token.raw ?? ''
      default:
        if (token.tokens?.length) return h(React.Fragment, { key }, ...inlineTokens(token.tokens, key))
        return token.text ?? (token.type === 'br' ? h('br', { key }) : token.raw ?? '')
    }
  })
}
/** Render marked's block tokens as themed React elements. */
function markdownBlocks(tokens: any[] | undefined, keyPrefix: string): React.ReactNode[] {
  const out: React.ReactNode[] = []
  for (const [index, token] of (tokens ?? []).entries()) {
    const key = `${keyPrefix}:b${index}`
    switch (token.type) {
      case 'space': case 'def': break
      case 'paragraph': out.push(h('p', { key }, ...inlineTokens(token.tokens, key))); break
      case 'text': out.push(token.tokens?.length ? h(React.Fragment, { key }, ...inlineTokens(token.tokens, key)) : h('p', { key }, token.text ?? token.raw ?? '')); break
      case 'heading': out.push(h(`h${Math.min(6, Math.max(1, token.depth || 2))}`, { key, className: 'rc-md-heading' }, ...inlineTokens(token.tokens, key))); break
      case 'code': out.push(h('pre', { key, className: 'rc-md-code' }, h('code', { className: token.lang ? `language-${String(token.lang).split(/\s/)[0]}` : undefined }, token.text ?? ''))); break
      case 'blockquote': out.push(h('blockquote', { key, className: 'rc-md-quote' }, ...markdownBlocks(token.tokens, key))); break
      case 'list': {
        const start = token.ordered && Number.isFinite(token.start) ? { start: token.start } : {}
        out.push(h(token.ordered ? 'ol' : 'ul', { key, className: 'rc-md-list', ...start },
          ...(token.items ?? []).map((item: any, itemIndex: number) => h('li', { key: `${key}:l${itemIndex}` }, ...markdownBlocks(item.tokens, `${key}:l${itemIndex}`)))))
        break
      }
      case 'table': {
        const align = (index: number): React.CSSProperties | undefined => {
          const value = token.align?.[index]
          return value ? { textAlign: value } : undefined
        }
        out.push(h('div', { key, className: 'rc-md-table-wrap' },
          h('table', { className: 'rc-md-table' },
            h('thead', null, h('tr', null, ...(token.header ?? []).map((cell: any, cellIndex: number) => h('th', { key: `h${cellIndex}`, style: align(cellIndex) }, ...inlineTokens(cell.tokens, `${key}:h${cellIndex}`))))),
            h('tbody', null, ...(token.rows ?? []).map((row: any[], rowIndex: number) => h('tr', { key: `r${rowIndex}` }, ...row.map((cell: any, cellIndex: number) => h('td', { key: `c${cellIndex}`, style: align(cellIndex) }, ...inlineTokens(cell.tokens, `${key}:r${rowIndex}:c${cellIndex}`)))))))))
        break
      }
      case 'hr': out.push(h('hr', { key, className: 'rc-md-hr' })); break
      case 'html': out.push(h('p', { key, className: 'rc-md-html' }, token.text ?? token.raw ?? '')); break
      default:
        if (token.tokens?.length) out.push(h('p', { key }, ...inlineTokens(token.tokens, key)))
        else if (token.text) out.push(h('p', { key }, token.text))
    }
  }
  return out
}
export function Markdown({ text, streaming = false }: { text: string; streaming?: boolean; cwd?: string }) {
  // DSH 0.3 ships its rich Markdown renderer as a dynamic module-table bundle
  // tied to the host's React instance. The standalone phone UI keeps its own
  // React tree, so it renders Markdown locally as safe React nodes instead.
  const blocks = React.useMemo(() => {
    try { return markdownBlocks(marked.lexer(text ?? '', { gfm: true, breaks: true }) as any[], 'md') }
    catch { return [h('p', { key: 'fallback' }, text ?? '')] }
  }, [text])
  return h('div', { className: 'rc-markdown', 'data-streaming': streaming ? 'true' : undefined }, ...blocks)
}

export function Chat({ ctx, sessionId, onSession }: { ctx: Host; sessionId: string; onSession: (id: string) => void }): React.ReactElement {
  const missing = missingCapabilities(ctx, ['sessions.retain', 'uiConversation.binding', 'uiSession.pendingInteractions.getSnapshot', 'conversation.fileUploads.getSnapshot', 'conversation.sendSession'])
  return missing.length ? h(CapabilityNotice, { missing }) : h(ReadyChat, { ctx, sessionId, onSession })
}
function ReadyChat({ ctx, sessionId, onSession }: { ctx: Host; sessionId: string; onSession: (id: string) => void }): React.ReactElement {
  const [binding, setBinding] = React.useState<Host>(), [openError, setOpenError] = React.useState('')
  React.useEffect(() => {
    let live = true
    let ref: Host
    try { ref = ctx.sessions.retain(sessionId, { source: 'controllerOperation', facets: { conversation: true } }) }
    catch (failure) { setOpenError(failure instanceof Error ? failure.message : String(failure)); return }
    ref.ready.then((next: Host) => { if (live) setBinding(next) }, (failure: Error) => { if (live) setOpenError(failure.message) })
    return () => { live = false; ref.release() }
  }, [ctx, sessionId])
  if (openError) return h('div', { className: 'rc-error' }, openError)
  return binding ? h(BoundChat, { ctx, binding, sessionId, onSession }) : h('div', { className: 'rc-skeleton' }, '正在读取会话…')
}
function ImageBlock({ ctx, sessionId, attachment }: { ctx: Host; sessionId: string; attachment: Host }) {
  const image = useLoad<Host>(() => ctx.uiConversation.imageUrl(sessionId, attachment) as Promise<string>, [ctx, sessionId, attachment.id])
  return image.data ? h('a', { href: image.data, target: '_blank', rel: 'noopener' }, h('img', { src: image.data, alt: '会话附件', loading: 'lazy' })) : h('span', { className: 'rc-muted' }, image.error || '加载图片…')
}
function Blocks({ ctx, sessionId, blocks, streaming = false }: { ctx: Host; sessionId: string; blocks: Host[]; streaming?: boolean }) {
  const cwd: string | undefined = useStore(ctx.sessions.list).byId?.[sessionId]?.cwd
  return h(React.Fragment, null, ...blocks.map((block, i) => {
    const kind = block.kind ?? block.type
    if (kind === 'text') return h(Markdown, { key: i, text: block.text ?? '', streaming, cwd })
    if (kind === 'reasoning' || kind === 'thinking') return h('details', { key: i, className: 'rc-tool-event' }, h('summary', null, '思考过程'), h(Markdown, { text: block.text || block.thinking || '' }))
    if (kind === 'image' && block.attachment) return h(ImageBlock, { key: i, ctx, sessionId, attachment: block.attachment })
    if (kind === 'tool-call') return h('details', { key: i, className: 'rc-tool-event' }, h('summary', null, block.name), h('pre', null, block.argsRaw))
    if (kind === 'file') return h('div', { key: i, className: 'rc-chip' }, block.name || block.path || '文件附件')
    return null
  }))
}
function BoundChat({ ctx, binding, sessionId, onSession }: { ctx: Host; binding: Host; sessionId: string; onSession: (id: string) => void }): React.ReactElement {
  const session = useStore(binding.session)
  const conversation = React.useMemo(() => ctx.uiConversation.binding(binding), [ctx, binding])
  const chatSource = React.useMemo(() => { const source = conversation.target('chat'); conversation.activate('chat'); return source }, [conversation])
  const chat = useStore(chatSource)
  const pendingBySession = useStore(ctx.uiSession.pendingInteractions)
  const pending = pendingInteraction(pendingBySession, sessionId)
  const uploads = useStore(ctx.conversation.fileUploads)
  const [draft, setDraft] = React.useState(() => cachedText(`dsrc-draft:${sessionId}`))
  const [attachments, setAttachments] = React.useState<Host[]>([]), [view, setView] = React.useState('chat')
  const attachmentsRef = React.useRef(attachments); attachmentsRef.current = attachments
  // Switching sessions or closing the page must not leave uploaded draft bytes behind on the computer.
  React.useEffect(() => () => { for (const attachment of attachmentsRef.current) { try { ctx.conversation.releaseDraftAttachment(attachment.id) } catch { /* already released by the Host */ } } }, [ctx])
  const uploadBlocked = attachments.some((a: Host) => uploads[a.id]?.status !== 'ready'), uploadFailed = attachments.some((a: Host) => uploads[a.id]?.status === 'error')
  const [follow, setFollow] = React.useState(true), [model, setModel] = React.useState('')
  /** The sheet above the message box: thinking effort, permissions, agent, tool trace. */
  const [options, setOptions] = React.useState(false)
  /** The menu behind the plus button: what can be added to a message, and the session's slash commands. */
  const [menu, setMenu] = React.useState(false)
  // The session's own command catalogue, as the computer's "/" menu reads it. A Host without it leaves the menu with File only.
  const commands = useLoad<Host[]>(async () => {
    const list = ctx.remote?.commands?.list
    if (typeof list !== 'function') return []
    const rows = value<Host[]>(await ctx.remote.commands.list(sessionId))
    return Array.isArray(rows) ? rows : []
  }, [ctx, sessionId])
  const scroll = React.useRef<HTMLDivElement>(null), picker = React.useRef<HTMLInputElement>(null), input = React.useRef<HTMLTextAreaElement>(null)
  const action = useAction()
  const models = useLoad<Host>(() => callRemote(ctx, 'models', 'catalog').then(value), [ctx])
  const permissions = useLoad<Host>(() => callRemote(ctx, 'permissionPresets', 'catalog').then(value), [ctx])
  const presets = useLoad<Host>(() => callRemote(ctx, 'agentPresets', 'list').then(value), [ctx])
  const permissionSource = React.useMemo(() => binding.session.projections.faceOf('permissions'), [binding])
  const permission = useStore(permissionSource)
  const presetSource = React.useMemo(() => binding.session.projections.faceOf('agentPreset'), [binding])
  const preset = useStore(presetSource)
  const modelSource = React.useMemo(() => binding.session.projections.faceOf('modelSelection'), [binding])
  const modelState = useStore(modelSource)
  const selection = modelState.next ?? models.data?.default
  React.useEffect(() => { if (selection?.provider && selection?.model) setModel(`${selection.provider}/${selection.model}`) }, [selection?.provider, selection?.model])
  React.useEffect(() => { cacheText(`dsrc-draft:${sessionId}`, draft) }, [draft, sessionId])
  // The message box grows with its text, up to a third of the screen.
  React.useLayoutEffect(() => {
    const el = input.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, Math.max(120, window.innerHeight / 3))}px`
  }, [draft])
  React.useEffect(() => { if (follow && scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight }, [chat, session.pendingSubmissions, follow])
  const commandNames = new Set<string>((commands.data ?? []).map((row: Host) => String(row?.name ?? '')))
  /** Run one slash-command line on the computer; its outcome appears in the conversation. */
  const runCommand = (line: string) => action.run(async () => {
    const outcome = value<Host>(await binding.session.command(line))
    if (outcome && outcome.matched === false) throw new Error(`电脑上没有“${line.split(/\s/)[0]}”这个指令`)
    setFollow(true)
  }, '')
  const send = async () => {
    if (!draft.trim() && !attachments.length) return
    if (uploadBlocked) { action.setError(uploadFailed ? '有附件上传失败，请点附件旁的重试或移除后再发送。' : '附件仍在上传，请稍候。'); return }
    // A line that begins with the name of one of the session's commands is that command, as on the computer.
    const typed = /^\/([^\s/]+)/.exec(draft.trim())
    if (typed && commandNames.has(typed[1]!) && !attachments.length) {
      const line = draft.trim()
      setDraft('')
      return runCommand(line)
    }
    const result = await action.run(async () => {
      const outcome = await ctx.conversation.sendSession(binding.session, draft, attachments.map(a => a.id), 'queue')
      if (outcome?.kind === 'error') throw new Error(outcome.text || '消息提交失败，草稿已保留')
      value(outcome); setDraft(''); setAttachments([]); setFollow(true)
    }, '')
    return result
  }
  const uploadLabel = (id: string) => {
    const upload = uploads[id]
    if (!upload) return ' · 等待上传'
    if (upload.status === 'ready') return ' · 已就绪'
    if (upload.status === 'error') return ' · 上传失败'
    if (typeof upload.loaded === 'number') return ` · 上传中 ${Math.max(1, Math.round(upload.loaded / 1024))}${typeof upload.total === 'number' && upload.total > 0 ? ` / ${Math.max(1, Math.round(upload.total / 1024))}` : ''} KB`
    return ' · 上传中'
  }
  const content = chatContent(chat)
  const modelOptions = (models.data?.groups ?? []).flatMap((provider: Host) => (provider.models ?? []).map((m: Host) => ({ provider: provider.id, providerName: provider.name || provider.label || provider.id, model: m.id ?? m.model, name: m.name ?? m.id ?? m.model, reasoning: m.reasoning })))
  const currentModel = modelOptions.find((m: Host) => `${m.provider}/${m.model}` === model)
  const trace = view === 'trace'
  // What the agent did between its replies (thinking, tool calls) is folded into one line per run,
  // so a long task reads as its replies, not as a column of tool names.
  type Step = { key: string; name: string; body: React.ReactNode }
  const messages: React.ReactNode[] = []
  let steps: Step[] = []
  const flush = () => {
    if (!steps.length) return
    const counts = new Map<string, number>()
    for (const step of steps) counts.set(step.name, (counts.get(step.name) ?? 0) + 1)
    const summary = [...counts].map(([name, count]) => count > 1 ? `${name} ×${count}` : name).join('、')
    messages.push(h('details', { key: `steps:${steps[0]!.key}`, className: 'rc-steps', open: trace },
      h('summary', null, h('span', { className: 'rc-steps-count' }, `${steps.length} 步`), h('span', { className: 'rc-steps-names' }, summary)),
      ...steps.map(step => h('details', { key: step.key, className: 'rc-tool-event' }, h('summary', null, step.name), step.body))))
    steps = []
  }
  const say = (key: string, blocks: Host[], interrupted = false) => {
    if (!blocks.length && !interrupted) return
    flush()
    messages.push(h('article', { key, className: 'rc-message assistant' },
      h(Blocks, { ctx, sessionId, blocks }), interrupted ? h('div', { className: 'rc-message-label' }, '已停止') : null))
  }
  for (const node of content.nodes as Host[]) {
    if (node.kind === 'user' || node.kind === 'steering') {
      flush(); messages.push(h('article', { key: node.seq, className: 'rc-message user' }, h(Blocks, { ctx, sessionId, blocks: node.content })))
    } else if (node.kind === 'assistant') {
      let spoken: Host[] = [], part = 0
      for (const [index, block] of (node.blocks as Host[] ?? []).entries()) {
        const kind = block.kind ?? block.type
        if (kind === 'reasoning' || kind === 'thinking') {
          say(`${node.seq}:${part++}`, spoken); spoken = []
          steps.push({ key: `${node.seq}:r${index}`, name: '思考', body: h(Markdown, { text: block.text || block.thinking || '' }) })
        } else if (kind === 'tool-call') { say(`${node.seq}:${part++}`, spoken); spoken = [] }   // shown with its result below
        else spoken.push(block)
      }
      say(`${node.seq}:${part}`, spoken, !!node.interrupted)
    } else if (node.kind === 'tool-result') {
      steps.push({ key: `t${node.seq}`, name: `${node.call?.name || node.callId}${node.isError ? '（失败）' : ''}`,
        body: h(React.Fragment, null, node.call?.argsRaw ? h('pre', null, node.call.argsRaw) : null, h(Blocks, { ctx, sessionId, blocks: node.content })) })
    } else if (node.kind === 'command') {
      // A slash command that ran: its name, and what it answered when it answered in words.
      flush()
      const said = typeof node.outcome?.text === 'string' ? node.outcome.text : ''
      messages.push(h('div', { key: `c${node.seq}`, className: node.outcome?.kind === 'error' ? 'rc-error' : 'rc-tool-event' }, `/${node.name}${typeof node.args === 'string' && node.args ? ` ${node.args}` : ''}${said ? ` · ${said}` : ''}`))
    } else if (node.kind === 'turn-error') {
      flush(); messages.push(h('div', { key: node.seq, className: 'rc-error' }, node.message || node.code))
    } else if (trace) {
      steps.push({ key: `n${node.seq}`, name: String(node.kind), body: h('pre', null, JSON.stringify(node, null, 2)) })
    }
  }
  flush()
  const empty = !content.nodes.length && !content.partial && !(session.pendingSubmissions ?? []).length

  const pickModel = (key: string) => {
    const picked = modelOptions.find((m: Host) => `${m.provider}/${m.model}` === key)
    if (picked) void action.run(async () => { value(await callRemote(ctx, 'session', 'selectModel', { sessionId, provider: picked.provider, model: picked.model })); setModel(`${picked.provider}/${picked.model}`) }, '')
  }
  const pickPermission = async (mode: string) => {
    if (/full|全部|完全/.test(mode) && !await confirmAction('完全权限允许修改电脑文件与设置。继续？')) return
    void action.run(() => binding.session.command(`/permission ${mode}`), '')
  }
  // The plus menu, in the order of the computer's: things to add, then commands. A row either runs at once or
  // writes the command into the message box for its words to be added.
  const KNOWN: Record<string, { label: string; hint: string; section: 'add' | 'command'; fill?: boolean; open?: 'options' }> = {
    goal: { label: '目标', hint: '设置或查看长期任务目标', section: 'add', fill: true },
    plan: { label: '计划', hint: '进入或退出计划模式', section: 'add' },
    feedback: { label: '反馈', hint: '发送关于当前会话的反馈', section: 'add', fill: true },
    compact: { label: '压缩', hint: '压缩以上对话内容', section: 'command' },
    permission: { label: '权限', hint: '切换权限预设', section: 'command', open: 'options' },
    model: { label: '模型', hint: '选择本会话使用的模型', section: 'command', open: 'options' },
    export: { label: '导出', hint: '导出当前会话', section: 'command' },
  }
  const pickCommand = (row: Host) => {
    const name = String(row.name), known = KNOWN[name]
    setMenu(false)
    if (name === 'model') { requestAnimationFrame(() => (document.querySelector('.rc-composer-bar .rc-model') as HTMLElement | null)?.click()); return }
    if (known?.open === 'options') { setOptions(true); return }
    if (known ? known.fill : !!row.input?.hint) { setDraft(`/${name} `); requestAnimationFrame(() => input.current?.focus()); return }
    void runCommand(`/${name}`)
  }
  const menuRow = (key: string, title: string, hint: string, onClick: () => void) => h('button', { key, type: 'button', className: 'rc-picker-option', disabled: action.busy, onClick },
    h('span', { className: 'rc-picker-label' }, title, hint ? h('small', null, hint) : null))
  const listed = (commands.data ?? []).filter((row: Host) => typeof row?.name === 'string' && row.name)
  // The computer's order: goal, plan, feedback; then compact, permission, model, export, and whatever else the session has.
  const ORDER = ['goal', 'plan', 'feedback', 'compact', 'permission', 'model', 'export']
  const rank = (row: Host) => { const at = ORDER.indexOf(row.name); return at < 0 ? ORDER.length : at }
  const adds = listed.filter((row: Host) => KNOWN[row.name]?.section === 'add').sort((a: Host, b: Host) => rank(a) - rank(b))
  // The model list is drawn by this page, not a command of the Host: it has its row all the same.
  const rest = [...listed.filter((row: Host) => KNOWN[row.name]?.section !== 'add' && row.name !== 'model'), ...(modelOptions.length ? [{ name: 'model' }] : [])]
    .sort((a: Host, b: Host) => rank(a) - rank(b))
  const plusMenu = h('div', { className: 'rc-sheet rc-menu', role: 'menu', 'aria-label': '添加与指令' },
    h('div', { className: 'rc-picker-group' }, '添加'),
    menuRow('file', '文件', '上传图片或文件', () => { setMenu(false); picker.current?.click() }),
    ...adds.map((row: Host) => menuRow(row.name, KNOWN[row.name]!.label, KNOWN[row.name]!.hint, () => pickCommand(row))),
    rest.length ? h('div', { className: 'rc-picker-group' }, '指令') : null,
    ...rest.map((row: Host) => menuRow(row.name, KNOWN[row.name]?.label ?? `/${row.name}`, KNOWN[row.name]?.hint ?? String(row.description ?? ''), () => pickCommand(row))),
    commands.error ? h('p', { className: 'rc-muted' }, '指令列表读取失败，仍可上传文件。') : null)
  const sheet = h('div', { className: 'rc-sheet' },
    currentModel?.reasoning?.efforts?.length ? h('div', { className: 'rc-sheet-row' }, '思考强度',
      h(Picker, { className: 'rc-sheet-pick', label: '思考强度', value: selection?.reasoningEffort ?? currentModel.reasoning.defaultEffort ?? '', disabled: action.busy,
        choices: currentModel.reasoning.efforts.map((effort: Host) => ({ value: effort.id, label: effort.name })),
        onChange: (effort: string) => { void action.run(() => callRemote(ctx, 'session', 'selectModel', { sessionId, provider: currentModel.provider, model: currentModel.model, reasoningEffort: effort }), '') } })) : null,
    permissions.data?.options?.length ? h('div', { className: 'rc-sheet-row' }, '权限模式',
      h(Picker, { className: 'rc-sheet-pick', label: '权限模式', value: permission?.currentValue ?? '', disabled: action.busy, placeholder: '未选择', onChange: (mode: string) => { void pickPermission(mode) },
        choices: permissions.data.options.map((option: Host) => ({ value: option.value, label: option.name, hint: option.description })) })) : null,
    presets.data?.presets?.length ? h('div', { className: 'rc-sheet-row', title: session.blank ? undefined : '会话开始后 Agent 配置固定' }, 'Agent',
      h(Picker, { className: 'rc-sheet-pick', label: 'Agent 预设', value: typeof preset === 'string' ? preset : '', disabled: action.busy || !session.blank, placeholder: '默认 Agent',
        choices: [{ value: '', label: '默认 Agent' }, ...presets.data.presets.map((option: Host) => ({ value: option.id, label: option.name || option.id, disabled: !!option.broken }))],
        onChange: (id: string) => { void action.run(() => callRemote(ctx, 'agentPresets', 'select', sessionId, id), '') } })) : null,
    h('label', { className: 'rc-sheet-row' }, '显示工具轨迹',
      h('input', { type: 'checkbox', checked: trace, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setView(e.target.checked ? 'trace' : 'chat') })))

  return h(React.Fragment, null,
    h('div', { className: 'rc-scroll', ref: scroll, onScroll: () => { const el = scroll.current; if (el) setFollow(el.scrollHeight - el.scrollTop - el.clientHeight < 100) } },
      h('div', { className: 'rc-chat' },
        ...[models, permissions, presets].filter(load => load.error).map((load, index) => h('p', { key: `capability-${index}`, className: 'rc-notice', role: 'alert' },
          load.error, ' ', h('button', { className: 'rc-text', onClick: load.reload }, '重试'), ' ', h('a', { href: '/?ui=native' }, '打开原生界面'))),
        session.hasMore ? h('button', { className: 'rc-pill rc-older', disabled: session.loadingOlder, onClick: () => { void action.run(() => binding.session.loadOlder(), '') } }, '加载更早的消息') : null,
        empty ? h('div', { className: 'rc-welcome' }, h('h1', null, '今天，我们继续做什么？'), h('p', null, '这里与你的电脑共享同一个会话。')) : null,
        ...messages,
        content.partial ? h('article', { className: 'rc-message assistant', 'aria-label': '实时回复' }, h(Blocks, { ctx, sessionId, blocks: content.partial.blocks, streaming: true })) : null,
        ...content.runningCalls.map((call: Host) => h('div', { key: call.callId, className: 'rc-tool-event rc-live' }, `${call.name} · 执行中`)),
        ...(session.pendingSubmissions ?? []).map((echo: Host) => h('article', { key: echo.requestId, className: 'rc-message user' }, echo.text, h('div', { className: 'rc-muted' }, '正在提交…'))),
        session.running && !content.partial ? h('p', { className: 'rc-thinking', role: 'status' }, '正在处理…') : null,
        trace ? h(Subtasks, { ctx, sessionId, onSession }) : null),
      !follow ? h('button', { className: 'rc-round rc-jump', 'aria-label': '回到最新消息', onClick: () => setFollow(true) }, h(Icon, { name: 'down' })) : null),
    h('div', { className: 'rc-composer-wrap' },
      pending ? h(Interaction, { key: pending.key, pending }) : null,
      action.error || session.promptError ? h('div', { className: 'rc-error', role: 'alert' }, action.error || session.promptError?.message || '消息提交失败，请检查连接。不会自动重复发送。') : null,
      uploadFailed ? h('div', { className: 'rc-error', role: 'alert' }, '有附件上传失败。请点附件旁的“重试”或移除后再发送。') : null,
      menu ? plusMenu : null,
      options ? sheet : null,
      h('div', { className: 'rc-composer' },
        attachments.length ? h('div', { className: 'rc-attachments' }, ...attachments.map(a => h('span', { key: a.id, className: 'rc-chip' }, a.name || a.file?.name || '附件', uploadLabel(a.id),
          uploads[a.id]?.status === 'error' ? h('button', { type: 'button', className: 'rc-text', onClick: () => { ctx.conversation.retryFileUpload(sessionId, a.id) } }, '重试') : null,
          h('button', { type: 'button', className: 'rc-text', 'aria-label': '移除附件', onClick: () => { ctx.conversation.releaseDraftAttachment(a.id); setAttachments(previous => previous.filter(x => x.id !== a.id)) } }, '×')))) : null,
        h('textarea', { 'aria-label': '消息', placeholder: '给 DSH 发消息', value: draft, rows: 1, ref: input,
          onChange: (event: React.ChangeEvent<HTMLTextAreaElement>) => setDraft(event.target.value),
          onKeyDown: (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
            if (event.nativeEvent.isComposing || event.key !== 'Enter') return
            // With a keyboard and mouse, Enter sends and Shift+Enter breaks the line. On a touch
            // keyboard Enter always breaks the line; the send button submits.
            const keyboard = matchMedia('(pointer: fine)').matches
            if (event.ctrlKey || event.metaKey || (keyboard && !event.shiftKey)) { event.preventDefault(); void send() }
          } }),
        h('div', { className: 'rc-composer-bar' },
          h('input', { type: 'file', accept: '*/*', multiple: true, hidden: true, ref: picker, onChange: (event: React.ChangeEvent<HTMLInputElement>) => { try { setAttachments(previous => [...previous, ...ctx.conversation.createDrafts(sessionId, Array.from(event.target.files || []), true)]) } catch (e) { action.setError(String(e)) }; event.target.value = '' } }),
          h('button', { className: 'rc-round rc-plain', 'aria-label': '添加文件或使用指令', 'aria-expanded': menu, onClick: () => { setMenu(!menu); setOptions(false) } }, h(Icon, { name: 'plus' })),
          h('button', { className: 'rc-round rc-plain', 'aria-label': '会话选项', 'aria-expanded': options, onClick: () => { setOptions(!options); setMenu(false) } }, h(Icon, { name: 'sliders' })),
          modelOptions.length ? h(Picker, { className: 'rc-model', label: '会话模型', value: model, disabled: action.busy, placeholder: '选择模型', onChange: pickModel,
            // The same model can be offered by several providers: list them under the provider's name.
            choices: modelOptions.map((m: Host) => ({ value: `${m.provider}/${m.model}`, label: m.name, group: m.providerName })) }) : h('span', { className: 'rc-model rc-muted' }, '默认模型'),
          session.running ? h('button', { className: 'rc-round rc-stop', 'aria-label': '停止生成', onClick: () => { void action.run(() => binding.session.cancel(), '') } }, h(Icon, { name: 'stop' })) : null,
          h('button', { className: 'rc-round rc-send', 'aria-label': '发送消息', disabled: action.busy || uploadBlocked || (!draft.trim() && !attachments.length), onClick: () => { void send() } }, h(Icon, { name: 'send' }))))))
}
function Subtasks({ ctx, sessionId, onSession }: { ctx: Host; sessionId: string; onSession: (id: string) => void }) {
  const list = useStore(ctx.sessions.list)
  const children = (list.ids ?? []).filter((id: string) => list.byId[id]?.parentId === sessionId)
  return children.length ? h('section', { className: 'rc-card' }, h('h3', null, '子任务'), ...children.map((id: string) => h('button', { key: id, className: 'rc-pill', onClick: () => onSession(id) }, list.byId[id].displayTitle || id, list.byId[id].running ? ' · 执行中' : ' · 已结束'))) : null
}
function Interaction({ pending }: { pending: Host }) {
  const action = useAction(), [answers, setAnswers] = React.useState<Record<string, string>>({})
  return h('section', { className: 'rc-card rc-approval' },
    pending.kind === 'approval' ? h(React.Fragment, null, h('h3', null, '需要你的批准'), h('p', null, pending.toolName), h('p', { className: 'rc-muted' }, label(pending.displayReason, typeof pending.reason === 'string' ? pending.reason : '')), h('div', { className: 'rc-actions' }, h('button', { disabled: action.busy || !pending.answerable, onClick: async () => { void action.run(() => pending.answer('rejected'), '') } }, '拒绝'), h('button', { className: 'rc-primary', disabled: action.busy || !pending.answerable, onClick: async () => { void action.run(() => pending.answer('allowed-once'), '') } }, '允许这一次'))) :
    Array.isArray(pending.questions) ? h(Question, { pending }) : h('p', { className: 'rc-notice' }, '会话正在等待一项这个页面还不支持的确认，请在电脑上处理。'),
    action.error ? h('p', { className: 'rc-error', role: 'alert' }, action.error) : null)
}
function Question({ pending }: { pending: Host }) {
  const state = useStore(pending), action = useAction()
  const [selected, setSelected] = React.useState<Record<string, string[]>>({}), [custom, setCustom] = React.useState<Record<string, string>>({})
  const edit = () => pending.engage?.()
  return h('div', { onFocus: () => pending.holdFocus?.(), onBlur: (e: React.FocusEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) pending.releaseFocus?.() } },
    h('h3', null, pending.kind === 'plan-review' ? '确认方案' : '需要你的回答'),
    state.countdown?.running ? h('p', { className: 'rc-muted' }, `等待回答：${Math.ceil(state.countdown.remainingMs / 1000)} 秒`, h('button', { onClick: () => pending.takeTime() }, '我需要更多时间')) : null,
    ...pending.questions.map((q: Host) => h('fieldset', { key: q.id, className: 'rc-card', disabled: action.busy || state.closed || state.channel === 'none' }, h('legend', null, q.question), q.detail ? h(Markdown, { text: q.detail }) : null,
      ...(q.options ?? []).map((o: Host) => h('label', { key: o.label, className: 'rc-question-option' }, h('input', { type: q.multiSelect ? 'checkbox' : 'radio', name: `question-${q.id}`, checked: selected[q.id]?.includes(o.label) ?? false, onChange: () => { edit(); setSelected(previous => ({ ...previous, [q.id]: q.multiSelect ? previous[q.id]?.includes(o.label) ? (previous[q.id] ?? []).filter(s => s !== o.label) : [...(previous[q.id] ?? []), o.label] : [o.label] })); if (!q.multiSelect) setCustom(previous => ({ ...previous, [q.id]: '' })) } }), h('span', null, o.label, o.description ? h('small', { className: 'rc-muted', style: { display: 'block' } }, o.description) : null))),
      h('label', { className: 'rc-label' }, '补充回答', h('input', { 'aria-label': `回答：${q.question}`, placeholder: '也可以输入回答', value: custom[q.id] || '', onChange: (e: React.ChangeEvent<HTMLInputElement>) => { edit(); setCustom(previous => ({ ...previous, [q.id]: e.target.value })); if (!q.multiSelect) setSelected(previous => ({ ...previous, [q.id]: [] })) } })))),
    h('button', { className: 'rc-primary', disabled: action.busy || state.closed || state.channel === 'none' || pending.questions.some((q: Host) => !selected[q.id]?.length && !custom[q.id]?.trim()), onClick: () => { void action.run(() => pending.answer({ answers: pending.questions.map((q: Host) => ({ id: q.id, selected: selected[q.id] ?? [], ...(custom[q.id]?.trim() ? { custom: (custom[q.id] ?? '').trim() } : {}) })) }), '') } }, '提交回答'),
    action.error ? h('p', { className: 'rc-error' }, action.error) : null)
}
