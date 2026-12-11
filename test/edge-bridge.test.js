import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createEdgeBridge } from '../edge-bridge.js'

const first = { id: '7666124291923024241', url: 'https://www.douyin.com/video/7666124291923024241' }
const tracks = {
  videoUrl: 'https://test.douyinvod.com/media-video-avc1/',
  audioUrl: 'https://test.douyinvod.com/media-audio-und-mp4a/',
  duration: 168,
}
const origin = 'chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'

async function setup(t, { importError } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'edge-bridge-test-'))
  const attached = []
  const failed = []
  const host = {
    queue: {
      nextEdgeTask: () => first,
      edgeState: () => ({ gate: failed.at(-1)?.reason === 'login' }),
      failEdgeTask: (id, reason, detail) => failed.push({ id, reason, ...(detail && { detail }) }),
    },
    attachTracks: async (input) => {
      if (importError) throw importError
      attached.push(input)
    },
  }
  const bridge = createEdgeBridge({ dataDir: dir, openHost: () => host, port: 0 })
  await once(bridge.events, 'listening')
  t.after(async () => { await bridge.close(); await rm(dir, { recursive: true, force: true }) })
  const pairing = bridge.pair()
  const url = new URL(pairing)
  const key = url.hash.slice(1)
  url.hash = ''
  const post = (body, auth = key, requestOrigin = origin) => fetch(url, {
    method: 'POST',
    headers: { origin: requestOrigin, authorization: 'Bearer ' + auth, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  assert.equal((await post({ action: 'pair' })).status, 200)
  return { bridge, post, attached, failed }
}

test('local Edge bridge requires a paired extension and only accepts the matching active job', async (t) => {
  const { bridge, post, attached } = await setup(t)
  assert.equal((await post({ action: 'claim' }, 'wrong')).status, 401)
  assert.equal((await post({ action: 'claim' }, undefined, 'https://www.douyin.com')).status, 403)
  const { job } = await (await post({ action: 'claim' })).json()
  assert.equal(job.id, first.id)
  assert.equal(bridge.status().connected, true)
  assert.equal((await (await post({ action: 'claim' })).json()).job, null)
  assert.equal((await post({ action: 'complete', id: 'wrong', lease: job.lease, ...tracks })).status, 409)
  assert.equal((await post({ action: 'complete', id: first.id, lease: job.lease, ...tracks })).status, 202)
  await new Promise(setImmediate)
  assert.deepEqual(attached, [{ id: first.id, ...tracks }])
  assert.equal((await post({ action: 'complete', id: first.id, lease: job.lease, ...tracks })).status, 409)
})

test('returns a browser gate to the original task and releases the claim', async (t) => {
  const { post, failed } = await setup(t)
  const { job } = await (await post({ action: 'claim' })).json()
  assert.equal((await post({ action: 'blocked', id: job.id, lease: job.lease, reason: 'login' })).status, 200)
  assert.deepEqual(failed, [{ id: job.id, reason: 'login' }])
})

test('reports capture counts without forwarding media URLs', async (t) => {
  const { post, failed } = await setup(t)
  const { job } = await (await post({ action: 'claim' })).json()
  assert.equal((await post({ action: 'blocked', id: job.id, lease: job.lease, reason: 'tracks',
    trackCounts: { video: 2, audio: 1, videoUrl: tracks.videoUrl } })).status, 200)
  assert.deepEqual(failed, [{ id: job.id, reason: 'tracks', detail: 'Edge 识别到 2 条画面轨、1 条声音轨' }])
})

test('distinguishes a host import failure from missing browser tracks', async (t) => {
  const { bridge, post, failed } = await setup(t, { importError: new Error(tracks.videoUrl) })
  const { job } = await (await post({ action: 'claim' })).json()
  const settled = once(bridge.events, 'activity')
  assert.equal((await post({ action: 'complete', id: job.id, lease: job.lease, ...tracks })).status, 202)
  await settled
  assert.deepEqual(failed, [{ id: job.id, reason: 'tracks', detail: '已识别双轨，但下载、校验或合并失败' }])
})

test('managed pairing revokes the old key and keeps a gated batch paused', async (t) => {
  const { bridge, post } = await setup(t)
  const managedKey = new URL(bridge.pair({ managed: true })).hash.slice(1)
  assert.equal((await post({ action: 'claim' })).status, 401)
  assert.equal(bridge.status().ready, false)
  assert.equal((await post({ action: 'pair' }, managedKey)).status, 200)
  assert.equal(bridge.status().connected, false)
  const { job } = await (await post({ action: 'claim' }, managedKey)).json()
  assert.equal(job.foreground, true)
  assert.equal(bridge.status().busy, true)
  assert.equal((await post({ action: 'blocked', id: job.id, lease: job.lease, reason: 'login' }, managedKey)).status, 200)
  assert.equal((await (await post({ action: 'claim' }, managedKey)).json()).job, null)
})

test('the extension takes tracks only from the task player document and submits them to the real bridge', async (t) => {
  const { bridge, attached } = await setup(t)
  const { readFile } = await import('node:fs/promises')
  const { runInNewContext } = await import('node:vm')
  const { setTimeout: pause } = await import('node:timers/promises')
  const worker = await readFile(new URL('../edge-extension/background.js', import.meta.url), 'utf8')
  const endpoint = new URL(bridge.pair())
  const key = endpoint.hash.slice(1)
  endpoint.hash = ''
  const storage = { config: { endpoint: endpoint.href, key } }
  const noop = { addListener() {} }
  let seeRequest
  let removed = false
  let openUrl
  let polls = 0
  const chromiumOrigin = 'chrome-extension://bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'
  const bridgeFetch = (url, options) => fetch(url, { ...options, headers: { ...options.headers, Origin: chromiumOrigin } })
  const pair = await bridgeFetch(endpoint.href, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
    body: JSON.stringify({ action: 'pair' }),
  })
  assert.equal(pair.status, 200)
  const observe = (url, overrides = {}) => seeRequest({
    url, tabId: 7, frameId: 0, statusCode: 206, initiator: 'https://www.douyin.com', documentId: 'main', ...overrides,
  })
  runInNewContext(worker, {
    URL, AbortSignal, setTimeout, fetch: bridgeFetch,
    chrome: {
      webRequest: { onResponseStarted: { addListener(fn) { seeRequest = fn } } },
      runtime: { onStartup: noop, onInstalled: noop, onMessage: noop },
      alarms: { get: async () => true, onAlarm: noop },
      storage: { local: { get: async () => storage, set: async (values) => Object.assign(storage, values) } },
      tabs: {
        create: async () => ({ id: 7 }),
        async update(_id, { url }) {
          openUrl = url
          observe('https://test.douyinvod.com/recommendation/media-video-avc1/', { documentId: 'previous' })
          observe(tracks.videoUrl)
          observe(tracks.audioUrl)
        },
        get: async () => ({ url: openUrl, status: 'complete' }),
        remove: async () => { removed = true },
      },
      scripting: { executeScript: async () => {
        polls++
        return [{ documentId: 'main', result: { duration: 168 } }]
      } },
    },
  }, { filename: 'edge-background.js' })
  for (let i = 0; i < 100 && !removed; i++) await pause(10)
  assert.equal(openUrl, first.url)
  assert.equal(polls, 1)
  assert.equal(removed, true)
  assert.deepEqual(attached, [{ id: first.id, ...tracks }])
})
