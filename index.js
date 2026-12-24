import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFile } from 'node:child_process'

export const name = 'rocksvpn-update-notifier'
export const inject = ['webServer']

const DEFAULT_EXE = 'C:\\Program Files (x86)\\rocksvpn\\rocksvpn.exe'
const DEFAULT_INTERVAL = 60000
const STATE_FILE = path.join(os.homedir(), '.dsh', 'rocksvpn-update-notifier.json')
const ROUTE_BASE = '/api/rocksvpn-update'

function emptyState() {
  return {
    available: false,
    current: null,
    previous: null,
    productVersion: null,
    fileVersion: null,
    sig: null,
    alert: null,
    lastChecked: 0,
    ackedAt: 0,
    error: null,
  }
}

function loadState() {
  try {
    const raw = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'))
    if (raw && typeof raw === 'object') return { ...emptyState(), ...raw }
  } catch {}
  return emptyState()
}

function saveState(state) {
  fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true })
  const tmp = `${STATE_FILE}.${process.pid}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8')
  fs.renameSync(tmp, STATE_FILE)
}

function queryVersion(exePath) {
  return new Promise((resolve) => {
    const p = exePath.replace(/'/g, "''")
    const script = `$ErrorActionPreference='Stop'; $v=(Get-Item -LiteralPath '${p}').VersionInfo; Write-Output ($v.ProductVersion + '|' + $v.FileVersion)`
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
      windowsHide: true,
      timeout: 15000,
    }, (err, stdout) => {
      if (err) return resolve({ error: String(err.message || err) })
      const line = String(stdout || '').trim().split(/\r?\n/).map((s) => s.trim()).filter(Boolean).pop() || ''
      const parts = line.split('|')
      const product = (parts[0] || '').trim()
      const file = (parts[1] || '').trim()
      const version = product || file
      if (!version) return resolve({ error: 'empty-version' })
      resolve({ version, product, file })
    })
  })
}

function sendJson(res, code, payload) {
  if (res.writableEnded || res.destroyed) return
  if (res.headersSent) { res.end(); return }
  res.writeHead(code, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  res.end(JSON.stringify(payload))
}

function readBody(req, limit = 8192) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > limit) { reject(new Error('body-too-large')); req.destroy(); return }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

export function apply(ctx, config = {}) {
  const exePath = typeof config.exePath === 'string' && config.exePath.trim() ? config.exePath.trim() : DEFAULT_EXE
  const intervalMs = Math.max(5000, Number(config.intervalMs) || DEFAULT_INTERVAL)
  const state = loadState()
  let busy = false
  let disposed = false

  function publicState() {
    return {
      ok: true,
      available: !!state.available,
      current: state.current,
      previous: state.previous,
      alert: state.alert,
      lastChecked: state.lastChecked,
      ackedAt: state.ackedAt,
      error: state.error,
      exePath,
      intervalMs,
    }
  }

  async function poll() {
    if (busy || disposed) return
    busy = true
    const before = JSON.stringify({ a: state.available, c: state.current, s: state.sig, al: state.alert, e: state.error, pv: state.productVersion })
    try {
      state.lastChecked = Date.now()
      let st = null
      try { st = fs.statSync(exePath) } catch {}
      if (!st || !st.isFile()) {
        state.available = false
        state.error = 'exe-not-found'
        return
      }
      state.available = true
      const sig = `${st.size}:${Math.round(st.mtimeMs)}`
      let version = state.current
      if (state.sig !== sig || !state.current) {
        const q = await queryVersion(exePath)
        if (q.error) {
          state.error = `version-query-failed: ${q.error}`
          return
        }
        version = q.version
        state.productVersion = q.product || null
        state.fileVersion = q.file || null
        state.error = null
      } else {
        state.error = null
      }
      if (!version) return
      const baseline = state.baselineVersion
      if (!baseline) {
        state.baselineVersion = version
        state.current = version
        state.previous = null
        state.alert = null
      } else if (version !== baseline) {
        const prev = baseline
        state.baselineVersion = version
        state.previous = prev
        state.current = version
        state.alert = {
          id: `${Date.now()}-${version}`,
          version,
          previous: prev,
          detectedAt: Date.now(),
        }
      } else {
        state.current = version
      }
      state.sig = sig
    } finally {
      busy = false
      const after = JSON.stringify({ a: state.available, c: state.current, s: state.sig, al: state.alert, e: state.error, pv: state.productVersion })
      if (after !== before) {
        try { saveState(state) } catch {}
      }
    }
  }

  ctx.effect(() => {
    const timer = setInterval(() => { void poll() }, intervalMs)
    if (typeof timer.unref === 'function') timer.unref()
    void poll()
    return () => { disposed = true; clearInterval(timer) }
  })

  const routes = [
    {
      kind: 'exact',
      path: `${ROUTE_BASE}/status`,
      handler: (req, res) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 405, { ok: false, error: 'method-not-allowed' })
        sendJson(res, 200, publicState())
      },
    },
    {
      kind: 'exact',
      path: `${ROUTE_BASE}/check`,
      handler: async (req, res) => {
        if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'method-not-allowed' })
        await poll()
        sendJson(res, 200, publicState())
      },
    },
    {
      kind: 'exact',
      path: `${ROUTE_BASE}/ack`,
      handler: async (req, res) => {
        if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'method-not-allowed' })
        let id = null
        try {
          const raw = await readBody(req)
          if (raw.trim()) {
            const body = JSON.parse(raw)
            id = body && typeof body.id === 'string' ? body.id : null
          }
        } catch {
          return sendJson(res, 400, { ok: false, error: 'invalid-json' })
        }
        if (!state.alert) return sendJson(res, 200, { ok: true, cleared: false, ...publicState() })
        if (id && state.alert.id !== id) return sendJson(res, 409, { ok: false, error: 'alert-id-mismatch', alert: state.alert })
        state.alert = null
        state.ackedAt = Date.now()
        try { saveState(state) } catch {}
        sendJson(res, 200, { ok: true, cleared: true, ...publicState() })
      },
    },
  ]

  for (const route of routes) {
    ctx.effect(() => ctx.webServer.register(route))
  }
}
