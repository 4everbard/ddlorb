// Open the repeat menu on a task near the top of the list and capture it.
// Verifies the menu is no longer clipped by the scrolling task list.
//
//   node scripts/cdp-shot-repeat.mjs

import { spawnSync } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()
const userData = join(root, '.tmp', 'shot-repeat')
const debugPort = 9412
const endpoint = `http://127.0.0.1:${debugPort}`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function stopApp() {
  const script = [
    "$procs = Get-CimInstance Win32_Process -Filter \"Name = 'electron.exe'\" |",
    `  Where-Object { $_.CommandLine -like '*--remote-debugging-port=${debugPort}*' }`,
    'foreach ($p in $procs) { & taskkill.exe /PID $p.ProcessId /T /F | Out-Null }'
  ].join(' ')
  spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    stdio: 'ignore'
  })
}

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

async function waitFor(page, expression, timeout = 9000) {
  const start = Date.now()
  for (;;) {
    const value = await page.evaluate(expression).catch(() => false)
    if (value) return value
    if (Date.now() - start > timeout) throw new Error(`timeout: ${expression}`)
    await sleep(120)
  }
}

rmSync(userData, { recursive: true, force: true })
mkdirSync(userData, { recursive: true })

spawnSync('node', ['scripts/start-electron.mjs'], {
  cwd: root,
  env: {
    ...process.env,
    DDLORB_USER_DATA: userData,
    DDLORB_DEBUG_PORT: String(debugPort)
  },
  stdio: 'ignore'
})

let targets = []
for (let i = 0; i < 60; i++) {
  try {
    targets = await fetch(`${endpoint}/json/list`).then((r) => r.json())
    if (targets.some((t) => t.url.includes('win=ball'))) break
  } catch {
    // The port is not up yet.
  }
  await sleep(250)
}
const ballTarget = targets.find((t) => t.url.includes('win=ball'))
if (!ballTarget) {
  stopApp()
  throw new Error('ball target not found')
}
// The panel is created lazily on first open; ask the ball renderer to open it.
const bootPage = new Page(ballTarget.webSocketDebuggerUrl)
await bootPage.open()
await bootPage.evaluate('window.ddlorb.openPanel(); true')
bootPage.close()

let panelTarget = null
for (let i = 0; i < 100 && !panelTarget; i++) {
  try {
    const list = await fetch(`${endpoint}/json/list`).then((r) => r.json())
    panelTarget = list.find((t) => t.url.includes('win=panel'))
  } catch {
    // still starting
  }
  if (!panelTarget) await sleep(100)
}
if (!panelTarget) {
  stopApp()
  throw new Error('panel target not found')
}

const page = new Page(panelTarget.webSocketDebuggerUrl)
await page.open()
await page.send('Emulation.setDeviceMetricsOverride', {
  width: 420,
  height: 680,
  deviceScaleFactor: 2,
  mobile: false
})
await sleep(600)

// One task at the top of the list: its repeat menu opens upward and used to be
// clipped by the list's own scroll box.
await page.evaluate(`window.ddlorb.tasks.save({
  tasks: [
    { id: 't1', title: 'PPL 3', dueAt: new Date(Date.now() + 8 * 864e5).toISOString(),
      daily: false, weeklyDay: null, manual: 20, completedAt: null, pinned: false }
  ],
  archived: [], notes: [], annotations: []
}).then(() => true)`)

await page.evaluate(`location.reload(); true`)
await sleep(1500)

await page.evaluate(`(() => {
  const open = [...document.querySelectorAll('.task-row button')]
  const menu = [...document.querySelectorAll('.task .icon-btn, .task button')]
  const target = document.querySelector('.repeat-field-btn') ||
    menu.find((n) => n.textContent.includes('重复'))
  if (!target) return false
  target.click()
  return true
})()`)
await sleep(500)

const geometry = await page.evaluate(`(() => {
  const menu = document.querySelector('.repeat-menu')
  if (!menu) return 'no menu'
  const r = menu.getBoundingClientRect()
  const body = document.querySelector('.body').getBoundingClientRect()
  return JSON.stringify({
    menu: { top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height) },
    list: { top: Math.round(body.top), bottom: Math.round(body.bottom) },
    fullyInsideViewport: r.top >= 0 && r.bottom <= window.innerHeight,
    clippedByList: r.top < body.top
  })
})()`)
console.log('menu:', geometry)

const shot = await page.send('Page.captureScreenshot', { format: 'png' })
mkdirSync(join(root, '.tmp', 'skin-shots'), { recursive: true })
writeFileSync(
  join(root, '.tmp', 'skin-shots', 'repeat-menu.png'),
  Buffer.from(shot.data, 'base64')
)
console.log('wrote .tmp/skin-shots/repeat-menu.png')

page.close()
stopApp()
process.exit(0)
