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
  const beforePreview = await readFile(cloud, 'utf8')
  const preview = await request('/index/migration/preview', {})
  assert.equal(preview.ok, true, preview.error)
  assert.equal(preview.preview.total, 2)
  assert.equal(preview.preview.archived, 0)
  assert.equal(preview.preview.sourceDocumentToken, 'Index')
  assert.equal(await readFile(cloud, 'utf8'), beforePreview)
  const unconfirmed = await request('/index/migration', {})
  assert.equal(unconfirmed.ok, false)
  assert.match(unconfirmed.error, /明确确认/)
  assert.equal(await readFile(cloud, 'utf8'), beforePreview)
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

test('migration preview does not probe Bitable when no legacy document is discoverable', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'favorites-preview-no-base-'))
  const home = join(root, 'home')
  const dir = join(home, 'unearthed-favorites')
  const cli = join(root, 'lark-cli')
  const baseProbe = join(root, 'base-probe')
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'store.json'), JSON.stringify({
    index: { token: '', url: '' },
    shared: { fetchedAt: Date.now(), rows: {} },
    items: {},
  }))
  await writeFile(join(dir, 'douyin.json'), JSON.stringify({ items: {} }))
  await writeFile(cli, `#!${process.execPath}
const fs = require('node:fs')
const [first, second, third] = process.argv.slice(2)
const ok = (data) => console.log(JSON.stringify({ ok: true, data: { data } }))
if (first === 'drive' && second === 'files' && third === 'list') {
  ok({ files: [] })
} else if (first === 'docs' && second === '+search') {
  ok({ results: [] })
} else if (first === 'base' && second === '+title-resolve') {
  fs.appendFileSync('${baseProbe}', 'called\\n')
  console.log(JSON.stringify({ ok: false, error: { message: 'missing required scope(s): base:app:create' } }))
  process.exitCode = 1
} else {
  process.exit(1)
}
`, { mode: 0o700 })

  let route
  const disposers = []
  const context = {
    get(name) {
      if (name === 'webServer') return { register(value) { route = value } }
      if (name === 'connection') return { requestRejection() {} }
    },
    inject(names, run) { if (names.includes('webServer')) run(context) },
    effect(run) { disposers.push(run()) },
  }
  const previousHome = process.env.DSH_HOME
  process.env.DSH_HOME = home
  try {
    apply(context, { larkCliPath: cli, douyinEdgePort: 0, autoProcess: false })
  } finally {
    if (previousHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previousHome
  }
  t.after(async () => {
    disposers.splice(0).reverse().forEach((dispose) => dispose?.())
    await rm(root, { recursive: true, force: true })
  })

  let probesBeforePreview = ''
  for (let attempt = 0; attempt < 40 && !probesBeforePreview; attempt += 1) {
    probesBeforePreview = await readFile(baseProbe, 'utf8').catch(() => '')
    if (!probesBeforePreview) await new Promise((resolve) => setTimeout(resolve, 25))
  }
  assert.ok(probesBeforePreview, 'startup sync should finish its independent Base discovery')
  const req = Readable.from([Buffer.from('{}')])
  Object.assign(req, { method: 'POST', url: '/unearthed-favorites/index/migration/preview' })
  let response
  await route.handler(req, { writeHead() {}, end(raw) { response = JSON.parse(raw) } })
  assert.equal(response.ok, false)
  assert.match(response.error, /没有可验证的活动旧索引/)
  assert.equal(await readFile(baseProbe, 'utf8'), probesBeforePreview)
})

test('uses the active Bitable backend for shared reads and explicit archive changes', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'favorites-bitable-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const home = join(root, 'home')
  const dir = join(home, 'unearthed-favorites')
  const cli = join(root, 'lark-cli')
  const recordsPath = join(root, 'records.json')
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'store.json'), JSON.stringify({
    index: {
      backend: 'bitable',
      token: 'base_1',
      appToken: 'base_1',
      rowsTableId: 'tbl_notes',
      metaTableId: 'tbl_meta',
    },
    items: {
      Meeting: { token: 'Meeting', feishu: { title: '项目例会', url: 'https://example.feishu.cn/minutes/Meeting' },
        delivery: { docUrl: 'https://example.feishu.cn/docx/MeetingNote' }, processing: { stage: 'ready' } },
    },
  }))
  await writeFile(join(dir, 'douyin.json'), JSON.stringify({ items: {} }))
  await writeFile(recordsPath, JSON.stringify([{
    record_id: 'rec_meeting',
    fields: {
      '索引键': 'Meeting',
      '来源': ['minutes'],
      '来源 ID': 'Meeting',
      '规范记录': true,
      '标题': '项目例会',
      '创建时间': 1775700000000,
      '时长毫秒': 0,
      '妙记链接': 'https://example.feishu.cn/minutes/Meeting',
      '来源链接': '',
      '纪要文档 token': 'MeetingNote',
      '纪要文档链接': 'https://example.feishu.cn/docx/MeetingNote',
      '已移出': false,
      '状态更新时间': null,
      '状态操作 ID': '',
    },
  }]))
  await writeFile(cli, `#!${process.execPath}
const fs = require('node:fs')
const args = process.argv.slice(2)
const get = (flag) => args[args.indexOf(flag) + 1]
const ok = (data) => console.log(JSON.stringify({ ok: true, data }))
if (args[0] === 'base' && args[1] === '+record-list') {
  if (get('--table-id') === 'tbl_meta') {
    ok({ records: [{ record_id: 'rec_meta', fields: {
      'Meta Key': 'dsh-unearthed-favorites:index-metadata',
      'Project Marker': 'dsh-unearthed-favorites',
      'Schema Version': '2',
      'Migration State': ['cutover'],
      'Legacy Document Token': 'Index',
    } }], has_more: false })
  } else {
  const rows = JSON.parse(fs.readFileSync('${recordsPath}', 'utf8'))
  const filter = args.includes('--filter-json') ? JSON.parse(get('--filter-json')) : null
  const key = filter?.conditions?.[0]?.[2]
  ok({ records: key ? rows.filter((row) => row.fields['索引键'] === key) : rows, has_more: false })
  }
} else if (args[0] === 'base' && args[1] === '+record-batch-update') {
  const rows = JSON.parse(fs.readFileSync('${recordsPath}', 'utf8'))
  const updates = JSON.parse(get('--json')).update_records
  for (const row of rows) Object.assign(row.fields, updates[row.record_id] ?? {})
  fs.writeFileSync('${recordsPath}', JSON.stringify(rows))
  ok({})
} else {
  process.exit(1)
}
`, { mode: 0o700 })

  let route
  const disposers = []
  const context = {
    get(name) {
      if (name === 'webServer') return { register(value) { route = value } }
      if (name === 'connection') return { requestRejection() {} }
    },
    inject(names, run) { if (names.includes('webServer')) run(context) },
    effect(run) { disposers.push(run()) },
  }
  const previousHome = process.env.DSH_HOME
  process.env.DSH_HOME = home
  try {
    apply(context, { larkCliPath: cli, douyinEdgePort: 0, autoProcess: false })
  } finally {
    if (previousHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previousHome
  }
  t.after(() => disposers.splice(0).reverse().forEach((dispose) => dispose?.()))

  async function request(path, body) {
    const req = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : [])
    Object.assign(req, { method: body ? 'POST' : 'GET', url: '/unearthed-favorites' + path })
    let payload
    await route.handler(req, { writeHead() {}, end(value) { payload = JSON.parse(value) } })
    return payload
  }

  const archived = await request('/library/archive', { token: 'Meeting', archived: true })
  assert.equal(archived.ok, true, archived.error)
  const rows = JSON.parse(await readFile(recordsPath, 'utf8'))
  assert.equal(rows[0].fields['已移出'], true)
  assert.match(rows[0].fields['状态操作 ID'], /^archive:/)
})

test('enables both index sources, preserves the document and verifies explicit state on both', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'favorites-bitable-migration-'))
  const home = join(root, 'home')
  const dir = join(home, 'unearthed-favorites')
  const cli = join(root, 'lark-cli')
  const statePath = join(root, 'cloud.json')
  const rejectVerified = join(root, 'reject-verified')
  const rejectBaseUpdate = join(root, 'reject-base-update')
  await mkdir(dir, { recursive: true })
  const legacyContent = [
    '# 收藏出土 · 索引',
    '收藏出土索引账本',
    '',
    '| 时间 | 标题 | 时长 | 妙记 | 纪要文档 |',
    '| 2026-12-05 20:00 | 项目例会 | 2m | [妙记](https://example.feishu.cn/minutes/Meeting) | [纪要](https://example.feishu.cn/docx/MeetingNote) |',
  ].join('\n')
  await writeFile(join(dir, 'store.json'), JSON.stringify({ index: { token: 'Index' }, items: {} }))
  await writeFile(join(dir, 'douyin.json'), JSON.stringify({ items: {} }))
  await writeFile(statePath, JSON.stringify({
    document: legacyContent,
    revision: 1,
    documentName: '收藏出土 · 索引',
    baseCreated: false,
    tables: [],
    records: {},
    sequence: 0,
    rollbackDocument: null,
    rollbackRevision: 0,
    rollbackName: '',
  }))
  await writeFile(cli, `#!${process.execPath}
const fs = require('node:fs')
const state = JSON.parse(fs.readFileSync('${statePath}', 'utf8'))
const args = process.argv.slice(2)
const get = (flag) => args[args.indexOf(flag) + 1]
const ok = (data) => console.log(JSON.stringify({ ok: true, data }))
if (args[0] === 'drive' && args[1] === 'files' && args[2] === 'list') {
  ok({ files: [
    { type: 'docx', name: state.documentName, token: 'Index', created_time: 1 },
    ...(state.rollbackDocument ? [{ type: 'docx', name: state.rollbackName, token: 'Rollback', created_time: 2 }] : []),
  ] })
} else if (args[0] === 'drive' && args[1] === 'files' && args[2] === 'patch') {
  if (get('--file-token') === 'Rollback') state.rollbackName = JSON.parse(get('--data')).new_title
  else state.documentName = JSON.parse(get('--data')).new_title
  fs.writeFileSync('${statePath}', JSON.stringify(state))
  ok({})
} else if (args[0] === 'docs' && args[1] === '+search') {
  ok({ results: [] })
} else if (args[0] === 'docs' && args[1] === '+fetch') {
  const isRollback = get('--doc') === 'Rollback'
  ok({ document: { content: isRollback ? state.rollbackDocument : state.document,
    revision_id: isRollback ? state.rollbackRevision : state.revision } })
} else if (args[0] === 'docs' && args[1] === '+create') {
  state.rollbackDocument = fs.readFileSync(get('--content').slice(1), 'utf8')
  state.rollbackRevision = 1
  state.rollbackName = get('--title')
  fs.writeFileSync('${statePath}', JSON.stringify(state))
  ok({ document: { document_id: 'Rollback', url: 'https://example.feishu.cn/docx/Rollback' } })
} else if (args[0] === 'docs' && args[1] === '+update') {
  const isRollback = get('--doc') === 'Rollback'
  const revision = isRollback ? state.rollbackRevision : state.revision
  if (Number(get('--revision-id')) !== revision) process.exit(1)
  if (isRollback) {
    state.rollbackDocument = fs.readFileSync(get('--content').slice(1), 'utf8')
    state.rollbackRevision += 1
  } else {
    state.document = fs.readFileSync(get('--content').slice(1), 'utf8')
    state.revision += 1
  }
  fs.writeFileSync('${statePath}', JSON.stringify(state))
  ok({ document: {} })
} else if (args[0] === 'base' && args[1] === '+title-resolve') {
  ok({ results: state.baseCreated ? [{ base_token: 'base_1', name: '收藏出土索引' }] : [] })
} else if (args[0] === 'base' && args[1] === '+base-create') {
  state.baseCreated = true
  state.tables = [{ table_id: 'tbl_notes', name: '笔记索引', fields: JSON.parse(get('--fields')) }]
  fs.writeFileSync('${statePath}', JSON.stringify(state))
  ok({ base_token: 'base_1', table_id: 'tbl_notes' })
} else if (args[0] === 'base' && args[1] === '+table-create') {
  state.tables.push({ table_id: 'tbl_meta', name: '索引元数据', fields: JSON.parse(get('--fields')) })
  fs.writeFileSync('${statePath}', JSON.stringify(state))
  ok({ table_id: 'tbl_meta' })
} else if (args[0] === 'base' && args[1] === '+view-create') {
  const view = JSON.parse(get('--json'))
  ok({ view_id: view.name === '活动笔记' ? 'vew_active' : 'vew_archived' })
} else if (args[0] === 'base' && args[1] === '+view-set-filter') {
  ok({})
} else if (args[0] === 'base' && args[1] === '+base-get') {
  ok({ base_token: 'base_1' })
} else if (args[0] === 'base' && args[1] === '+table-list') {
  ok({ tables: state.tables.map(({ table_id, name }) => ({ table_id, name })) })
} else if (args[0] === 'base' && args[1] === '+field-list') {
  const table = state.tables.find((item) => item.table_id === get('--table-id'))
  ok({ fields: table?.fields ?? [] })
} else if (args[0] === 'base' && args[1] === '+record-list') {
  const tableId = get('--table-id')
  const rows = (state.records[tableId] ?? [])
  const filter = args.includes('--filter-json') ? JSON.parse(get('--filter-json')) : null
  const key = filter?.conditions?.[0]?.[2]
  ok({ records: key ? rows.filter((row) => row.fields['索引键'] === key || row.fields['Meta Key'] === key) : rows, has_more: false })
} else if (args[0] === 'minutes' && args[1] === '+search') {
  ok({ items: [] })
} else if (args[0] === 'base' && args[1] === '+record-batch-create') {
  const tableId = get('--table-id')
  state.records[tableId] ??= []
  const ids = JSON.parse(get('--json')).create_records.map((fields) => {
    const id = 'rec_' + (++state.sequence)
    state.records[tableId].push({ record_id: id, fields })
    return id
  })
  fs.writeFileSync('${statePath}', JSON.stringify(state))
  ok({ record_id_list: ids })
} else if (args[0] === 'base' && args[1] === '+record-batch-update') {
  const tableId = get('--table-id')
  const updates = JSON.parse(get('--json')).update_records
  const verifying = tableId === 'tbl_meta'
    && Object.values(updates).some((fields) => fields['Migration State']?.[0] === 'verified')
  if (verifying && fs.existsSync('${rejectVerified}')) {
    fs.unlinkSync('${rejectVerified}')
    process.exit(1)
  }
  if (fs.existsSync('${rejectBaseUpdate}')) {
    fs.unlinkSync('${rejectBaseUpdate}')
    process.exit(1)
  }
  const rows = state.records[tableId] ?? []
  for (const row of rows) Object.assign(row.fields, updates[row.record_id] ?? {})
  fs.writeFileSync('${statePath}', JSON.stringify(state))
  ok({})
} else {
  process.exit(1)
}
`, { mode: 0o700 })

  let route
  const disposers = []
  const context = {
    get(name) {
      if (name === 'webServer') return { register(value) { route = value } }
      if (name === 'connection') return { requestRejection() {} }
    },
    inject(names, run) { if (names.includes('webServer')) run(context) },
    effect(run) { disposers.push(run()) },
  }
  const previousHome = process.env.DSH_HOME
  process.env.DSH_HOME = home
  try {
    apply(context, { larkCliPath: cli, douyinEdgePort: 0, autoProcess: false })
  } finally {
    if (previousHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previousHome
  }
  t.after(async () => {
    disposers.splice(0).reverse().forEach((dispose) => dispose?.())
    await rm(root, { recursive: true, force: true })
  })

  async function request(path, body) {
    const req = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : [])
    Object.assign(req, { method: body ? 'POST' : 'GET', url: '/unearthed-favorites' + path })
    let payload
    await route.handler(req, { writeHead() {}, end(raw) { payload = JSON.parse(raw) } })
    return payload
  }

  const preview = await request('/index/migration/preview', {})
  assert.equal(preview.ok, true, preview.error)
  assert.equal(preview.preview.total, 1)
  const empty = await request('/index/migration', { confirmed: true, activeBackends: [] })
  assert.equal(empty.ok, false)
  assert.equal(JSON.parse(await readFile(statePath, 'utf8')).baseCreated, false)
  await writeFile(rejectVerified, '')
  const interrupted = await request('/index/migration', { confirmed: true, activeBackends: ['document', 'bitable'] })
  assert.equal(interrupted.ok, false)
  const importingStatus = await request('/index/migration')
  assert.equal(importingStatus.state, 'importing')
  assert.equal(importingStatus.backend, 'document')
  assert.deepEqual(importingStatus.activeBackends, ['document'])
  assert.equal(importingStatus.bitableUrl, '')
  assert.equal(importingStatus.documentUrl, 'https://my.feishu.cn/docx/Index')
  const importingCloud = JSON.parse(await readFile(statePath, 'utf8'))
  assert.deepEqual(importingCloud.records.tbl_meta[0].fields['Migration State'], ['importing'])
  assert.equal(importingCloud.records.tbl_notes.length, 1)
  const syncDuringImport = await request('/sync', {})
  assert.equal(syncDuringImport.ok, true, syncDuringImport.error)
  assert.equal(JSON.parse(await readFile(statePath, 'utf8')).records.tbl_notes[0].fields['已移出'], false)
  const result = await request('/index/migration', { confirmed: true, activeBackends: ['document', 'bitable'] })
  assert.equal(result.ok, true, result.error)
  assert.deepEqual(result.activeBackends, ['bitable', 'document'])
  assert.equal(result.bitableUrl, 'https://my.feishu.cn/base/base_1')

  const cloud = JSON.parse(await readFile(statePath, 'utf8'))
  assert.equal(cloud.documentName, '收藏出土 · 索引')
  assert.match(cloud.document, /收藏出土索引账本/)
  assert.equal(cloud.records.tbl_notes.length, 1)
  assert.equal(cloud.records.tbl_notes[0].fields['索引键'], 'Meeting')
  assert.equal(cloud.records.tbl_meta.length, 1)
  const activeStatus = await request('/index/migration')
  assert.deepEqual(activeStatus.activeBackends, ['bitable', 'document'])
  assert.equal(activeStatus.documentUrl, 'https://my.feishu.cn/docx/Index')
  assert.equal(activeStatus.bitableUrl, 'https://my.feishu.cn/base/base_1')

  const secondHome = join(root, 'second-home')
  const secondDir = join(secondHome, 'unearthed-favorites')
  await mkdir(secondDir, { recursive: true })
  await writeFile(join(secondDir, 'store.json'), JSON.stringify({ index: { token: '', url: '' }, items: {} }))
  await writeFile(join(secondDir, 'douyin.json'), JSON.stringify({ items: {} }))
  let secondRoute
  const secondDisposers = []
  const secondContext = {
    get(name) {
      if (name === 'webServer') return { register(value) { secondRoute = value } }
      if (name === 'connection') return { requestRejection() {} }
    },
    inject(names, run) { if (names.includes('webServer')) run(secondContext) },
    effect(run) { secondDisposers.push(run()) },
  }
  process.env.DSH_HOME = secondHome
  try {
    apply(secondContext, { larkCliPath: cli, douyinEdgePort: 0, autoProcess: false })
  } finally {
    if (previousHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previousHome
  }
  t.after(() => secondDisposers.splice(0).reverse().forEach((dispose) => dispose?.()))
  let secondList
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const req = Readable.from([])
    Object.assign(req, { method: 'GET', url: '/unearthed-favorites/list' })
    await secondRoute.handler(req, { writeHead() {}, end(raw) { secondList = JSON.parse(raw) } })
    if (secondList.items.some((item) => item.token === 'Meeting')) break
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  assert.ok(secondList.items.some((item) => item.token === 'Meeting'))
  const completed = await request('/index/migration/complete', { confirmed: true })
  assert.equal(completed.ok, true, completed.error)
  assert.equal(completed.state, 'complete')
  assert.equal(completed.bitableUrl, 'https://my.feishu.cn/base/base_1')
  const completedBase = JSON.parse(await readFile(statePath, 'utf8'))
  assert.deepEqual(completedBase.records.tbl_meta[0].fields['Migration State'], ['complete'])
  const requestSecond = async (path, body) => {
    const req = Readable.from([Buffer.from(JSON.stringify(body))])
    Object.assign(req, { method: 'POST', url: '/unearthed-favorites' + path })
    let payload
    await secondRoute.handler(req, { writeHead() {}, end(raw) { payload = JSON.parse(raw) } })
    return payload
  }
  await writeFile(rejectBaseUpdate, '')
  const partialWrite = await requestSecond('/library/archive', { token: 'Meeting', archived: true })
  assert.equal(partialWrite.ok, false)
  const partiallyUpdated = JSON.parse(await readFile(statePath, 'utf8'))
  assert.match(partiallyUpdated.document, /## 已移出笔记库/)
  assert.equal(partiallyUpdated.records.tbl_notes[0].fields['已移出'], false)
  const archivedOnSecond = await requestSecond('/library/archive', { token: 'Meeting', archived: true })
  assert.equal(archivedOnSecond.ok, true, archivedOnSecond.error)
  const finalCloud = JSON.parse(await readFile(statePath, 'utf8'))
  assert.match(finalCloud.document, /## 已移出笔记库/)
  assert.equal(finalCloud.records.tbl_notes[0].fields['已移出'], true)
  const restore = await request('/library/archive', { token: 'Meeting', archived: false })
  assert.equal(restore.ok, true, restore.error)
  const restored = JSON.parse(await readFile(statePath, 'utf8'))
  assert.doesNotMatch(restored.document, /## 已移出笔记库/)
  assert.equal(restored.records.tbl_notes[0].fields['已移出'], false)

  const docOnly = await request('/index/migration', { confirmed: true, activeBackends: ['document'] })
  assert.equal(docOnly.ok, true, docOnly.error)
  const archived = await requestSecond('/library/archive', { token: 'Meeting', archived: true })
  assert.equal(archived.ok, true, archived.error)
  const docOnlyCloud = JSON.parse(await readFile(statePath, 'utf8'))
  assert.match(docOnlyCloud.document, /## 已移出笔记库/)
  assert.equal(docOnlyCloud.records.tbl_notes[0].fields['已移出'], false)

  const baseOnly = await request('/index/migration', { confirmed: true, activeBackends: ['bitable'] })
  assert.equal(baseOnly.ok, true, baseOnly.error)
  const baseCloud = JSON.parse(await readFile(statePath, 'utf8'))
  assert.doesNotMatch(baseCloud.document, /收藏出土索引账本/)
  assert.equal(baseCloud.records.tbl_notes[0].fields['已移出'], true)
  const revived = await request('/index/migration', { confirmed: true, activeBackends: ['document', 'bitable'] })
  assert.equal(revived.ok, true, revived.error)
  assert.equal(JSON.parse(await readFile(statePath, 'utf8')).records.tbl_notes.length, 1)

})
