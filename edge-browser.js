import { spawn } from 'node:child_process'
import { accessSync, constants, lstatSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const EDGE_EXECUTABLE = 'Microsoft Edge.app/Contents/MacOS/Microsoft Edge'
const STARTUP_MS = 60_000
const SHUTDOWN_MS = 8_000

function findMacEdge() {
  if (process.platform !== 'darwin') return
  for (const directory of ['/Applications', join(homedir(), 'Applications')]) {
    const executable = join(directory, EDGE_EXECUTABLE)
    try {
      accessSync(executable, constants.X_OK)
      return executable
    } catch {}
  }
}

export function createEdgeBrowser({ dataDir, notify = () => {}, onExit = () => {}, findBinary = findMacEdge, spawnBrowser = spawn }) {
  const profile = join(dataDir, 'edge-browser')
  let running
  let error = ''

  function status() {
    return { running: Boolean(running && !running.stopping), error }
  }

  function stop() {
    if (!running || running.stopping) return
    const instance = running
    instance.stopping = true
    clearTimeout(instance.startupTimer)
    instance.child.kill('SIGTERM')
    instance.shutdownTimer = setTimeout(() => instance.child.kill('SIGKILL'), SHUTDOWN_MS)
    instance.shutdownTimer.unref()
    notify()
  }

  function open(url, automatic = false) {
    if (running?.stopping) throw new Error('专用 Edge 正在退出，请稍后再试')
    if (running) return
    const binary = findBinary()
    if (!binary) throw new Error('请先在这台 Mac 安装 Microsoft Edge')
    mkdirSync(profile, { recursive: true, mode: 0o700 })
    if (!lstatSync(profile).isDirectory()) throw new Error('专用 Edge 的用户数据目录不可用')
    const child = spawnBrowser(binary, [
      '--user-data-dir=' + profile,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-mode',
      url,
    ], { stdio: 'ignore' })
    const instance = { child, automatic, awaitingExtension: automatic }
    running = instance
    error = ''
    child.unref()

    function finish(failure) {
      if (running !== instance) return
      clearTimeout(instance.startupTimer)
      clearTimeout(instance.shutdownTimer)
      running = undefined
      if (failure) error = failure
      else if (instance.automatic && !instance.stopping) error = '专用 Edge 已退出，请重新打开后重试'
      onExit()
      notify()
    }

    child.once('error', () => finish('无法启动专用 Edge，请检查本机安装'))
    child.once('close', () => finish())
    if (automatic) {
      instance.startupTimer = setTimeout(() => {
        error = '专用 Edge 未连上抖音助手，请打开专用 Edge 检查扩展和配对'
        stop()
      }, STARTUP_MS)
      instance.startupTimer.unref()
    }
    notify()
  }

  function reconcile({ ready, connected, busy, pending, gate, preparing }) {
    if (running?.stopping) return
    if (running) {
      if (connected && running.awaitingExtension) {
        clearTimeout(running.startupTimer)
        running.awaitingExtension = false
      }
      if (ready && connected && !gate && !pending && !busy && !preparing) stop()
      return
    }
    if (!ready || gate || !pending || error) return
    try {
      open('about:blank', true)
    } catch (failure) {
      error = failure.message
      notify()
    }
  }

  return { status, open, reconcile, close: stop }
}
