import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { constants, createReadStream, createWriteStream, existsSync } from 'node:fs'
import { mkdir, mkdtemp, open, rename, rm, stat } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'
import { parseDouyinJson } from './douyin.js'

const execute = promisify(execFile)
export const MAX_VIDEO_BYTES = 2 * 1024 ** 3
export const VIDEO_SIZE_ERROR = '视频文件超过 2 GiB'
const MAX_HTML_BYTES = 4 * 1024 * 1024
const SITE = (host) => ['www.douyin.com', 'v.douyin.com', 'www.iesdouyin.com', 'douyin.com', 'iesdouyin.com'].includes(host)
const MEDIA = (host) => SITE(host) || host.endsWith('.douyinvod.com') || host.endsWith('.douyinpic.com')
const BROWSER_HEADERS = { 'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' }

function safeUrl(value, allowed) {
  const url = new URL(value)
  if (url.protocol !== 'https:' || url.port || url.username || url.password || !allowed(url.hostname)) {
    throw new Error('视频链接离开了抖音站点')
  }
  return url
}

async function request(url, allowed, { timeout = 20_000, headers = BROWSER_HEADERS } = {}) {
  const signal = AbortSignal.timeout(timeout)
  for (let redirects = 0; redirects < 6; redirects++) {
    url = safeUrl(url, allowed)
    const response = await fetch(url, { headers, redirect: 'manual', signal })
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location')
      await response.body?.cancel()
      if (!location) break
      url = new URL(location, url)
      continue
    }
    if (response.ok) return response
    await response.body?.cancel()
    throw new Error(`抖音请求失败（${response.status}）`)
  }
  throw new Error('抖音链接重定向失败')
}

export async function resolveDouyinWork(query) {
  const share = String(query).match(/https:\/\/[^\s<>"，。！？]+/u)
  let url
  if (!share && /^[1-9]\d{14,23}$/.test(query)) url = new URL(`https://www.douyin.com/video/${query}`)
  else if (share) url = safeUrl(share[0].replace(/[),;]+$/, ''), SITE)
  if (!url) return null
  if (url.hostname === 'v.douyin.com') {
    const response = await request(url, SITE)
    await response.body?.cancel()
    url = new URL(response.url)
  }
  const match = /\/(video|note)\/([1-9]\d{0,23})(?:\/|$)/.exec(url.pathname)
  if (!match) throw new Error('链接里没有找到抖音作品 ID，请试试打开后的完整分享链接')
  return { id: match[2], type: match[1], url: `https://www.douyin.com/${match[1]}/${match[2]}`, title: '' }
}

export function cleanVideoFilename(title, id) {
  let name = String(title || '')
    .replace(/[#＃][^\s#＃，。！？、,;；]*/gu, ' ')
    .replace(new RegExp(`(?:[_\\-\\s]+)?${id}$`), '')
    .replace(/[\\/:*?"<>|\x00-\x1f\x7f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[ ._-]+|[ ._-]+$/g, '')
  while (Buffer.byteLength(name) > 200) name = [...name].slice(0, -1).join('')
  return `${name || '抖音视频'}.mp4`
}

function byteLimit(max) {
  let size = 0
  return new Transform({
    transform(chunk, _, callback) {
      size += chunk.length
      if (size > max) callback(new Error(VIDEO_SIZE_ERROR))
      else callback(null, chunk)
    },
  })
}

async function inspectMp4(file, probePath) {
  const probe = await execute(probePath, [
    '-v', 'error', '-protocol_whitelist', 'file', '-f', 'mov', '-enable_drefs', '0', '-show_entries', 'stream=codec_type:format=format_name,duration', '-of', 'json', file,
  ], { timeout: 30_000, maxBuffer: 64 * 1024 })
  return JSON.parse(probe.stdout)
}

function durationMatches(actual, expected) {
  const seconds = Number(actual)
  return Number.isFinite(seconds) && seconds > 0 && Math.abs(seconds - expected) <= 3
}

export async function stageVideo(stream, record, dataDir, probePath, expectedDuration) {
  const dir = join(dataDir, record.id)
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const file = join(dir, cleanVideoFilename(record.title, record.id))
  const partial = `${file}.part`
  try {
    await pipeline(stream, byteLimit(MAX_VIDEO_BYTES), createWriteStream(partial, { mode: 0o600 }))
    const info = await inspectMp4(partial, probePath)
    if (!/\bmp4\b/.test(info.format?.format_name ?? '') || !(Number(info.format?.duration) > 0)
      || !info.streams?.some((stream) => stream.codec_type === 'video')
      || !info.streams?.some((stream) => stream.codec_type === 'audio')) {
      throw new Error('需要包含画面和声音的可播放 MP4 视频')
    }
    if (expectedDuration !== undefined && !durationMatches(info.format.duration, expectedDuration)) {
      throw new Error('合成视频时长与播放器不符，请重新获取完整轨道')
    }
    await rename(partial, file)
    return file
  } catch (error) {
    await rm(partial, { force: true })
    if (error.code === 'ENOENT') throw new Error('找不到 ffprobe，无法验证视频文件')
    if (error.code !== undefined && typeof error.code === 'number') throw new Error('文件无法识别为可播放的 MP4 视频')
    throw error
  }
}

export async function importDouyinTracks(record, { videoUrl, audioUrl, duration }, { dataDir, probePath, ffmpegPath }) {
  const isDouyinCdn = (host) => host.endsWith('.douyinvod.com')
  const tracks = [[videoUrl, 'video'], [audioUrl, 'audio']].map(([value, kind]) => {
    const url = safeUrl(value, isDouyinCdn)
    if (!url.pathname.includes(`/media-${kind}-`)) throw new Error('抖音浏览器轨道类型不匹配')
    return { url, kind }
  })
  if (!Number.isFinite(duration) || duration <= 0 || duration > 21_600) {
    throw new Error('请提供播放器中以秒为单位的视频时长')
  }

  await mkdir(dataDir, { recursive: true, mode: 0o700 })
  const dir = await mkdtemp(join(dataDir, '.tracks-'))
  try {
    let remaining = MAX_VIDEO_BYTES
    for (const track of tracks) {
      track.file = join(dir, `${track.kind}.mp4`)
      const response = await request(track.url, isDouyinCdn, {
        timeout: 240_000, headers: { ...BROWSER_HEADERS, referer: record.url },
      })
      const contentType = response.headers.get('content-type') ?? ''
      if (response.status !== 200 || !/^(?:audio|video)\/mp4\b|^application\/octet-stream\b/i.test(contentType)) {
        await response.body?.cancel()
        throw new Error('抖音没有返回完整轨道，请重新获取播放地址')
      }
      await pipeline(Readable.fromWeb(response.body), byteLimit(remaining), createWriteStream(track.file, { mode: 0o600 }))
      remaining -= (await stat(track.file)).size
      const info = await inspectMp4(track.file, probePath).catch((error) => {
        if (error.code === 'ENOENT') throw new Error('找不到 ffprobe，无法验证浏览器轨道')
        throw new Error('抖音返回的媒体轨道无法读取')
      })
      if (!durationMatches(info.format?.duration, duration) || !info.streams?.some((stream) => stream.codec_type === track.kind)) {
        throw new Error('媒体轨道类型或时长与播放器不符，请重新获取完整轨道')
      }
    }
    const merged = join(dir, 'merged.mp4')
    const input = ['-protocol_whitelist', 'file', '-f', 'mov', '-enable_drefs', '0']
    try {
      await execute(ffmpegPath, [
        '-nostdin', '-v', 'error', '-n',
        ...input, '-i', tracks[0].file, ...input, '-i', tracks[1].file,
        '-map', '0:v:0', '-map', '1:a:0', '-c', 'copy', merged,
      ], { timeout: 60_000, maxBuffer: 64 * 1024 })
    } catch (error) {
      if (error.code === 'ENOENT') throw new Error('找不到 ffmpeg，无法合并浏览器轨道')
      throw new Error('浏览器轨道无法合并，请重新获取画面轨和声音轨')
    }
    return await stageVideo(createReadStream(merged), record, dataDir, probePath, duration)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

export async function downloadDouyinVideo(record, dataDir, probePath) {
  const unavailable = { error: '抖音公开分享页未提供可下载的视频' }
  try {
    const response = await request(`https://www.iesdouyin.com/share/video/${record.id}/`, SITE)
    const decoder = new TextDecoder()
    let html = ''
    let bytes = 0
    for await (const chunk of response.body) {
      bytes += chunk.length
      if (bytes > MAX_HTML_BYTES) return { error: '抖音分享页超过解析大小上限' }
      html += decoder.decode(chunk, { stream: true })
    }
    html += decoder.decode()
    const router = /window\._ROUTER_DATA\s*=\s*([\s\S]*?)<\/script>/i.exec(html)
    if (!router) return unavailable
    const page = parseDouyinJson(router[1].trim().replace(/;$/, ''))
    const list = Object.values(page.loaderData ?? {}).find((entry) => entry?.videoInfoRes?.item_list)?.videoInfoRes?.item_list ?? []
    const item = list.find((item) => String(item.aweme_id ?? item.item_id ?? '') === record.id)
    const address = item?.video?.play_addr?.url_list?.[0]
    if (!address) return unavailable
    const media = await request(address, MEDIA, { timeout: 240_000, headers: { ...BROWSER_HEADERS, referer: record.url } })
    const mime = (media.headers.get('content-type') ?? '').toLowerCase()
    if (Number(media.headers.get('content-length')) > MAX_VIDEO_BYTES) {
      await media.body?.cancel()
      return { error: VIDEO_SIZE_ERROR }
    }
    if (!mime.startsWith('video/') && !mime.includes('octet-stream')) {
      await media.body?.cancel()
      return { error: '抖音媒体地址未返回视频文件' }
    }
    const file = await stageVideo(Readable.fromWeb(media.body), record, dataDir, probePath)
    return { file }
  } catch {
    return { error: '抖音视频获取或校验失败' }
  }
}

const QR_LIMIT = 1024 * 1024
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
const LOGIN_REQUIRED = '请在「抖音账号」中扫码登录'

function parseLoginOutput(output) {
  const start = output.lastIndexOf('\n{')
  return parseDouyinJson(start < 0 ? output : output.slice(start + 1))
}

export function createDouyinCli(path, { now = Date.now } = {}) {
  let loginRequest
  let login
  let credential
  let rejectedCredential

  const run = async (args) => {
    try {
      return (await execute(path, args, { timeout: 30_000, maxBuffer: 8 * 1024 * 1024 })).stdout
    } catch (error) {
      if (error.code === 'ENOENT') {
        throw Object.assign(new Error('找不到 douyin-open-cli，请先安装并扫码登录'), { cliMissing: true })
      }
      if (error.stdout) return error.stdout
      throw new Error('抖音 CLI 请求失败或超时')
    }
  }

  async function readStatus() {
    const result = parseDouyinJson(await run(['auth', 'status']))
    if (!result.ok || !result.data) throw new Error('无法读取抖音 CLI 登录状态，请稍后重试')
    const data = result.data
    const renewable = ['expired', 'token_expired'].includes(data.credential_status)
      || data.reauthorization_reason === 'token_expired'
    credential = JSON.stringify([data.open_id, data.expires_at, data.credential_status, data.reauthorization_reason])
    const status = !data.open_id || credential === rejectedCredential ? 'required'
      : data.logged_in ? 'authorized' : renewable ? 'renewable' : 'required'
    return { status, account: data.open_id }
  }

  async function authStatus(boundAccount) {
    try {
      const { status, account } = await readStatus()
      return { status: account && boundAccount && account !== boundAccount ? 'mismatch' : status }
    } catch (error) {
      if (error.cliMissing) return { status: 'missing' }
      throw error
    }
  }

  async function business(args) {
    const priorCredential = credential
    const output = await run(args)
    const result = parseDouyinJson(output)
    if (result.error?.code === 'AUTH_REQUIRED') {
      rejectedCredential = priorCredential
      throw Object.assign(new Error(LOGIN_REQUIRED), { douyinAuthRequired: true })
    }
    if (result.error?.code === 'AUTH_REFRESH_FAILED') {
      throw new Error('抖音授权续期失败，请稍后重试')
    }
    if (result.ok && rejectedCredential === priorCredential) rejectedCredential = undefined
    return { output, result }
  }

  function pendingLogin() {
    return { status: 'pending', session: login.session, expiresAt: login.expiresAt,
      retryAfterMs: Math.max(0, Math.min(login.nextCheck, login.expiresAt) - now()) }
  }

  function runLogin(action) {
    if (!loginRequest) loginRequest = action().finally(() => { loginRequest = undefined })
    return loginRequest
  }

  function loginError(result) {
    if (['AUTH_EXPIRED', 'AUTH_NO_PENDING'].includes(result.error?.code)) return 'expired'
    if (result.error?.code === 'AUTH_DENIED') return 'denied'
    if (['AUTH_DEVICE_CHANGED', 'AUTH_PENDING_CONFLICT'].includes(result.error?.code)) return 'restart'
    throw new Error('抖音扫码授权暂未完成，请稍后重试')
  }

  async function finishLogin(boundAccount) {
    rejectedCredential = undefined
    return authStatus(boundAccount)
  }

  return {
    authStatus,
    async account() {
      const { status, account } = await readStatus()
      if (status === 'required') throw Object.assign(new Error(LOGIN_REQUIRED), { douyinAuthRequired: true })
      return account
    },
    beginLogin(boundAccount) {
      return runLogin(async () => {
        if (login?.qrPath && login.expiresAt > now()) return pendingLogin()
        const current = await authStatus(boundAccount)
        if (current.status === 'missing' || current.status === 'authorized') return current
        const force = login?.result?.status === 'restart' || current.status === 'mismatch'
          || (current.status === 'required' && rejectedCredential === credential)
        const result = parseLoginOutput(await run(['auth', 'login', '--begin', ...(force ? ['--force'] : [])]))
        if (result.ok && result.data?.status === 'success') return finishLogin(boundAccount)
        if (!result.ok) {
          const status = loginError(result)
          login = { result: { status } }
          return login.result
        }
        const data = result.data
        const expiresAt = Date.parse(data?.expires_at)
        if (data?.status !== 'pending' || !isAbsolute(data.qr_image_path ?? '') || !Number.isFinite(expiresAt)) {
          throw new Error('抖音 CLI 未返回可用的登录二维码')
        }
        if (expiresAt <= now()) return { status: 'expired' }
        login = { session: randomUUID(), qrPath: data.qr_image_path, expiresAt,
          nextCheck: now() + Math.max(1000, (Number(data.retry_after_seconds) || 2) * 1000) }
        return pendingLogin()
      })
    },
    completeLogin(session, boundAccount) {
      if (!login || typeof session !== 'string' || session !== login.session) return { status: 'expired' }
      return runLogin(async () => {
        if (login.result) return login.result
        if (login.expiresAt <= now()) {
          login.qrPath = undefined
          return { status: 'expired' }
        }
        if (now() < login.nextCheck) return pendingLogin()
        login.nextCheck = now() + 2000
        const result = parseLoginOutput(await run(['auth', 'login', '--complete']))
        if (result.ok && result.data?.status === 'pending') {
          login.nextCheck = now() + Math.max(1000, (Number(result.data.retry_after_seconds) || 2) * 1000)
          return pendingLogin()
        }
        login.result = result.ok && result.data?.status === 'success'
          ? await finishLogin(boundAccount) : { status: loginError(result) }
        login.qrPath = undefined
        return login.result
      })
    },
    async loginImage(session) {
      if (!login?.qrPath || session !== login.session || login.expiresAt <= now()) return null
      const file = await open(login.qrPath, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
        .catch(() => null)
      if (!file) return null
      try {
        const info = await file.stat()
        if (!info.isFile() || info.size > QR_LIMIT) return null
        const bytes = Buffer.alloc(info.size)
        const { bytesRead } = await file.read(bytes)
        return bytesRead === bytes.length && bytes.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)
          && session === login.session && login.qrPath && login.expiresAt > now() ? bytes : null
      } finally {
        await file.close()
      }
    },
    async favorites({ min, max, count }) {
      const { output } = await business(['user', 'favorites', '--min-time', min, '--max-time', max, '--count', String(count)])
      return output
    },
    async text(record) {
      const { result } = await business(['video', 'text', '--video-id', record.id])
      if (!result.ok) return ''
      return result.data?.data?.high_quality_text ?? result.data?.high_quality_text ?? ''
    },
  }
}

export function defaultBinary(configured, localPath, command) {
  return configured || (existsSync(localPath) ? localPath : command)
}
