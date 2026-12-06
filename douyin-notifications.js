import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { createInterface } from 'node:readline'

const userId = /^ou_[a-z0-9]+$/i
const messageId = /^om_[a-z0-9]+$/i
const chatId = /^oc_[a-z0-9]+$/i

export function parseSelection(text, count) {
  const content = typeof text === 'string' && text.length <= 120 ? text.trim().normalize('NFKC') : ''
  const match = /^整理\s*(\d+(?:\s*[,、\s]\s*\d+)*)$/u.exec(content)
  if (!match) return []
  const numbers = [...new Set(match[1].match(/\d+/g).map(Number))]
  return numbers.every((number) => number >= 1 && number <= count) ? numbers : []
}

export async function findFeishuRecipient(runCli) {
  const result = await runCli(['whoami', '--as', 'user'], 20_000)
  const id = result.data?.onBehalfOf?.openId
  if (!result.ok || result.data?.available !== true || !userId.test(id ?? '')) {
    throw new Error('请先用飞书 CLI 登录要接收提醒的飞书账号')
  }
  return id
}

export function createDouyinNotifications({ queue, runCli, cliPath, workDir, owned, notify, listen = listenFeishu }) {
  let child
  let recipient
  let working = false
  let closed = false
  let error = ''
  let streamError = ''
  let streamReady = false
  let nextAttempt = 0
  let inbox = Promise.resolve()

  function usable() {
    const settings = queue.notificationState()
    return !closed && owned() && settings.channels.feishu && settings.recipient === recipient
  }

  function setStatus(next) {
    if (next === error) return
    error = next
    notify()
  }

  async function send(args, text, key) {
    const result = await runCli(['im', ...args, '--as', 'bot', '--text', text, '--idempotency-key', key, '--format', 'json'], 30_000)
    const payload = result.data?.data ?? result.data
    if (!result.ok || !messageId.test(payload?.message_id ?? '')) throw new Error('飞书消息发送失败，请检查机器人发消息权限')
    return payload
  }

  async function reply(event) {
    if (!usable() || event.chat_type !== 'p2p' || event.message_type !== 'text' || event.sender_type !== 'user'
      || event.sender_id !== recipient || !messageId.test(event.message_id ?? '')) return
    const batch = queue.notificationState().batches.find((entry) => entry.recipient === recipient
      && entry.chatId === event.chat_id && entry.messageId
      && (entry.messageId === event.reply_to || entry.messageId === event.root_id))
    if (!batch || Object.hasOwn(batch.replies ?? {}, event.message_id)) return
    const numbers = parseSelection(event.content, batch.items.length)
    if (!numbers.length) return
    const ids = numbers.map((number) => batch.items[number - 1].id)
    const result = await queue.select(ids, usable)
    if (!result.ok || !usable()) return
    const latest = structuredClone(queue.notificationState().batches.find((entry) => entry.id === batch.id))
    latest.replies ??= {}
    latest.replies[event.message_id] = {
      numbers, ids: result.items.filter((item) => item.status !== 'ignored').map((item) => item.id),
    }
    queue.saveBatch(latest)
    void tick()
  }

  function receive(event) {
    inbox = inbox.then(() => reply(event)).catch(() => setStatus('飞书回复处理失败，请检查抖音授权后重试'))
  }

  async function flush() {
    const settings = queue.notificationState()
    let unsent = settings.batches.find((entry) => entry.recipient === recipient && !entry.messageId)
    if (!unsent && settings.pending.length) {
      const items = settings.pending.slice(0, 10).map(({ id, title, url }) => ({ id, title: title.replace(/\s+/g, ' '), url }))
      unsent = { id: randomUUID(), recipient, items }
      queue.saveBatch(unsent, items.map((item) => item.id))
    }
    if (unsent) {
      const lines = unsent.items.map(({ title, url }, index) => `${index + 1}. ${title}\n${url}`)
      const message = await send(['+messages-send', '--user-id', recipient],
        ['抖音收藏待选', ...lines, '请引用回复这条消息，例如「整理 1、3」。'].join('\n\n'), unsent.id)
      if (!usable()) return
      if (!chatId.test(message.chat_id ?? '')) throw new Error('飞书未返回私聊会话，暂时无法接收选择')
      queue.saveBatch({ ...unsent, messageId: message.message_id, chatId: message.chat_id })
    }
    for (const batch of queue.notificationState().batches) {
      if (batch.recipient !== recipient || !batch.messageId) continue
      for (const [id, replyState] of Object.entries(batch.replies ?? {})) {
        if (!usable()) return
        if (!replyState.ack) {
          const text = replyState.ids.length
            ? `已收到选择 ${replyState.numbers.join('、')}，其中 ${replyState.ids.length} 条可整理或已有笔记。`
            : '所选视频已忽略，可在工作台恢复后再整理。'
          await send(['+messages-reply', '--message-id', batch.messageId], text, 'dy-ack-' + id)
          if (!usable()) return
          const latest = structuredClone(queue.notificationState().batches.find((entry) => entry.id === batch.id))
          latest.replies[id].ack = true
          queue.saveBatch(latest)
        }
        const reported = new Set(replyState.reported)
        const ready = replyState.ids.map(queue.item).filter((item) => item?.noteUrl && !reported.has(item.id))
        for (const item of ready) {
          await send(['+messages-reply', '--message-id', batch.messageId],
            `已整理《${item.title.replace(/\s+/g, ' ')}》\n${item.noteUrl}`,
            'dy-note-' + createHash('sha256').update(id + '/' + item.id).digest('hex').slice(0, 40))
          if (!usable()) return
          const latest = structuredClone(queue.notificationState().batches.find((entry) => entry.id === batch.id))
          latest.replies[id].reported = [...(latest.replies[id].reported ?? []), item.id]
          queue.saveBatch(latest)
        }
      }
    }
  }

  async function tick() {
    if (closed || !owned()) return
    const settings = queue.notificationState()
    const next = settings.channels.feishu ? settings.recipient : undefined
    if (next !== recipient) {
      child?.kill()
      child = undefined
      streamReady = false
      streamError = ''
      recipient = next
      notify()
    }
    if (!recipient) {
      setStatus('')
      return
    }
    if (!child) {
      let stream
      try {
        stream = listen({ cliPath, workDir, receive, ready: () => {
          if (child !== stream) return
          streamReady = true
          streamError = ''
          notify()
          void tick()
        }, exited: () => {
          if (child !== stream) return
          child = undefined
          streamReady = false
          streamError = '飞书回复监听已断开，工作台会重连'
          notify()
        } })
        child = stream
      } catch {
        streamError = '无法启动飞书回复监听，请检查飞书 CLI'
        notify()
      }
    }
    if (!streamReady || working || Date.now() < nextAttempt) return
    working = true
    try {
      await flush()
      setStatus('')
    } catch (failure) {
      nextAttempt = Date.now() + 30_000
      setStatus(failure.message)
    } finally {
      working = false
    }
  }

  return {
    tick,
    error: () => error || streamError,
    close() {
      closed = true
      child?.kill()
      child = undefined
    },
  }
}

function listenFeishu({ cliPath, workDir, receive, ready, exited }) {
  mkdirSync(workDir, { recursive: true })
  const child = spawn(cliPath, ['event', 'consume', 'im.message.receive_v1', '--as', 'bot'], {
    cwd: workDir, stdio: ['pipe', 'pipe', 'pipe'],
  })
  const lines = createInterface({ input: child.stdout })
  lines.on('line', (line) => {
    let event
    try { event = JSON.parse(line) } catch { return }
    receive(event)
  })
  const diagnostics = createInterface({ input: child.stderr })
  diagnostics.on('line', (line) => { if (line === '[event] ready event_key=im.message.receive_v1') ready() })
  child.once('error', exited)
  child.once('close', exited)
  return child
}
