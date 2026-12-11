const DAY = 86_400_000
const BEIJING = 8 * 3_600_000
const MAX_PAGES = 200
const RETRY_TRANSCRIPT = 5 * 60_000
const DAILY_TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/
const ACTIVE = new Set(['queued', 'text', 'downloading', 'uploading', 'submitting', 'transcribing', 'summarizing', 'publishing'])

export function scheduledSlot(now, time) {
  const [hour, minute] = time.split(':').map(Number)
  const today = Math.floor((now + BEIJING) / DAY) * DAY - BEIJING
  const slot = today + (hour * 60 + minute) * 60_000
  return slot > now ? slot - DAY : slot
}

export function parseDouyinJson(raw) {
  return JSON.parse(raw, (_key, value, context) => {
    if (typeof value !== 'number' || !Number.isInteger(value) || Number.isSafeInteger(value)) return value
    if (!/^\d+$/.test(context?.source ?? '')) throw new Error('抖音返回了无法精确读取的作品 ID')
    return context.source
  })
}

const validId = (id) => /^[1-9]\d{0,23}$/.test(String(id))
const canonicalUrl = (id, type = 'video') => `https://www.douyin.com/${type}/${id}`

const untitled = '暂无标题'
const originalTitle = (record) => record.title === '抖音作品' ? '' : record.title
const displayTitle = (record) => record.customTitle || originalTitle(record) || record.autoTitle
const intendedMinuteTitle = (record) => record.customTitle || record.autoTitle
const canCheckTranscript = (record) => Boolean(record.minuteToken && !record.pendingWrite && !record.contentKind
  && ['transcribing', 'failed'].includes(record.status))
const minuteTitlePending = (record) => Boolean(record.minuteToken && intendedMinuteTitle(record)
  && intendedMinuteTitle(record) !== record.minuteTitleSynced)

export function parseFavorites(raw) {
  const result = parseDouyinJson(raw)
  const page = result.data?.data
  const rows = Array.isArray(page?.Items) ? page.Items : null
  const listedIds = Array.isArray(page?.ItemIds) ? page.ItemIds : null
  if (!result.ok || result.data?.err_no !== 0 || (!rows && !listedIds)) throw new Error('读取抖音收藏失败，请检查抖音 CLI 登录状态')
  const details = new Map()
  for (const row of rows ?? []) {
    const item = row?.ItemInfo
    const base = item?.BaseInfo
    const id = String(validId(base?.Id) ? base.Id : base?.GroupId ?? '')
    if (!validId(id)) continue
    const type = Array.isArray(item.Images) && item.Images.length ? 'note' : 'video'
    const work = {
      id, type, title: String(base.ItemTitle || base.Desc || base.Caption || '').trim().slice(0, 240),
      url: canonicalUrl(id, type),
      text: item.high_quality_text || item.HighQualityText || '',
    }
    details.set(id, work)
    if (validId(base.GroupId)) details.set(String(base.GroupId), work)
  }
  const works = new Map()
  for (const value of listedIds ?? []) {
    const id = String(value)
    if (!validId(id)) continue
    const work = details.get(id) ?? { id, type: 'unknown', title: '', url: canonicalUrl(id), text: '' }
    works.set(work.id, work)
  }
  for (const work of details.values()) works.set(work.id, work)
  const cursor = String(page.Cursor ?? '0')
  if (!/^\d+$/.test(cursor) || typeof page.HasMore !== 'boolean') throw new Error('抖音收藏分页格式不匹配')
  return { items: [...works.values()], cursor, more: page.HasMore }
}

function publicItem(record) {
  const { id, url, status, error, noteUrl, minuteUrl, addedAt, source } = record
  const title = displayTitle(record)
  return { id, title: title || untitled, untitled: !title, url, status, error, minuteUrl, addedAt, source,
    ...(status === 'ready' ? { noteUrl, transcriptUrl: record.transcriptDocUrl, modelInfo: record.modelInfo } : {}),
    canCheckTranscript: canCheckTranscript(record), minuteTitlePending: minuteTitlePending(record),
    minuteTitleError: record.minuteTitleError,
    pendingWrite: status === 'confirm' ? record.pendingWrite : undefined }
}

const EDGE_ERRORS = {
  login: '请在 Edge 登录抖音后重试',
  verification: '请在 Edge 完成抖音验证后重试',
  unavailable: 'Edge 未能打开该作品，请检查原视频',
  tracks: 'Edge 未能确认完整音视频轨道',
  timeout: 'Edge 等待播放超时',
  closed: 'Edge 的视频标签页已关闭',
}

export function createDouyinQueue(services, { time = '05:20' } = {}) {
  let data = services.read() ?? { items: {}, enabled: false, since: 0, lastScheduled: 0 }
  let schedule = { mode: 'daily', time, intervalMinutes: 60, ...data.schedule }
  let clockError
  let checking = null
  let loadingRecent = null
  let worker = null
  let lastFailure = null
  let closed = false
  const attaching = new Set()
  const transcriptReads = new Map()
  const titleWrites = new Map()
  data.notifications ??= {}
  const channels = () => ({ dsh: true, feishu: false, ...data.notifications.channels })

  function assertOpen() {
    if (closed) throw new Error('收藏出土已退出')
  }

  function save() {
    assertOpen()
    services.write(data)
  }

  function update(record, fields) {
    Object.assign(record, fields)
    save()
  }

  async function verifyAccount() {
    if (!services.account) return
    const account = await services.account()
    assertOpen()
    if (data.account && account !== data.account) {
      throw Object.assign(new Error('当前抖音账号与工作台绑定的账号不同，请切回原账号'), { douyinAuthRequired: true })
    }
    if (!data.account) {
      data.account = account
      save()
    }
  }

  async function* pages({ min = '0', max = String(services.now() * 1000), count = 30, limit = Infinity } = {}) {
    for (let number = 0; number < limit; number++) {
      const page = await services.favorites({ min, max, count })
      assertOpen()
      yield page.items
      if (!page.more || BigInt(page.cursor) <= BigInt(min)) return
      if (BigInt(page.cursor) >= BigInt(max)) throw new Error('抖音收藏分页未前进，请稍后重试')
      max = page.cursor
    }
    throw new Error('按标题查询的收藏范围已达上限，请提供作品链接')
  }

  function enqueue(source, { status = 'queued', notifyFeishu = false, history = false } = {}) {
    assertOpen()
    const { id, title, url, type, text } = source
    const existing = data.items[id]
    if (existing) {
      if (title && !originalTitle(existing) && ['candidate', 'ignored'].includes(existing.status)) {
        update(existing, { title, url, type, text: existing.text || text })
      }
      return false
    }
    data.items[id] = { id, title, url, type, text, status, addedAt: services.now(), notifyFeishu,
      ...(history ? { source: 'history' } : {}) }
    save()
    return true
  }

  async function check(slot = 0) {
    if (checking) return checking
    checking = (async () => {
      const max = services.now() * 1000
      await verifyAccount()
      let added = 0
      const seen = new Set()
      const baseline = !data.since
      if (!baseline) {
        for await (const items of pages({ min: String(Math.max(0, data.since - 1)), max: String(max) })) {
          for (const item of items) {
            seen.add(item.id)
            if (item.type !== 'note' && enqueue(item, { status: 'candidate', notifyFeishu: channels().feishu })) added++
          }
        }
      }
      data.since = Math.max(data.since, max)
      if (slot || baseline) {
        data.lastScheduled = Math.max(data.lastScheduled ?? 0, slot || scheduledSlot(Math.floor(max / 1000), schedule.time))
      }
      lastFailure = null
      clockError = undefined
      save()
      pump()
      return { ok: true, baseline, found: seen.size, added,
        candidates: state().items.filter((item) => item.status === 'candidate' && item.source !== 'history').slice(0, 20) }
    })().catch((error) => {
      clockError = error
      if (!closed) {
        services.notify?.()
        pump()
      }
      throw error
    }).finally(() => { checking = null })
    return checking
  }

  async function enable(enabled) {
    if (enabled) await checkIfUninitialized()
    data.enabled = enabled
    save()
    if (enabled) await tick()
    return state()
  }

  async function checkIfUninitialized() {
    if (data.since) return
    await check()
  }

  function configureSchedule({ mode, time, intervalMinutes }) {
    if (mode !== 'daily' && mode !== 'interval') throw new Error('请选择每日定时或按间隔轮询')
    if (typeof time !== 'string' || !DAILY_TIME.test(time)) throw new Error('请输入有效的北京时间（HH:mm）')
    if (!Number.isInteger(intervalMinutes) || intervalMinutes < 1 || intervalMinutes > 1440) {
      throw new Error('抖音检查间隔需为 1 到 1440 分钟')
    }
    assertOpen()
    if (mode === 'daily' && (schedule.mode !== mode || schedule.time !== time)) {
      data.lastScheduled = scheduledSlot(services.now(), time)
    }
    schedule = { mode, time, intervalMinutes }
    data.schedule = schedule
    lastFailure = null
    save()
    return state()
  }

  async function tick() {
    if (closed) return
    pump()
    if (!data.enabled || checking) return
    const now = services.now()
    const interval = schedule.intervalMinutes * 60_000
    const slot = schedule.mode === 'daily' ? scheduledSlot(now, schedule.time) : 0
    if (slot ? data.lastScheduled >= slot : now - (data.since ?? 0) / 1000 < interval) return
    const retryAfter = slot ? RETRY_TRANSCRIPT : Math.min(RETRY_TRANSCRIPT, interval)
    if (lastFailure != null && now - lastFailure < retryAfter) return
    return check(slot).catch(() => { lastFailure = services.now() })
  }

  async function writeStep(record, status, action, fields, pendingWrite = status) {
    update(record, { status, pendingWrite })
    try {
      const value = await action()
      update(record, { ...fields(value), pendingWrite: null })
    } catch (error) {
      if (error.definitive && !closed) update(record, { pendingWrite: null })
      throw error
    }
  }

  function readTranscript(record) {
    if (transcriptReads.has(record.id)) return transcriptReads.get(record.id)
    const result = Promise.resolve().then(async () => {
      const now = services.now()
      const started = record.status === 'failed' ? now : record.transcriptionStartedAt || now
      update(record, { status: 'transcribing', transcriptionStartedAt: started,
        ...(record.status === 'failed' ? { error: '' } : {}) })
      try {
        const text = await services.transcript(record)
        if (text) {
          update(record, { text, contentKind: '飞书逐字稿', status: 'queued', nextAt: 0 })
          return true
        }
        if (services.now() - started >= 6 * 3_600_000) throw new Error('等待逐字稿超时，可检查已有妙记的转写')
        update(record, { nextAt: services.now() + RETRY_TRANSCRIPT })
      } catch (error) {
        if (!closed) update(record, { status: 'failed', error: error.message })
      }
      return false
    }).finally(() => { transcriptReads.delete(record.id) })
    transcriptReads.set(record.id, result)
    return result
  }

  async function checkTranscript(query) {
    const term = String(query ?? '').trim().slice(0, 1000).toLowerCase()
    if (!term) throw new Error('请指定收藏标题、抖音链接、妙记链接或作品 ID')
    const records = Object.values(data.items)
    const exact = Object.hasOwn(data.items, term) ? [data.items[term]] : records.filter((record) => [record.url, record.minuteUrl, displayTitle(record)]
      .some((value) => value?.toLowerCase() === term))
    const matches = exact.length ? exact : records.filter((record) => canCheckTranscript(record)
      && displayTitle(record)?.toLowerCase().includes(term))
    if (matches.length > 1) return { ok: true, candidates: matches.slice(0, 10).map(publicItem) }
    const [record] = matches
    if (!record) return { ok: false, error: '没有找到这条收藏的转写任务' }
    if (!canCheckTranscript(record)) {
      if (record.contentKind === '飞书逐字稿') return { ok: true, transcriptReady: true, item: publicItem(record) }
      return { ok: false, error: '这条收藏当前没有可检查的转写任务' }
    }
    const transcriptReady = await readTranscript(record)
    if (transcriptReady) pump()
    if (record.status === 'failed') return { ok: false, error: record.error, item: publicItem(record) }
    return { ok: true, transcriptReady, item: publicItem(record) }
  }

  function syncTitle(record, { retry = false } = {}) {
    if (titleWrites.has(record.id)) return titleWrites.get(record.id)
    if (!services.syncMinuteTitle || !minuteTitlePending(record) || (!retry && record.minuteTitleError)) return
    const result = Promise.resolve().then(async () => {
      while (!closed && minuteTitlePending(record)) {
        const title = intendedMinuteTitle(record)
        try {
          await services.syncMinuteTitle(record, title)
          if (!closed) update(record, { minuteTitleSynced: title, minuteTitleError: undefined })
        } catch (error) {
          if (closed) return
          update(record, { minuteTitleSynced: undefined, minuteTitleError: error.message || '飞书未确认标题更新' })
          if (title === intendedMinuteTitle(record)) return
        }
      }
    }).finally(() => { titleWrites.delete(record.id) })
    titleWrites.set(record.id, result)
    return result
  }

  async function handle(record) {
    try {
      await verifyAccount()
      if (!record.noteMd && !record.noteDraft && !record.contentKind && !record.file && !record.fileToken && !record.minuteToken) {
        update(record, { status: 'text' })
        const text = record.text || await services.text(record)
        if (typeof text === 'string' && text.trim()) update(record, { text: text.trim(), contentKind: '作品文本' })
        else {
          update(record, { status: 'downloading' })
          const { file, error } = await services.download(record)
          if (!file) {
            update(record, { status: 'needs_video', error: `${error}，可补充 MP4 继续` })
            return
          }
          update(record, { file })
        }
      }
      if (!record.noteMd && !record.noteDraft && !record.contentKind) {
        if (!record.fileToken && !record.minuteToken) {
          if (!services.fileExists?.(record.file) && services.fileExists) {
            update(record, { status: 'needs_video', file: '', error: '本地视频已找不到，可以重新补充' })
            return
          }
          await writeStep(record, 'uploading', () => services.upload(record, displayTitle(record)), (fileToken) => ({ fileToken }))
        }
        if (!record.minuteToken) {
          await writeStep(record, 'submitting', () => services.submit(record), ({ token, url }) => ({ minuteToken: token, minuteUrl: url }))
        }
        const transcriptReady = await readTranscript(record)
        await syncTitle(record)
        if (!transcriptReady) return
      }
      if (!record.noteMd && !record.noteDraft) {
        update(record, { status: 'summarizing' })
        const draft = await services.summarize(record)
        if (typeof draft === 'string') update(record, { noteMd: draft })
        else {
          const titleSuggestion = draft.title || undefined
          const autoTitle = data.autoGenerateTitle && !record.customTitle && !originalTitle(record)
            ? titleSuggestion : record.autoTitle
          update(record, { noteDraft: draft, modelInfo: draft.modelInfo, generatedAt: new Date(services.now()).toISOString(),
            titleSuggestion, autoTitle })
        }
      }
      if (!record.deliveryTitle && !record.noteToken && !record.transcriptDocToken) {
        update(record, { deliveryTitle: displayTitle(record) || untitled })
      }
      await syncTitle(record)
      if (record.noteDraft && !record.transcriptDocToken) {
        await writeStep(record, 'publishing', () => services.publishTranscript(record), ({ token, url }) => ({
          transcriptDocToken: token, transcriptDocUrl: url,
        }), 'publishing_transcript')
      }
      if (!record.noteToken) {
        const prepared = record.noteDraft ? await services.prepareNote?.(record) : undefined
        await writeStep(record, 'publishing', () => services.publish(record, prepared), ({ token, url }) => ({
          noteToken: token, noteUrl: url,
        }))
      }
      if (record.transcriptDocToken) await services.linkTranscript(record)
      update(record, { status: 'ready', error: '', nextAt: 0 })
    } catch (error) {
      if (closed) return
      update(record, {
        status: record.pendingWrite ? 'confirm' : 'failed',
        error: record.pendingWrite ? `需要核对飞书端结果（${record.pendingWrite}）：${error.message}` : error.message,
      })
    }
  }

  async function cleanupCompleted(record) {
    if (record.status !== 'ready' || !record.noteUrl || record.pendingWrite) return
    if (!record.file && !record.text && !record.noteMd && !record.noteDraft) return
    if (record.file && !services.removeLocalVideo) return
    try {
      if (record.file) await services.removeLocalVideo(record)
      if (!closed) update(record, { file: undefined, text: undefined, noteMd: undefined, noteDraft: undefined })
    } catch {
      // Keep the cache reference so the next queue tick can retry.
    }
  }

  function pump() {
    if (closed || worker) return
    worker = Promise.resolve().then(async () => {
      for (const record of Object.values(data.items)) {
        if (closed) return
        if (record.status === 'ready') await cleanupCompleted(record)
      }
      while (!closed) {
        const record = Object.values(data.items).find((item) => ACTIVE.has(item.status) && !(item.nextAt > services.now()))
        if (!record) break
        if (record.pendingWrite && ACTIVE.has(record.status)) {
          update(record, { status: 'confirm', error: '上次退出时飞书写入结果待确认' })
        } else {
          await handle(record)
          if (!closed) await cleanupCompleted(record)
        }
      }
    }).finally(() => { worker = null })
  }

  async function process(query) {
    await verifyAccount()
    const term = String(query ?? '').trim().slice(0, 1000)
    if (!term) throw new Error('请指定收藏标题、抖音链接或“最新收藏”')
    let found = await services.resolve(term)
    if (!found) {
      const matches = new Map()
      for await (const items of pages({ count: term === '最新收藏' ? 1 : 30, limit: MAX_PAGES })) {
        if (term === '最新收藏') {
          found = items[0]
          break
        }
        for (const item of items) {
          const title = displayTitle(data.items[item.id] ?? item) || ''
          if (title.toLowerCase().includes(term.toLowerCase())) matches.set(item.id, { ...item, title })
        }
        if (matches.size > 10) break
      }
      if (matches.size > 1) return { ok: true, candidates: [...matches.values()].slice(0, 10).map(({ id, title, url }) => ({ id, title, url })) }
      found ??= matches.values().next().value
    }
    if (!found) return { ok: false, error: '收藏里没有找到该作品，请试试抖音原链接' }
    if (found.type === 'note') return { ok: false, error: '这是图文作品，暂时只整理视频' }
    enqueue(found)
    const record = data.items[found.id]
    if (['candidate', 'ignored', 'failed', 'needs_video'].includes(record.status)) {
      update(record, { status: 'queued', nextAt: 0, error: '', transcriptionStartedAt: 0, edgeBlocked: false, edgeReason: undefined })
    }
    pump()
    return { ok: true, item: publicItem(record) }
  }

  async function select(ids, isCurrent = () => true) {
    await verifyAccount()
    assertOpen()
    if (!isCurrent()) return { ok: false, added: 0, items: [] }
    const records = selectedRecords(ids)
    const candidates = records.filter((record) => record.status === 'candidate')
    for (const record of candidates) record.status = 'queued'
    if (candidates.length) save()
    pump()
    return { ok: true, added: candidates.length, items: records.map(publicItem) }
  }

  function selectedRecords(ids) {
    if (!Array.isArray(ids) || !ids.length || ids.length > 200
      || ids.some((id) => typeof id !== 'string' || !validId(id) || !data.items[id])) {
      throw new Error('请选择待整理的抖音收藏')
    }
    return [...new Set(ids)].map((id) => data.items[id])
  }

  function setIgnored(ids, ignored) {
    assertOpen()
    for (const record of selectedRecords(ids)) {
      if (record.status === (ignored ? 'candidate' : 'ignored')) record.status = ignored ? 'ignored' : 'candidate'
    }
    save()
    return { ok: true }
  }

  async function loadRecent(count = data.historyCount ?? 30, { restart = false } = {}) {
    if (!Number.isInteger(count) || count < 1 || count > 30) throw new Error('每次加载数量需为 1 到 30 条')
    if (loadingRecent) return loadingRecent
    loadingRecent = (async () => {
      await verifyAccount()
      if (!restart && data.historyCursor === '0') return { ok: true, added: 0, more: false }
      const newest = String(services.now() * 1000)
      const max = restart ? String(data.since || newest) : data.historyCursor ?? newest
      const page = await services.favorites({ min: '0', max, count })
      assertOpen()
      if (page.more && BigInt(page.cursor) >= BigInt(max)) throw new Error('抖音收藏分页未前进，请稍后重试')
      let added = 0
      for (const item of page.items) {
        if (item.type !== 'note' && enqueue(item, { status: 'candidate', history: true })) added++
      }
      data.historyCursor = page.more ? page.cursor : '0'
      data.historyCount = count
      save()
      return { ok: true, added, more: page.more }
    })().finally(() => { loadingRecent = null })
    return loadingRecent
  }

  function configureTitles(enabled) {
    if (typeof enabled !== 'boolean') throw new Error('请选择是否自动生成标题')
    assertOpen()
    data.autoGenerateTitle = enabled
    save()
    return state()
  }

  async function rename(id, title) {
    const [record] = selectedRecords([id])
    const customTitle = typeof title === 'string' ? title.trim() : ''
    if (!customTitle || customTitle.length > 240 || /[\r\n]/.test(customTitle)) throw new Error('请输入 1 到 240 字的单行标题')
    update(record, { customTitle, ...(record.customTitle !== customTitle ? { minuteTitleError: undefined } : {}) })
    await syncTitle(record, { retry: true })
    return publicItem(record)
  }

  async function retryMinuteTitle(id) {
    const [record] = selectedRecords([id])
    await syncTitle(record, { retry: true })
    return publicItem(record)
  }

  async function suggestTitle(id) {
    const [record] = selectedRecords([id])
    if (record.titleSuggestion || record.noteDraft?.title) return record.titleSuggestion || record.noteDraft.title
    await verifyAccount()
    const text = record.text || await services.text(record)
    assertOpen()
    if (!text?.trim()) throw new Error('暂时没有可用的作品文本。可以手动填写，或在整理得到逐字稿后再生成。')
    const title = await services.generateTitle(text)
    assertOpen()
    return title
  }

  function notificationState() {
    return {
      channels: channels(), recipient: data.notifications.recipient,
      batches: data.notifications.batches ?? [],
      pending: Object.values(data.items).filter((record) => record.notifyFeishu && record.status === 'candidate').map(publicItem),
    }
  }

  function configureNotifications(next, recipient) {
    assertOpen()
    if (typeof next.dsh !== 'boolean' || typeof next.feishu !== 'boolean') throw new Error('请选择提醒渠道')
    data.notifications.channels = { dsh: next.dsh, feishu: next.feishu }
    data.notifications.recipient = recipient
    save()
    return { ok: true, channels: channels() }
  }

  function saveBatch(batch, ids = []) {
    assertOpen()
    const batches = data.notifications.batches ??= []
    const index = batches.findIndex((entry) => entry.id === batch.id)
    if (index < 0) batches.push(batch)
    else batches[index] = batch
    for (const id of ids) data.items[id].notifyFeishu = false
    save()
  }

  async function attach(id, stageFile) {
    await verifyAccount()
    const record = data.items[id]
    if (!record || !['needs_video', 'failed'].includes(record.status) || record.fileToken || record.pendingWrite || attaching.has(id)) {
      throw new Error('当前视频任务不能补充文件')
    }
    attaching.add(id)
    try {
      const file = await stageFile(record)
      update(record, { status: 'queued', file, error: '', nextAt: 0, edgeBlocked: false })
      pump()
      return { ok: true, item: publicItem(record) }
    } finally {
      attaching.delete(id)
    }
  }

  async function reconcile(id, { existing = '', retry = false } = {}) {
    await verifyAccount()
    const record = data.items[id]
    if (!record?.pendingWrite || record.status !== 'confirm') throw new Error('当前任务无需核对飞书结果')
    const step = record.pendingWrite
    if (typeof existing === 'string' && existing.trim()) {
      const fields = await services.verifyExisting(record, existing.trim())
      if (record.pendingWrite !== step) throw new Error('该结果已经核对')
      const status = fields.noteUrl && !record.transcriptDocToken ? 'ready' : 'queued'
      update(record, { ...fields, pendingWrite: null, status, error: '', nextAt: 0 })
    } else if (retry === true) {
      update(record, { pendingWrite: null, status: 'queued', error: '', nextAt: 0 })
    } else {
      throw new Error('请提供飞书已有结果，或确认飞书端未创建后重试')
    }
    pump()
    return { ok: true, item: publicItem(record) }
  }

  function state() {
    return {
      enabled: Boolean(data.enabled), ...schedule, lastCheck: Math.floor((data.since ?? 0) / 1000), lastScheduled: data.lastScheduled,
      error: clockError?.message ?? '', authError: clockError?.douyinAuthRequired === true,
      channels: channels(),
      autoGenerateTitle: data.autoGenerateTitle === true,
      historyCount: data.historyCount ?? 30,
      moreHistory: data.historyCursor !== '0',
      historyStarted: Boolean(data.historyCursor),
      items: Object.values(data.items).sort((a, b) => b.addedAt - a.addedAt).map(publicItem),
    }
  }

  function nextEdgeTask() {
    const record = Object.values(data.items).find((item) =>
      item.status === 'needs_video' && !item.edgeBlocked && !attaching.has(item.id)
      && validId(item.id) && item.url === canonicalUrl(item.id))
    return record && publicItem(record)
  }

  function edgeState() {
    const gate = Object.values(data.items).find((item) => item.status === 'needs_video' && item.edgeBlocked
      && (item.edgeReason === 'login' || item.edgeReason === 'verification')
      && validId(item.id) && item.url === canonicalUrl(item.id))
    return {
      pending: Boolean(nextEdgeTask()),
      preparing: Object.values(data.items).some((item) => ['queued', 'text', 'downloading'].includes(item.status)
        && !item.file && !item.contentKind && !(item.nextAt > services.now())),
      gate: gate && { url: gate.url, reason: gate.edgeReason },
    }
  }

  function failEdgeTask(id, reason, detail) {
    const record = data.items[id]
    if (record?.status === 'needs_video' && Object.hasOwn(EDGE_ERRORS, reason)) {
      update(record, { edgeBlocked: true, edgeReason: reason, error: (detail || EDGE_ERRORS[reason]) + '，也可补充 MP4 继续' })
    }
  }

  return {
    state, enable, configureSchedule, check, checkTranscript, tick, process, select, setIgnored, loadRecent, configureTitles,
    rename, retryMinuteTitle, suggestTitle,
    notificationState, configureNotifications, saveBatch, item: (id) => data.items[id] && publicItem(data.items[id]),
    attach, reconcile, nextEdgeTask, edgeState, failEdgeTask,
    minuteTokens: () => new Set(Object.values(data.items).map((item) => item.minuteToken).filter(Boolean)),
    idle: () => worker ?? Promise.resolve(),
    close: () => { closed = true },
  }
}
