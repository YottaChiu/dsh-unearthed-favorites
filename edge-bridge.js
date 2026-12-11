import { randomBytes, timingSafeEqual } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { readFileSync, writeFileSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'

const PATH = '/dsh-douyin-edge'
const LEASE_MS = 120_000
const MAX_BODY = 16_384
const BLOCKED = new Set(['login', 'verification', 'unavailable', 'tracks', 'timeout', 'closed'])

function captureDetail(counts) {
  const valid = (count) => Number.isInteger(count) && count >= 0 && count <= 300
  if (!valid(counts?.video) || !valid(counts?.audio)) return
  return `Edge 识别到 ${counts.video} 条画面轨、${counts.audio} 条声音轨`
}

export function createEdgeBridge({ dataDir, openHost, port = 37454 }) {
  const events = new EventEmitter()
  const keyFile = join(dataDir, 'edge-pairing-key')
  let key = ''
  let lastSeen = 0
  let lease = null
  let listenError = ''
  let pairedOrigin = ''
  let managed = false
  try {
    const saved = JSON.parse(readFileSync(keyFile, 'utf8'))
    if (/^[a-f0-9]{64}$/.test(saved.key)) key = saved.key
    if (/^chrome-extension:\/\/[a-p]{32}$/.test(saved.origin)) pairedOrigin = saved.origin
    managed = Boolean(key && saved.managed === true)
  } catch {}

  function persist(nextKey, origin, nextManaged) {
    mkdirSync(dataDir, { recursive: true, mode: 0o700 })
    const temporary = keyFile + '.tmp'
    writeFileSync(temporary, JSON.stringify({ key: nextKey, origin, managed: nextManaged }), { mode: 0o600 })
    renameSync(temporary, keyFile)
  }

  function status() {
    return {
      paired: Boolean(key), ready: Boolean(pairedOrigin), managed,
      connected: Boolean(lastSeen && Date.now() - lastSeen < 90_000),
      busy: Boolean(lease && (lease.completing || lease.expires > Date.now())), error: listenError,
    }
  }

  function clearConnection() {
    lastSeen = 0
    if (!lease?.completing) lease = null
    events.emit('activity')
  }

  function reset(next = '', nextManaged = false) {
    if (next) persist(next, '', nextManaged)
    else rmSync(keyFile, { force: true })
    key = next
    pairedOrigin = ''
    managed = nextManaged
    clearConnection()
  }

  function pair({ managed: nextManaged = false } = {}) {
    const address = server.address()
    if (!address) throw new Error(listenError || 'Edge 连接正在启动，请稍后再试')
    const next = randomBytes(32).toString('hex')
    reset(next, nextManaged)
    return 'http://127.0.0.1:' + address.port + PATH + '#' + next
  }

  async function handle(req, res) {
    const reply = (status, data) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(data))
    }
    const address = server.address()
    if (!address || req.headers.host !== '127.0.0.1:' + address.port || req.url !== PATH) {
      return reply(404, { ok: false })
    }
    const origin = req.headers.origin
    if (!/^chrome-extension:\/\/[a-p]{32}$/.test(origin ?? '') || (pairedOrigin && origin !== pairedOrigin)) {
      return reply(403, { ok: false })
    }
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Vary', 'Origin')
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Methods': 'POST',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type',
        'Access-Control-Allow-Private-Network': 'true',
      })
      return res.end()
    }
    if (req.method !== 'POST') return reply(405, { ok: false })
    const offered = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization ?? '')?.[1]
    if (!offered || !key || !timingSafeEqual(Buffer.from(offered), Buffer.from(key))) return reply(401, { ok: false })
    if (req.headers['content-type'] !== 'application/json') return reply(415, { ok: false })
    const chunks = []
    let size = 0
    for await (const chunk of req) {
      size += chunk.length
      if (size > MAX_BODY) return reply(413, { ok: false })
      chunks.push(chunk)
    }
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (!body || typeof body !== 'object' || offered !== key || (pairedOrigin && pairedOrigin !== origin)) {
      return reply(400, { ok: false })
    }
    if (!pairedOrigin) {
      if (body.action !== 'pair') return reply(401, { ok: false })
      persist(key, origin, managed)
      pairedOrigin = origin
    }
    const wasConnected = status().connected
    // 首次配对完成后，等扩展保存配对信息并主动领取，才能安全退出浏览器。
    if (body.action !== 'pair' || !managed) lastSeen = Date.now()
    if (body.action === 'pair' || !wasConnected) events.emit('activity')
    if (body.action === 'pair') return reply(200, { ok: true })
    if (lease && !lease.completing && lease.expires <= lastSeen) lease = null

    const host = openHost()
    if (body.action === 'claim') {
      if (lease || (managed && host.queue.edgeState().gate)) return reply(200, { ok: true, job: null })
      const task = host.queue.nextEdgeTask()
      if (!task) return reply(200, { ok: true, job: null })
      lease = { id: task.id, lease: randomBytes(24).toString('hex'), expires: lastSeen + LEASE_MS }
      events.emit('activity')
      return reply(200, { ok: true, job: { id: task.id, url: task.url, lease: lease.lease, foreground: managed } })
    }
    if (!lease || lease.completing || body.id !== lease.id || body.lease !== lease.lease) {
      return reply(409, { ok: false })
    }
    if (body.action === 'blocked' && BLOCKED.has(body.reason)) {
      const detail = body.reason === 'tracks' ? captureDetail(body.trackCounts) : undefined
      host.queue.failEdgeTask(lease.id, body.reason, detail)
      lease = null
      events.emit('activity')
      return reply(200, { ok: true })
    }
    if (body.action !== 'complete' || typeof body.videoUrl !== 'string' || typeof body.audioUrl !== 'string'
      || !Number.isFinite(body.duration)) return reply(400, { ok: false })

    const job = lease
    job.completing = true
    const { id } = job
    const { videoUrl, audioUrl, duration } = body
    Promise.resolve().then(() => host.attachTracks({ id, videoUrl, audioUrl, duration }))
      .catch(() => host.queue.failEdgeTask(id, 'tracks', '已识别双轨，但下载、校验或合并失败'))
      .catch(() => {})
      .finally(() => {
        if (lease === job) lease = null
        events.emit('activity')
      })
    return reply(202, { ok: true })
  }

  const server = createServer((req, res) => {
    handle(req, res).catch(() => {
      if (!res.headersSent) res.writeHead(400, { 'Content-Type': 'application/json' })
      res.end('{"ok":false}')
    })
  })
  server.on('error', (error) => {
    listenError = error.code === 'EADDRINUSE' ? 'Edge 连接端口已被占用' : 'Edge 本机连接启动失败'
    events.emit('unavailable')
  })
  server.on('listening', () => events.emit('listening'))
  server.listen(port, '127.0.0.1')
  server.unref()
  return {
    events, pair, status, clearConnection,
    unpair: () => { reset(); return status() },
    close: () => new Promise((resolve) => {
      server.close(() => resolve())
      server.closeAllConnections()
    }),
  }
}
