import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import WebServer from '@deepseek-ai/dsh-host-webserver'
import type {} from '@deepseek-ai/dsh-client-connection'
import { createRequire } from 'node:module'
import { homedir, networkInterfaces } from 'node:os'
import { dirname, extname, join, resolve, sep } from 'node:path'
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { PairingService } from './pairing.js'
import { Gateway, LOCAL_RPC_CHANNEL, MANAGE_PATH, REMOTE_MARK } from './gateway.js'
import { TunnelManager, ROUTES, ROUTE_IDS, isTemporaryHost, type Route } from './tunnel.js'
import { body, gzipFor, isLoopback, json, sameOrigin } from './http.js'
import { gzipSync } from 'node:zlib'
import { isAccent, type Accent } from './accent.js'
import { detectSystemProxy, httpProxy, type SystemProxy } from './system-proxy.js'

export const name = '@copylee/dsh-remote-control'
export const inject = ['connection']
export const Config = z.object({
  gatewayPort: z.natural().max(65535).default(0).i18n({ 'zh-CN': { $description: '局域网网关端口；0 表示自动选择空闲端口。' } }),
})
export interface Config { gatewayPort?: number }
type Mode = 'public' | 'lan' | 'fixed'
const isRoute = (value: unknown): value is Route => ROUTE_IDS.includes(value as Route)
/** Where the tunnel's proxy comes from: the computer's own setting, an address typed in, or none. */
type ProxyMode = 'system' | 'manual' | 'off'
const isProxyMode = (value: unknown): value is ProxyMode => value === 'system' || value === 'manual' || value === 'off'
interface Preferences {
  autoStart: boolean; mode: Mode; proxy?: string; proxyMode: ProxyMode; accent: Accent; route: Route; ui: 'custom' | 'native'
  /** The port last used, tried again so the address a phone knows keeps working after a restart. */
  port?: number
}
const mime: Record<string, string> = { '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' }

/** Adapters that are rarely the network a phone is on: virtual switches, VPN / proxy tunnels. */
const VIRTUAL_ADAPTER = /vethernet|wsl|hyper-v|vmware|virtualbox|vbox|docker|loopback|tailscale|zerotier|tap|tun|vpn|clash|meta|wintun|utun|bluetooth/i

/** This computer's IPv4 addresses, the ones a phone on the same network can most likely reach first. */
export function lanAddresses(interfaces = networkInterfaces()): string[] {
  const rows = Object.entries(interfaces).flatMap(([name, list]) => (list ?? []).filter(row => row.family === 'IPv4' && !row.internal).map(row => ({ name, address: row.address })))
  const rank = (row: { name: string; address: string }) => {
    const [a = 0, b = 0] = row.address.split('.').map(Number)
    // Link-local and the 198.18/15 range used by TUN proxies are not reachable from a phone.
    if ((a === 169 && b === 254) || (a === 198 && (b === 18 || b === 19))) return 3
    if (VIRTUAL_ADAPTER.test(row.name)) return 2
    return a === 192 && b === 168 || a === 10 || (a === 172 && b >= 16 && b <= 31) ? 0 : 1
  }
  const ranked = rows.map((row, index) => ({ row, index, rank: rank(row) })).sort((x, y) => x.rank - y.rank || x.index - y.index)
  // Addresses no phone can reach are left out, unless there is nothing else.
  const usable = ranked.filter(item => item.rank < 3)
  return (usable.length ? usable : ranked).map(item => item.row.address)
}

/**
 * Obtain a browser session for the gateway's privileged loopback leg.
 *
 * DSH 0.3 removed the old `connection.authenticatedUrl` / `authorizeIndex`
 * helpers. The Token provider now publishes its process launch URL through
 * `webserver/entry-url`; exchanging that one-use URL at the loopback listener
 * mints the same signed browser Cookie a normal local browser receives.
 */
export async function hostCookie(ctx: Context, port: number, signal?: AbortSignal): Promise<string> {
  const base = `http://127.0.0.1:${port}/`
  const entries: Array<{ label?: string; url: string; open?: boolean }> = []
  ;(ctx as any).emit(ctx.webServer, 'webserver/entry-url', base, entries)
  const root = new URL(base)
  const entry = entries.find(candidate => {
    try {
      const url = new URL(candidate.url)
      return url.origin === root.origin && url.pathname === root.pathname && url.searchParams.getAll('token').length === 1 && Boolean(url.searchParams.get('token'))
    } catch { return false }
  })
  if (!entry) throw new Error('DSH 宿主未提供启动令牌登录地址，无法建立内部会话。')
  const timeout = AbortSignal.timeout(3_000)
  let response: Response
  try {
    response = await fetch(entry.url, { method: 'GET', redirect: 'manual', headers: { accept: 'text/html' }, signal: signal ? AbortSignal.any([signal, timeout]) : timeout })
  } catch (failure) {
    if (signal?.aborted) throw new Error('启动已取消。')
    if (timeout.aborted) throw new Error('DSH 宿主认证接口响应超时。')
    throw failure
  }
  const cookies = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [response.headers.get('set-cookie') ?? '']
  await response.body?.cancel().catch(() => {})
  const cookie = cookies.map(value => value.split(';')[0]?.trim() ?? '').find(value => value.length > 0) ?? ''
  if (!cookie) throw new Error(`DSH 宿主认证接口无法建立内部会话（HTTP ${response.status}）。`)
  return cookie
}

/**
 * During a cold DSH start `webServer` can become injectable before the token
 * provider that answers `webserver/entry-url` has registered its listener.
 * Keep the plugin's own setup synchronous (so its RPC bridge is registered
 * immediately), and wait for that listener only when a credential is needed.
 */
export async function hostCookieWhenReady(ctx: Context, port: number, attempts = 120, delayMs = 250, signal?: AbortSignal): Promise<string> {
  let lastFailure: unknown
  const deadline = Date.now() + Math.max(delayMs, attempts * delayMs)
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (signal?.aborted) throw new Error('启动已取消。')
    try {
      return await hostCookie(ctx, port, signal)
    } catch (failure) {
      lastFailure = failure
      if (signal?.aborted) throw new Error('启动已取消。')
      const remaining = deadline - Date.now()
      if (attempt + 1 >= attempts || remaining <= 0) break
      await new Promise<void>((resolve, reject) => {
        const abort = () => { clearTimeout(timer); reject(new Error('启动已取消。')) }
        const timer = setTimeout(() => { signal?.removeEventListener('abort', abort); resolve() }, Math.min(delayMs, remaining))
        signal?.addEventListener('abort', abort, { once: true })
      })
    }
  }
  throw lastFailure instanceof Error ? lastFailure : new Error('DSH 宿主认证接口尚未就绪。')
}

export async function apply(ctx: Context, config: Config = {}): Promise<void> {
  const profile = ctx.get('profileContext') as { name?: string } | undefined
  const storage = join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'dsh-remote-control', String(profile?.name || process.env.DSH_PROFILE || 'default').replace(/[^a-zA-Z0-9_-]/g, '_'))
  mkdirSync(storage, { recursive: true })
  const prefsFile = join(storage, 'preferences.json')
  let preferences: Preferences = { autoStart: false, mode: 'public', proxyMode: 'off', accent: 'orange', route: 'cloudflare', ui: 'custom' }
  let error: string | undefined
  if (existsSync(prefsFile)) {
    try {
      const stored = JSON.parse(readFileSync(prefsFile, 'utf8')) as Partial<Preferences>
      preferences = { ui: stored.ui === 'native' ? 'native' : 'custom', autoStart: stored.autoStart === true, mode: ['public', 'lan', 'fixed'].includes(String(stored.mode)) ? stored.mode! : 'public', proxy: typeof stored.proxy === 'string' ? stored.proxy : undefined,
        // No proxy unless asked for: a proxy's exit address is often one Cloudflare refuses, while the direct
        // route works. An address typed in before there was a choice still counts as asked for.
        proxyMode: isProxyMode(stored.proxyMode) ? stored.proxyMode : stored.proxy ? 'manual' : 'off', port: Number.isInteger(stored.port) && stored.port! > 0 && stored.port! < 65536 ? stored.port : undefined, accent: isAccent(stored.accent) ? stored.accent : 'orange', route: isRoute(stored.route) ? stored.route : 'cloudflare' }
    } catch {
      // A damaged preferences file must not keep the plugin from loading; device authorizations live elsewhere.
      error = '远程控制的偏好设置文件已损坏，已恢复默认设置（设备授权不受影响）。'
    }
  }
  function savePreferences(): void {
    const temporary = `${prefsFile}.${randomUUID()}.tmp`
    writeFileSync(temporary, JSON.stringify(preferences), { mode: 0o600 }); renameSync(temporary, prefsFile)
  }
  let gateway: Gateway | undefined
  let tunnel: TunnelManager | undefined
  let enabled = false, busy = false, disposed = false
  let activeMode: Mode | undefined
  let generation = 0, startup: AbortController | undefined
  let qr: { token: string; expiresAt: number } | undefined
  const pairing = new PairingService({ file: join(storage, 'devices.json'), onRevoke: id => gateway?.revoke(id), isOnline: id => gateway?.onlineIds().includes(id) ?? false })
  const ownedServer = !ctx.get('webServer')
  if (ownedServer) ctx.plugin(WebServer, { host: '127.0.0.1', port: 0 })
  let shutdown: () => Promise<void> = async () => {}
  ctx.effect(() => () => { disposed = true; return shutdown() }, 'remote-control cleanup')

  ctx.inject(['webServer'], async ready => {
    try {
    const upstreamPort = ready.webServer.port
    if (!upstreamPort) throw new Error('DSH WebServer 尚未就绪。')
    // Filled by start() once the host's one-use launch URL is available. Do not
    // await that here: it would leave the desktop RPC bridge unregistered during
    // cold boot (HTTP 405) if the auth provider is still starting.
    let credential = ''
    const require = createRequire(import.meta.url)
    // Prefer the running host's own web frontend so the native UI always matches the
    // host version; fall back to the copy this package depends on.
    const frontendPackage = (() => {
      try {
        return createRequire(realpathSync(process.argv[1]!)).resolve('@deepseek-ai/dsh-web-frontend/package.json')
      } catch {
        return require.resolve('@deepseek-ai/dsh-web-frontend/package.json')
      }
    })()
    const distRoot = join(dirname(frontendPackage), 'dist')
    const renderIndex = async (ui = preferences.ui) => {
      let html = await readFile(join(distRoot, 'index.html'), 'utf8')
      if (ui === 'custom') {
        html = html.replace(/<script type="module"[^>]*src="[^"]+"[^>]*><\/script>/, '<script type="module" src="/rc-assets/remote.js"></script><link rel="stylesheet" href="/rc-assets/style.css">')
          .replace('<div id="root"></div>', '<div id="root"><p>正在加载远程界面…</p><a href="/?ui=native">打开原生界面</a></div>')
      } else {
        // Never overlay the native interface with a fixed control. Mark only the
        // gateway-served native page so the plugin's own Client half can expose a
        // return action in the native sidebar, which is closed while chatting.
        html = html.replace('</head>', '<script>globalThis.__DSH_RC_REMOTE_NATIVE__=true</script></head>')
      }
      return ready.webServer.renderIndex(html.replace('<title>DeepSeek Harness</title>', '<title>DSH · 远程</title>'), ready.connection.browserPeer)
    }
    // Files of the app are compressed once and kept: they are the bulk of what a phone first downloads.
    const packed = new Map<string, Buffer>()
    const send = (req: IncomingMessage | undefined, res: ServerResponse, headers: Record<string, string>, key: string, data: Buffer): void => {
      if (data.length < 1024 || !gzipFor(req, headers['content-type'])) { res.writeHead(200, headers); res.end(data); return }
      let small = packed.get(key)
      if (!small) { if (packed.size > 256) packed.clear(); packed.set(key, small = gzipSync(data, { level: 9 })) }
      res.writeHead(200, { ...headers, 'content-encoding': 'gzip', vary: 'accept-encoding' }); res.end(small)
    }
    const asset = async (pathname: string, res: ServerResponse, req?: IncomingMessage): Promise<boolean> => {
      if (pathname.startsWith('/rc-assets/')) {
        const path = resolve(dirname(fileURLToPath(import.meta.url)), '.' + pathname.replace('/rc-assets/', '/'))
        if (!/^\/rc-assets\/[a-zA-Z0-9_.-]+\.(js|css|woff2?|ttf)$/.test(pathname)) { res.writeHead(404).end(); return true }
        try {
          const info = await stat(path), etag = `"${info.size.toString(16)}-${Math.floor(info.mtimeMs).toString(16)}"`
          // Chunks carry a content hash in their name. The entry and stylesheet do not, and must be
          // revalidated: a stale entry after a plugin update would ask for chunks that no longer exist.
          const hashed = /^\/rc-assets\/remote-.+-[A-Za-z0-9_-]{8}\.js$/.test(pathname)
          const headers = { 'content-type': mime[extname(path)] ?? 'application/octet-stream', 'cache-control': hashed ? 'private, max-age=31536000, immutable' : 'private, no-cache', etag }
          if (req?.headers['if-none-match'] === etag) { res.writeHead(304, headers).end(); return true }
          send(req, res, headers, `${path}:${etag}`, await readFile(path))
        } catch { res.writeHead(404).end() }
        return true
      }
      if (!pathname.startsWith('/assets/') && !['/favicon.svg', '/favicon-dark.svg', '/manifest.webmanifest'].includes(pathname)) return false
      const path = resolve(distRoot, `.${decodeURIComponent(pathname)}`)
      if (!path.startsWith(resolve(distRoot) + sep)) { res.writeHead(403).end(); return true }
      try { const info = await stat(path); send(req, res, { 'content-type': mime[extname(path)] ?? 'application/octet-stream', 'cache-control': 'private, max-age=3600' }, `${path}:${info.size}:${info.mtimeMs}`, await readFile(path)) }
      catch { res.writeHead(404).end() }
      return true
    }
    const baseURLs = () => !enabled || !gateway ? [] : activeMode === 'public' ? (tunnel?.phase === 'ready' && tunnel.url ? [tunnel.url] : []) : lanAddresses().map(ip => `http://${ip}:${gateway!.port}`)
    // The system's proxy is looked up at most every 15 seconds; the panel asks for status far more often.
    let detected: { at: number; value: SystemProxy | null } | undefined
    const systemProxy = async (fresh = false) => {
      if (fresh || !detected || Date.now() - detected.at > 15_000) detected = { at: Date.now(), value: await detectSystemProxy().catch(() => null) }
      return detected.value
    }
    // The QR library is loaded with the first code drawn, and a code is only redrawn when its link changes.
    let drawn: { url: string; image: string } | undefined
    const qrImage = async (url: string) => {
      if (drawn?.url !== url) drawn = { url, image: await (await import('qrcode')).default.toDataURL(url, { width: 260, margin: 2, errorCorrectionLevel: 'M' }) }
      return drawn.image
    }
    const status = async (local: boolean) => {
      const links = baseURLs().map(base => ({ base, url: qr ? `${base}/pair#pair=${qr.token}` : undefined }))
      const active = new Set(gateway?.onlineIds() ?? [])
      return {
        enabled, busy, mode: preferences.mode, activeMode, autoStart: preferences.autoStart, proxyConfigured: !!preferences.proxy, proxyMode: preferences.proxyMode, manualProxy: local ? preferences.proxy : undefined,
        systemProxy: preferences.proxyMode === 'system' && preferences.mode === 'public' ? await systemProxy() : undefined, accent: preferences.accent, ui: preferences.ui,
        route: preferences.route, activeRoute: enabled && activeMode === 'public' && tunnel?.route ? ROUTES[tunnel.route].name : undefined, routeNote: enabled && activeMode === 'public' ? tunnel?.note : undefined,
        phase: enabled ? activeMode === 'public' ? tunnel?.phase ?? 'starting' : 'ready' : error ? 'error' : 'off',
        error: error ?? tunnel?.error, warning: enabled && activeMode === 'public' ? tunnel?.warning : undefined, gatewayPort: gateway?.port ?? 0, local,
        expiresAt: qr?.expiresAt, links, qr: links[0]?.url ? await qrImage(links[0].url) : undefined,
        requests: local ? pairing.requests() : [], devices: pairing.list().map(({ host, ...device }) => ({ ...device, via: host === undefined ? undefined : isTemporaryHost(host) ? 'public' : 'lan', online: active.has(device.id) })),
        fixedAvailable: false, fixedReason: '尚未找到已验证、允许第三方使用的免费固定入口服务。',
        lanHint: '手机需与电脑处于同一局域网。若连接被防火墙阻断，请手动允许网关端口；插件不会修改防火墙。',
      }
    }
    const stop = async () => {
      ++generation
      startup?.abort(); startup = undefined
      enabled = false; activeMode = undefined; qr = undefined; pairing.invalidate()
      const current = gateway, currentTunnel = tunnel; gateway = undefined; tunnel = undefined
      await Promise.allSettled([currentTunnel?.stop(), current?.close()])
      // A device paired through a temporary public address holds a cookie for that address only.
      // The address does not come back, so the record can never be used again.
      pairing.prune(device => isTemporaryHost(device.host))
    }
    shutdown = stop
    const start = async () => {
      if (busy) throw new Error('连接操作正在进行，请稍后再试。')
      if (preferences.mode === 'fixed') throw new Error('这种连接方式暂不可用，请选择“同一 Wi‑Fi”或“任意网络”。')
      busy = true; error = undefined
      let ticket: number | undefined, controller: AbortController | undefined
      try {
        const mode = preferences.mode, route = preferences.route
        // Reserve this start before the first await. A concurrent local/remote stop
        // increments generation and aborts the credential exchange below.
        const stopping = stop(); controller = new AbortController(); startup = controller; ticket = generation
        await stopping; if (disposed || ticket !== generation || controller.signal.aborted) return
        const proxy = preferences.proxyMode === 'manual' ? preferences.proxy : preferences.proxyMode === 'system' && mode === 'public' ? (await systemProxy(true))?.url : undefined
        if (disposed || ticket !== generation || controller.signal.aborted) return
        credential = await hostCookieWhenReady(ready, upstreamPort, 120, 250, controller.signal)
        if (disposed || ticket !== generation || controller.signal.aborted) return
        const create = () => new Gateway({ pairing, upstreamPort, upstreamCookie: () => credential, manage, index: renderIndex, asset, addresses: mode === 'lan' ? lanAddresses : undefined, accent: () => preferences.accent, onError: (error, path) => { ctx.logger.warn('远程请求 %s 处理失败：%s', path, error instanceof Error ? (error.stack ?? error.message) : String(error)) } })
        const host = mode === 'lan' ? '0.0.0.0' : '127.0.0.1'
        let next = gateway = create()
        // The port of last time first: a phone's bookmark or open tab then still points at this computer.
        const wanted = config.gatewayPort || preferences.port || 0
        try { await next.listen(host, wanted) }
        catch (failure) {
          // Only a port that cannot be had is worth a second try on another one.
          if (config.gatewayPort || !wanted || !['EADDRINUSE', 'EACCES'].includes((failure as NodeJS.ErrnoException).code ?? '')) throw failure
          next = gateway = create(); await next.listen(host, 0)   // taken by something else since
        }
        if (!config.gatewayPort && next.port !== preferences.port) { preferences = { ...preferences, port: next.port }; try { savePreferences() } catch { /* only a convenience */ } }
        if (disposed || ticket !== generation || controller.signal.aborted) { await next.close(); return }
        enabled = true; activeMode = mode; qr = pairing.issue()
        if (mode === 'public') {
          const currentTunnel = tunnel = new TunnelManager(next, message => {
            if (ticket === generation && tunnel === currentTunnel) { error = message; void stop() }
          }); await currentTunnel.start(proxy, [route], join(storage, 'known_hosts'))
          if (disposed || ticket !== generation) await currentTunnel.stop()
        }
      } catch (failure) { if (ticket === generation && !controller?.signal.aborted) { error = failure instanceof Error ? failure.message : '启动失败。'; await stop() }; throw failure }
      finally { if (startup === controller) startup = undefined; busy = false }
    }
    async function manage(input: Record<string, unknown>, local: boolean): Promise<unknown> {
      switch (input.action) {
        case 'status': return status(local)
        // What the always-mounted sidebar entry polls: no QR code is rendered for it.
        case 'requests': return { enabled, accent: preferences.accent, requests: local ? pairing.requests() : [] }
        case 'scheduleCapabilities': return { available: !!ready.get('schedule') }
        case 'scheduleCreate': {
          const service = ready.get('schedule') as { create(request: unknown, actorSessionId?: string): Promise<unknown> } | undefined
          if (!service) throw new Error('此宿主尚未启用自动化服务。请在插件管理中启用实验性自动化插件。')
          if (typeof input.sessionId !== 'string' || !input.request || typeof input.request !== 'object') throw new Error('自动化请求格式不正确。')
          // Keep the legacy panel bridge on the rc.4 contract too: the request is
          // authoritative (title, prompt, timing, target); the actor session only
          // identifies which live Session receives change notices.
          return service.create(input.request, input.sessionId)
        }
        case 'start': if (!enabled) await start(); return status(local)
        case 'switch': {
          if (busy) throw new Error('连接操作正在进行，请稍后再试。')
          if (preferences.mode === activeMode && enabled && (activeMode === 'lan' || tunnel?.phase === 'ready')) return status(local)
          if (local) { await start(); return status(local) }
          busy = true
          const ticket = generation
          setTimeout(() => { busy = false; if (!disposed && ticket === generation) void start().catch(() => {}) }, 75)
          return { switching: true, mode: preferences.mode }
        }
        case 'stop': if (local) await stop(); else { ++generation; setTimeout(() => { void stop() }, 75) }; return { stopped: true }
        case 'refresh': if (!enabled) throw new Error('请先开启远程连接。'); qr = pairing.issue(); return status(local)
        case 'approve': if (!local) throw new Error('首次配对必须在本机确认。'); pairing.approve(String(input.id)); return status(local)
        case 'reject': if (!local) throw new Error('配对请求由本机处理。'); pairing.reject(String(input.id)); return status(local)
        case 'revoke': {
          const id = String(input.id)
          // Allow the management acknowledgement to reach the revoked caller.
          setTimeout(() => { try { pairing.revoke(id) } catch { error = '撤销失败，授权文件未能保存；请在本机重试。' } }, 75)
          return { revoked: true }
        }
        case 'rename': pairing.rename(String(input.id), String(input.name ?? '')); return status(local)
        case 'revokeAll': setTimeout(() => { try { pairing.revokeAll(); qr = undefined } catch { error = '撤销失败，请在本机重试。' } }, 75); return { revoked: true }
        case 'preferences': {
          if (busy && Object.keys(input).some(key => key !== 'action' && key !== 'accent')) throw new Error('请等待当前连接操作完成。')
          const next = { ...preferences }
          if (input.ui !== undefined) { if (input.ui !== 'custom' && input.ui !== 'native') throw new Error('界面选项不正确。'); next.ui = input.ui }
          if (typeof input.autoStart === 'boolean') next.autoStart = input.autoStart
          if (input.mode !== undefined) { if (!['public', 'lan', 'fixed'].includes(String(input.mode))) throw new Error('连接模式不正确。'); next.mode = input.mode as Mode }
          if (input.route !== undefined) { if (!isRoute(input.route)) throw new Error('线路不正确。'); next.route = input.route }
          if (input.accent !== undefined) { if (!isAccent(input.accent)) throw new Error('强调色不正确。'); next.accent = input.accent }
          if (input.proxyMode !== undefined) { if (!isProxyMode(input.proxyMode)) throw new Error('代理方式不正确。'); next.proxyMode = input.proxyMode }
          if (input.proxy !== undefined) {
            const value = String(input.proxy).trim()
            if (value) { const url = new URL(value); if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('代理需为不带用户名和密码的 HTTP(S) 地址。'); }
            next.proxy = value || undefined
          }
          const previous = preferences; preferences = next
          try { savePreferences() } catch (failure) { preferences = previous; throw failure }
          return status(local)
        }
        default: throw new Error('未知的远程控制操作。')
      }
    }
    const localHandler = async (req: IncomingMessage, res: ServerResponse) => {
      const admission = (ready.connection as any).admit({ headers: req.headers, method: req.method, url: req.url, socket: req.socket })
      const rejection = 'rejection' in admission ? admission.rejection : undefined
      // The gateway is itself a loopback caller holding the Host session; what it forwards is never local.
      if (rejection || req.headers[REMOTE_MARK] !== undefined || !isLoopback(req.socket.remoteAddress) || !sameOrigin(req)) { json(res, rejection ?? 403, { error: '本机面板需要宿主认证和本机连接。' }); return }
      if (req.method !== 'POST') { json(res, 405, { error: 'POST only' }); return }
      try { json(res, 200, await manage(await body(req), true)) }
      catch (failure) { json(res, 400, { error: failure instanceof Error ? failure.message : '操作失败。' }) }
    }
    ready.effect(() => ready.webServer.register({ kind: 'exact', path: MANAGE_PATH, handler: localHandler }), 'remote-control local management')
    // Desktop's trusted carrier is no longer a generic HTTP fetch proxy in DSH 0.3:
    // it speaks Connection RPC envelopes. Expose the local panel on an owner-only
    // logical channel; the gateway refuses this channel from paired phones.
    ready.effect(() => (ready.connection as any).rpc.handle(LOCAL_RPC_CHANNEL, async (endpoint: string, payload: unknown) => {
      if (endpoint !== 'manage') return { ok: false, error: { code: 'remote-control/unknown-endpoint', message: '未知的远程控制操作。', details: {} } }
      try {
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('请求格式不正确。')
        return { ok: true, value: await manage(payload as Record<string, unknown>, true) }
      } catch (failure) {
        return { ok: false, error: { code: 'remote-control/refused', message: failure instanceof Error ? failure.message : '操作失败。', details: {} } }
      }
    }), 'remote-control Desktop management')
    if (preferences.autoStart && !disposed) await start().catch(() => {})
    } catch (failure) {
      ctx.logger.warn('远程控制初始化失败：%s', failure instanceof Error ? (failure.stack ?? failure.message) : String(failure))
      throw failure
    }
  })
}
