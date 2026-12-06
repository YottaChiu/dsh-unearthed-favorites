import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createEdgeBrowser } from '../edge-browser.js'

async function setup(t) {
  const dataDir = await mkdtemp(join(tmpdir(), 'edge-browser-test-'))
  t.after(() => rm(dataDir, { recursive: true, force: true }))
  const children = []
  const browser = createEdgeBrowser({
    dataDir,
    findBinary: () => '/Applications/Edge',
    spawnBrowser(binary, args) {
      const child = new EventEmitter()
      child.unref = () => {}
      child.kill = (signal) => { child.signal = signal }
      children.push({ binary, args, child })
      return child
    },
  })
  t.after(() => browser.close())
  return { browser, children, dataDir }
}

test('a paired browser starts only for media, drains the batch and closes its own process', async (t) => {
  const { browser, children, dataDir } = await setup(t)
  browser.reconcile({ ready: true })
  browser.reconcile({ ready: false, pending: true })
  assert.equal(children.length, 0)

  browser.reconcile({ ready: true, pending: true })
  browser.reconcile({ ready: true, pending: true })
  assert.equal(children.length, 1)
  assert.ok(children[0].args.includes('--user-data-dir=' + join(dataDir, 'edge-browser')))
  browser.reconcile({ ready: true, connected: true, busy: true })
  assert.equal(children[0].child.signal, undefined)
  browser.reconcile({ ready: true, connected: true })
  assert.equal(children[0].child.signal, 'SIGTERM')
  children[0].child.emit('close', 0)
  assert.equal(browser.status().running, false)
})

test('initial setup and a login gate keep the dedicated browser available', async (t) => {
  const { browser, children } = await setup(t)
  browser.open('edge://extensions')
  browser.reconcile({ ready: false })
  assert.equal(children[0].child.signal, undefined)
  browser.reconcile({ ready: true, connected: true, gate: true, pending: true })
  assert.equal(children[0].child.signal, undefined)
  browser.reconcile({ ready: true, connected: true, pending: true })
  browser.reconcile({ ready: true, connected: true })
  assert.equal(children[0].child.signal, 'SIGTERM')
  children[0].child.emit('close', 0)
  browser.reconcile({ ready: true, gate: true, pending: true })
  assert.equal(children.length, 1)
})
