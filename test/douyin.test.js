import test from 'node:test'
import assert from 'node:assert/strict'
import { createDouyinQueue, parseFavorites, scheduledSlot } from '../douyin.js'

const first = { id: '7666124291923024241', title: '第一个视频', url: 'https://www.douyin.com/video/7666124291923024241' }
const second = { id: '7666124291923024242', title: '另一个视频', url: 'https://www.douyin.com/video/7666124291923024242' }

test('the workspace lists, searches and reads completed Douyin notes from Feishu', async (t) => {
  const { apply } = await import('../index.js')
  const { mkdir, mkdtemp, readFile, rm, writeFile } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { Readable } = await import('node:stream')
  const home = await mkdtemp(join(tmpdir(), 'douyin-workspace-'))
  const disposers = []
  t.after(async () => {
    disposers.reverse().forEach((dispose) => dispose?.())
    await rm(home, { recursive: true, force: true })
  })
  const dir = join(home, 'unearthed-favorites')
  await mkdir(dir)
  const legacyDir = join(home, 'lark-minutes')
  const legacyStore = JSON.stringify({ index: { token: 'LegacyIndex' } })
  await mkdir(legacyDir)
  await writeFile(join(legacyDir, 'store.json'), legacyStore)
  const noteUrl = 'https://my.feishu.cn/docx/DouyinNote'
  const minuteUrl = 'https://my.feishu.cn/minutes/DouyinMinute'
  const markdown = '# 第一个视频 · 视频笔记\n\n生成模型 previous-provider / previous-model · 推理档位 high\n\n**一句话总结**\n已整理内容\n\n## 原文摘录\n正文'
  await writeFile(join(dir, 'douyin.json'), JSON.stringify({
    items: {
      [first.id]: { ...first, status: 'ready', addedAt: 1790000000000, noteUrl, minuteUrl,
        minuteToken: 'DouyinMinute', contentKind: '飞书逐字稿', customTitle: first.title },
      [second.id]: { ...second, status: 'needs_video', addedAt: 1790000000001 },
    },
  }))
  const indexToken = 'WorkspaceIndex'
  await writeFile(join(dir, 'store.json'), JSON.stringify({ index: { token: indexToken }, items: {
    DouyinMinute: { token: 'DouyinMinute', feishu: { url: minuteUrl, title: '抖音作品', createTime: 1790000000000 } },
    Meeting: { token: 'Meeting', feishu: { title: '已有会议', createTime: 1790000000001 }, delivery: { docUrl: 'https://my.feishu.cn/docx/Meeting' }, processing: { stage: 'ready' } },
  } }))
  const cli = join(dir, 'lark-cli')
  const updatedIndex = join(dir, 'updated-index.md')
  const indexMarkdown = [
    '# 收藏出土 · 索引', '收藏出土索引账本',
    '| 时间 | 标题 | 时长 | 妙记 | 纪要文档 | 原视频 |',
    '| 2026-12-05 20:00 | 远端视频 | — | — | [笔记](https://my.feishu.cn/docx/RemoteNote) | [抖音](https://www.douyin.com/video/7666124291923024243) |',
  ].join('\n')
  const oldIndex = JSON.stringify({ ok: true, data: { document: {
    content: indexMarkdown.replace('收藏出土索引账本', '妙记工作台索引账本').replace('RemoteNote', 'LegacyNote'),
  } } })
  const listedIndexes = JSON.stringify({ ok: true, data: { files: [
    { type: 'docx', name: '收藏出土 · 索引', token: 'LegacyIndex', created_time: 1 },
  ] } })
  const result = JSON.stringify({ ok: true, data: { document: { content: markdown } } })
  const indexResult = JSON.stringify({ ok: true, data: { document: { content: indexMarkdown, revision_id: 23 } } })
  await writeFile(cli, `#!/bin/sh
if [ "$1 $2 $3" = 'drive files list' ]; then
  printf '%s\\n' '${listedIndexes}'
elif [ "$*" = 'docs +fetch --doc LegacyIndex --doc-format markdown --format json' ]; then
  printf '%s\\n' '${oldIndex}'
elif [ "$*" = 'docs +fetch --as user --doc ${noteUrl} --doc-format markdown' ]; then
  printf '%s\\n' '${result}'
elif [ "$*" = 'docs +fetch --doc ${indexToken} --doc-format markdown --format json' ]; then
  printf '%s\\n' '${indexResult}'
elif [ "$1 $2 $3 $4" = 'docs +update --doc ${indexToken}' ]; then
  while [ "$#" -gt 0 ]; do
    if [ "$1" = '--content' ]; then
      cp "\${2#@}" '${updatedIndex}' || exit 1
      break
    fi
    shift
  done
  printf '%s\\n' '{"ok":true,"data":{"document":{}}}'
elif [ "$*" = 'minutes minutes get --as user --minute-token DouyinMinute --format json' ]; then
  printf '%s\\n' '{"ok":true,"data":{"minute":{"token":"DouyinMinute","title":"抖音视频"}}}'
elif [ "$*" = 'minutes +update --as user --minute-token DouyinMinute --topic ${first.title} --format json' ]; then
  printf '%s\\n' '{"ok":true,"data":{"minute_token":"DouyinMinute","topic":"${first.title}"}}'
else
  exit 1
fi
`, { mode: 0o700 })
  let route
  const context = {
    get(name) {
      if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'default-provider', model: 'flash', reasoningEffort: 'max' }) }
      if (name === 'llm') return {
        listProviders: () => [{ id: 'default-provider', name: '默认服务' }, { id: 'custom-provider', name: '指定服务' }],
        listModels: async () => [{ id: 'pro', name: 'Pro' }],
        resolveModelInfo: async (provider, model) => ({ id: model, name: model, reasoning: {
          defaultEffort: provider === 'default-provider' ? 'low' : 'medium',
          efforts: [{ id: 'low', name: '低' }, { id: 'medium', name: '中' }, { id: 'high', name: '高' }],
        } }),
      }
      if (name === 'webServer') return { register(value) { route = value } }
      if (name === 'connection') return { requestRejection() {} }
    },
    effect(start) { disposers.push(start()) },
    inject(names, start) { if (names.includes('webServer')) start(context) },
  }
  const savedHome = process.env.DSH_HOME
  try {
    process.env.DSH_HOME = home
    apply(context, { larkCliPath: cli, douyinEdgePort: 0 })
  } finally {
    if (savedHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = savedHome
  }
  async function request(path, body) {
    const req = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : [])
    Object.assign(req, { method: body ? 'POST' : 'GET', url: '/unearthed-favorites' + path })
    let payload
    await route.handler(req, { writeHead() {}, end(value) { payload = JSON.parse(value) } })
    return payload
  }
  const { items, counts } = await request('/list')
  assert.deepEqual(items.map((item) => item.title), ['已有会议', first.title])
  assert.equal(counts.ready, 2)
  const item = items[1]
  assert.equal(item.source, 'douyin')
  const detail = await request('/item?token=' + encodeURIComponent(item.token))
  assert.equal(detail.item.docUrl, noteUrl)
  assert.equal(detail.item.url, minuteUrl)
  assert.equal(detail.item.sourceUrl, first.url)
  assert.deepEqual(detail.modelInfo, { provider: 'previous-provider', model: 'previous-model', reasoningEffort: 'high' })
  assert.match(detail.markdown, /一句话总结[\s\S]*原文摘录/)
  assert.equal((await request('/search', { q: first.title })).hits[0]?.token, item.token)
  assert.equal((await request('/sync/settings', { pollIntervalSec: 45 })).pollIntervalSec, 45)
  assert.equal((await request('/sync/settings')).pollIntervalSec, 45)
  assert.equal((await request('/sync/settings', { pollIntervalSec: 0 })).ok, false)
  assert.equal(JSON.parse(await readFile(join(dir, 'store.json'), 'utf8')).pollIntervalSec, 45)
  const modelSettings = await request('/model/settings')
  assert.equal(modelSettings.effective.model, 'flash')
  assert.equal(modelSettings.effective.reasoningEffort, 'low')
  assert.deepEqual((await request('/model/settings?provider=custom-provider')).models, [{ id: 'pro', name: 'Pro' }])
  const rejected = await request('/model/settings', { provider: 'custom-provider', model: 'pro', reasoningEffort: 'max' })
  assert.equal(rejected.ok, false)
  const saved = await request('/model/settings', { provider: 'custom-provider', model: 'pro', reasoningEffort: 'high' })
  assert.equal(saved.effective.model, 'pro')
  assert.equal(saved.effective.reasoningEffort, 'high')
  assert.equal(JSON.parse(await readFile(join(dir, 'store.json'), 'utf8')).noteModel.reasoningEffort, 'high')
  const followed = await request('/model/settings', { provider: '', model: '', reasoningEffort: 'medium' })
  assert.equal(followed.effective.model, 'flash')
  assert.equal(followed.effective.reasoningEffort, 'medium')
  const reset = await request('/model/settings', {})
  assert.equal(reset.effective.reasoningEffort, 'low')
  assert.equal((await request('/item?token=' + encodeURIComponent(item.token))).modelInfo.model, 'previous-model')
  assert.equal((await request('/douyin/state')).autoGenerateTitle, false)
  assert.equal((await request('/douyin/check-transcript', { id: first.id })).transcriptReady, true)
  assert.equal((await request('/douyin/retry-minute-title', { id: first.id })).item.minuteTitlePending, false)
  assert.deepEqual(await request('/douyin/title-settings', { autoGenerateTitle: true }), { ok: true, autoGenerateTitle: true })
  assert.equal((await request('/douyin/rename', { id: second.id, title: '手动标题' })).item.title, '手动标题')
  const savedDouyin = JSON.parse(await readFile(join(dir, 'douyin.json'), 'utf8'))
  assert.equal(savedDouyin.autoGenerateTitle, true)
  assert.equal(savedDouyin.items[second.id].customTitle, '手动标题')
  const { setTimeout: pause } = await import('node:timers/promises')
  let remote = ''
  for (let attempt = 0; attempt < 70 && !remote; attempt++) {
    await pause(50)
    remote = await readFile(updatedIndex, 'utf8').catch((error) => {
      if (error.code !== 'ENOENT') throw error
      return ''
    })
  }
  assert.ok(remote.includes(noteUrl))
  assert.ok(remote.includes(first.url))
  assert.ok(remote.includes('已有会议'))
  assert.ok(remote.includes('https://my.feishu.cn/docx/RemoteNote'))
  assert.ok(!remote.includes(second.url))
  assert.ok(!remote.includes('LegacyNote'))
  assert.equal(await readFile(join(legacyDir, 'store.json'), 'utf8'), legacyStore)
})

test('reads full Douyin IDs from the CLI JSON', () => {
  const page = parseFavorites('{"ok":true,"data":{"err_no":0,"data":{"Cursor":1790000000000000,"HasMore":false,"Items":[{"ItemInfo":{"BaseInfo":{"Id":7666124291923024241,"ItemTitle":"嗨"}}}]}}}')
  assert.equal(page.items[0].id, first.id)
  assert.equal(page.cursor, '1790000000000000')
})

test('keeps IDs without details and skips duplicate IDs across the response lists', () => {
  const page = parseFavorites('{"ok":true,"data":{"err_no":0,"data":{"HasMore":false,"ItemIds":[7666124291923024241,7666124291923024242,7666124291923024242],"Items":[{"ItemInfo":{"BaseInfo":{"Id":7666124291923024241,"ItemTitle":"嗨"}}}]}}}')
  assert.deepEqual(page.items.map((item) => [item.id, item.title, item.type]), [
    [first.id, '嗨', 'video'], [second.id, '', 'unknown'],
  ])
})

test('05:20 uses Beijing time and catches up the previous daily slot', () => {
  assert.equal(scheduledSlot(Date.parse('2026-12-05T21:19:59Z'), '05:20'), Date.parse('2026-12-04T21:20:00Z'))
  assert.equal(scheduledSlot(Date.parse('2026-12-05T21:20:00Z'), '05:20'), Date.parse('2026-12-05T21:20:00Z'))
})

function fixture(overrides = {}) {
  let now = Date.parse('2026-12-05T21:15:00Z')
  let stored
  const sent = []
  const services = {
    now: () => now,
    read: () => stored && structuredClone(stored),
    write: (value) => { stored = structuredClone(value) },
    favorites: async ({ min }) => ({ items: Number(min) ? [second, second] : [first], cursor: '0', more: false }),
    resolve: async (query) => query === first.url ? first : null,
    text: async () => '这里是实际的作品文本',
    summarize: async () => '## 摘要\n内容',
    publish: async (record) => {
      sent.push(record.id)
      return { token: record.id, url: 'https://example.com/docx/' + record.id }
    },
    ...overrides,
  }
  return { queue: createDouyinQueue(services), services, sent, advance: (ms) => { now += ms } }
}

test('can restart exhausted history without duplicating or changing existing selections', async () => {
  const f = fixture({
    read: () => ({ items: { [first.id]: { ...first, status: 'ignored' } }, historyCursor: '0' }),
    favorites: async () => ({ items: [first, { ...second, title: '', type: 'unknown' }], more: false, cursor: '0' }),
  })
  assert.equal((await f.queue.loadRecent(30, { restart: true })).added, 1)
  assert.equal(f.queue.item(first.id).status, 'ignored')
  assert.equal(f.queue.item(second.id).title, '暂无标题')
  assert.equal(f.queue.item(second.id).source, 'history')
})

test('reuses the note title for missing titles when enabled and keeps user edits', async () => {
  const titles = []
  const f = fixture({
    favorites: async () => ({ items: [{ ...first, title: '' }, { ...second, title: '' }], more: false, cursor: '0' }),
    summarize: async () => ({ title: '源文生成的主题' }),
    publishTranscript: async () => ({ token: 'Transcript', url: 'https://example.com/docx/Transcript' }),
    linkTranscript: async () => {},
    publish: async (record) => {
      titles.push(record.deliveryTitle)
      return { token: record.id, url: 'https://example.com/docx/' + record.id }
    },
  })
  await f.queue.loadRecent()
  assert.equal(f.queue.state().autoGenerateTitle, false)
  f.queue.configureTitles(true)
  const reloaded = createDouyinQueue(f.services)
  assert.equal(reloaded.state().autoGenerateTitle, true)
  reloaded.rename(first.id, '我填写的标题')
  await reloaded.select([first.id, second.id])
  await reloaded.idle()
  assert.deepEqual(titles, ['我填写的标题', '源文生成的主题'])
  assert.equal(reloaded.item(first.id).title, '我填写的标题')
  assert.equal(reloaded.item(second.id).title, '源文生成的主题')
})

test('generates a suggestion from available text without applying it or starting a note', async () => {
  const f = fixture({
    favorites: async () => ({ items: [{ ...first, title: '' }], more: false, cursor: '0' }),
    generateTitle: async (source) => {
      assert.equal(source, '这里是实际的作品文本')
      return '建议标题'
    },
  })
  await f.queue.loadRecent()
  assert.equal(await f.queue.suggestTitle(first.id), '建议标题')
  assert.equal(f.queue.item(first.id).title, '暂无标题')
  assert.equal(f.queue.item(first.id).status, 'candidate')
  assert.deepEqual(f.sent, [])
})

test('recovers the document pair after Feishu created the transcript with an unknown result', async () => {
  const writes = []
  const f = fixture({
    summarize: async () => ({ summary: '总结' }),
    publishTranscript: async () => {
      writes.push('transcript')
      throw new Error('timeout')
    },
    verifyExisting: async (record) => {
      assert.equal(record.pendingWrite, 'publishing_transcript')
      return { transcriptDocToken: 'Transcript', transcriptDocUrl: 'https://example.com/docx/Transcript' }
    },
    publish: async (record) => {
      assert.equal(record.transcriptDocToken, 'Transcript')
      writes.push('note')
      return { token: 'Note', url: 'https://example.com/docx/Note' }
    },
    linkTranscript: async () => { writes.push('backlink') },
  })
  await f.queue.process(first.url)
  await f.queue.idle()
  const restarted = createDouyinQueue(f.services)
  assert.equal(restarted.item(first.id).pendingWrite, 'publishing_transcript')
  await restarted.reconcile(first.id, { existing: 'https://example.com/docx/Transcript' })
  await restarted.idle()
  assert.deepEqual(writes, ['transcript', 'note', 'backlink'])
  assert.equal(restarted.item(first.id).status, 'ready')
  assert.equal(restarted.item(first.id).transcriptUrl, 'https://example.com/docx/Transcript')
})

test('retries a failed transcript backlink without recreating either document', async () => {
  const writes = []
  const f = fixture({
    summarize: async () => ({ summary: '总结' }),
    publishTranscript: async () => {
      writes.push('transcript')
      return { token: 'Transcript', url: 'https://example.com/docx/Transcript' }
    },
    publish: async () => {
      writes.push('note')
      return { token: 'Note', url: 'https://example.com/docx/Note' }
    },
    linkTranscript: async () => {
      writes.push('backlink')
      if (writes.length === 3) throw new Error('网络中断')
    },
  })
  await f.queue.process(first.url)
  await f.queue.idle()
  assert.equal(f.queue.item(first.id).status, 'failed')
  assert.equal(f.queue.item(first.id).noteUrl, undefined)
  const restarted = createDouyinQueue(f.services)
  await restarted.process(first.url)
  await restarted.idle()
  assert.deepEqual(writes, ['transcript', 'note', 'backlink', 'backlink'])
  assert.equal(restarted.item(first.id).status, 'ready')
  assert.equal(restarted.item(first.id).noteUrl, 'https://example.com/docx/Note')
})

test('renders ordered chapter anchors and only complete, verbatim quotes across transcript paragraphs', async () => {
  const { buildVideoNote, buildVideoTranscript, noteDocumentTitle, summarizeVideoNote, transcriptAnchors, videoNotePreview } = await import('../douyin-note.js')
  const record = {
    ...first, title: '矩阵思维', sourceAt: Date.parse('2026-11-03T17:30:00Z'),
    generatedAt: '2026-12-06T13:34:47.478Z',
    contentKind: '飞书逐字稿',
    minuteUrl: 'https://my.feishu.cn/minutes/Minute',
    transcriptDocUrl: 'https://my.feishu.cn/docx/Transcript',
    text: '2026-11-04 21:47:50 CST|3min 35s\nKeywords:\n成本、收益\n小林 00:00:00.000\n先统一标准。成本是 2.5 万。视频到 00:03:15 以后保存。\n\n小林 00:02:03.000\n算副业收益要扣除成本，\n\n小林 00:02:04.000\n还要计入所有耗时。',
  }
  const draft = await summarizeVideoNote(record, async ({ user }) => {
    assert.match(user, /"id":2,"time":"00:02:03"/)
    return JSON.stringify({
      summary: '用同一套标准比较。',
      layout: 'comparison',
      highlights: [{ title: '统一标准', detail: '先统一标准。' }, { title: '副业收益', detail: '考虑成本和耗时。' }],
      chapters: [{ start: 2, title: '副业收益', summary: '把成本和时间都算进去。' }, { start: 1, title: '统一标准' }],
      takeaways: ['计算副业收益时计入成本。'],
      quotes: [
        { start: 2, end: 3, text: '算副业收益要扣除成本，还要计入所有耗时。', interpretation: '看实际收益。' },
        { start: 2, end: 3, text: '副业的时间必须算进去。' },
        { start: 2, end: 3, text: '还要计入所有耗时。' },
        { start: 1, end: 1, text: '5 万。' },
      ],
    })
  })
  const transcript = buildVideoTranscript(record, draft)
  assert.match(transcript, /生成时间：2026-12-06 21:34（GMT\+08）/)
  assert.doesNotMatch(transcript, /Keywords/)
  assert.match(transcript, /视频到 00:03:15 以后保存。/)
  assert.match(transcript, /<span text-color="gray">小林 00:02:03<\/span><br\/>算副业收益要扣除成本，/)
  assert.doesNotMatch(transcript, /<h[12]|第 \d+ 段/)
  assert.equal(noteDocumentTitle(record, '内容纪要'), '矩阵思维 · 内容纪要 · 2026-11-04')
  assert.equal(noteDocumentTitle(record, '文字记录'), '矩阵思维 · 文字记录 · 2026-11-04')
  let paragraph = 0
  const anchors = transcriptAnchors(transcript.replace(/<p>(?=<span)/g, () => '<p id="Block' + (++paragraph) + '">'), draft.paragraphs)
  const note = buildVideoNote(record, { ...draft, modelInfo: { provider: 'custom', model: 'pro', reasoningEffort: 'high' } }, anchors)
  assert.match(note, /妙记原文：<a href="https:\/\/my\.feishu\.cn\/minutes\/Minute">https:\/\/my\.feishu\.cn\/minutes\/Minute<\/a><br\/>生成模型 custom \/ pro · 推理档位 high<br\/>生成时间：2026-12-06 21:34（GMT\+08）/)
  assert.doesNotMatch(note, /T13:34:47/)
  assert.match(note, /<whiteboard type="svg">[\s\S]*考虑成本和耗时/)
  assert.doesNotMatch(note.split('<h1>总结</h1>')[0], /文字记录/)
  assert.match(note, /<h1>相关链接<\/h1>[\s\S]*>文字记录<\/a>/)
  assert.match(note, /<h1>智能章节<\/h1>[\s\S]*<a[^>]*\?t=123000">02:03<\/a> <b>副业收益<\/b>/)
  assert.doesNotMatch(note, /<h2>副业收益<\/h2>/)
  assert.match(note, /#Block1[^]*#Block2/)
  assert.match(note, /\?t=123000/)
  assert.match(note, /算副业收益要扣除成本，还要计入所有耗时。/)
  assert.doesNotMatch(note, /副业的时间必须算进去。/)
  assert.equal(draft.quotes.length, 1)
  const preview = videoNotePreview([
    '<title>《矩阵思维》</title>', '# 总结', '<callout emoji="💡">', '核心观点', '</callout>',
    '```mermaid', 'flowchart TB', '```', '| 场景 | 判断依据 |', '|-|-|', '| 学习 | 按目标排序 |',
  ].join('\n'), record.transcriptDocUrl)
  assert.match(preview, /核心观点[\s\S]*在飞书查看画板[\s\S]*\*\*学习\*\* · 按目标排序/)
  assert.doesNotMatch(preview, /<title>|<callout|flowchart|\|-\|-\|/)
})

test('shared minutes keep a decision, assigned action and open question linked to their source', async () => {
  const { buildVideoNote, buildVideoTranscript, summarizeVideoNote } = await import('../douyin-note.js')
  const minuteUrl = 'https://my.feishu.cn/minutes/Meeting'
  const record = {
    contentKind: '飞书逐字稿', minuteUrl, transcriptDocUrl: 'https://my.feishu.cn/docx/Transcript',
    text: '林 00:00:00.000\n确定周三发布。\n王 00:00:35.000\n我周二下班前完成验收。\n林 00:01:00.000\n上线通知的范围还得确认。',
  }
  const draft = await summarizeVideoNote(record, async () => JSON.stringify({
    title: '发布安排', summary: '确定周三发布。',
    decisions: [{ start: 1, text: '周三发布' }, { start: 99, text: '错误决定' }],
    todos: [{ start: 2, who: '王', what: '完成验收', due: '周二下班前' }],
    openQuestions: [{ start: 3, text: '通知范围' }],
  }))
  assert.equal(draft.title, '发布安排')
  const note = buildVideoNote(record, draft, new Map([[1, 'Decided'], [2, 'Committed'], [3, 'Open']]))
  assert.match(note, /<h1>关键决策<\/h1>[\s\S]*周三发布[\s\S]*#Decided/)
  assert.match(note, /<h2>待办<\/h2>[\s\S]*王：完成验收（周二下班前）[\s\S]*#Committed/)
  assert.match(note, /待确认事项[\s\S]*通知范围[\s\S]*#Open/)
  assert.doesNotMatch(note, /错误决定|抖音原视频|<whiteboard/)
  assert.match(buildVideoTranscript(record, draft), /href="https:\/\/my.feishu.cn\/minutes\/Meeting"/)
})

test('custom Douyin schedules persist and polling checks only once after downtime', async () => {
  let calls = 0
  const f = fixture({ favorites: async () => { calls++; return { items: [], cursor: '0', more: false } } })
  await f.queue.enable(true)
  assert.equal(f.queue.state().mode, 'daily')
  f.queue.configureSchedule({ mode: 'interval', time: '08:15', intervalMinutes: 1 })
  f.advance(59_000)
  await f.queue.tick()
  assert.equal(calls, 0)
  f.advance(1_000)
  await f.queue.tick()
  assert.equal(calls, 1)
  f.advance(60_000)
  await f.queue.tick()
  assert.equal(calls, 2)
  f.advance(10 * 60_000)
  const restarted = createDouyinQueue(f.services)
  assert.equal(restarted.state().mode, 'interval')
  assert.equal(restarted.state().intervalMinutes, 1)
  await restarted.tick()
  await restarted.tick()
  assert.equal(calls, 3)
  restarted.configureSchedule({ mode: 'daily', time: '08:15', intervalMinutes: 1 })
  assert.equal(restarted.state().time, '08:15')
  f.advance(2 * 60 * 60_000)
  await restarted.tick()
  assert.equal(calls, 3)
  f.advance(50 * 60_000)
  await restarted.tick()
  await restarted.tick()
  assert.equal(calls, 4)
  assert.throws(() => restarted.configureSchedule({ mode: 'daily', time: '25:00', intervalMinutes: 1 }), /北京时间/)
})

test('checks once per daily slot and only processes explicitly selected favorites', async () => {
  const f = fixture()
  await f.queue.enable(true)
  assert.deepEqual(f.queue.state().items, [])
  f.advance(6 * 60_000)
  await f.queue.tick()
  await f.queue.idle()
  assert.deepEqual(f.sent, [])
  assert.equal(f.queue.state().items[0].status, 'candidate')
  await f.queue.check()
  await f.queue.select([second.id, second.id])
  await f.queue.idle()
  await f.queue.select([second.id])
  assert.deepEqual(f.sent, [second.id])
  assert.equal(f.queue.state().lastScheduled, Date.parse('2026-12-05T21:20:00Z'))
})

test('processes an explicitly selected old favorite and reuses its existing note', async () => {
  const f = fixture()
  const picked = await f.queue.process('第一个')
  assert.equal(picked.item.id, first.id)
  await f.queue.idle()
  assert.equal((await f.queue.process(first.url)).item.noteUrl, 'https://example.com/docx/' + first.id)
  assert.deepEqual(f.sent, [first.id])
})

test('history uses its saved page size and cursor and leaves new favorites on the main page', async () => {
  const search = []
  const f = fixture({ favorites: async (options) => {
    search.push(options)
    if (options.min !== '0') return { items: [second], cursor: '0', more: false }
    return options.max === '10'
      ? { items: [], cursor: '0', more: false }
      : { items: [first, second], cursor: '10', more: true }
  } })
  await f.queue.check()
  f.advance(60_000)
  await f.queue.check()
  assert.deepEqual(await f.queue.loadRecent(12), { ok: true, added: 1, more: true })
  const restarted = createDouyinQueue(f.services)
  assert.equal(restarted.state().historyCount, 12)
  assert.deepEqual(restarted.state().items.map(({ id, source }) => ({ id, source })), [
    { id: second.id, source: undefined }, { id: first.id, source: 'history' },
  ])
  assert.equal((await restarted.loadRecent()).more, false)
  assert.deepEqual(search.slice(1).map(({ count, max }) => ({ count, hasCursor: max === '10' })), [
    { count: 12, hasCursor: false }, { count: 12, hasCursor: true },
  ])
  await assert.rejects(async () => restarted.loadRecent(31), /1 到 30/)
  assert.deepEqual(f.sent, [])
})

test('sends one immutable Feishu list and accepts a quoted multi-selection from its recipient', async () => {
  const { createDouyinNotifications } = await import('../douyin-notifications.js')
  const f = fixture({ favorites: async () => ({ items: [first, second], cursor: '0', more: false }) })
  f.queue.configureNotifications({ dsh: true, feishu: true }, 'ou_owner')
  await f.queue.check()
  f.advance(60_000)
  await f.queue.check()
  const calls = []
  let stream
  const lark = createDouyinNotifications({
    queue: f.queue, owned: () => true, notify() {},
    listen(options) { stream = options; return { kill() {} } },
    async runCli(args) {
      calls.push(args)
      return { ok: true, data: { data: { message_id: 'om_sent' + calls.length, chat_id: 'oc_chat' } } }
    },
  })
  await lark.tick()
  stream.ready()
  await new Promise(setImmediate)
  assert.equal(calls.length, 1)
  assert.match(calls[0][calls[0].indexOf('--text') + 1], /1\. .*\n.*\n\n2\. /)
  assert.deepEqual(f.sent, [])
  const event = { chat_type: 'p2p', chat_id: 'oc_chat', sender_type: 'user', sender_id: 'ou_owner',
    reply_to: 'om_sent1', message_type: 'text', message_id: 'om_selection', content: '整理 ２、1' }
  stream.receive({ ...event, sender_id: 'ou_other' })
  stream.receive({ ...event, reply_to: 'om_other' })
  await new Promise(setImmediate)
  assert.deepEqual(f.sent, [])
  await f.queue.select([first.id])
  stream.receive(event)
  stream.receive(event)
  await new Promise(setImmediate)
  await f.queue.idle()
  await lark.tick()
  assert.deepEqual(f.sent, [first.id, second.id])
  assert.equal(calls.filter((args) => args.includes('+messages-send')).length, 1)
  const replies = calls.filter((args) => args.includes('+messages-reply'))
  assert.equal(replies.length, 3)
  assert.ok(replies.every((args) => args.includes('om_sent1')))
  lark.close()
})

test('after transcribing starts, a restarted queue reads the existing minute', async () => {
  const uploads = []
  let transcript = ''
  const f = fixture({
    text: async () => '',
    download: async () => ({ file: 'video.mp4' }),
    upload: async () => { uploads.push('file'); return 'file' },
    submit: async () => { uploads.push('minute'); return { token: 'minute', url: 'https://example.com/minutes/minute' } },
    transcript: async () => transcript,
  })
  await f.queue.process(first.url)
  await f.queue.idle()
  assert.equal(f.queue.state().items[0].status, 'transcribing')
  f.advance(6 * 60_000)
  transcript = '发言人 00:00:03.000\n原文内容'
  const restored = createDouyinQueue(f.services)
  await restored.tick()
  await restored.idle()
  assert.deepEqual(uploads, ['file', 'minute'])
  assert.equal(restored.state().items[0].status, 'ready')
})

test('checking an existing transcript bypasses the timer and shares any in-flight read', async () => {
  let reads = 0
  let finish
  const f = fixture({
    read: () => ({ items: {
      [first.id]: { ...first, status: 'transcribing', minuteToken: 'minute', nextAt: Infinity },
      [second.id]: { ...second, status: 'transcribing', minuteToken: 'other', nextAt: Infinity },
    } }),
    transcript: async ({ minuteToken }) => {
      assert.equal(minuteToken, 'minute')
      reads++
      return new Promise((resolve) => { finish = resolve })
    },
  })
  assert.equal((await f.queue.checkTranscript('视频')).candidates.length, 2)
  const byTitle = f.queue.checkTranscript(first.title)
  const byId = f.queue.checkTranscript(first.id)
  await new Promise(setImmediate)
  assert.equal(reads, 1)
  finish('')
  assert.equal((await byTitle).transcriptReady, false)
  assert.equal((await byId).item.status, 'transcribing')
  const found = f.queue.checkTranscript(first.url)
  await new Promise(setImmediate)
  finish('发言人 00:00:03.000\n原文内容')
  assert.equal((await found).transcriptReady, true)
  await f.queue.idle()
  assert.deepEqual(f.sent, [first.id])
  assert.equal(f.queue.item(first.id).status, 'ready')
})

test('a failed minute rename keeps the local title and can retry on an existing minute', async () => {
  let fail = true
  const calls = []
  const f = fixture({
    read: () => ({ items: { [first.id]: { ...first, status: 'ready', minuteToken: 'minute', noteUrl: 'https://example.com/docx/note' } } }),
    syncMinuteTitle: async ({ minuteToken }, title) => {
      calls.push([minuteToken, title])
      if (fail) throw new Error('需要编辑权限')
    },
  })
  const saved = await f.queue.rename(first.id, '我填写的标题')
  assert.equal(saved.title, '我填写的标题')
  assert.equal(saved.minuteTitleError, '需要编辑权限')
  assert.equal(saved.minuteTitlePending, true)
  assert.equal(saved.status, 'ready')
  fail = false
  const synced = await f.queue.retryMinuteTitle(first.id)
  assert.equal(synced.minuteTitlePending, false)
  assert.equal(synced.minuteTitleError, undefined)
  assert.deepEqual(calls, [['minute', '我填写的标题'], ['minute', '我填写的标题']])
  assert.deepEqual(f.sent, [])
})

test('an unconfirmed Feishu write is never resent automatically', async () => {
  let calls = 0
  const f = fixture({ publish: async () => { calls++; throw new Error('timeout') } })
  await f.queue.process(first.url)
  await f.queue.idle()
  const restarted = createDouyinQueue(f.services)
  await restarted.tick()
  assert.equal((await restarted.process(first.url)).item.status, 'confirm')
  assert.equal(calls, 1)
})

test('matches ambiguous titles without enqueuing either result', async () => {
  const f = fixture({ favorites: async () => ({ items: [first, second], cursor: '0', more: false }) })
  assert.equal((await f.queue.process('视频')).candidates.length, 2)
  assert.deepEqual(f.queue.state().items, [])
})

test('retains the original cursor when a page fails and continues after a manual retry', async () => {
  let fail = true
  const bounds = []
  const f = fixture({
    favorites: async ({ min, max }) => {
      bounds.push(min)
      if (bounds.length === 2 && fail) throw new Error('offline')
      return { items: [second], cursor: String(BigInt(max) - 1n), more: fail }
    },
  })
  await f.queue.enable(true)
  f.advance(6 * 60_000)
  const prior = f.queue.state().lastCheck
  await assert.rejects(f.queue.check(), /offline/)
  assert.equal(f.queue.state().lastCheck, prior)
  await f.queue.idle()
  fail = false
  await f.queue.check()
  await f.queue.idle()
  assert.equal(bounds[0], bounds[2])
  assert.deepEqual(f.sent, [])
  assert.deepEqual(f.queue.state().items.map(({ id, status }) => ({ id, status })), [{ id: second.id, status: 'candidate' }])
})

test('continues from a verified existing note after an uncertain write', async () => {
  let writes = 0
  const f = fixture({
    publish: async () => { writes++; throw new Error('timeout') },
    verifyExisting: async () => ({ noteUrl: 'https://example.com/docx/ready' }),
  })
  await f.queue.process(first.url)
  await f.queue.idle()
  const outcome = await f.queue.reconcile(first.id, { existing: 'https://example.com/docx/ready' })
  assert.equal(outcome.item.status, 'ready')
  assert.equal(writes, 1)
})

test('DSH Agent tools call the same queue and return its actual results', async () => {
  const { mountDouyinTools } = await import('../douyin-host.js')
  const f = fixture()
  const tools = new Map()
  const toolService = {
    register(definition) {
      tools.set(definition.name, definition)
      return () => tools.delete(definition.name)
    },
  }
  let dispose
  mountDouyinTools({
    inject(names, mount) {
      assert.deepEqual(names, ['tools'])
      mount({ get: () => toolService, effect: (callback) => { dispose = callback() } })
    },
  }, () => ({
    queue: f.queue,
    attachTracks: async (input) => ({ ok: true, id: input.id }),
  }))
  const attach = tools.get('unearthed_favorites_attach_douyin_tracks')
  assert.deepEqual(await attach.execute({ id: first.id }), { ok: true, id: first.id })
  const check = tools.get('unearthed_favorites_check_douyin')
  assert.deepEqual(check.parameters, {
    type: 'object',
    properties: {},
    additionalProperties: false,
  })
  assert.equal((await check.execute({})).baseline, true)
  const process = tools.get('unearthed_favorites_process_douyin')
  await process.execute({ query: '最新收藏' })
  await f.queue.idle()
  const result = await process.execute({ query: first.url })
  assert.equal(JSON.parse(process.output.render({}, result)[0].text).item.noteUrl, 'https://example.com/docx/' + first.id)
  const checkTranscript = tools.get('unearthed_favorites_check_douyin_transcript')
  assert.equal((await checkTranscript.execute({ query: first.title })).error, '这条收藏当前没有可检查的转写任务')
  dispose()
  assert.equal(tools.size, 0)
})

test('Lark CLI minute-level retryable failures keep submitted videos in the transcription queue', async (t) => {
  const { createDouyinHost } = await import('../douyin-host.js')
  const { mkdtemp, rm, writeFile } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const dir = await mkdtemp(join(tmpdir(), 'douyin-transcript-test-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const cli = join(dir, 'douyin-cli')
  await writeFile(cli, '#!/bin/sh\nprintf \'%s\\n\' \'{"ok":true,"data":{"open_id":"test","logged_in":true}}\'\n', { mode: 0o700 })
  await writeFile(join(dir, 'douyin.json'), JSON.stringify({
    enabled: false, since: 0, lastScheduled: 0,
    items: { [first.id]: { ...first, status: 'transcribing', fileToken: 'uploaded-file', minuteToken: 'minute' } },
  }))
  const host = createDouyinHost({
    dataDir: dir,
    workDir: dir,
    settings: { douyinCliPath: cli },
    notify() {},
    runCli: async (args) => {
      assert.deepEqual(args.slice(0, 2), ['minutes', '+detail'])
      return {
        ok: false,
        error: { message: 'Command failed: minutes +detail' },
        raw: JSON.stringify({
          ok: false,
          identity: 'user',
          data: { minutes: [{ minute_token: 'minute', retryable: true, error: 'minute artifacts are still being generated' }] },
        }),
      }
    },
  })
  await host.queue.tick()
  await host.queue.idle()
  assert.equal(host.queue.state().items[0].status, 'transcribing')
  assert.equal(host.queue.state().items[0].error, undefined)
})

test('cleans finished video caches on startup and keeps unfinished tasks and other files', async (t) => {
  const { createDouyinHost } = await import('../douyin-host.js')
  const { mkdir, mkdtemp, readFile, rm, writeFile } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const dir = await mkdtemp(join(tmpdir(), 'douyin-cache-test-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const mediaDir = join(dir, 'douyin-media')
  const completedDir = join(mediaDir, first.id)
  const completedFile = join(completedDir, first.title + '.mp4')
  const unrelatedFile = join(dir, 'outside.mp4')
  await mkdir(completedDir, { recursive: true })
  await writeFile(completedFile, 'staged')
  await writeFile(unrelatedFile, 'keep')
  const store = join(dir, 'douyin.json')
  const noteUrl = 'https://example.com/docx/completed'
  await writeFile(store, JSON.stringify({
    enabled: false,
    items: {
      [first.id]: { ...first, status: 'ready', file: completedFile, text: '逐字稿', noteMd: '草稿', noteUrl, minuteToken: 'minute' },
      [second.id]: { ...second, status: 'confirm', pendingWrite: 'publishing', file: unrelatedFile, text: '保留' },
      3: { id: '3', status: 'ready', noteUrl, file: unrelatedFile },
    },
  }))
  const host = createDouyinHost({ dataDir: dir, workDir: dir, settings: {} })
  await host.queue.tick()
  await host.queue.idle()

  await assert.rejects(readFile(completedFile), { code: 'ENOENT' })
  assert.equal(await readFile(unrelatedFile, 'utf8'), 'keep')
  const { items } = JSON.parse(await readFile(store, 'utf8'))
  assert.equal(items[first.id].noteUrl, noteUrl)
  assert.equal(items[first.id].minuteToken, 'minute')
  assert.equal(items[first.id].file, undefined)
  assert.equal(items[first.id].text, undefined)
  assert.equal(items[first.id].noteMd, undefined)
  assert.equal(items[second.id].file, unrelatedFile)
  assert.equal(items[second.id].text, '保留')
})

test('removes a video only after its note is saved and retries a failed cleanup', async () => {
  const f = fixture({
    text: async () => '',
    download: async () => ({ file: '/staged.mp4' }),
    upload: async () => 'uploaded',
    submit: async () => ({ token: 'minute', url: 'https://example.com/minutes/minute' }),
    transcript: async () => '逐字稿',
  })
  let removals = 0
  f.services.removeLocalVideo = async (record) => {
    const saved = f.services.read().items[record.id]
    assert.equal(saved.status, 'ready')
    assert.equal(saved.noteUrl, 'https://example.com/docx/' + first.id)
    if (++removals === 1) throw new Error('file is busy')
  }
  await f.queue.process(first.url)
  await f.queue.idle()
  assert.equal(removals, 1)
  assert.equal(f.services.read().items[first.id].file, '/staged.mp4')

  await f.queue.tick()
  await f.queue.idle()
  assert.equal(removals, 2)
  assert.deepEqual(f.sent, [first.id])
  assert.equal(f.services.read().items[first.id].file, undefined)
})

test('shows why the public share page could not supply a video', async (t) => {
  const { downloadDouyinVideo } = await import('../douyin-media.js')
  t.mock.method(globalThis, 'fetch', async () => new Response(
    '<script>window._ROUTER_DATA={"loaderData":{"video_(id)/page":{"itemId":"7666124291923024241"}}}</script>',
  ))
  const f = fixture({
    text: async () => '',
    download: (record) => downloadDouyinVideo(record),
  })
  await f.queue.process(first.url)
  await f.queue.idle()
  const [item] = f.queue.state().items
  assert.equal(item.status, 'needs_video')
  assert.match(item.error, /公开分享页未提供可下载的视频/)
  assert.match(item.error, /补充 MP4/)
  assert.deepEqual(f.sent, [])
})

test('checks both browser tracks before contacting any media host', async (t) => {
  const { importDouyinTracks } = await import('../douyin-media.js')
  const fetchMock = t.mock.method(globalThis, 'fetch', () => { throw new Error('unexpected fetch') })
  await assert.rejects(importDouyinTracks(first, {
    videoUrl: 'https://media.douyinvod.com/demo/media-video-avc1/',
    audioUrl: 'https://douyinvod.com.example.org/demo/media-audio-und-mp4a/',
    duration: 168,
  }, {}), /抖音/)
  assert.equal(fetchMock.mock.callCount(), 0)
})

test('video processing uses a 2 GiB byte limit', async () => {
  const { MAX_VIDEO_BYTES } = await import('../douyin-media.js')
  assert.equal(MAX_VIDEO_BYTES, 2 * 1024 ** 3)
})
