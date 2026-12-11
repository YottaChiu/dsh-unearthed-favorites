const ALARM = 'douyin-jobs'
const WATCH_MS = 23_000
const TRACK_FILTER = { urls: ['https://*.douyinvod.com/*'] }
let active = null
let polling = false
let pairing = false

function decodePairing(value) {
  const url = new URL(String(value).trim())
  const key = url.hash.slice(1)
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || !url.port
    || url.pathname !== '/dsh-douyin-edge' || url.search || url.username || url.password
    || !/^[a-f0-9]{64}$/.test(key)) {
    throw new Error('请粘贴收藏出土生成的配对信息')
  }
  url.hash = ''
  return { endpoint: url.href, key }
}

async function send({ endpoint, key }, body) {
  const response = await fetch(endpoint, {
    method: 'POST', credentials: 'omit', redirect: 'error', cache: 'no-store',
    signal: AbortSignal.timeout(8_000),
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
    body: JSON.stringify(body),
  })
  if (response.status === 401 || response.status === 403) {
    throw new Error('配对已失效，请从工作台重新生成配对信息')
  }
  if (!response.ok) throw new Error('工作台连接失败（' + response.status + '）')
  return response.json()
}

function findTrack(raw) {
  const url = new URL(raw)
  const kind = /\/media-(video|audio)-/.exec(url.pathname)?.[1]
  if (kind && url.protocol === 'https:' && url.hostname.endsWith('.douyinvod.com')) {
    return { kind, address: url.href, path: url.hostname + url.pathname }
  }
}

chrome.webRequest.onResponseStarted.addListener((request) => {
  const attempt = active
  if (!attempt || request.tabId !== attempt.tab || request.frameId !== 0
    || ![200, 206].includes(request.statusCode) || request.initiator !== 'https://www.douyin.com') return
  const track = findTrack(request.url)
  if (!track || attempt.requests.length >= 300) return
  attempt.requests.push({ track, documentId: request.documentId })
}, TRACK_FILTER)

function readPlayer(id) {
  if (location.pathname !== '/video/' + id && location.pathname !== '/video/' + id + '/') return { wrongPage: true }
  const visible = (element) => {
    const { width, height } = element.getBoundingClientRect()
    return width > 0 && height > 0 && getComputedStyle(element).visibility === 'visible'
  }
  const videos = [...document.querySelectorAll('video')].filter(visible)
  // Skip ambiguous players. The playback page should have one main video.
  const main = videos.filter((video) => {
    const { width, height } = video.getBoundingClientRect()
    return width > 220 && height > 160
  })
  if (main.length === 1) {
    const player = main[0]
    if (player.paused && (!Number.isFinite(player.duration) || player.currentTime < player.duration)) {
      player.muted = true
      void player.play().catch(() => {})
    }
    if (player.readyState >= 2 && player.currentTime > 0 && Number.isFinite(player.duration)) {
      return { duration: player.duration }
    }
  }
  const dialogs = document.querySelectorAll('[role="dialog"], [aria-modal="true"], [id*="captcha"], [class*="captcha_verify"]')
  let gate
  for (const dialog of dialogs) {
    if (!visible(dialog)) continue
    const text = (dialog.innerText ?? '').slice(0, 600)
    if (/验证码|安全验证|滑块|完成验证/.test(text)) gate = 'verification'
    if (!gate && /扫码登录|登录后观看|请先登录/.test(text)) gate = 'login'
  }
  return { gate }
}

function trackPair(attempt, documentId) {
  const byKind = { video: new Map(), audio: new Map() }
  for (const { track, documentId: from } of attempt.requests) {
    if (!documentId || from !== documentId) continue
    byKind[track.kind].set(track.path, track.address)
  }
  const trackCounts = { video: byKind.video.size, audio: byKind.audio.size }
  if (trackCounts.video !== 1 || trackCounts.audio !== 1) return { trackCounts }
  return {
    videoUrl: byKind.video.values().next().value,
    audioUrl: byKind.audio.values().next().value,
  }
}

async function capture(config, job) {
  const expected = 'https://www.douyin.com/video/' + job.id
  if (!/^[1-9]\d{0,23}$/.test(job.id) || job.url !== expected) throw new Error('工作台返回的视频地址无效')
  const { id: tab } = await chrome.tabs.create({ url: 'about:blank', active: job.foreground === true })
  const report = (extra) => send(config, { id: job.id, lease: job.lease, ...extra })
  const attempt = { tab, requests: [] }
  active = attempt
  let keepTab = false
  try {
    await chrome.tabs.update(tab, { url: expected })
    const end = Date.now() + WATCH_MS
    let reason = 'timeout'
    let trackCounts
    while (Date.now() < end) {
      const current = await chrome.tabs.get(tab).catch(() => null)
      if (!current) { reason = 'closed'; break }
      if (current.status === 'complete' && current.url && current.url !== expected && current.url !== expected + '/') {
        reason = 'unavailable'
        break
      }
      // Host permissions expose the URL on Douyin only. Script evaluation is
      // confined to the tab this worker created.
      if (current.url === expected || current.url === expected + '/') {
        const [snapshot] = await chrome.scripting.executeScript({
          target: { tabId: tab }, func: readPlayer, args: [job.id],
        }).catch(() => [])
        const player = snapshot?.result
        if (player?.gate) { reason = player.gate; keepTab = true; break }
        if (player?.wrongPage) { reason = 'unavailable'; break }
        if (player?.duration) {
          const { trackCounts: counts, ...tracks } = trackPair(attempt, snapshot.documentId)
          if (!counts) {
            await report({ action: 'complete', duration: player.duration, ...tracks })
            return
          }
          trackCounts = counts
          reason = 'tracks'
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 500))
    }
    await report({ action: 'blocked', reason, ...(reason === 'tracks' && { trackCounts }) })
  } finally {
    active = null
    if (!keepTab) {
      const current = await chrome.tabs.get(tab).catch(() => null)
      if (current?.url === expected || current?.url === expected + '/') {
        await chrome.tabs.remove(tab).catch(() => {})
      }
    }
  }
}

async function saveStatus(text) {
  await chrome.storage.local.set({ status: text })
}

async function tick() {
  if (polling || pairing) return
  polling = true
  try {
    const { config } = await chrome.storage.local.get('config')
    if (!config || pairing) return
    const { job } = await send(config, { action: 'claim' })
    if (!job) {
      await saveStatus('已连接，等待工作台任务')
      return
    }
    await saveStatus('正在打开抖音视频')
    await capture(config, job)
    await saveStatus('已检查视频，请在收藏出土查看进度')
  } catch (error) {
    await saveStatus(error.message === 'Failed to fetch' ? '等待本机收藏出土启动' : error.message)
  } finally {
    polling = false
  }
}

async function start() {
  if (!await chrome.alarms.get(ALARM)) await chrome.alarms.create(ALARM, { periodInMinutes: 0.5 })
  await tick()
}

chrome.runtime.onStartup.addListener(() => { void start() })
chrome.runtime.onInstalled.addListener(() => { void start() })
chrome.alarms.onAlarm.addListener((alarm) => { if (alarm.name === ALARM) void tick() })
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || sender.url !== chrome.runtime.getURL('popup.html') || message?.action !== 'pair') return
  if (pairing || polling) {
    respond({ ok: false, error: '当前检查正在进行，请稍后重试' })
    return
  }
  pairing = true
  async function connect() {
    try {
      const config = decodePairing(message.value)
      await send(config, { action: 'pair' })
      await chrome.storage.local.set({ config, status: '已连接，等待工作台任务' })
      respond({ ok: true })
    } catch (error) {
      respond({ ok: false, error: error.message === 'Failed to fetch' ? '请先打开 DSH 收藏出土' : error.message })
    } finally {
      pairing = false
    }
    await start()
  }
  void connect()
  return true
})

void start()
