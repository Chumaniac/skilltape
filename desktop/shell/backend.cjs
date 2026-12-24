const { spawn } = require('node:child_process')
const { join } = require('node:path')
const { createInterface } = require('node:readline')
const { statSync } = require('node:fs')

function startBackend(workspace, onExit) {
  if (!statSync(workspace).isDirectory()) throw new Error('Invalid workspace')
  const root = join(__dirname, 'runtime')
  const binary = process.platform === 'win32' ? 'skilltape-console-api.exe' : 'skilltape-console-api'
  const allowed = ['SYSTEMROOT', 'WINDIR', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA',
    'HOME', 'USER', 'LOGNAME', 'TMP', 'TEMP', 'TMPDIR', 'LANG', 'LC_ALL', 'PATH']
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => allowed.includes(k.toUpperCase())))
  const child = spawn(join(root, binary), ['--workspace', workspace, '--bind', '127.0.0.1',
    '--port', '0', '--static-root', join(root, 'console'), '--exit-on-stdin-close'],
  { cwd: root, env, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] })
  const lines = createInterface({ input: child.stdout })
  const backend = { origin: null, stop() {
    backend.stopped = true
    lines.close()
    child.stdin.destroy()
    if (child.exitCode === null && !child.killed) child.kill()
  } }
  return new Promise((resolve, reject) => {
    const deadline = setTimeout(() => fail(new Error('Startup timeout')), 30000)
    function fail(error) {
      clearTimeout(deadline)
      if (backend.stopped) return
      backend.stop()
      reject(error)
      if (backend.origin) onExit(backend)
    }
    child.once('error', fail)
    child.once('exit', () => fail(new Error('Local API stopped')))
    // Only trust the dynamic port reported by our own child, never probe a fixed port.
    lines.once('line', async line => {
      const origin = /^SkillTape Console API listening at (http:\/\/127\.0\.0\.1:\d{1,5})$/.exec(line)?.[1]
      if (!origin) return fail(new Error('Missing API address'))
      try {
        const check = await fetch(origin + '/api/v1/build-info', { redirect: 'error', signal: AbortSignal.timeout(5000) })
        const identity = await check.json()
        const ui = require('./runtime/console/build-info.json')
        if (!check.ok || identity.version !== ui.version || identity.sourceRevision !== ui.sourceRevision ||
            identity.channel !== ui.channel || identity.dirty !== ui.dirty) throw new Error('Build mismatch')
        if (backend.stopped) return
        clearTimeout(deadline)
        backend.origin = origin
        resolve(backend)
      } catch (error) { fail(error) }
    })
  })
}

// Keep a stable storage origin across restarts. Never proxy arbitrary URLs or request headers.
async function serve(request, backend) {
  const url = new URL(request.url)
  if (url.protocol !== 'skilltape:' || url.host !== 'desktop' || url.username || url.password ||
      request.method !== 'GET' || !/^\/(?:assets\/|api\/v1\/|$|build-info\.json$)/.test(url.pathname)) {
    return new Response(null, {status: 403})
  }
  if (!backend?.origin || backend.stopped) return new Response(null, {status: 503})
  try {
    const response = await fetch(backend.origin + url.pathname + url.search, {
      signal: request.signal, redirect: 'error', headers: { 'accept-encoding': 'identity' }
    })
    const headers = new Headers({
      'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"
    })
    for (const name of ['content-type', 'retry-after']) {
      if (response.headers.has(name)) headers.set(name, response.headers.get(name))
    }
    return new Response(response.body, {status: response.status, headers})
  } catch { return new Response(null, {status: 503}) }
}
module.exports = { startBackend, serve }
