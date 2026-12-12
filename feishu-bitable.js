const INDEX_FIELDS = [
  '索引键',
  '来源',
  '来源 ID',
  '规范记录',
  '标题',
  '创建时间',
  '时长毫秒',
  '妙记链接',
  '来源链接',
  '纪要文档 token',
  '纪要文档链接',
  '已移出',
  '状态更新时间',
  '状态操作 ID',
]

const ARCHIVE_FIELDS = new Set(['已移出', '状态更新时间', '状态操作 ID'])
const MAX_BATCH_SIZE = 200

export const INDEX_FIELD_SCHEMA = [
  { name: '索引键', type: 'text' },
  { name: '来源', type: 'select', multiple: false, options: [{ name: 'minutes' }, { name: 'douyin' }] },
  { name: '来源 ID', type: 'text' },
  { name: '规范记录', type: 'checkbox' },
  { name: '标题', type: 'text' },
  { name: '创建时间', type: 'datetime', style: { format: 'yyyy-MM-dd HH:mm' } },
  { name: '时长毫秒', type: 'number', style: { type: 'plain', precision: 0 } },
  { name: '妙记链接', type: 'text', style: { type: 'url' } },
  { name: '来源链接', type: 'text', style: { type: 'url' } },
  { name: '纪要文档 token', type: 'text' },
  { name: '纪要文档链接', type: 'text', style: { type: 'url' } },
  { name: '已移出', type: 'checkbox' },
  { name: '状态更新时间', type: 'datetime', style: { format: 'yyyy-MM-dd HH:mm' } },
  { name: '状态操作 ID', type: 'text' },
]

export const BACKEND_CONFIG_FIELDS = [
  { name: 'Active Backends', type: 'text' },
  { name: 'Backend Config Version', type: 'text' },
]

export const METADATA_FIELD_SCHEMA = [
  { name: 'Meta Key', type: 'text' },
  { name: 'Project Marker', type: 'text' },
  { name: 'Schema Version', type: 'text' },
  {
    name: 'Migration State',
    type: 'select',
    multiple: false,
    options: ['created', 'importing', 'verified', 'retiring_legacy', 'cutover', 'complete'].map((name) => ({ name })),
  },
  { name: 'Legacy Document Token', type: 'text' },
  ...BACKEND_CONFIG_FIELDS,
  { name: 'Migration Started At', type: 'datetime', style: { format: 'yyyy-MM-dd HH:mm' } },
  { name: 'Migration Verified At', type: 'datetime', style: { format: 'yyyy-MM-dd HH:mm' } },
  { name: 'Migration Completed At', type: 'datetime', style: { format: 'yyyy-MM-dd HH:mm' } },
]

function dateValue(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value) {
    const parsed = Date.parse(value)
    return Number.isFinite(parsed) ? parsed : 0
  }
  return 0
}

function singleSelect(value) {
  return Array.isArray(value) ? String(value[0] ?? '') : String(value ?? '')
}

function textCell(value, preferLink = false) {
  if (Array.isArray(value)) return textCell(value[0], preferLink)
  if (value && typeof value === 'object') {
    const candidates = preferLink
      ? [value.link, value.url, value.text, value.name]
      : [value.text, value.name, value.link, value.url]
    return String(candidates.find((candidate) => candidate != null && candidate !== '') ?? '')
  }
  const text = String(value ?? '')
  if (!preferLink) return text
  return /^\[[^\]]*\]\((https?:\/\/[^)\s]+)\)$/.exec(text)?.[1] ?? text
}

function requireCliResult(result, action) {
  if (!result?.ok) {
    throw new Error(result?.error?.message ?? `飞书多维表格${action}失败`)
  }
  return result.data?.data ?? result.data ?? {}
}

function cliData(result, action) {
  let data = requireCliResult(result, action)
  for (let depth = 0; depth < 3 && data && typeof data === 'object' && data.data; depth += 1) {
    data = data.data
  }
  return data ?? {}
}

function findTableId(result, name) {
  const data = cliData(result, '表读取')
  const tables = data.tables ?? data.items ?? data.table_list ?? []
  const table = tables.find((item) => String(item.name ?? item.table_name ?? '') === name)
  return String(table?.table_id ?? table?.id ?? '')
}

function resourceId(data, keys) {
  for (const key of keys) {
    const direct = data?.[key]
    if (typeof direct === 'string' && direct) return direct
  }
  for (const value of Object.values(data ?? {})) {
    if (!value || typeof value !== 'object') continue
    const nested = resourceId(value, keys)
    if (nested) return nested
  }
  return ''
}

function resolveViewId(result) {
  const data = cliData(result, '视图读取')
  return resourceId(data, ['view_id', 'id'])
}

function pageRecords(data) {
  const records = data.records ?? data.items
  if (typeof data.has_more !== 'boolean') {
    throw new Error('飞书多维表格分页响应缺少 records 或 has_more')
  }
  if (Array.isArray(records)) return records

  const values = data.data
  const fields = data.fields
  const recordIds = data.record_id_list
  if (!Array.isArray(values) || !Array.isArray(fields) || !Array.isArray(recordIds)
    || values.length !== recordIds.length || values.some((row) => !Array.isArray(row) || row.length !== fields.length)) {
    throw new Error('飞书多维表格分页响应缺少 records 或 has_more')
  }
  return values.map((row, index) => ({
    record_id: recordIds[index],
    fields: Object.fromEntries(fields.map((field, fieldIndex) => [field, row[fieldIndex]])),
  }))
}

export function toBitableFields(row = {}) {
  const token = String(row.indexKey ?? row.token ?? '')
  const source = row.source === 'douyin' || token.startsWith('douyin:') ? 'douyin' : 'minutes'
  const sourceId = String(row.sourceId ?? (source === 'douyin' ? token.slice('douyin:'.length) : token))
  const whenMs = Number(row.createdAt ?? row.whenMs ?? 0)

  return {
    '索引键': token,
    '来源': [source],
    '来源 ID': sourceId,
    '规范记录': row.canonical !== false,
    '标题': String(row.title ?? ''),
    '创建时间': Number.isFinite(whenMs) && whenMs > 0 ? whenMs : null,
    '时长毫秒': Number.isFinite(Number(row.durationMs)) ? Number(row.durationMs) : 0,
    '妙记链接': String(row.minutesUrl ?? ''),
    '来源链接': String(row.sourceUrl ?? ''),
    '纪要文档 token': String(row.docToken ?? ''),
    '纪要文档链接': String(row.docUrl ?? ''),
    '已移出': row.archived === true,
    '状态更新时间': dateValue(row.statusUpdatedAt) || null,
    '状态操作 ID': String(row.statusOperationId ?? ''),
  }
}

export function fromBitableRecord(record = {}) {
  const fields = record.fields ?? {}
  const token = textCell(fields['索引键'])
  const source = singleSelect(fields['来源']) || (token.startsWith('douyin:') ? 'douyin' : 'minutes')
  return {
    recordId: String(record.record_id ?? ''),
    token,
    indexKey: token,
    source,
    sourceId: textCell(fields['来源 ID']) || (source === 'douyin' ? token.slice('douyin:'.length) : token),
    canonical: fields['规范记录'] !== false,
    title: textCell(fields['标题']),
    whenMs: dateValue(fields['创建时间']),
    durationMs: Number.isFinite(Number(fields['时长毫秒'])) ? Number(fields['时长毫秒']) : 0,
    minutesUrl: textCell(fields['妙记链接'], true),
    sourceUrl: textCell(fields['来源链接'], true),
    docToken: textCell(fields['纪要文档 token']),
    docUrl: textCell(fields['纪要文档链接'], true),
    archived: fields['已移出'] === true,
    statusUpdatedAt: dateValue(fields['状态更新时间']),
    statusOperationId: String(fields['状态操作 ID'] ?? ''),
  }
}

function hasValue(value) {
  if (typeof value === 'string') return Boolean(value.trim())
  if (typeof value === 'number') return Number.isFinite(value) && value !== 0
  return value != null && value !== false
}

export function reconcileRows(rows) {
  const grouped = new Map()
  for (const row of rows ?? []) {
    const indexKey = String(row.indexKey ?? row.token ?? '')
    if (!indexKey) throw new Error('多维表格记录缺少逻辑索引键')
    const group = grouped.get(indexKey) ?? []
    group.push({ ...row, indexKey, token: indexKey, recordId: String(row.recordId ?? '') })
    grouped.set(indexKey, group)
  }

  return [...grouped.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([indexKey, group]) => {
    const ordered = group.sort((a, b) => {
      const aTime = Number(a.whenMs ?? a.createdAt) || Number.MAX_SAFE_INTEGER
      const bTime = Number(b.whenMs ?? b.createdAt) || Number.MAX_SAFE_INTEGER
      return aTime - bTime || a.recordId.localeCompare(b.recordId)
    })
    const canonical = ordered[0]
    const merged = { ...canonical, canonical: true }
    const mergeable = ['source', 'sourceId', 'title', 'whenMs', 'createdAt', 'durationMs',
      'minutesUrl', 'sourceUrl', 'docToken', 'docUrl']
    for (const candidate of ordered.slice(1)) {
      for (const field of mergeable) {
        if (!hasValue(merged[field]) && hasValue(candidate[field])) merged[field] = candidate[field]
      }
    }
    const archived = ordered.some((row) => row.archived === true)
    if (archived) {
      const archivedCopy = ordered.find((row) => row.archived === true)
      merged.statusUpdatedAt = archivedCopy.statusUpdatedAt ?? 0
      merged.statusOperationId = archivedCopy.statusOperationId ?? ''
    }
    merged.indexKey = indexKey
    merged.token = indexKey
    merged.archived = archived
    return {
      indexKey,
      canonicalRecordId: canonical.recordId,
      recordIds: ordered.map((row) => row.recordId),
      row: merged,
      archived,
    }
  })
}

export function createBitableIndex({ runCli }) {
  if (typeof runCli !== 'function') throw new TypeError('runCli 必须是函数')

  async function discoverBase({ title }) {
    const result = await runCli([
      'base', '+title-resolve',
      '--title', title,
      '--format', 'json',
      '--as', 'user',
    ], 40000)
    if (!result.ok && result.error?.type === 'validation' && result.error?.subtype === 'invalid_argument'
      && result.error?.message === 'No Base matched this title or keyword.') return []
    const data = cliData(result, 'Base 查找')
    const candidates = data.results ?? data.bases ?? data.items ?? data.candidates
      ?? (resourceId(data, ['base_token']) ? [data] : [])
    return candidates.map((candidate) => ({
      baseToken: String(candidate.base_token ?? candidate.app_token ?? candidate.token ?? ''),
      title: String(candidate.name ?? candidate.title ?? candidate.base_name ?? ''),
    })).filter((candidate) => candidate.baseToken && (!candidate.title || candidate.title === title))
  }

  async function inspectBase({ appToken }) {
    const base = cliData(await runCli([
      'base', '+base-get', '--base-token', appToken, '--format', 'json', '--as', 'user',
    ], 40000), 'Base 读取')
    const tableResult = await runCli([
      'base', '+table-list', '--base-token', appToken, '--format', 'json', '--as', 'user',
    ], 40000)
    const tableData = cliData(tableResult, '表读取')
    const tables = tableData.tables ?? tableData.items ?? tableData.table_list ?? []
    const inspectedTables = []
    for (const table of tables) {
      const tableId = String(table.table_id ?? table.id ?? '')
      if (!tableId) continue
      const fieldData = cliData(await runCli([
        'base', '+field-list',
        '--base-token', appToken,
        '--table-id', tableId,
        '--format', 'json',
        '--as', 'user',
      ], 40000), '字段读取')
      inspectedTables.push({
        tableId,
        name: String(table.name ?? table.table_name ?? ''),
        fields: fieldData.fields ?? fieldData.items ?? [],
      })
    }
    return { base, tables: inspectedTables }
  }

  async function createMigrationBase({ title, onBaseCreated }) {
    const baseData = cliData(await runCli([
      'base', '+base-create',
      '--name', title,
      '--table-name', '笔记索引',
      '--fields', JSON.stringify(INDEX_FIELD_SCHEMA),
      '--time-zone', 'Asia/Shanghai',
      '--format', 'json',
      '--as', 'user',
    ], 120000), 'Base 创建')
    const appToken = resourceId(baseData, ['base_token', 'app_token'])
    if (!appToken) throw new Error('Base 创建响应缺少 base_token，需先查找核对，不要重复创建')
    onBaseCreated?.(appToken)

    let rowsTableId = resourceId(baseData, ['table_id'])
    if (!rowsTableId) {
      rowsTableId = findTableId(await runCli([
        'base', '+table-list', '--base-token', appToken, '--format', 'json', '--as', 'user',
      ], 40000), '笔记索引')
    }
    if (!rowsTableId) throw new Error(`Base ${appToken} 已创建但没有确认「笔记索引」表，请先核对后恢复`)

    const metadataData = cliData(await runCli([
      'base', '+table-create',
      '--base-token', appToken,
      '--name', '索引元数据',
      '--fields', JSON.stringify(METADATA_FIELD_SCHEMA),
      '--format', 'json',
      '--as', 'user',
    ], 120000), '元数据表创建')
    let metaTableId = resourceId(metadataData, ['table_id'])
    if (!metaTableId) {
      metaTableId = findTableId(await runCli([
        'base', '+table-list', '--base-token', appToken, '--format', 'json', '--as', 'user',
      ], 40000), '索引元数据')
    }
    if (!metaTableId) throw new Error(`Base ${appToken} 已创建但没有确认「索引元数据」表，请先核对后恢复`)

    const activeViewId = await createFilteredView(appToken, rowsTableId, '活动笔记', [
      ['规范记录', '==', true],
      ['已移出', '==', false],
    ])
    const archivedViewId = await createFilteredView(appToken, rowsTableId, '已移出笔记', [
      ['规范记录', '==', true],
      ['已移出', '==', true],
    ])
    return { appToken, rowsTableId, metaTableId, activeViewId, archivedViewId }
  }

  async function createFilteredView(appToken, tableId, name, conditions) {
    const viewData = await runCli([
      'base', '+view-create',
      '--base-token', appToken,
      '--table-id', tableId,
      '--json', JSON.stringify({ name, type: 'grid' }),
      '--format', 'json',
      '--as', 'user',
    ], 120000)
    const viewId = resolveViewId(viewData)
    if (!viewId) throw new Error(`已创建「${name}」视图但未确认 view_id，请先核对后恢复`)
    requireCliResult(await runCli([
      'base', '+view-set-filter',
      '--base-token', appToken,
      '--table-id', tableId,
      '--view-id', viewId,
      '--json', JSON.stringify({ logic: 'and', conditions }),
      '--format', 'json',
      '--as', 'user',
    ], 120000), `${name}视图筛选设置`)
    return viewId
  }

  async function readTableRecords({ appToken, tableId, fieldNames, filter }) {
    const records = []
    let offset = 0
    for (;;) {
      const args = [
        'base', '+record-list',
        '--base-token', appToken,
        '--table-id', tableId,
        '--limit', String(MAX_BATCH_SIZE),
        '--offset', String(offset),
        '--format', 'json',
        '--as', 'user',
      ]
      for (const field of fieldNames) args.push('--field-id', field)
      if (filter) args.push('--filter-json', JSON.stringify(filter))

      const data = requireCliResult(await runCli(args, 40000), '记录读取')
      const page = pageRecords(data)
      records.push(...page)
      if (!data.has_more) return { records, complete: true }

      const nextOffset = Number(data.next_offset)
      if (!Number.isInteger(nextOffset) || nextOffset <= offset) {
        throw new Error('飞书多维表格分页游标未前进')
      }
      offset = nextOffset
    }
  }

  async function readRows({ appToken, tableId, filter }) {
    const result = await readTableRecords({ appToken, tableId, fieldNames: INDEX_FIELDS, filter })
    return { rows: result.records.map(fromBitableRecord), complete: true }
  }

  async function findMetadataRecords({ appToken, tableId, metaKey, configureBackends = false }) {
    const result = await readTableRecords({
      appToken,
      tableId,
      fieldNames: METADATA_FIELD_SCHEMA.map((field) => field.name),
      filter: { logic: 'and', conditions: [['Meta Key', '==', metaKey]] },
    })
    return result.records.map((record) => ({
      recordId: String(record.record_id ?? ''),
      fields: record.fields ?? {},
    }))
  }

  async function createMetadataRecord({ appToken, tableId, fields }) {
    let records
    let writeError
    try {
      const data = requireCliResult(await runCli([
        'base', '+record-batch-create',
        '--base-token', appToken,
        '--table-id', tableId,
        '--json', JSON.stringify({ create_records: [fields] }),
        '--format', 'json',
        '--as', 'user',
      ], 120000), '迁移元数据创建')
      records = data.record_id_list ?? data.data?.record_id_list
    } catch (error) {
      writeError = error
    }
    if (!writeError && Array.isArray(records) && records.length === 1) return String(records[0])

    const matches = await findMetadataRecords({
      appToken,
      tableId,
      metaKey: String(fields['Meta Key'] ?? ''),
    })
    if (matches.length === 1) return matches[0].recordId
    if (matches.length > 1) throw new Error('迁移元数据键出现重复记录，已停止恢复')
    throw new Error(`${writeError?.message ?? '元数据创建结果不完整'}；已核对元数据表，仍未确认记录`)
  }

  async function createRows({ appToken, tableId, rows }) {
    const recordIds = []
    for (let start = 0; start < rows.length; start += MAX_BATCH_SIZE) {
      const batch = rows.slice(start, start + MAX_BATCH_SIZE)
      const args = [
        'base', '+record-batch-create',
        '--base-token', appToken,
        '--table-id', tableId,
        '--json', JSON.stringify({ create_records: batch.map(toBitableFields) }),
        '--format', 'json',
        '--as', 'user',
      ]
      let ids
      let writeError
      try {
        const data = requireCliResult(await runCli(args, 120000), '记录创建')
        ids = data.record_id_list ?? data.data?.record_id_list
      } catch (error) {
        writeError = error
      }
      if (writeError || !Array.isArray(ids) || ids.length !== batch.length) {
        const found = await findRowsByIndexKeys({
          appToken,
          tableId,
          indexKeys: batch.map((row) => row.indexKey ?? row.token),
        })
        const byKey = new Map()
        for (const row of found.rows) {
          const matches = byKey.get(row.indexKey) ?? []
          matches.push(row)
          byKey.set(row.indexKey, matches)
        }
        const recovered = batch.map((row) => byKey.get(String(row.indexKey ?? row.token))?.[0]?.recordId)
        if (recovered.some((recordId) => !recordId)) {
          throw new Error(`${writeError?.message ?? '创建结果未返回完整 record_id_list'}；已按索引键核对，仍有记录未确认`)
        }
        ids = recovered
      }
      recordIds.push(...ids.map(String))
    }
    return recordIds
  }

  async function updateRows({ appToken, tableId, recordIds, fields }) {
    if (!Array.isArray(recordIds) || recordIds.length === 0) return
    if (!fields || typeof fields !== 'object' || Object.keys(fields).length === 0) {
      throw new Error('更新字段不能为空')
    }
    for (let start = 0; start < recordIds.length; start += MAX_BATCH_SIZE) {
      const batch = recordIds.slice(start, start + MAX_BATCH_SIZE)
      const updateRecords = Object.fromEntries(batch.map((recordId) => [recordId, fields]))
      const args = [
        'base', '+record-batch-update',
        '--base-token', appToken,
        '--table-id', tableId,
        '--json', JSON.stringify({ update_records: updateRecords }),
        '--format', 'json',
        '--as', 'user',
      ]
      requireCliResult(await runCli(args, 120000), '记录更新')
    }
  }

  async function updateRow({ appToken, tableId, recordId, fields }) {
    if (Object.keys(fields ?? {}).some((field) => ARCHIVE_FIELDS.has(field))) {
      throw new Error('归档状态只能通过显式移出/恢复操作修改')
    }
    return updateRows({ appToken, tableId, recordIds: [recordId], fields })
  }

  async function findRowsByIndexKeys({ appToken, tableId, indexKeys }) {
    const found = new Map()
    for (const indexKey of new Set((indexKeys ?? []).map(String))) {
      const result = await readRows({
        appToken,
        tableId,
        filter: { logic: 'and', conditions: [['索引键', '==', indexKey]] },
      })
      for (const row of result.rows) found.set(row.recordId, row)
    }
    return { rows: [...found.values()], complete: true }
  }

  async function setArchiveState({ appToken, tableId, indexKey, archived, operationId, now = Date.now() }) {
    if (!String(indexKey ?? '')) throw new Error('逻辑索引键不能为空')
    if (!String(operationId ?? '')) throw new Error('状态操作 ID 不能为空')
    const before = await findRowsByIndexKeys({ appToken, tableId, indexKeys: [indexKey] })
    if (!before.rows.length) return { confirmed: false, archived: false, rows: [] }

    let writeError
    try {
      await updateRows({
        appToken,
        tableId,
        recordIds: before.rows.map((row) => row.recordId),
        fields: {
          '已移出': Boolean(archived),
          '状态更新时间': Number(now),
          '状态操作 ID': String(operationId),
        },
      })
    } catch (error) {
      writeError = error
    }
    const after = await findRowsByIndexKeys({ appToken, tableId, indexKeys: [indexKey] })
    const logical = reconcileRows(after.rows).find((row) => row.indexKey === indexKey)
    const confirmed = Boolean(logical) && after.rows.every((row) => row.archived === Boolean(archived))
    return {
      confirmed,
      archived: logical?.archived ?? false,
      rows: after.rows,
      ...(writeError ? { writeUncertain: true, error: writeError.message } : {}),
    }
  }

  return {
    createMigrationBase,
    createMetadataRecord,
    createRows,
    discoverBase,
    findMetadataRecords,
    findRowsByIndexKeys,
    inspectBase,
    listRows: readRows,
    setArchiveState,
    updateRow,
    updateRows,
  }
}
