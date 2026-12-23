import * as Cordis from '@deepseek-ai/cordis'
import Loader from '@deepseek-ai/cordis-plugin-loader'
import * as Store from '@deepseek-ai/dsh-client-store'
import * as Zod from 'zod'

/**
 * Boot the DSH 0.3 Client module table inside the gateway-served phone page.
 *
 * This kernel deliberately imports no React and no app module: those are
 * evaluated only after the Host's own React and React DOM client have been
 * materialized from the new module system. The remote UI therefore shares one
 * React instance with every Host component it mounts.
 */
async function boot(): Promise<void> {
  const globals = globalThis as any
  await globals.__DSH_BOOT_READY__?.promise
  // DSH 0.3 seeds only the shell-linked platform modules: Cordis, Zod, and the
  // compiled client-store manifest. React and the UI libraries are registered
  // by the Host's own `immediately` rows.
  const storeManifest = (Store as any).__$dsh_client_module_manifest
  const modules = globals.__ModuleLoader__.create({
    boot: globals.__DSH_BOOT__,
    staticModules: [
      { id: '@deepseek-ai/cordis', factory: () => Cordis },
      { id: 'zod', factory: () => Zod },
      ...(storeManifest === undefined ? [] : [storeManifest]),
    ],
  })
  const ctx = new Cordis.Context()
  await ctx.plugin(Loader)
  ctx.loader.internal = modules
  // DSH 0.3 packages can carry package-local chunks that their entry bundle
  // registers on arrival. Start the stage-one prefetch before creating entries,
  // as the stock AppWebEntry does, so those chunks are present when React and
  // the UI primitives materialize.
  await Promise.all(modules.manifest.plugins
    .filter((row: any) => row.immediately)
    .map((row: any) => modules.prefetch(row.id).catch(() => {})))
  await modules.entries.start(ctx.loader, modules.manifest)
  await ctx.loader.await()
  // Loader.await settles failed/pending entries too. Never mistake settlement
  // for successful service activation (the original cause of issue #1).
  const unavailable = [...ctx.loader.entries()].filter((entry: any) => entry.fiber?.state !== 2).map((entry: any) => entry.options.name)
  // Share the Host's own React runtime with the phone view. The remote bundle's
  // `react` / `react-dom/client` imports resolve to the shims that read these.
  globals.__DSH_RC_REACT__ = await modules.import('react', import.meta.url, {})
  globals.__DSH_RC_REACT_DOM_CLIENT__ = await modules.import('react-dom/client', import.meta.url, {})
  const [ReactModule, ReactDOMClient, { App }, { Boundary }, { REMOTE_CSS }] = await Promise.all([
    import('react'), import('react-dom/client'), import('./app.js'), import('./common.js'), import('./style.js'),
  ])
  const React = ReactModule.default ?? ReactModule
  const style = document.createElement('style'); style.textContent = REMOTE_CSS; document.head.append(style)
  // The official renderer is registered for extension compatibility but its
  // desktop AppFrame is never mounted. Our root owns all ordinary navigation.
  ReactDOMClient.createRoot(document.getElementById('root')!).render(React.createElement(Boundary, { what: '远程界面' },
    unavailable.length ? React.createElement('details', { className: 'rc-error' },
      React.createElement('summary', null, '部分宿主功能未加载，相关页面可能不可用'),
      React.createElement('p', null, unavailable.join('、')),
      React.createElement('a', { href: '/?ui=native' }, '打开原生界面')) : null,
    React.createElement(App, { ctx: ctx as any })))
  globals.__DSH_RC_CONTEXT__ = ctx
}
void boot().catch(error => {
  console.error('[dsh-remote-control] remote boot failed', error)
  const root = document.getElementById('root')!
  root.replaceChildren()
  const message = document.createElement('p'); message.textContent = `远程界面加载失败：${error instanceof Error ? error.message : String(error)}`
  const retry = document.createElement('button'); retry.textContent = '重新加载'; retry.onclick = () => location.reload()
  const native = document.createElement('a'); native.href = '/?ui=native'; native.textContent = '打开原生界面'
  root.append(message, retry, native)
})
