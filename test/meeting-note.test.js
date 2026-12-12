import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { apply } from '../index.js'

test('the Generate Minutes route migrates and reuses a document pair after an uncertain create', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'unified-minutes-'))
  const disposers = []
  t.after(async () => {
    disposers.reverse().forEach((dispose) => dispose?.())
    await rm(home, { recursive: true, force: true })
  })
  const data = join(home, 'unearthed-favorites')
  const store = join(data, 'store.json')
  const source = join(home, 'transcript.txt')
  const cli = join(home, 'lark-cli')
  const transcriptXml = join(home, 'transcript.xml')
  const noteXml = join(home, 'note.xml')
  const noteWrites = join(home, 'note-writes.txt')
  const backlink = join(home, 'backlink.xml')
  const minuteUrl = 'https://my.feishu.cn/minutes/Meeting'
  const noteUrl = 'https://my.feishu.cn/docx/OldNote'
  const transcriptUrl = 'https://my.feishu.cn/docx/NewTranscript'
  await mkdir(data)
  await writeFile(store, JSON.stringify({ index: { token: 'Index' }, items: { Meeting: {
    token: 'Meeting', feishu: { title: '已有会议', url: minuteUrl, createTime: Date.parse('2026-11-04T13:47:00Z') },
    delivery: { docToken: 'OldNote', docUrl: noteUrl }, processing: { stage: 'ready' },
  } } }))
  await writeFile(source, '林 00:00:00.000\n确定周三发布。\n\n王 00:00:35.000\n我周二下班前完成验收。\n')
  await writeFile(cli, `#!${process.execPath}
const fs = require('node:fs');
const args = process.argv.slice(2)
const [service, command] = args
const get = (key) => args[args.indexOf(key) + 1]
const ok = (data) => console.log(JSON.stringify({ ok: true, data }))
const doc = get('--doc')
const scope = get('--scope')
const body = () => fs.readFileSync(get('--content').slice(1), 'utf8')
if (service === 'minutes' && command === '+detail') {
  ok({ minutes: [{ artifacts: { transcript_file: '${source}' } }] })
} else if (service === 'docs' && command === '+create' && get('--title') === '发布安排 · 文字记录 · 2026-11-04') {
  fs.appendFileSync('${transcriptXml}', body())
  console.log(JSON.stringify({ ok: false, error: { message: 'response lost' } }))
} else if (service === 'docs' && command === '+fetch' && doc === 'NewTranscript') {
  const metadata = fs.existsSync('${backlink}') ? fs.readFileSync('${backlink}', 'utf8') : ''
  const content = fs.readFileSync('${transcriptXml}', 'utf8')
    .replace(/<blockquote>.*?<\\/blockquote>/, (initial) => metadata || initial)
    .replace('<blockquote>', '<blockquote id="Backlink">')
    .replace('<p><span text-color="gray">林', '<p id="First"><span text-color="gray">林')
    .replace('<p><span text-color="gray">王', '<p id="Second"><span text-color="gray">王')
  ok({ document: { content, revision_id: 6 } })
} else if (service === 'docs' && command === '+fetch' && doc === 'OldNote') {
  const count = fs.existsSync('${noteWrites}') ? fs.readFileSync('${noteWrites}', 'utf8').length : 0
  const content = count ? fs.readFileSync('${noteXml}', 'utf8') : ''
  ok({ document: { content, revision_id: 7 + count } })
} else if (service === 'docs' && command === '+update' && doc === 'OldNote') {
  const count = fs.existsSync('${noteWrites}') ? fs.readFileSync('${noteWrites}', 'utf8').length : 0
  if (Number(get('--revision-id')) !== 7 + count) process.exit(1)
  fs.appendFileSync('${noteWrites}', 'x')
  fs.writeFileSync('${noteXml}', body())
  ok({ document: {} })
} else if (service === 'docs' && command === '+update' && doc === 'NewTranscript' && get('--block-id') === 'Backlink') {
  fs.appendFileSync('${backlink}', get('--content'))
  ok({ document: {} })
} else if (service === 'docs' && command === '+fetch' && doc === 'Index') {
  ok({ document: { content: '# 收藏出土 · 索引\\n收藏出土索引账本\\n| 时间 | 标题 | 时长 | 妙记 | 纪要文档 | 原视频 |', revision_id: 2 } })
} else if (service === 'docs' && command === '+update' && doc === 'Index') {
  ok({ document: {} })
} else {
  process.exit(1)
}
`, { mode: 0o700 })
  let handler
  let route
  let calls = 0
  const context = {
    get(name) {
      if (name === 'webServer') return { register: (registeredRoute) => { route = registeredRoute; handler = registeredRoute.handler } }
      if (name === 'llm') return { async *stream() {
        calls++
        yield { type: 'text-delta', text: JSON.stringify({ title: '发布安排', summary: '确定周三发布。', layout: 'text',
          chapters: [{ start: 1, title: '发布日期' }, { start: 2, title: '验收安排' }],
          decisions: [{ start: 1, text: '周三发布' }],
          todos: [{ start: 2, what: '完成验收', who: '王', due: '周二下班前' }],
        }) }
      } }
    },
    effect(start) { disposers.push(start()) },
    inject(names, start) { if (names.includes('webServer')) start(context) },
  }
  const previous = process.env.DSH_HOME
  try {
    process.env.DSH_HOME = home
    apply(context, { larkCliPath: cli, douyinEdgePort: 0, autoProcess: false, autoWriteTitle: false,
      minTranscriptChars: 1, provider: 'fixture', model: 'fixture' })
  } finally {
    if (previous === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previous
  }
  assert.equal(route.auth, 'required')
  const request = async (path, body) => {
    const req = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : [])
    Object.assign(req, { method: body ? 'POST' : 'GET', url: '/unearthed-favorites' + path })
    let payload
    await handler(req, { writeHead() {}, end(value) { payload = JSON.parse(value) } }, { principal: { kind: 'user' } })
    return payload
  }
  const processNote = (fields = {}) => request('/process', { token: 'Meeting', ...fields })
  assert.match((await processNote()).error, /创建结果待核对/)
  assert.equal(JSON.parse(await readFile(store, 'utf8')).items.Meeting.noteDelivery.pending, 'transcript')
  assert.match((await processNote()).error, /请先核对/)
  assert.equal(calls, 1)
  const result = await processNote({ existing: transcriptUrl })
  assert.equal(result.ok, true, result.error)
  assert.equal(result.record.docUrl, noteUrl)
  assert.equal(result.record.transcriptDocUrl, transcriptUrl)
  const detail = await request('/item?token=Meeting')
  assert.equal(detail.generated.todos[0].sourceUrl, transcriptUrl + '#Second')
  const published = await readFile(noteXml, 'utf8')
  assert.match(published, /^<title>发布安排 · 内容纪要 · 2026-11-04<\/title>/)
  assert.ok(published.split('<h1>总结</h1>')[0].includes(`妙记原文：<a href="${minuteUrl}">${minuteUrl}</a>`))
  assert.ok(published.split('<h1>相关链接</h1>')[1].includes(
    `<li><a href="${minuteUrl}">妙记原文</a></li><li><a href="${transcriptUrl}">文字记录</a></li>`,
  ))
  assert.match(published, /周三发布[^]*#First[^]*王：完成验收（周二下班前）[^]*#Second/)
  assert.match(await readFile(transcriptXml, 'utf8'), /返回内容纪要/)
  const originalDateNow = Date.now
  const firstGenerated = /生成时间：(\d{4}-\d{2}-\d{2} \d{2}:\d{2})/.exec(published)[1]
  Date.now = () => Date.parse(firstGenerated.replace(' ', 'T') + ':59+08:00')
  try {
    assert.equal((await processNote()).ok, true)
  } finally {
    Date.now = originalDateNow
  }
  assert.equal(await readFile(noteWrites, 'utf8'), 'xx')
  assert.equal(calls, 2)
  assert.equal((await readFile(transcriptXml, 'utf8')).match(/<blockquote>/g).length, 1)
  assert.equal((await readFile(transcriptXml, 'utf8')).match(/返回内容纪要/g).length, 1)
})
