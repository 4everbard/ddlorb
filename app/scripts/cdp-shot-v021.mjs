// Capture the v0.2.1 fix-batch screenshots.
//
// Self-contained: starts Electron with a throwaway userData, verifies that a
// first launch writes an EMPTY board (no demo tasks), captures the empty state,
// then clicks the real "创建桌面快捷方式" button and captures the success
// message. The shortcut target is redirected into the same throwaway profile
// via MIKUBOARD_SHORTCUT_TEST_DIR, so the real desktop is untouched.
//
//   node scripts/cdp-shot-v021.mjs
//
// Writes:
//   ../docs/screenshots/v021-empty-state.png
//   ../docs/screenshots/v021-shortcut-dialog.png

import { spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()
const userData = join(root, '.tmp', 'shot-v021')
const shortcutDir = join(userData, 'desktop')
const debugPort = 9340
const endpoint = `http://127.0.0.1:${debugPort}`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// Node's built-in WebSocket does not keep the process alive while we wait for a
// CDP reply, so hold the event loop open until the script is done.
const keepAlive = setInterval(() => {}, 30_000)

class Page {
  constructor(wsUrl) {
    this.wsUrl = wsUrl
    this.id = 0
    this.pending = new Map()
  }
  async open() {
    this.ws = new WebSocket(this.wsUrl)
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true })
      this.ws.addEventListener('error', reject, { once: true })
    })
    this.ws.addEventListener('message', (event) => {
      const message = JSON.parse(event.data)
      if (message.id && this.pending.has(message.id)) {
        const { resolve, reject } = this.pending.get(message.id)
        this.pending.delete(message.id)
        if (message.error) reject(new Error(JSON.stringify(message.error)))
        else resolve(message.result)
      }
    })
    await this.send('Runtime.enable')
    await this.send('Page.enable')
  }
  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++this.id
      this.pending.set(id, { resolve, reject })
      this.ws.send(JSON.stringify({ id, method, params }))
    })
  }
  async evaluate(expression) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true
    })
    if (result.exceptionDetails) {
      throw new Error(JSON.stringify(result.exceptionDetails))
    }
    return result.result.value
  }
  close() {
    this.ws.close()
  }
}

function startApp() {
  spawnSync('node', ['scripts/start-electron.mjs'], {
    cwd: root,
    env: {
      ...process.env,
      MIKUBOARD_USER_DATA: userData,
      MIKUBOARD_DEBUG_PORT: String(debugPort),
      MIKUBOARD_SHORTCUT_TEST_DIR: shortcutDir
    },
    stdio: 'ignore'
  })
}

function stopApp() {
  // Backstop only: the script quits through the app's own IPC, because the
  // DSH sandbox cannot terminate a detached Electron process it did not start.
  spawnSync('taskkill', ['/IM', 'electron.exe', '/F', '/T'], { stdio: 'ignore' })
}

async function waitFor(page, expression, timeout = 12000) {
  const start = Date.now()
  for (;;) {
    const value = await page.evaluate(expression).catch(() => false)
    if (value) return value
    if (Date.now() - start > timeout) throw new Error(`timeout: ${expression}`)
    await sleep(120)
  }
}

async function shot(page, name, viewport, scroll = 0) {
  await page.send('Emulation.setDeviceMetricsOverride', {
    width: viewport.width,
    height: viewport.height,
    deviceScaleFactor: 2,
    mobile: false
  })
  await page.send('Emulation.setDefaultBackgroundColorOverride', {
    color: { r: 0, g: 0, b: 0, a: 0 }
  })
  if (viewport.panel) {
    await page.evaluate(
      `window.mikuboard.openPanel(); document.querySelector(".body").scrollTop = ${scroll}; true`
    )
    await page.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: 1,
      y: 1,
      button: 'none'
    })
  }
  await sleep(450)
  const image = await page.send('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: false,
    fromSurface: true
  })
  const outDir = join(root, '..', 'docs', 'screenshots')
  mkdirSync(outDir, { recursive: true })
  const file = join(outDir, name)
  writeFileSync(file, Buffer.from(image.data, 'base64'))
  console.log('wrote', file)
}

const clickTab = (label) =>
  `[...document.querySelectorAll('.tab')].find((n) => n.textContent.includes(${JSON.stringify(label)})).click(); true`

async function main() {
  rmSync(userData, { recursive: true, force: true })
  mkdirSync(shortcutDir, { recursive: true })

  startApp()
  let targets = []
  for (let i = 0; i < 150; i += 1) {
    try {
      targets = await fetch(`${endpoint}/json/list`).then((r) => r.json())
      if (
        targets.some((t) => t.url.includes('win=panel')) &&
        targets.some((t) => t.url.includes('win=ball'))
      ) {
        break
      }
    } catch {
      // still starting
    }
    await sleep(200)
  }
  const panelTarget = targets.find((t) => t.url.includes('win=panel'))
  if (!panelTarget) throw new Error('panel target missing')
  const panel = new Page(panelTarget.webSocketDebuggerUrl)
  await panel.open()
  await sleep(900)

  // Acceptance for #6: a fresh profile must be on disk as an empty board, not
  // the four old demo tasks.
  const boardFile = join(userData, 'data', 'tasks.json')
  await waitFor(panel, `!!document.querySelector('.empty')`)
  if (!existsSync(boardFile)) throw new Error('tasks.json was not created')
  const disk = JSON.parse(readFileSync(boardFile, 'utf8'))
  if (!Array.isArray(disk.tasks) || disk.tasks.length !== 0) {
    throw new Error(`first launch wrote demo tasks: ${disk.tasks.length}`)
  }
  if (!Array.isArray(disk.notes) || !Array.isArray(disk.annotations)) {
    throw new Error('first launch board is missing its empty sections')
  }
  console.log('first launch board: 0 tasks, notes/annotations empty')

  const panelViewport = { width: 420, height: 680, panel: true }
  await shot(panel, 'v021-empty-state.png', panelViewport, 0)

  // #1 acceptance support: the settings card stays interactive and reports the
  // real result. The .lnk lands in the throwaway profile, not the desktop.
  await panel.evaluate(clickTab('设置'))
  await waitFor(panel, '!!document.querySelector(".settings-view")')
  await panel.evaluate(
    `document.querySelector('.body').scrollTop = document.querySelector('.body').scrollHeight; true`
  )
  await sleep(250)
  await panel.evaluate(
    `[...document.querySelectorAll('.set-system-actions button')].find((n) => n.textContent.includes('创建桌面快捷方式')).click(); true`
  )
  await waitFor(
    panel,
    `[...document.querySelectorAll('.set-orb-message')].some((n) => n.textContent.includes('已在桌面创建'))`
  )
  const created = existsSync(join(shortcutDir, 'DDLORB.lnk'))
  if (!created) throw new Error('DDLORB.lnk was not created in the test profile')
  console.log('shortcut created in test profile:', join(shortcutDir, 'DDLORB.lnk'))
  await shot(panel, 'v021-shortcut-dialog.png', panelViewport, 10000)

  // Graceful quit through the app: the sandbox cannot kill a detached
  // Electron child, but the app can quit itself.
  await panel.evaluate('window.mikuboard.quit(); true').catch(() => {})
  panel.close()
  await sleep(1200)
  console.log('done')
}

main()
  .catch((error) => {
    console.log(`shot error: ${error.message}`)
    stopApp()
    process.exitCode = 1
  })
  .finally(() => {
    clearInterval(keepAlive)
  })
