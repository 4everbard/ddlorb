// Capture the v0.2 README screenshots.
//
// Self-contained: starts Electron with a throwaway userData, seeds a demo
// board with today-relative dates, captures the four tabs in the default
// theme, then switches to the orange theme + a custom orb and captures the
// ball.
//
//   node scripts/cdp-shot-current.mjs
//
// The demo orb uses resources/icon.png through the DDLORB_ORB_TEST_FILE
// hook, so no native file dialog is involved. Writes:
//   ../screenshots/tasks.png
//   ../screenshots/ball.png

import { spawnSync } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()
const userData = join(root, '.tmp', 'shot-v02')
const debugPort = 9334
const endpoint = `http://127.0.0.1:${debugPort}`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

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

const DEMO = `(async () => {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const dayKey = (offset) => {
    const d = new Date(now);
    d.setDate(d.getDate() + offset);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  };
  const at = (offset, h, m) => {
    const d = new Date(now);
    d.setDate(d.getDate() + offset);
    d.setHours(h, m, 0, 0);
    return d.toISOString();
  };
  await window.ddlorb.tasks.save({
    tasks: [
      { id: 't1', title: '期末复习', dueAt: at(9, 23, 59), daily: false, manual: 20, completedAt: null },
      { id: 't2', title: '交实验报告', dueAt: at(0, 18, 0), daily: false, manual: 40, completedAt: null },
      { id: 't3', title: '背 20 个单词', dueAt: at(0, 23, 59), daily: true, manual: 100, completedAt: at(0, 8, 10) },
      { id: 't4', title: '交设计稿', dueAt: at(-1, 18, 0), daily: false, manual: 72, completedAt: null },
      { id: 't5', title: '读 30 分钟论文', dueAt: at(2, 23, 59), daily: false, manual: 0, completedAt: null }
    ],
    archived: [
      { id: 'a1', title: '写周报', dueAt: null, daily: false, manual: 100,
        completedAt: at(-1, 15, 20), archivedAt: at(0, 0, 5) }
    ],
    notes: [
      { id: 'n1', text: '复习了第三章：概率分布。公式抄进本子，明天做一套模拟卷。', taskIds: ['t1'],
        createdAt: at(-2, 13, 23), updatedAt: at(-2, 13, 23) },
      { id: 'n2', text: '实验报告卡在数据处理，先问助教。', taskIds: ['t2'],
        createdAt: at(0, 13, 23), updatedAt: at(0, 15, 40) },
      { id: 'n3', text: '下周把设计稿的配色再压一版。', taskIds: [],
        createdAt: at(-1, 13, 23), updatedAt: at(0, 11, 40) }
    ],
    annotations: [
      { id: 'an1', date: dayKey(0), text: '考试周开始', createdAt: at(0, 0, 0) }
    ]
  });
  return true;
})()`

const clickTab = (label) =>
  `[...document.querySelectorAll('.tab')].find((n) => n.textContent.includes(${JSON.stringify(label)})).click(); true`

function startApp() {
  spawnSync('node', ['scripts/start-electron.mjs'], {
    cwd: root,
    env: {
      ...process.env,
      DDLORB_USER_DATA: userData,
      DDLORB_DEBUG_PORT: String(debugPort),
      DDLORB_ORB_TEST_FILE: join(root, 'resources', 'icon.png')
    },
    stdio: 'ignore'
  })
}

function stopApp() {
  // Only stop the Electron instance this script started. Its unique debug port
  // is in the main process command line; a blind `/IM electron.exe` would also
  // kill every other Electron app the user has open.
  const script = [
    "$procs = Get-CimInstance Win32_Process -Filter \"Name = 'electron.exe'\" |",
    `  Where-Object { $_.CommandLine -like '*--remote-debugging-port=${debugPort}*' }`,
    'foreach ($p in $procs) { & taskkill.exe /PID $p.ProcessId /T /F | Out-Null }'
  ].join(' ')
  spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    stdio: 'ignore'
  })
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

async function shot(page, name, viewport, scroll = 0) {
  await page.send('Emulation.setDeviceMetricsOverride', {
    width: viewport.width,
    height: viewport.height,
    deviceScaleFactor: 1,
    mobile: false
  })
  await page.send('Emulation.setDefaultBackgroundColorOverride', {
    color: { r: 0, g: 0, b: 0, a: 0 }
  })
  if (viewport.panel) {
    await page.evaluate(
      `window.ddlorb.openPanel(); document.querySelector(".body").scrollTop = ${scroll}; true`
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
  const outDir = join(root, '..', 'screenshots')
  mkdirSync(outDir, { recursive: true })
  const file = join(outDir, name)
  writeFileSync(file, Buffer.from(image.data, 'base64'))
  console.log('wrote', file)
}

async function main() {
  rmSync(userData, { recursive: true, force: true })
  mkdirSync(join(userData, 'data'), { recursive: true })

  startApp()
  let targets = []
  for (let i = 0; i < 150; i += 1) {
    try {
      targets = await fetch(`${endpoint}/json/list`).then((r) => r.json())
      if (targets.some((t) => t.url.includes('win=ball'))) {
        break
      }
    } catch {
      // still starting
    }
    await sleep(200)
  }
  const ballTarget = targets.find((t) => t.url.includes('win=ball'))
  if (!ballTarget) throw new Error('ball window target missing')
  const ball = new Page(ballTarget.webSocketDebuggerUrl)
  await ball.open()
  // The panel is created lazily on first open; ask the ball renderer to open it.
  await ball.evaluate('window.ddlorb.openPanel(); true')
  let panelTarget = null
  for (let i = 0; i < 100 && !panelTarget; i += 1) {
    targets = await fetch(`${endpoint}/json/list`).then((r) => r.json())
    panelTarget = targets.find((t) => t.url.includes('win=panel'))
    if (!panelTarget) await sleep(100)
  }
  if (!panelTarget) throw new Error('panel window target missing')
  const panel = new Page(panelTarget.webSocketDebuggerUrl)
  await panel.open()
  await sleep(900)
  await panel.evaluate(DEMO)
  await panel.send('Page.reload', { ignoreCache: true })
  await sleep(1000)
  await waitFor(panel, 'document.querySelectorAll(".task").length === 5')

  const panelViewport = { width: 420, height: 680, panel: true }

  await panel.evaluate(clickTab('任务'))
  await waitFor(panel, 'document.querySelectorAll(".task").length === 5')
  await shot(panel, 'tasks.png', panelViewport, 0)

  // The demo orb on the ball. The theme stays at its default so the progress
  // ring keeps the shipped colour instead of fighting the orb artwork.
  await panel.evaluate('window.ddlorb.orb.pick(); true')
  await waitFor(
    ball,
    'document.querySelector(".orb-art").src.startsWith("data:image/png")'
  )
  await sleep(500)
  await shot(ball, 'ball.png', {
    width: 112,
    height: 112,
    panel: false
  })

  panel.close()
  ball.close()
  stopApp()
  await sleep(900)
  console.log('done')
}

main().catch((error) => {
  console.log(`shot error: ${error.message}`)
  stopApp()
  process.exit(1)
})
