import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { apply } from '../index.js'

test('removes and restores notes through the shared index without deleting documents', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'favorites-archive-'))
  const devices = []
  t.after(async () => {
    for (const device of devices) device.stop()
    await rm(root, { recursive: true, force: true })
  })

  const meetingUrl = 'https://my.feishu.cn/minutes/Meeting'
  const meetingDoc = 'https://my.feishu.cn/docx/MeetingNote'
  const videoId = '7666124291923024241'
  const videoToken = 'douyin:' + videoId
  const videoUrl = 'https://www.douyin.com/video/' + videoId
  const videoDoc = 'https://my.feishu.cn/docx/VideoNote'
  const cloud = join(root, 'index.md')
  const revision = join(root, 'revision')
  const rejectWrite = join(root, 'reject-write')
  const cli = join(root, 'lark-cli')
  await writeFile(cloud, [
    '# 收藏出土 · 索引', '收藏出土索引账本', '',
    '| 时间 | 标题 | 时长 | 妙记 | 纪要文档 |',
    '| 2026-12-05 20:00 | 项目例会 | 2m | [妙记](' + meetingUrl + ') | [纪要](' + meetingDoc + ') |',
  ].join('\n'))
  await writeFile(revision, '1')
  await writeFile(cli, `#!${process.execPath}
const fs = require('node:fs')
const [first, second, third] = process.argv.slice(2)
const args = process.argv.slice(2)
const get = (flag) => args[args.indexOf(flag) + 1]
const ok = (data) => console.log(JSON.stringify({ ok: true, data }))
if (first === 'docs' && second === '+fetch' && get('--doc') === 'Index') {
  ok({ document: { content: fs.readFileSync('${cloud}', 'utf8'), revision_id: Number(fs.readFileSync('${revision}', 'utf8')) } })
} else if (first === 'docs' && second === '+update' && get('--doc') === 'Index') {
  const rev = Number(fs.readFileSync('${revision}', 'utf8'))
  if (fs.existsSync('${rejectWrite}') || Number(get('--revision-id')) !== rev) process.exit(1)
  fs.writeFileSync('${cloud}', fs.readFileSync(get('--content').slice(1)))
  fs.writeFileSync('${revision}', String(rev + 1))
  ok({ document: {} })
} else if (first === 'drive' && second === 'files' && third === 'list') {
  ok({ files: [{ type: 'docx', name: '收藏出土 · 索引', token: 'Index', created_time: 1 }] })
} else if (first === 'docs' && second === '+search') {
  ok({ items: [] })
} else if (first === 'minutes' && second === '+search') {
  ok({ items: [{ token: 'Meeting', meta_data: { app_link: '${meetingUrl}' } },
    { token: 'Draft', meta_data: { app_link: 'https://my.feishu.cn/minutes/Draft' } }] })
} else {
  process.exit(1)
}
`, { mode: 0o700 })

  async function start(name, local = false) {
    const home = join(root, name)
    const dir = join(home, 'unearthed-favorites')
    await mkdir(dir, { recursive: true })
    if (local) {
      await writeFile(join(dir, 'store.json'), JSON.stringify({
        index: { token: 'Index' },
        items: {
          Meeting: { token: 'Meeting', feishu: { title: '项目例会', url: meetingUrl },
            delivery: { docUrl: meetingDoc }, processing: { stage: 'ready' } },
          Draft: { token: 'Draft', feishu: { title: '未整理录音', createTime: Date.now(),
            url: 'https://my.feishu.cn/minutes/Draft' } },
        },
      }))
      await writeFile(join(dir, 'douyin.json'), JSON.stringify({
        items: { [videoId]: { id: videoId, title: '视频笔记', url: videoUrl, noteUrl: videoDoc, status: 'ready', addedAt: Date.now() } },
      }))
    }
    let route
    const cleanup = []
    const context = {
      get(service) {
        if (service === 'webServer') return { register(value) { route = value } }
        if (service === 'connection') return { requestRejection() {} }
      },
      inject(names, run) { if (names.includes('webServer')) run(context) },
      effect(run) { cleanup.push(run()) },
    }
    const previousHome = process.env.DSH_HOME
    process.env.DSH_HOME = home
    try {
      apply(context, { larkCliPath: cli, douyinEdgePort: 0, autoProcess: false })
    } finally {
      if (previousHome === undefined) delete process.env.DSH_HOME
      else process.env.DSH_HOME = previousHome
    }
    const device = {
      stop() { cleanup.splice(0).reverse().forEach((dispose) => dispose?.()) },
      async request(path, body) {
        const req = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : [])
        Object.assign(req, { method: body ? 'POST' : 'GET', url: '/unearthed-favorites' + path })
        let response
        await route.handler(req, { writeHead() {}, end(raw) { response = JSON.parse(raw) } })
        return response
      },
    }
    devices.push(device)
    return device
  }

  const primary = await start('primary', true)
  const { request } = primary
  await writeFile(rejectWrite, '')
  assert.equal((await request('/library/archive', { token: 'Meeting', archived: true })).ok, false)
  assert.ok((await request('/list')).items.some((item) => item.token === 'Meeting'))
  await rm(rejectWrite)
  for (const token of ['Meeting', 'Draft', videoToken]) {
    const result = await request('/library/archive', { token, archived: true })
    assert.equal(result.ok, true, result.error)
  }

  const list = await request('/list')
  assert.deepEqual(list.items, [])
  assert.deepEqual(list.archivedItems.map((item) => item.token).sort(), ['Draft', 'Meeting', videoToken])
  assert.deepEqual((await request('/search', { q: '视频笔记' })).hits, [])
  assert.match((await request('/process', { token: 'Meeting' })).error, /已移出/)
  const archivedCloud = await readFile(cloud, 'utf8')
  const [activeIndex, archive] = archivedCloud.split('## 已移出笔记库')
  assert.ok(archive)
  assert.ok(!activeIndex.includes(meetingDoc))
  assert.ok(!activeIndex.includes(videoDoc))
  assert.ok(archive.includes(meetingDoc))
  assert.ok(archive.includes(videoDoc))

  const second = await start('second')
  const discovered = await second.request('/sync', {})
  assert.equal(discovered.ok, true, discovered.error)
  const remoteList = await second.request('/list')
  assert.deepEqual(remoteList.items, [])
  assert.deepEqual(remoteList.archivedItems.map((item) => item.token).sort(), ['Draft', 'Meeting', videoToken])
  assert.equal((await second.request('/item?token=Draft')).item.archived, true)
  for (const token of ['Meeting', 'Draft', videoToken]) {
    const result = await second.request('/library/archive', { token, archived: false })
    assert.equal(result.ok, true, result.error)
  }
  const restored = await second.request('/list')
  assert.deepEqual(restored.items.map((item) => item.docUrl).sort(), ['', meetingDoc, videoDoc])
  assert.deepEqual(restored.archivedItems, [])
  const restoredCloud = await readFile(cloud, 'utf8')
  assert.match(restoredCloud, /原视频/)
  assert.ok(restoredCloud.includes(meetingDoc))
  assert.ok(restoredCloud.includes(videoUrl))
  assert.doesNotMatch(restoredCloud, /## 已移出笔记库/)
  assert.equal((await request('/sync', {})).ok, true)
  assert.deepEqual((await request('/list')).archivedItems, [])
})
