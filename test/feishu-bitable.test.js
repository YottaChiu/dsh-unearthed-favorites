import assert from 'node:assert/strict'
import test from 'node:test'
import { createBitableIndex, fromBitableRecord, reconcileRows, toBitableFields } from '../feishu-bitable.js'

test('maps minute and Douyin identities to stable Bitable fields', () => {
  assert.deepEqual(toBitableFields({
    token: 'douyin:7666124291923024241',
    source: 'douyin',
    sourceId: '7666124291923024241',
    title: '视频笔记',
    whenMs: 1775700000000,
    durationMs: 180000,
    minutesUrl: '',
    sourceUrl: 'https://www.douyin.com/video/7666124291923024241',
    docToken: 'doc_123',
    docUrl: 'https://example.feishu.cn/docx/doc_123',
    archived: true,
  }), {
    '索引键': 'douyin:7666124291923024241',
    '来源': ['douyin'],
    '来源 ID': '7666124291923024241',
    '规范记录': true,
    '标题': '视频笔记',
    '创建时间': 1775700000000,
    '时长毫秒': 180000,
    '妙记链接': '',
    '来源链接': 'https://www.douyin.com/video/7666124291923024241',
    '纪要文档 token': 'doc_123',
    '纪要文档链接': 'https://example.feishu.cn/docx/doc_123',
    '已移出': true,
    '状态更新时间': null,
    '状态操作 ID': '',
  })
})

test('normalizes Bitable CellValues without coercing source IDs or timestamps', () => {
  assert.deepEqual(fromBitableRecord({
    record_id: 'rec_minutes',
    fields: {
      '索引键': 'minute-token-1',
      '来源': ['minutes'],
      '来源 ID': 'minute-token-1',
      '规范记录': true,
      '标题': '项目例会',
      '创建时间': '2026-04-09T02:00:00.000Z',
      '时长毫秒': 0,
      '妙记链接': 'https://example.feishu.cn/minutes/minute-token-1',
      '来源链接': '',
      '纪要文档 token': '',
      '纪要文档链接': '',
      '已移出': false,
      '状态更新时间': null,
      '状态操作 ID': '',
    },
  }), {
    recordId: 'rec_minutes',
    token: 'minute-token-1',
    indexKey: 'minute-token-1',
    source: 'minutes',
    sourceId: 'minute-token-1',
    canonical: true,
    title: '项目例会',
    whenMs: Date.parse('2026-04-09T02:00:00.000Z'),
    durationMs: 0,
    minutesUrl: 'https://example.feishu.cn/minutes/minute-token-1',
    sourceUrl: '',
    docToken: '',
    docUrl: '',
    archived: false,
    statusUpdatedAt: 0,
    statusOperationId: '',
  })
})

test('normalizes structured URL cells to their actual links', () => {
  const row = fromBitableRecord({
    record_id: 'rec_douyin',
    fields: {
      '索引键': 'douyin:7711996065908969634',
      '来源': ['douyin'],
      '来源 ID': '7711996065908969634',
      '标题': '视频笔记',
      '妙记链接': { text: '妙记原文', link: 'https://example.feishu.cn/minutes/minute_123' },
      '来源链接': '[https://www.douyin.com/video/7711996065908969634](https://www.douyin.com/video/7711996065908969634)',
      '纪要文档链接': { link: 'https://example.feishu.cn/docx/note_123', text: '飞书笔记' },
    },
  })

  assert.equal(row.minutesUrl, 'https://example.feishu.cn/minutes/minute_123')
  assert.equal(row.sourceUrl, 'https://www.douyin.com/video/7711996065908969634')
  assert.equal(row.docUrl, 'https://example.feishu.cn/docx/note_123')
})

test('creates records in batches of at most 200 and returns their record IDs', async () => {
  const calls = []
  const adapter = createBitableIndex({
    async runCli(args) {
      calls.push(args)
      const request = JSON.parse(args[args.indexOf('--json') + 1])
      return { ok: true, data: { data: { record_id_list: request.create_records.map((_, index) => `rec_${index}`) } } }
    },
  })

  const result = await adapter.createRows({
    appToken: 'base_1',
    tableId: 'tbl_notes',
    rows: Array.from({ length: 201 }, (_, index) => ({
      token: `minute-${index}`,
      source: 'minutes',
      sourceId: `minute-${index}`,
      title: `Note ${index}`,
    })),
  })

  assert.equal(calls.length, 2)
  assert.equal(JSON.parse(calls[0][calls[0].indexOf('--json') + 1]).create_records.length, 200)
  assert.equal(JSON.parse(calls[1][calls[1].indexOf('--json') + 1]).create_records.length, 1)
  assert.equal(result.length, 201)
})

test('checks logical keys after an uncertain record create instead of retrying', async () => {
  const records = []
  let createCalls = 0
  const adapter = createBitableIndex({
    async runCli(args) {
      if (args[1] === '+record-batch-create') {
        createCalls += 1
        const payload = JSON.parse(args[args.indexOf('--json') + 1])
        for (const fields of payload.create_records) {
          records.push({ record_id: 'rec_created', fields })
        }
        return { ok: false, error: { message: 'request timed out after submission' } }
      }
      if (args[1] === '+record-list') {
        const filter = JSON.parse(args[args.indexOf('--filter-json') + 1])
        const key = filter.conditions[0][2]
        return {
          ok: true,
          data: { data: { records: records.filter((record) => record.fields['索引键'] === key), has_more: false } },
        }
      }
      throw new Error(`unexpected command ${args[1]}`)
    },
  })

  const ids = await adapter.createRows({
    appToken: 'base_1',
    tableId: 'tbl_notes',
    rows: [{ token: 'minute-a', source: 'minutes', sourceId: 'minute-a', title: '标题' }],
  })

  assert.deepEqual(ids, ['rec_created'])
  assert.equal(createCalls, 1)
})

test('reads every Bitable page and rejects incomplete pagination', async () => {
  const calls = []
  const adapter = createBitableIndex({
    async runCli(args) {
      calls.push(args)
      const offset = Number(args[args.indexOf('--offset') + 1])
      return offset === 0
        ? { ok: true, data: { data: { records: [{ record_id: 'rec_1', fields: { '索引键': 'a' } }], has_more: true, next_offset: 200 } } }
        : { ok: true, data: { data: { records: [{ record_id: 'rec_2', fields: { '索引键': 'b' } }], has_more: false, next_offset: 201 } } }
    },
  })

  const result = await adapter.listRows({ appToken: 'base_1', tableId: 'tbl_notes' })
  assert.equal(result.complete, true)
  assert.equal(result.rows.length, 2)
  assert.equal(calls.length, 2)

  const incomplete = createBitableIndex({
    async runCli() {
      return { ok: true, data: { data: { records: [], has_more: true } } }
    },
  })
  await assert.rejects(incomplete.listRows({ appToken: 'base_1', tableId: 'tbl_notes' }), /分页/)
})

test('normalizes the lark-cli field matrix response into Bitable records', async () => {
  const calls = []
  const adapter = createBitableIndex({
    async runCli(args) {
      calls.push(args)
      const offset = Number(args[args.indexOf('--offset') + 1])
      const data = offset === 0
        ? {
          data: [['minute-a', ['minutes'], '会议纪要', false]],
          fields: ['索引键', '来源', '标题', '已移出'],
          record_id_list: ['rec_1'],
          has_more: true,
          next_offset: 200,
        }
        : {
          data: [['douyin:123', ['douyin'], '视频笔记', true]],
          fields: ['索引键', '来源', '标题', '已移出'],
          record_id_list: ['rec_2'],
          has_more: false,
        }
      return { ok: true, data: { data } }
    },
  })

  const result = await adapter.listRows({ appToken: 'base_1', tableId: 'tbl_notes' })

  assert.deepEqual(result.rows.map(({ recordId, token, source, title, archived }) => ({
    recordId, token, source, title, archived,
  })), [
    { recordId: 'rec_1', token: 'minute-a', source: 'minutes', title: '会议纪要', archived: false },
    { recordId: 'rec_2', token: 'douyin:123', source: 'douyin', title: '视频笔记', archived: true },
  ])
  assert.equal(result.complete, true)
  assert.equal(calls.length, 2)
})

test('batch updates only the requested physical rows and fields', async () => {
  let command
  const adapter = createBitableIndex({
    async runCli(args) {
      command = args
      return { ok: true, data: { data: { updated: 2 } } }
    },
  })

  await adapter.updateRows({
    appToken: 'base_1',
    tableId: 'tbl_notes',
    recordIds: ['rec_1', 'rec_2'],
    fields: { '标题': '新标题' },
  })

  assert.deepEqual(JSON.parse(command[command.indexOf('--json') + 1]), {
    update_records: {
      rec_1: { '标题': '新标题' },
      rec_2: { '标题': '新标题' },
    },
  })
})

test('serializes updates into batches of at most 200', async () => {
  const calls = []
  const adapter = createBitableIndex({
    async runCli(args) {
      calls.push(JSON.parse(args[args.indexOf('--json') + 1]).update_records)
      return { ok: true, data: { data: {} } }
    },
  })

  await adapter.updateRows({
    appToken: 'base_1',
    tableId: 'tbl_notes',
    recordIds: Array.from({ length: 201 }, (_, index) => `rec_${index}`),
    fields: { '已移出': true, '状态更新时间': 1775700000000, '状态操作 ID': 'op_1' },
  })

  assert.equal(calls.length, 2)
  assert.equal(Object.keys(calls[0]).length, 200)
  assert.equal(Object.keys(calls[1]).length, 1)
})

test('finds every physical row for each exact logical key', async () => {
  const filters = []
  const adapter = createBitableIndex({
    async runCli(args) {
      const filter = JSON.parse(args[args.indexOf('--filter-json') + 1])
      filters.push(filter)
      const key = filter.conditions[0][2]
      return {
        ok: true,
        data: { data: { records: [
          { record_id: `rec_${key}`, fields: { '索引键': key, '来源': ['minutes'] } },
          ...(key === 'minute-a' ? [{ record_id: 'rec_duplicate', fields: { '索引键': key, '来源': ['minutes'] } }] : []),
        ], has_more: false } },
      }
    },
  })

  const result = await adapter.findRowsByIndexKeys({
    appToken: 'base_1',
    tableId: 'tbl_notes',
    indexKeys: ['minute-a', 'minute-b'],
  })

  assert.deepEqual(filters, [
    { logic: 'and', conditions: [['索引键', '==', 'minute-a']] },
    { logic: 'and', conditions: [['索引键', '==', 'minute-b']] },
  ])
  assert.deepEqual(result.rows.map((row) => row.recordId), ['rec_minute-a', 'rec_duplicate', 'rec_minute-b'])
  assert.equal(result.complete, true)
})

test('inspects the Base and reads fields for each table', async () => {
  const commands = []
  const adapter = createBitableIndex({
    async runCli(args) {
      commands.push(args[1])
      if (args[1] === '+base-get') return { ok: true, data: { data: { base_token: 'base_1' } } }
      if (args[1] === '+table-list') {
        return { ok: true, data: { data: { tables: [{ table_id: 'tbl_notes', name: '笔记索引' }] } } }
      }
      return { ok: true, data: { data: { fields: [{ field_id: 'fld_key', name: '索引键', type: 'text' }] } } }
    },
  })

  const result = await adapter.inspectBase({ appToken: 'base_1' })
  assert.deepEqual(result, {
    base: { base_token: 'base_1' },
    tables: [{
      tableId: 'tbl_notes',
      name: '笔记索引',
      fields: [{ field_id: 'fld_key', name: '索引键', type: 'text' }],
    }],
  })
  assert.deepEqual(commands, ['+base-get', '+table-list', '+field-list'])
})

test('discovers candidate bases without creating a new resource', async () => {
  let command
  const adapter = createBitableIndex({
    async runCli(args) {
      command = args
      return { ok: true, data: { data: { results: [{ base_token: 'base_1', name: '收藏出土索引' }] } } }
    },
  })

  assert.deepEqual(await adapter.discoverBase({ title: '收藏出土索引' }), [
    { baseToken: 'base_1', title: '收藏出土索引' },
  ])
  assert.equal(command[1], '+title-resolve')
})

test('creates the index and metadata tables with the approved schema', async () => {
  const calls = []
  const adapter = createBitableIndex({
    async runCli(args) {
      calls.push(args)
      if (args[1] === '+base-create') {
        return { ok: true, data: { data: { base_token: 'base_1', table_id: 'tbl_notes' } } }
      }
      if (args[1] === '+table-create') {
        return { ok: true, data: { data: { table_id: 'tbl_meta' } } }
      }
      if (args[1] === '+view-create') {
        const view = JSON.parse(args[args.indexOf('--json') + 1])
        return { ok: true, data: { data: { view_id: view.name === '活动笔记' ? 'vew_active' : 'vew_archived' } } }
      }
      return { ok: true, data: { data: {} } }
    },
  })

  const result = await adapter.createMigrationBase({ title: '收藏出土索引' })

  assert.deepEqual(result, {
    appToken: 'base_1',
    rowsTableId: 'tbl_notes',
    metaTableId: 'tbl_meta',
    activeViewId: 'vew_active',
    archivedViewId: 'vew_archived',
  })
  const baseFields = JSON.parse(calls[0][calls[0].indexOf('--fields') + 1])
  assert.deepEqual(baseFields.map((field) => field.name), [
    '索引键', '来源', '来源 ID', '规范记录', '标题', '创建时间', '时长毫秒',
    '妙记链接', '来源链接', '纪要文档 token', '纪要文档链接', '已移出', '状态更新时间', '状态操作 ID',
  ])
  assert.equal(calls.filter((args) => args[1] === '+view-create').length, 2)
  assert.equal(calls.filter((args) => args[1] === '+view-set-filter').length, 2)
})

test('queries migration metadata by its fixed logical key', async () => {
  let command
  const adapter = createBitableIndex({
    async runCli(args) {
      command = args
      return {
        ok: true,
        data: { data: { records: [{
          record_id: 'rec_meta',
          fields: { 'Meta Key': 'dsh-unearthed-favorites:index-metadata', 'Migration State': ['importing'] },
        }], has_more: false } },
      }
    },
  })

  const records = await adapter.findMetadataRecords({
    appToken: 'base_1',
    tableId: 'tbl_meta',
    metaKey: 'dsh-unearthed-favorites:index-metadata',
  })

  assert.deepEqual(records, [{
    recordId: 'rec_meta',
    fields: { 'Meta Key': 'dsh-unearthed-favorites:index-metadata', 'Migration State': ['importing'] },
  }])
  assert.deepEqual(JSON.parse(command[command.indexOf('--filter-json') + 1]), {
    logic: 'and',
    conditions: [['Meta Key', '==', 'dsh-unearthed-favorites:index-metadata']],
  })
})

test('recovers an uncertain metadata create only when exactly one matching row exists', async () => {
  const fields = {
    'Meta Key': 'dsh-unearthed-favorites:index-metadata',
    'Project Marker': 'dsh-unearthed-favorites',
    'Schema Version': '2',
    'Migration State': ['created'],
  }
  const adapter = createBitableIndex({
    async runCli(args) {
      if (args[1] === '+record-batch-create') {
        return { ok: false, error: { message: 'request timed out after submission' } }
      }
      return {
        ok: true,
        data: { data: { records: [{ record_id: 'rec_meta', fields }], has_more: false } },
      }
    },
  })

  assert.equal(await adapter.createMetadataRecord({ appToken: 'base_1', tableId: 'tbl_meta', fields }), 'rec_meta')
})

test('fails closed when an uncertain metadata create leaves duplicate keys', async () => {
  const fields = { 'Meta Key': 'dsh-unearthed-favorites:index-metadata' }
  const adapter = createBitableIndex({
    async runCli(args) {
      if (args[1] === '+record-batch-create') return { ok: false, error: { message: 'timeout' } }
      return {
        ok: true,
        data: { data: { records: [
          { record_id: 'rec_meta_1', fields },
          { record_id: 'rec_meta_2', fields },
        ], has_more: false } },
      }
    },
  })

  await assert.rejects(adapter.createMetadataRecord({
    appToken: 'base_1',
    tableId: 'tbl_meta',
    fields,
  }), /重复/)
})

test('does not retry a Base create whose result is uncertain', async () => {
  let calls = 0
  const adapter = createBitableIndex({
    async runCli() {
      calls += 1
      return { ok: false, error: { message: 'request timed out after submission' } }
    },
  })

  await assert.rejects(adapter.createMigrationBase({ title: '收藏出土索引' }), /request timed out/)
  assert.equal(calls, 1)
})

test('ordinary row updates cannot change archive state', async () => {
  const adapter = createBitableIndex({ async runCli() { throw new Error('must not write') } })
  await assert.rejects(adapter.updateRow({
    appToken: 'base_1',
    tableId: 'tbl_notes',
    recordId: 'rec_1',
    fields: { '标题': '改名', '已移出': false },
  }), /显式移出\/恢复/)
})

test('reconciles duplicate keys deterministically and preserves non-empty values', () => {
  const result = reconcileRows([
    { recordId: 'rec_b', indexKey: 'minute-a', token: 'minute-a', whenMs: 200, title: '', docUrl: 'https://doc/b', archived: true },
    { recordId: 'rec_a', indexKey: 'minute-a', token: 'minute-a', whenMs: 100, title: '规范标题', docUrl: '', archived: false },
  ])

  assert.deepEqual(result, [{
    indexKey: 'minute-a',
    canonicalRecordId: 'rec_a',
    recordIds: ['rec_a', 'rec_b'],
    row: {
      recordId: 'rec_a',
      indexKey: 'minute-a',
      token: 'minute-a',
      whenMs: 100,
      title: '规范标题',
      docUrl: 'https://doc/b',
      archived: true,
      canonical: true,
      statusUpdatedAt: 0,
      statusOperationId: '',
    },
    archived: true,
  }])
})

test('rejects rows without a logical key instead of dropping them', () => {
  assert.throws(() => reconcileRows([{ recordId: 'rec_1', indexKey: '' }]), /逻辑索引键/)
})

test('archives every physical duplicate and verifies all rows after reread', async () => {
  const rows = [
    { record_id: 'rec_1', fields: { '索引键': 'minute-a', '已移出': false } },
    { record_id: 'rec_2', fields: { '索引键': 'minute-a', '已移出': false } },
  ]
  const adapter = createBitableIndex({
    async runCli(args) {
      if (args[1] === '+record-list') return {
        ok: true,
        data: { data: { records: structuredClone(rows), has_more: false } },
      }
      if (args[1] === '+record-batch-update') {
        const updates = JSON.parse(args[args.indexOf('--json') + 1]).update_records
        for (const row of rows) Object.assign(row.fields, updates[row.record_id])
        return { ok: true, data: { data: {} } }
      }
      throw new Error(`unexpected command ${args[1]}`)
    },
  })

  const result = await adapter.setArchiveState({
    appToken: 'base_1',
    tableId: 'tbl_notes',
    indexKey: 'minute-a',
    archived: true,
    operationId: 'op_archive_1',
    now: 1775700000000,
  })

  assert.equal(result.confirmed, true)
  assert.equal(result.archived, true)
  assert.deepEqual(rows.map((row) => row.fields['已移出']), [true, true])
  assert.deepEqual(rows.map((row) => row.fields['状态操作 ID']), ['op_archive_1', 'op_archive_1'])
})

test('does not report restore success while any physical duplicate remains archived', async () => {
  const rows = [
    { record_id: 'rec_1', fields: { '索引键': 'minute-a', '已移出': true } },
    { record_id: 'rec_2', fields: { '索引键': 'minute-a', '已移出': true } },
  ]
  const adapter = createBitableIndex({
    async runCli(args) {
      if (args[1] === '+record-list') return {
        ok: true,
        data: { data: { records: structuredClone(rows), has_more: false } },
      }
      if (args[1] === '+record-batch-update') {
        const updates = JSON.parse(args[args.indexOf('--json') + 1]).update_records
        Object.assign(rows[0].fields, updates.rec_1)
        return { ok: true, data: { data: {} } }
      }
      throw new Error(`unexpected command ${args[1]}`)
    },
  })

  const result = await adapter.setArchiveState({
    appToken: 'base_1',
    tableId: 'tbl_notes',
    indexKey: 'minute-a',
    archived: false,
    operationId: 'op_restore_1',
    now: 1775700000000,
  })

  assert.equal(result.confirmed, false)
  assert.equal(result.archived, true)
})

test('reconciles an unknown archive write by reading remote state without retrying', async () => {
  const rows = [
    { record_id: 'rec_1', fields: { '索引键': 'minute-a', '已移出': false } },
  ]
  let updateCalls = 0
  const adapter = createBitableIndex({
    async runCli(args) {
      if (args[1] === '+record-list') return {
        ok: true,
        data: { data: { records: structuredClone(rows), has_more: false } },
      }
      if (args[1] === '+record-batch-update') {
        updateCalls += 1
        Object.assign(rows[0].fields, JSON.parse(args[args.indexOf('--json') + 1]).update_records.rec_1)
        return { ok: false, error: { message: 'request timed out after submission' } }
      }
      throw new Error(`unexpected command ${args[1]}`)
    },
  })

  const result = await adapter.setArchiveState({
    appToken: 'base_1',
    tableId: 'tbl_notes',
    indexKey: 'minute-a',
    archived: true,
    operationId: 'op_archive_unknown',
    now: 1775700000000,
  })

  assert.equal(result.confirmed, true)
  assert.equal(result.writeUncertain, true)
  assert.equal(updateCalls, 1)
})
