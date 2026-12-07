import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import test from 'node:test'
import { apply } from '../index.js'
import { createDouyinCli } from '../douyin-media.js'

const expired = { logged_in: false, open_id: 'original', credential_status: 'expired',
  expires_at: '2026-12-06T15:25:39.922157+08:00', reauthorization_reason: 'token_expired' }

async function fakeCli(t) {
  const directory = await mkdtemp(join(tmpdir(), 'unearthed-auth-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const path = join(directory, 'douyin-cli')
  const png = join(directory, 'qr.png')
  const fixtures = join(directory, 'fixtures.json')
  const calls = join(directory, 'calls')
  await writeFile(png, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aMhQAAAAASUVORK5CYII=', 'base64'))
  await writeFile(path, `#!/usr/bin/env node
const { appendFileSync, readFileSync } = require('node:fs')
const args = process.argv.slice(2)
appendFileSync(${JSON.stringify(calls)}, args.join(' ') + '\\n')
const data = JSON.parse(readFileSync(${JSON.stringify(fixtures)}, 'utf8'))
const key = args[0] === 'auth' ? args[2] || args[1] : args[1]
const response = data[key] || { ok: false, error: { code: 'UNEXPECTED_COMMAND' } }
if (key === '--begin' && response.data?.status === 'pending') process.stdout.write('terminal QR\\n')
process.stdout.write(JSON.stringify(response, null, 2) + '\\n')
process.exitCode = response.ok ? 0 : 1
`, { mode: 0o700 })
  return { path, png, fixtures: (responses) => writeFile(fixtures, JSON.stringify(responses)),
    calls: async () => (await readFile(calls, 'utf8')).trim().split('\n') }
}

test('expired CLI credentials reach the business command and require QR only after AUTH_REQUIRED', async (t) => {
  const fake = await fakeCli(t)
  const status = { ok: true, data: expired }
  await fake.fixtures({ status, favorites: { ok: false, error: { code: 'AUTH_REFRESH_FAILED' } } })
  const cli = createDouyinCli(fake.path)
  assert.equal(await cli.account(), 'original')
  await assert.rejects(cli.favorites({ min: '0', max: '1', count: 1 }), /续期失败/)
  assert.equal((await cli.authStatus('original')).status, 'renewable')
  await fake.fixtures({ status, favorites: { ok: false, error: { code: 'AUTH_REQUIRED' } } })
  await assert.rejects(cli.favorites({ min: '0', max: '1', count: 1 }), /扫码/)
  assert.equal((await cli.authStatus('original')).status, 'required')
  await fake.fixtures({ status: { ok: true, data: { ...expired, logged_in: true, open_id: 'other' } } })
  assert.equal((await cli.authStatus('original')).status, 'mismatch')
})

test('QR login deduplicates requests, respects the polling interval and rejects expired QR images', async (t) => {
  const fake = await fakeCli(t)
  let clock = Date.parse('2026-12-07T18:00:00+08:00')
  const originalClock = clock
  const cli = createDouyinCli(fake.path, { now: () => clock })
  const status = { ok: true, data: { logged_in: false, credential_status: 'missing' } }
  const pending = { ok: true, data: { status: 'pending', qr_image_path: fake.png,
    expires_at: new Date(clock + 10_000).toISOString(), retry_after_seconds: 2 } }
  await fake.fixtures({ status, '--begin': pending, '--complete': pending })
  const [login, sameLogin] = await Promise.all([cli.beginLogin('original'), cli.beginLogin('original')])
  assert.equal(login.status, 'pending')
  assert.equal(login.session, sameLogin.session)
  assert.equal(login.qr_image_path, undefined)
  assert.deepEqual(await cli.loginImage(login.session), await readFile(fake.png))
  assert.equal(await cli.loginImage('wrong-session'), null)
  assert.equal((await cli.completeLogin(login.session, 'original')).status, 'pending')
  assert.equal((await fake.calls()).filter((line) => line === 'auth login --begin').length, 1)
  assert.equal((await fake.calls()).filter((line) => line === 'auth login --complete').length, 0)
  clock += 2000
  const [first, second] = await Promise.all([
    cli.completeLogin(login.session, 'original'), cli.completeLogin(login.session, 'original'),
  ])
  assert.equal(first.status, 'pending')
  assert.equal(second.status, 'pending')
  assert.equal((await fake.calls()).filter((line) => line === 'auth login --complete').length, 1)
  clock = originalClock + 10_000
  assert.equal(await cli.loginImage(login.session), null)
  assert.equal((await cli.completeLogin(login.session, 'original')).status, 'expired')
  const next = { ...pending, data: { ...pending.data, expires_at: new Date(clock + 10_000).toISOString() } }
  await fake.fixtures({ status, '--begin': next })
  const refreshed = await cli.beginLogin('original')
  assert.notEqual(refreshed.session, login.session)
  clock += 2000
  await fake.fixtures({ status: { ok: true, data: { logged_in: true, open_id: 'other' } },
    '--complete': { ok: true, data: { status: 'success' } } })
  assert.equal((await cli.completeLogin(refreshed.session, 'original')).status, 'mismatch')
  assert.equal(await cli.loginImage(refreshed.session), null)
})

test('DSH serves QR images only through its authorized routes and leaves the queue binding intact', async (t) => {
  const fake = await fakeCli(t)
  const home = await mkdtemp(join(tmpdir(), 'unearthed-auth-host-'))
  const disposers = []
  t.after(async () => {
    disposers.reverse().forEach((dispose) => dispose?.())
    await rm(home, { recursive: true, force: true })
  })
  const directory = join(home, 'unearthed-favorites')
  const store = join(directory, 'douyin.json')
  await mkdir(directory)
  const queue = { account: 'original', items: {}, enabled: false, since: 100 }
  await writeFile(store, JSON.stringify(queue))
  const missing = { ok: true, data: { logged_in: false, credential_status: 'missing' } }
  const pending = { ok: true, data: {
    status: 'pending', qr_image_path: fake.png, expires_at: new Date(Date.now() + 60_000).toISOString(), retry_after_seconds: 1,
  } }
  await fake.fixtures({ status: missing, '--begin': pending })
  let route
  const ctx = {
    get(name) {
      if (name === 'webServer') return { register(value) { route = value } }
      if (name === 'connection') return { requestRejection: (req) => req.authorized ? undefined : 401 }
    },
    effect(start) { disposers.push(start()) },
    inject(names, start) { if (names.includes('webServer')) start(ctx) },
  }
  const savedHome = process.env.DSH_HOME
  try {
    process.env.DSH_HOME = home
    apply(ctx, { larkCliPath: '/usr/bin/false', douyinCliPath: fake.path, douyinEdgePort: 0 })
  } finally {
    if (savedHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = savedHome
  }
  async function request(action, body, authorized = true) {
    const req = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : [])
    Object.assign(req, { method: body ? 'POST' : 'GET', url: '/unearthed-favorites/douyin/' + action, authorized })
    const result = {}
    await route.handler(req, {
      writeHead(status, headers) { Object.assign(result, { status, headers }) },
      end(value) { result.body = result.headers['content-type']?.startsWith('application/json') ? JSON.parse(value) : value },
    })
    return result
  }
  assert.deepEqual((await request('auth-status')).body, { ok: true, status: 'required' })
  assert.equal((await request('auth-begin', {}, false)).status, 401)
  const start = (await request('auth-begin', {})).body
  assert.equal(start.status, 'pending')
  assert.equal(start.qr_image_path, undefined)
  const url = 'auth-qr?session=' + start.session
  assert.equal((await request(url, undefined, false)).status, 401)
  assert.equal((await request('auth-qr?session=invalid')).status, 404)
  const image = await request(url)
  assert.equal(image.headers['cache-control'], 'no-store')
  assert.equal(image.headers['content-type'], 'image/png')
  assert.deepEqual(image.body, await readFile(fake.png))
  await fake.fixtures({ status: { ok: true, data: { logged_in: true, open_id: 'original' } },
    '--complete': { ok: true, data: { status: 'success' } } })
  await new Promise((resolve) => setTimeout(resolve, start.retryAfterMs))
  assert.equal((await request('auth-complete', { session: start.session })).body.status, 'authorized')
  assert.equal((await request(url)).status, 404)
  assert.deepEqual(JSON.parse(await readFile(store, 'utf8')), queue)
})
