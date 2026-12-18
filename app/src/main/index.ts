import {
  app,
  BrowserWindow,
  Tray,
  Menu,
  nativeImage,
  ipcMain,
  screen,
  dialog,
  shell
} from 'electron'
import type {
  MenuItemConstructorOptions,
  NativeImage,
  WebContents
} from 'electron'
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync
} from 'node:fs'
import { dirname, extname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

import { createTaskStore, type TaskStore } from './data-store'
import { createSettingsStore, type SettingsStore } from './settings-store'
import type { Settings } from '../shared/settings'
import {
  createLoginItemController,
  type LoginItemController
} from './login-item'
import { buildTrayMenuModel } from './tray-state'
import { checkUpdateFeed } from './update-check'
import { createUpdateStateStore } from './update-state'
import { UPDATE_FEED_URL } from './update-config'
import type { AppStatus } from '../shared/app'
import type { BoardData, DataNotice } from '../shared/tasks'
import { PANEL_DESIGN, fitPanelToWorkArea } from '../shared/panel-fit'
import type { UpdateCheckResult } from '../shared/update'

const DEBUG = process.env.DDLORB_DEBUG === '1'
const LOG_MAX_BYTES = 1024 * 1024

/**
 * Runtime logs live in the user data directory, never inside the repo.
 * `process.cwd()` used to be used here, which drifted with however the app was
 * started (packaged runs often have the exe folder as cwd) and dropped a log
 * next to the portable build.
 */
function logFile(): string {
  return join(app.getPath('userData'), 'logs', 'main.log')
}

function writeLog(message: string): void {
  try {
    const file = logFile()
    mkdirSync(dirname(file), { recursive: true })
    try {
      if (statSync(file).size > LOG_MAX_BYTES) {
        const rotated = `${file}.1`
        if (existsSync(rotated)) unlinkSync(rotated)
        renameSync(file, rotated)
      }
    } catch {
      // First write, or rotation failed — appending is still fine.
    }
    appendFileSync(file, `${new Date().toISOString()} ${message}\n`)
  } catch {
    // Logging must never break startup.
  }
}

/** Always recorded: lifecycle events and crashes, so a bug report has context. */
function log(message: string): void {
  writeLog(message)
}

/** Only with DDLORB_DEBUG=1: the noisy per-event detail. */
function debug(message: string): void {
  if (DEBUG) writeLog(message)
}

process.on('uncaughtException', (error) => {
  log(`uncaughtException ${error.stack ?? error.message}`)
})
process.on('unhandledRejection', (reason) => {
  log(`unhandledRejection ${String(reason)}`)
})

/**
 * Login-item launches cannot inherit the dev launcher's environment, so the
 * dev registration passes the profile as a Chromium-style switch instead.
 */
function userDataFromArgv(argv: string[]): string | null {
  const prefix = '--ddlorb-user-data='
  for (const arg of argv) {
    if (arg.startsWith(prefix) && arg.length > prefix.length) {
      return arg.slice(prefix.length)
    }
  }
  return null
}

const userDataOverride =
  !app.isPackaged
    ? (process.env.DDLORB_USER_DATA ?? userDataFromArgv(process.argv))
    : null
if (userDataOverride) {
  try {
    mkdirSync(userDataOverride, { recursive: true })
    app.setPath('userData', userDataOverride)
    debug(`userData=${userDataOverride}`)
  } catch (error) {
    debug(`userData override failed: ${String(error)}`)
  }
}

// Hardware acceleration is a persisted setting and Chromium must know before
// app.whenReady, so the settings store is created here already (and reused in
// whenReady). `--disable-gpu` is the emergency switch for problem machines.
const settingsStore = createSettingsStore(app.getPath('userData'))
const startupSettings = settingsStore.load()
const gpuFallbackMarker = join(app.getPath('userData'), 'gpu-startup.pending')
const gpuDisabledByCli = process.argv.includes('--disable-gpu')
let gpuFallbackNotice: string | null = null
let gpuProbePending = false
let gpuAccelerationEnabled = startupSettings.hardwareAcceleration

if (gpuDisabledByCli || !startupSettings.hardwareAcceleration) {
  gpuAccelerationEnabled = false
  try {
    if (existsSync(gpuFallbackMarker)) unlinkSync(gpuFallbackMarker)
  } catch {
    // A stale probe marker is harmless if it cannot be removed right now.
  }
} else if (existsSync(gpuFallbackMarker)) {
  // The previous launch with hardware acceleration never reached the end of
  // startup. Fall back to software rendering this time and remember that choice.
  gpuAccelerationEnabled = false
  gpuFallbackNotice =
    '上次开启硬件加速时程序没能正常启动，本次已自动切回软件渲染。可在「设置 → 系统」中重新开启硬件加速（需要重启 DDLORB）。'
  try {
    settingsStore.save({ hardwareAcceleration: false })
  } catch {
    // Still run this session in software mode even if the setting cannot be saved.
  }
  try {
    unlinkSync(gpuFallbackMarker)
  } catch {
    // ignore
  }
} else {
  gpuProbePending = true
  try {
    writeFileSync(gpuFallbackMarker, `${new Date().toISOString()}\n`, 'utf8')
  } catch {
    // Without a writable profile the automatic fallback is unavailable.
  }
}
if (!gpuAccelerationEnabled) app.disableHardwareAcceleration()

const TRAY_ICON =
  'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAABtklEQVR4nO2bMVbEMAxEpXnchioFBW/rbek5B+fgHPTbUvO2oKDiPPCoySaOrRk7sX+ZTTQa2YkSZ2M2GAwGg35xpdjjx/tP6r7X01mSm7dkukYxvFXTqmL4XoyzCgHboflIPezRfKSu106g9imBI5gvyQdKMTY5eUEhomRrfrDOwZFGPydPZwRd4+vp+eZv0+VN2hlcZX7JNLMYa0WACcgxX3LcFpw5+pEGSmbD0iyAkYgePdZsACMoK1lGXByh7a2x5APRYuwLV3R8RAZTXLWjde5qTf+X789/217vH2h6f37mugGsAnPml7YzgXparplMLULUaQATkmpOORNgnQPrHFjnwDoHSrHUPs+8H6AVYEp8XF0zl2o+auUIVoFbJpUjv3orfD2dnXk7rDZ7a1EEkSKRC5oqHVgw7CJEx0cLf1NhI18TnEizgBEXRiI6WVZRPWWn0m5Q8uhaaryJFyNTpglFV/HUHbt+N7jHZfLUDgZG0NpsyRPWOdh6QOuzYGt+UIioyMkLSjEmufl4hHjN7lA6EGghiZq6iElFX4QoPTcC3X4vMEeXX4zs6ZuhwWAwsJ75BciByU2Dw8F6AAAAAElFTkSuQmCC'

const APP_ID = 'com.ddlorb.app'
const BALL_SIZE = 112
const BALL_ORB_SIZE = 86
const PANEL_WIDTH = PANEL_DESIGN.width
const PANEL_HEIGHT = PANEL_DESIGN.height
// v0.2 §3.5: two fixed sizes only — no free resizing.
// A distinct dev AUMID keeps the dev login-item Run value from overwriting the
// packaged `com.ddlorb.app` entry (Electron uses the AUMID as the value
// name by default).
const APP_USER_MODEL_ID = app.isPackaged ? APP_ID : `${APP_ID}.dev`

let ballWindow: BrowserWindow | null = null
let panelWindow: BrowserWindow | null = null
let panelReady = false
let panelOpenRequested = false
let tray: Tray | null = null
let loginItem: LoginItemController | null = null
let updateResult: UpdateCheckResult | null = null
let updateStateStore: ReturnType<typeof createUpdateStateStore> | null = null
let updateTimer: ReturnType<typeof setInterval> | null = null
let updateInitialTimer: ReturnType<typeof setTimeout> | null = null
let isQuitting = false
let quitFlushStarted = false
let allowQuit = false
let quitFlushTimer: ReturnType<typeof setTimeout> | null = null
let dragOrigin: { x: number; y: number } | null = null
let dragWindowOrigin: {
  x: number
  y: number
  width: number
  height: number
} | null = null
let dragMoved = false
let dragLastPosition: { x: number; y: number } | null = null
let ballHoverTimer: ReturnType<typeof setInterval> | null = null
let archiveTimer: ReturnType<typeof setInterval> | null = null
let ballDragTimer: ReturnType<typeof setInterval> | null = null
let ballDragWatchdog: ReturnType<typeof setTimeout> | null = null
let panelRevealTimer: ReturnType<typeof setTimeout> | null = null
let ballIgnoring = true
let ballDragging = false

const BALL_HIT_RADIUS = BALL_SIZE / 2

log(
  `boot electron=${process.versions.electron} node=${process.versions.node} argv=${process.argv.join(' ')}`
)

// Dev runs use the detached launcher, which can skip the single-instance lock
// when explicitly requested. A packaged build never ignores the lock.
const hasLock =
  !app.isPackaged && process.env.DDLORB_DEV === '1'
    ? true
    : app.requestSingleInstanceLock()
debug(`singleInstanceLock=${hasLock}`)
if (!hasLock) {
  if (gpuProbePending) {
    try {
      unlinkSync(gpuFallbackMarker)
    } catch {
      // ignore
    }
  }
  app.quit()
} else {
  app.on('second-instance', () => {
    openPanel()
  })
}

app.setAppUserModelId(APP_USER_MODEL_ID)
debug(`appUserModelId=${APP_USER_MODEL_ID}`)
log(
  `gpu acceleration=${gpuAccelerationEnabled} setting=${startupSettings.hardwareAcceleration} cliDisable=${gpuDisabledByCli} probe=${gpuProbePending}`
)

function preloadPath(): string {
  return join(__dirname, '../preload/index.js')
}

/** The dev-server URL is a development-only input, never honored by a build. */
function devRendererUrl(): string | undefined {
  return app.isPackaged ? undefined : process.env['ELECTRON_RENDERER_URL']
}

function loadWindow(win: BrowserWindow, role: 'ball' | 'panel'): void {
  const devUrl = devRendererUrl()
  if (devUrl) {
    const url = new URL(devUrl)
    url.searchParams.set('win', role)
    void win.loadURL(url.toString())
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'), {
      query: { win: role }
    })
  }
}

/** These two local windows may reload themselves, but never navigate away. */
function lockDownNavigation(win: BrowserWindow): void {
  const contents = win.webContents
  let allowedOrigin: string | null = null
  try {
    const devUrl = devRendererUrl()
    allowedOrigin = devUrl ? new URL(devUrl).origin : null
  } catch {
    allowedOrigin = null
  }
  const localPage = pathToFileURL(
    join(__dirname, '../renderer/index.html')
  ).href
  const isOwnPage = (raw: string): boolean => {
    try {
      const url = new URL(raw)
      if (allowedOrigin) return url.origin === allowedOrigin
      return url.protocol === 'file:' && url.href.split('?')[0] === localPage
    } catch {
      return false
    }
  }
  contents.on('will-navigate', (event, url) => {
    if (!isOwnPage(url)) event.preventDefault()
  })
  contents.on('will-redirect', (event, url) => {
    if (!isOwnPage(url)) event.preventDefault()
  })
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
}

function primaryWorkArea() {
  return screen.getPrimaryDisplay().workArea
}

/**
 * Union of every display's work area. Dragging must not be clamped to the
 * display nearest the cursor: at a monitor boundary that clamp creates an
 * invisible wall and can push the ball back the other way.
 */
function allWorkAreas(): {
  x: number
  y: number
  width: number
  height: number
} {
  const displays = screen.getAllDisplays()
  const left = Math.min(...displays.map((display) => display.workArea.x))
  const top = Math.min(...displays.map((display) => display.workArea.y))
  const right = Math.max(
    ...displays.map(
      (display) => display.workArea.x + display.workArea.width
    )
  )
  const bottom = Math.max(
    ...displays.map(
      (display) => display.workArea.y + display.workArea.height
    )
  )
  return { x: left, y: top, width: right - left, height: bottom - top }
}

/**
 * Transparent padding around the visible orb. Letting this padding go past the
 * work-area edge is what makes the orb itself (not its invisible window) touch
 * the screen edge.
 */
function ballInset(width: number, height: number): {
  x: number
  y: number
} {
  return {
    x: Math.max(0, Math.round((width - BALL_ORB_SIZE) / 2)),
    y: Math.max(0, Math.round((height - BALL_ORB_SIZE) / 2))
  }
}

/**
 * Re-asserts the topmost level.
 *
 * `setIgnoreMouseEvents` rewrites the window's extended style on Windows, and the
 * ball toggles click-through every time the cursor enters or leaves it. In
 * practice that can leave the window out of the topmost band, so the level is
 * re-applied instead of being set once at creation.
 */
function keepBallOnTop(): void {
  if (!ballWindow || ballWindow.isDestroyed()) return
  ballWindow.setAlwaysOnTop(true, 'screen-saver')
  ballWindow.moveTop()
}

function applyBallIgnore(ignore: boolean): void {
  if (!ballWindow || ballWindow.isDestroyed()) return
  if (ballIgnoring === ignore) return
  ballIgnoring = ignore
  if (ignore) {
    ballWindow.setIgnoreMouseEvents(true, { forward: true })
  } else {
    ballWindow.setIgnoreMouseEvents(false)
  }
  keepBallOnTop()
  debug(`ball ignore=${ignore}`)
}

/** True when the real cursor is within the ball's clickable circle. */
function isCursorInsideBall(): boolean {
  if (!ballWindow || ballWindow.isDestroyed()) return false
  const cursor = screen.getCursorScreenPoint()
  const bounds = ballWindow.getBounds()
  const centerX = bounds.x + bounds.width / 2
  const centerY = bounds.y + bounds.height / 2
  const radius = Math.min(
    BALL_HIT_RADIUS,
    bounds.width / 2,
    bounds.height / 2
  )
  return (
    Math.hypot(cursor.x - centerX, cursor.y - centerY) <= radius
  )
}

function stopBallDragLoop(): void {
  if (ballDragTimer) {
    clearInterval(ballDragTimer)
    ballDragTimer = null
  }
}

/**
 * Move the ball from the main process instead of relying on renderer
 * pointermove events. On Oray / some Windows display drivers those events stop
 * arriving as soon as the window starts moving under the cursor, which made
 * the icon appear frozen. Polling the real cursor also keeps the movement
 * consistent at different DPI scales.
 */
function startBallDragLoop(): void {
  stopBallDragLoop()
  ballDragTimer = setInterval(() => {
    if (
      !ballWindow ||
      ballWindow.isDestroyed() ||
      !ballDragging ||
      !dragOrigin ||
      !dragWindowOrigin
    ) {
      return
    }

    const cursor = screen.getCursorScreenPoint()
    const dx = cursor.x - dragOrigin.x
    const dy = cursor.y - dragOrigin.y
    if (Math.abs(dx) + Math.abs(dy) > 3 && !dragMoved) {
      dragMoved = true
      // A real drag should collapse the panel; a simple click must leave it
      // alone so the click handler can toggle it.
      closePanel()
    }
    if (!dragMoved) return

    const area = allWorkAreas()
    const bounds = ballWindow.getBounds()
    const width = BALL_SIZE
    const height = BALL_SIZE
    const inset = ballInset(width, height)
    const x = Math.round(
      Math.max(
        area.x - inset.x,
        Math.min(
          dragWindowOrigin.x + dx,
          area.x + area.width - width + inset.x
        )
      )
    )
    const y = Math.round(
      Math.max(
        area.y - inset.y,
        Math.min(
          dragWindowOrigin.y + dy,
          area.y + area.height - height + inset.y
        )
      )
    )

    if (dragLastPosition?.x === x && dragLastPosition?.y === y) return
    dragLastPosition = { x, y }
    // Keep the window at its fixed logical size. Some Windows/DPI
    // combinations resize a frameless transparent window when it moves, which
    // shifts the visible orb and makes the drag feel like it is drifting.
    if (
      Math.abs(bounds.width - width) > 2 ||
      Math.abs(bounds.height - height) > 2
    ) {
      ballWindow.setBounds({ x, y, width, height })
    } else {
      ballWindow.setPosition(x, y)
    }
  }, 16)
}

/**
 * The renderer's forwarded mousemove is not reliable on every Windows display
 * driver (Oray here). Poll the real cursor so the ball becomes clickable when
 * the pointer enters the visible circle, and click-through everywhere else.
 */
function startBallHoverPolling(): void {
  if (ballHoverTimer) return
  ballHoverTimer = setInterval(() => {
    if (!ballWindow || ballWindow.isDestroyed() || !ballWindow.isVisible()) {
      return
    }
    if (ballDragging) {
      // Stay interactive while dragging, including if pointerup is lost.
      applyBallIgnore(false)
      return
    }
    const inside = isCursorInsideBall()
    if (ballIgnoring === inside) {
      const cursor = screen.getCursorScreenPoint()
      debug(
        `ball hover cursor=${cursor.x},${cursor.y} bounds=${JSON.stringify(
          ballWindow.getBounds()
        )} inside=${inside}`
      )
    }
    applyBallIgnore(!inside)
  }, 50)
}

/**
 * Where the ball should open. A saved position is kept, but it is always
 * clamped into a display that currently exists: unplugging the monitor the ball
 * was dropped on must not leave it outside every work area.
 */
function resolveBallStart(settings: Settings): { x: number; y: number } {
  if (settings.ballX === null || settings.ballY === null) {
    const area = primaryWorkArea()
    return {
      x: area.x + area.width - BALL_SIZE - 24,
      y: area.y + Math.round(area.height * 0.42)
    }
  }

  const displays = screen.getAllDisplays()
  const savedDisplay =
    settings.ballDisplayId === null
      ? null
      : (displays.find(
          (display) => display.id === settings.ballDisplayId
        ) ?? null)
  const area =
    savedDisplay?.workArea ??
    screen.getDisplayNearestPoint({
      x: settings.ballX + BALL_SIZE / 2,
      y: settings.ballY + BALL_SIZE / 2
    }).workArea
  const inset = ballInset(BALL_SIZE, BALL_SIZE)
  return {
    x: Math.round(
      Math.max(
        area.x - inset.x,
        Math.min(settings.ballX, area.x + area.width - BALL_SIZE + inset.x)
      )
    ),
    y: Math.round(
      Math.max(
        area.y - inset.y,
        Math.min(settings.ballY, area.y + area.height - BALL_SIZE + inset.y)
      )
    )
  }
}

/**
 * Re-clamp a live ball after a monitor is added / removed / rescaled. Drops the
 * corrected position into settings so the next launch starts where the user
 * can actually see the ball.
 */
function clampBallToVisibleArea(settings: SettingsStore): void {
  if (!ballWindow || ballWindow.isDestroyed()) return
  const bounds = ballWindow.getBounds()
  const display = screen.getDisplayNearestPoint({
    x: bounds.x + bounds.width / 2,
    y: bounds.y + bounds.height / 2
  })
  const area = display.workArea
  const inset = ballInset(bounds.width, bounds.height)
  const x = Math.round(
    Math.max(
      area.x - inset.x,
      Math.min(bounds.x, area.x + area.width - bounds.width + inset.x)
    )
  )
  const y = Math.round(
    Math.max(
      area.y - inset.y,
      Math.min(bounds.y, area.y + area.height - bounds.height + inset.y)
    )
  )
  if (x !== bounds.x || y !== bounds.y) {
    ballWindow.setPosition(x, y)
  }
  settings.save({ ballX: x, ballY: y, ballDisplayId: display.id })
  debug(
    `ball reclamped display=${display.id} bounds=${JSON.stringify({ x, y })}`
  )
}

function createBallWindow(settings: SettingsStore): void {
  const start = resolveBallStart(settings.load())
  ballWindow = new BrowserWindow({
    width: BALL_SIZE,
    height: BALL_SIZE,
    x: start.x,
    y: start.y,
    icon: appIconPath(),
    transparent: true,
    frame: false,
    // Windows: WS_THICKFRAME is what gives frameless transparent windows
    // a rectangular native shadow. Disable it so only the CSS round shadow remains.
    thickFrame: false,
    roundedCorners: false,
    resizable: false,
    movable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: false,
    hasShadow: false,
    show: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: preloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  ballWindow.setAlwaysOnTop(true, 'screen-saver')
  ballWindow.setIgnoreMouseEvents(true, { forward: true })
  lockDownNavigation(ballWindow)
  loadWindow(ballWindow, 'ball')
  startBallHoverPolling()

  ballWindow.webContents.on('did-fail-load', (_event, code, description) => {
    debug(`ball did-fail-load ${code} ${description}`)
  })
  ballWindow.once('ready-to-show', () => {
    debug('ball ready-to-show')
    ballWindow?.showInactive()
    keepBallOnTop()
  })

  ballWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault()
      ballWindow?.hide()
    }
  })

  // Keep the tray checkbox honest even if the ball is shown / hidden by
  // something other than the tray menu.
  ballWindow.on('show', () => refreshTrayMenu())
  ballWindow.on('hide', () => refreshTrayMenu())
}

function createPanelWindow(): void {
  const win = new BrowserWindow({
    width: PANEL_WIDTH,
    height: PANEL_HEIGHT,
    show: false,
    icon: appIconPath(),
    transparent: true,
    frame: false,
    thickFrame: false,
    roundedCorners: false,
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: preloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })
  panelWindow = win
  panelReady = false

  win.setAlwaysOnTop(true, 'screen-saver')
  lockDownNavigation(win)
  win.webContents.on('did-fail-load', (_event, code, description) => {
    debug(`panel did-fail-load ${code} ${description}`)
  })
  win.once('ready-to-show', () => {
    if (win.isDestroyed() || panelWindow !== win) return
    panelReady = true
    debug('panel ready-to-show')
    if (panelOpenRequested) {
      panelOpenRequested = false
      openPanel()
    }
  })

  win.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault()
      win.hide()
    }
  })
  win.on('closed', () => {
    if (panelWindow === win) {
      panelWindow = null
      panelReady = false
      panelOpenRequested = false
    }
  })
  loadWindow(win, 'panel')
}

function positionPanel(): void {
  if (!ballWindow || !panelWindow) return
  const ball = ballWindow.getBounds()
  const area = screen.getDisplayNearestPoint({
    x: ball.x + ball.width / 2,
    y: ball.y + ball.height / 2
  }).workArea

  // The panel is laid out at 420x680, but a small or high-DPI screen can have a
  // work area shorter than that. Capping the window keeps the title bar and the
  // close button on screen; the panel body scrolls when it is squeezed.
  const { width, height } = fitPanelToWorkArea(area)

  const spaceRight = area.x + area.width - (ball.x + ball.width)
  const left =
    spaceRight >= width + 16
      ? ball.x + ball.width + 12
      : Math.max(area.x + 12, ball.x - width - 12)
  const top = Math.min(
    Math.max(area.y + 12, ball.y - 180),
    area.y + area.height - height - 12
  )

  panelWindow.setBounds({
    x: Math.round(left),
    y: Math.round(top),
    width,
    height
  })
  debug(`panel bounds ${Math.round(left)},${Math.round(top)} ${width}x${height}`)
}

function openPanel(): void {
  if (!panelWindow || panelWindow.isDestroyed()) {
    panelOpenRequested = true
    createPanelWindow()
    return
  }
  debug('openPanel')
  if (!panelReady) {
    panelOpenRequested = true
    debug('openPanel waiting for first paint')
    return
  }
  panelOpenRequested = false
  if (panelWindow.isVisible()) {
    panelWindow.focus()
    return
  }
  if (panelRevealTimer) {
    clearTimeout(panelRevealTimer)
    panelRevealTimer = null
  }
  positionPanel()
  // A transparent window can flash its default surface on the first show.
  // Present one fully transparent frame, then reveal the already-painted
  // panel; 30 ms is below perception but enough for the compositor.
  try {
    panelWindow.setOpacity(0)
  } catch {
    // Opacity is a Windows/macOS nicety; never block opening the panel.
  }
  panelWindow.show()
  panelWindow.focus()
  panelRevealTimer = setTimeout(() => {
    panelRevealTimer = null
    if (panelWindow && !panelWindow.isDestroyed()) {
      try {
        panelWindow.setOpacity(1)
      } catch {
        // ignore
      }
    }
  }, 30)
}

function closePanel(): void {
  debug('closePanel')
  panelOpenRequested = false
  if (panelRevealTimer) {
    clearTimeout(panelRevealTimer)
    panelRevealTimer = null
  }
  panelWindow?.hide()
  // Leave the next open at full opacity; openPanel starts from 0 again.
  try {
    panelWindow?.setOpacity(1)
  } catch {
    // ignore
  }
}

function togglePanel(): void {
  if (!panelWindow || panelWindow.isDestroyed()) {
    openPanel()
    return
  }
  if (panelWindow.isVisible()) closePanel()
  else openPanel()
}

function isBallVisible(): boolean {
  return Boolean(
    ballWindow && !ballWindow.isDestroyed() && ballWindow.isVisible()
  )
}

function setBallVisible(visible: boolean): boolean {
  if (!ballWindow || ballWindow.isDestroyed()) return false
  if (visible) {
    ballWindow.showInactive()
    keepBallOnTop()
  } else {
    ballWindow.hide()
  }
  refreshTrayMenu()
  debug(`ball visible=${visible}`)
  return isBallVisible()
}

function currentAppStatus(): AppStatus {
  return {
    version: app.getVersion(),
    packaged: app.isPackaged,
    loginItemEnabled: loginItem?.isEnabled() ?? false,
    trayCreated: Boolean(tray),
    ballVisible: isBallVisible(),
    panelVisible: Boolean(
      panelWindow && !panelWindow.isDestroyed() && panelWindow.isVisible()
    ),
    updateStatus: updateResult?.status ?? 'idle',
    latestVersion: updateResult?.latestVersion ?? null,
    updateFeedConfigured: Boolean(UPDATE_FEED_URL),
    lastUpdateCheck: updateResult?.checkedAt ?? null,
    gpuFallbackNotice
  }
}

function updateAvailable(): boolean {
  return updateResult?.status === 'available' && Boolean(updateResult.downloadUrl)
}

function openUpdateDownload(): void {
  const url = updateResult?.downloadUrl
  if (!url) return
  void shell.openExternal(url).catch((error) => {
    debug(`open update download failed: ${String(error)}`)
  })
}

async function promptUpdate(result: UpdateCheckResult): Promise<void> {
  if (
    (!app.isPackaged && process.env.DDLORB_UPDATE_NO_DIALOG === '1') ||
    !result.latestVersion
  ) {
    return
  }
  const detail = [result.notes, result.downloadUrl]
    .filter((value): value is string => Boolean(value))
    .join('\n\n')
  const response = await dialog.showMessageBox({
    type: 'info',
    title: 'DDLORB 有新版本',
    message: `发现新版本 v${result.latestVersion}，当前 v${result.currentVersion}。`,
    detail,
    buttons: ['去下载', '稍后'],
    defaultId: 0,
    cancelId: 1,
    noLink: true
  })
  if (response.response === 0) openUpdateDownload()
}

async function runUpdateCheck(
  manual: boolean,
  prompt: boolean
): Promise<UpdateCheckResult> {
  const currentVersion = app.getVersion()
  let result: UpdateCheckResult
  if (!UPDATE_FEED_URL) {
    result = {
      status: 'disabled',
      currentVersion,
      latestVersion: null,
      downloadUrl: null,
      notes: null,
      error: null,
      checkedAt: new Date().toISOString(),
      feedConfigured: false
    }
  } else {
    result = await checkUpdateFeed({
      feedUrl: UPDATE_FEED_URL,
      currentVersion
    })
  }

  updateResult = result
  const state = updateStateStore?.load()
  updateStateStore?.save({
    promptedVersion: state?.promptedVersion ?? null,
    lastCheckAt: result.checkedAt
  })
  refreshTrayMenu()
  debug(
    `update check status=${result.status} latest=${result.latestVersion ?? '-'} manual=${manual}`
  )

  if (!prompt) return result

  if (result.status === 'available' && result.latestVersion) {
    const alreadyPrompted = state?.promptedVersion === result.latestVersion
    if (manual || !alreadyPrompted) {
      await promptUpdate(result)
      updateStateStore?.save({
        promptedVersion: result.latestVersion,
        lastCheckAt: result.checkedAt
      })
    }
    return result
  }

  if (
    manual &&
    (app.isPackaged || process.env.DDLORB_UPDATE_NO_DIALOG !== '1')
  ) {
    const message =
      result.status === 'disabled'
        ? '还没有配置更新源。'
        : result.status === 'error'
          ? `检查更新失败：${result.error ?? '未知错误'}`
          : `已经是最新版本 v${result.currentVersion}。`
    await dialog.showMessageBox({
      type: result.status === 'error' ? 'error' : 'info',
      title: 'DDLORB 检查更新',
      message,
      buttons: ['好'],
      noLink: true
    })
  }
  return result
}

/**
 * Where the .lnk goes. The env override exists for the CDP screenshot check so
 * it can exercise the real PowerShell path without touching the real desktop.
 */
function shortcutDirectory(): string {
  return (
    (!app.isPackaged && process.env.DDLORB_SHORTCUT_TEST_DIR) ||
    app.getPath('desktop')
  )
}

const execFileAsync = promisify(execFile)

/**
 * v0.2.1: this used to be `spawnSync(..., timeout: 15000)` on the IPC thread,
 * which froze the whole main process (and the panel with it) while PowerShell
 * started. `execFile` keeps the event loop free; the IPC handler is async and
 * the renderer already shows a busy / result message.
 */
async function createDesktopShortcut(): Promise<boolean> {
  try {
    const target = process.execPath
    const packaged = app.isPackaged
    const args = packaged
      ? ''
      : [
          `"${app.getAppPath()}"`,
          '--disable-gpu',
          '--no-sandbox',
          `--ddlorb-user-data="${app.getPath('userData')}"`
        ].join(' ')
    const cwd = packaged ? dirname(target) : app.getAppPath()
    const shortcutPath = join(shortcutDirectory(), 'DDLORB.lnk')
    const iconPath = shortcutIconPath()

    // WScript.Shell writes IconLocation reliably. Electron's
    // shell.writeShortcutLink can create a .lnk with an empty icon on some
    // Windows shells, which falls back to the square exe icon.
    const script = `
$ws = New-Object -ComObject WScript.Shell
$s = $ws.CreateShortcut($env:DDLORB_SHORTCUT_PATH)
$s.TargetPath = $env:DDLORB_SHORTCUT_TARGET
$s.Arguments = $env:DDLORB_SHORTCUT_ARGS
$s.WorkingDirectory = $env:DDLORB_SHORTCUT_CWD
$s.Description = 'DDLORB'
$s.IconLocation = $env:DDLORB_SHORTCUT_ICON
$s.Save()
`
    const encoded = Buffer.from(script, 'utf16le').toString('base64')
    let ok = false
    let detail = ''
    try {
      await execFileAsync(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
        {
          env: {
            ...process.env,
            DDLORB_SHORTCUT_PATH: shortcutPath,
            DDLORB_SHORTCUT_TARGET: target,
            DDLORB_SHORTCUT_ARGS: args,
            DDLORB_SHORTCUT_CWD: cwd,
            DDLORB_SHORTCUT_ICON: `${iconPath},0`
          },
          windowsHide: true,
          timeout: 5000,
          maxBuffer: 1024 * 1024
        }
      )
      ok = existsSync(shortcutPath)
    } catch (error) {
      const failure = error as {
        code?: unknown
        killed?: boolean
        stderr?: unknown
        message?: string
      }
      detail = `code=${String(failure.code)} killed=${Boolean(
        failure.killed
      )} stderr=${String(failure.stderr ?? failure.message ?? '').slice(
        0,
        800
      )}`
    }
    debug(
      `desktop shortcut powershell ok=${ok} ${detail} path=${shortcutPath} icon=${iconPath}`
    )
    if (ok) return true

    // Fallback for environments where PowerShell is unavailable.
    const tempShortcut = join(app.getPath('userData'), 'DDLORB-shortcut.lnk')
    try {
      const created = shell.writeShortcutLink(tempShortcut, 'create', {
        target,
        args,
        cwd,
        description: 'DDLORB',
        icon: iconPath,
        iconIndex: 0
      })
      if (created && existsSync(tempShortcut)) {
        copyFileSync(tempShortcut, shortcutPath)
        unlinkSync(tempShortcut)
        debug(`desktop shortcut fallback path=${shortcutPath}`)
        return existsSync(shortcutPath)
      }
    } catch (error) {
      debug(`desktop shortcut fallback failed: ${String(error)}`)
    }
    return false
  } catch (error) {
    debug(`desktop shortcut failed: ${String(error)}`)
    return false
  }
}

function trayTemplate(): MenuItemConstructorOptions[] {
  const model = buildTrayMenuModel({
    packaged: app.isPackaged,
    loginItemEnabled: loginItem?.isEnabled() ?? false,
    ballVisible: isBallVisible()
  })

  const items: MenuItemConstructorOptions[] = [
    {
      label: model.openPanel,
      click: () => openPanel()
    },
    {
      label: model.ball.label,
      type: 'checkbox',
      checked: model.ball.checked,
      click: (item) => {
        setBallVisible(item.checked)
      }
    },
    { type: 'separator' },
    {
      label: model.loginItem.label,
      type: 'checkbox',
      checked: model.loginItem.checked,
      click: (item) => {
        if (!loginItem) {
          refreshTrayMenu()
          return
        }
        // Read back from the OS: a failed registry write must leave the
        // checkbox showing the real state, not the requested one.
        const actual = loginItem.setEnabled(item.checked)
        debug(`login item requested=${item.checked} actual=${actual}`)
        refreshTrayMenu()
      }
    },
    { type: 'separator' },
    {
      label: '检查更新…',
      click: () => {
        void runUpdateCheck(true, true).catch((error) => {
          debug(`manual update check failed: ${String(error)}`)
        })
      }
    }
  ]

  if (updateAvailable() && updateResult?.latestVersion) {
    items.unshift({
      label: `发现新版本 v${updateResult.latestVersion}（去下载）`,
      click: () => openUpdateDownload()
    })
    items.splice(1, 0, { type: 'separator' })
  }

  items.push(
    { type: 'separator' },
    {
      label: '关于 DDLORB',
      click: () => {
        void dialog.showMessageBox({
          type: 'info',
          title: '关于 DDLORB',
          message: 'DDLORB',
          detail: `v${app.getVersion()}`,
          buttons: ['好'],
          noLink: true
        })
      }
    },
    {
      label: model.quit,
      click: () => {
        isQuitting = true
        app.quit()
      }
    }
  )
  return items
}

function refreshTrayMenu(): void {
  if (!tray) return
  try {
    tray.setToolTip(
      updateAvailable() && updateResult?.latestVersion
        ? `DDLORB · 新版本 v${updateResult.latestVersion}`
        : 'DDLORB'
    )
    tray.setContextMenu(Menu.buildFromTemplate(trayTemplate()))
  } catch (error) {
    // A bad menu rebuild must not affect the panel or the ball either.
    debug(`tray menu refresh failed: ${String(error)}`)
  }
}

/**
 * Right-clicking the ball opens this native menu. The ring itself is
 * click-through whenever the pointer is outside it; the hover poll makes the
 * window interactive before the right button goes down, so this event is
 * delivered only for the visible orb area.
 */
function showBallContextMenu(): void {
  if (!ballWindow || ballWindow.isDestroyed()) return
  debug('ball context menu requested')
  const menu = Menu.buildFromTemplate([
    {
      label: '隐藏悬浮球',
      click: () => {
        setBallVisible(false)
      }
    },
    {
      label: '打开面板',
      click: () => openPanel()
    },
    { type: 'separator' },
    {
      label: '退出 DDLORB',
      click: () => {
        isQuitting = true
        app.quit()
      }
    }
  ])
  menu.popup({ window: ballWindow })
}

function broadcastTasks(
  source: WebContents | null,
  data: BoardData
): void {
  // The sender already has this state. Echoing it back would trigger another
  // save in the renderer and can loop when both windows are open.
  for (const win of [ballWindow, panelWindow]) {
    if (!win || win.isDestroyed()) continue
    if (source && win.webContents.id === source.id) continue
    win.webContents.send('tasks:changed', data)
  }
}

let lastTaskNoticeJson = 'null'

/** Tell the panel when a storage warning appears (or disappears after a save). */
function publishTaskNotice(notice: DataNotice | null): void {
  const json = JSON.stringify(notice)
  if (json === lastTaskNoticeJson) return
  lastTaskNoticeJson = json
  if (!panelWindow || panelWindow.isDestroyed()) return
  panelWindow.webContents.send('tasks:notice-changed', notice)
}

/** v0.2 §3.7-B: the ball icon lives in userData as `orb.<ext>`. */
const ORB_MAX_BYTES = 8 * 1024 * 1024
const ORB_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp']
const ORB_FILE_PATTERN = /^orb\.(png|jpg|jpeg|webp)$/i
const ORB_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp'
}

function orbDirectory(): string {
  return app.getPath('userData')
}

/**
 * Cuts away fully transparent margins so the artwork, not the canvas, fills the
 * circle at zoom 1. Without this a picture with padding could be panned right
 * out of the ball, which reads as the crop being wrong.
 *
 * Returns null when there is nothing to trim (opaque photos, already tight
 * images, or anything too large to scan quickly).
 */
function trimTransparentMargins(image: NativeImage): NativeImage | null {
  const size = image.getSize()
  if (size.width * size.height > 16_000_000) return null

  const bitmap = image.toBitmap()
  if (bitmap.length < size.width * size.height * 4) return null

  let minX = size.width
  let minY = size.height
  let maxX = -1
  let maxY = -1
  for (let y = 0; y < size.height; y++) {
    const row = y * size.width * 4
    for (let x = 0; x < size.width; x++) {
      if (bitmap[row + x * 4 + 3] > 8) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }

  if (maxX < 0) return null
  const fullWidth = maxX - minX + 1
  const fullHeight = maxY - minY + 1
  const alreadyTight =
    minX === 0 && minY === 0 && fullWidth === size.width && fullHeight === size.height
  if (alreadyTight) return null

  return image.crop({ x: minX, y: minY, width: fullWidth, height: fullHeight })
}

function orbFile(name: string | null): string | null {
  if (!name || !ORB_FILE_PATTERN.test(name)) return null
  return join(orbDirectory(), name)
}

function clearOrbFiles(keep: string | null = null): void {
  let names: string[] = []
  try {
    names = readdirSync(orbDirectory())
  } catch {
    return
  }
  for (const name of names) {
    if (!ORB_FILE_PATTERN.test(name)) continue
    if (keep && name === keep) continue
    try {
      unlinkSync(join(orbDirectory(), name))
    } catch {
      // A locked stale file is harmless; the new one uses a different name.
    }
  }
}

/** Reads the current orb into a data URL; the renderer never sees a path. */
function orbDataUrl(settings: Settings): string | null {
  const file = orbFile(settings.orbImage)
  if (!file || !existsSync(file)) return null
  try {
    const ext = extname(file).slice(1).toLowerCase()
    const mime = ORB_MIME[ext] ?? 'image/png'
    return `data:${mime};base64,${readFileSync(file).toString('base64')}`
  } catch {
    return null
  }
}

function broadcastSettings(data: Settings): void {
  for (const win of [ballWindow, panelWindow]) {
    if (!win || win.isDestroyed()) continue
    win.webContents.send('settings:changed', data)
  }
}

/** The orb file can change while its `orb.<ext>` name stays the same. */
function broadcastOrbChanged(): void {
  for (const win of [ballWindow, panelWindow]) {
    if (!win || win.isDestroyed()) continue
    win.webContents.send('orb:changed')
  }
}

function registerIpc(store: TaskStore, settings: SettingsStore): void {
  ipcMain.handle('tasks:get', (event) => {
    const { board, changed } = store.archiveDue()
    if (changed) broadcastTasks(event.sender, board)
    publishTaskNotice(store.notice())
    return board
  })

  // Storage warnings (quarantined file / skipped sections) for the panel. The
  // store computes them on load, so this is safe to call before tasks:get.
  ipcMain.handle('tasks:notice', () => store.notice())

  ipcMain.handle('tasks:save', (event, input: unknown) => {
    const board = store.saveAndArchive(input)
    broadcastTasks(event.sender, board)
    publishTaskNotice(null)
    return board
  })

  ipcMain.handle('settings:get', () => settings.load())

  ipcMain.handle('settings:save', (_event, patch: unknown) => {
    // orbImage is owned by the orb import/reset handlers; a generic settings
    // patch must not point it at an arbitrary name.
    const safePatch =
      patch && typeof patch === 'object' && !Array.isArray(patch)
        ? { ...(patch as Record<string, unknown>) }
        : patch
    if (safePatch && typeof safePatch === 'object') {
      delete (safePatch as Record<string, unknown>).orbImage
    }
    const saved = settings.save(safePatch)
    debug('settings saved')
    broadcastSettings(saved)
    return saved
  })

  ipcMain.handle('orb:get', () => orbDataUrl(settings.load()))

  ipcMain.handle('orb:pick', async (event) => {
    let file: string | null = null
    if (!app.isPackaged && process.env.DDLORB_ORB_TEST_FILE) {
      // Test hook: lets the CDP smoke pick a file without a native dialog.
      file = process.env.DDLORB_ORB_TEST_FILE
    } else {
      const parent = BrowserWindow.fromWebContents(event.sender) ?? panelWindow
      const options = {
        title: '选择悬浮球图标',
        properties: ['openFile' as const],
        filters: [
          { name: '图片', extensions: ORB_EXTENSIONS }
        ]
      }
      const result = parent
        ? await dialog.showOpenDialog(parent, options)
        : await dialog.showOpenDialog(options)
      if (result.canceled || !result.filePaths[0]) {
        return { ok: false, reason: 'cancelled' as const }
      }
      file = result.filePaths[0]
    }
    if (!file) return { ok: false, reason: 'cancelled' as const }

    const ext = extname(file).slice(1).toLowerCase()
    if (!ORB_EXTENSIONS.includes(ext)) {
      return { ok: false, reason: 'unsupported' as const }
    }

    let size = 0
    try {
      size = statSync(file).size
    } catch {
      return { ok: false, reason: 'failed' as const }
    }
    if (size > ORB_MAX_BYTES) {
      return {
        ok: false,
        reason: 'too-large' as const,
        size,
        max: ORB_MAX_BYTES
      }
    }

    let temp: string | null = null
    try {
      // Trim transparent padding so zoom 1 already fills the circle; otherwise
      // the artwork can be panned completely out of the ball.
      const source = nativeImage.createFromPath(file)
      if (source.isEmpty()) return { ok: false, reason: 'failed' as const }
      const trimmed = trimTransparentMargins(source)

      let name = `orb.${ext}`
      temp = join(orbDirectory(), `orb.upload-${Date.now()}.tmp`)
      if (trimmed) {
        name = 'orb.png'
        writeFileSync(temp, trimmed.toPNG())
        const from = source.getSize()
        const to = trimmed.getSize()
        debug(`orb trimmed ${from.width}x${from.height} -> ${to.width}x${to.height}`)
      } else {
        copyFileSync(file, temp)
      }
      renameSync(temp, join(orbDirectory(), name))
      const saved = settings.save({
        orbImage: name,
        orbZoom: 1,
        orbX: 0,
        orbY: 0
      })
      // Only retire the previous picture after the new file is in place and
      // the pointer to it has been persisted. If the rename or settings write
      // fails, the old setting still refers to an existing file.
      clearOrbFiles(name)
      broadcastSettings(saved)
      broadcastOrbChanged()
      debug(`orb imported ${name} ${size} bytes`)
      return { ok: true as const, settings: saved }
    } catch (error) {
      debug(`orb import failed: ${String(error)}`)
      return { ok: false, reason: 'failed' as const }
    } finally {
      try {
        for (const name of readdirSync(orbDirectory())) {
          if (!name.startsWith('orb.upload-') || !name.endsWith('.tmp')) continue
          unlinkSync(join(orbDirectory(), name))
        }
      } catch {
        // Stale temp files are harmless; the next import tries again.
      }
    }
  })

  ipcMain.handle('orb:reset', () => {
    clearOrbFiles()
    const saved = settings.save({
      orbImage: null,
      orbZoom: 1,
      orbX: 0,
      orbY: 0
    })
    broadcastSettings(saved)
    broadcastOrbChanged()
    debug('orb reset to default')
    return saved
  })

  ipcMain.on('ball:set-ignore', (_event, ignore: boolean) => {
    applyBallIgnore(Boolean(ignore))
  })

  ipcMain.on('ball:show-menu', (event) => {
    if (
      !ballWindow ||
      ballWindow.isDestroyed() ||
      event.sender.id !== ballWindow.webContents.id
    ) {
      return
    }
    showBallContextMenu()
  })

  ipcMain.on('panel:open', () => openPanel())
  ipcMain.on('panel:close', () => closePanel())
  ipcMain.on('panel:toggle', () => togglePanel())

  ipcMain.on('ball:drag-start', () => {
    if (!ballWindow) return
    // Read the real cursor in the main process; renderer screenX/screenY are
    // unreliable on Oray and can be wrong at non-100% DPI.
    const point = screen.getCursorScreenPoint()
    dragOrigin = point
    dragWindowOrigin = ballWindow.getBounds()
    dragMoved = false
    dragLastPosition = null
    ballDragging = true
    if (ballDragWatchdog) clearTimeout(ballDragWatchdog)
    ballDragWatchdog = setTimeout(() => {
      if (!ballDragging) return
      stopBallDragLoop()
      ballDragging = false
      dragOrigin = null
      dragWindowOrigin = null
      dragLastPosition = null
      applyBallIgnore(!isCursorInsideBall())
      debug('ball drag watchdog reset')
    }, 10_000)
    startBallDragLoop()
    debug(
      `ball drag-start cursor=${point.x},${point.y} bounds=${JSON.stringify(dragWindowOrigin)}`
    )
    applyBallIgnore(false)
  })

  ipcMain.handle('ball:drag-end', () => {
    if (!ballWindow) return false
    if (ballDragWatchdog) {
      clearTimeout(ballDragWatchdog)
      ballDragWatchdog = null
    }
    stopBallDragLoop()
    const moved = dragMoved

    if (!moved) {
      ballDragging = false
      dragOrigin = null
      dragWindowOrigin = null
      dragLastPosition = null
      const inside = isCursorInsideBall()
      applyBallIgnore(!inside)
      debug(`ball drag-end moved=false inside=${inside} (no snap)`)
      return false
    }

    const cursor = screen.getCursorScreenPoint()
    const area = screen.getDisplayNearestPoint(cursor).workArea
    const bounds = ballWindow.getBounds()
    const inset = ballInset(bounds.width, bounds.height)
    const minX = area.x - inset.x
    const maxX = area.x + area.width - bounds.width + inset.x
    // Snap flush so the visible orb (not just its transparent window) reaches
    // the edge. The previous 14px margin was the invisible wall.
    let x = Math.max(minX, Math.min(bounds.x, maxX))
    if (Math.abs(x - minX) < 32) x = minX
    if (Math.abs(maxX - x) < 32) x = maxX
    const minY = area.y - inset.y
    const maxY = area.y + area.height - bounds.height + inset.y
    const y = Math.min(Math.max(minY, bounds.y), maxY)
    ballWindow.setPosition(Math.round(x), Math.round(y))
    // Persist the drop position (and its display) so a restart puts the ball
    // back where the user left it. The startup path re-clamps it to whatever
    // displays still exist.
    const display = screen.getDisplayNearestPoint(cursor)
    settings.save({
      ballX: Math.round(x),
      ballY: Math.round(y),
      ballDisplayId: display.id
    })
    ballDragging = false
    dragOrigin = null
    dragWindowOrigin = null
    dragLastPosition = null
    // Re-evaluate after the snap: if the pointer is still over the ball it
    // must become clickable immediately, not stay click-through until the
    // next 50 ms poll.
    const inside = isCursorInsideBall()
    applyBallIgnore(!inside)
    debug(`ball drag-end moved=${moved} inside=${inside}`)
    return moved
  })

  ipcMain.handle('app:status', () => currentAppStatus())

  ipcMain.handle('app:login-item:set', (_event, input: unknown) => {
    if (!loginItem) return false
    const enabled = Boolean(input)
    const actual = loginItem.setEnabled(enabled)
    debug(`login item ipc requested=${enabled} actual=${actual}`)
    refreshTrayMenu()
    return actual
  })

  ipcMain.handle('app:ball:set-visible', (_event, input: unknown) =>
    setBallVisible(Boolean(input))
  )

  ipcMain.handle('app:desktop-shortcut:create', async () =>
    createDesktopShortcut()
  )

  ipcMain.handle('app:update:check', () => runUpdateCheck(false, false))

  ipcMain.on('app:quit', () => {
    isQuitting = true
    app.quit()
  })
}

function appIconPath(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'icon.png')
    : join(app.getAppPath(), 'resources', 'icon.png')
}

function shortcutIconPath(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'icon-round.ico')
    : join(app.getAppPath(), 'resources', 'icon-round.ico')
}

function createTray(): void {
  try {
    const icon = nativeImage.createFromDataURL(
      `data:image/png;base64,${TRAY_ICON}`
    )
    tray = new Tray(icon)
    debug(`tray icon=ring empty=${icon.isEmpty()}`)
    tray.setToolTip('DDLORB')
    tray.setContextMenu(Menu.buildFromTemplate(trayTemplate()))
    tray.on('click', () => openPanel())
    log('tray created')
  } catch (error) {
    // A missing tray icon (or a shell that refuses one) must never take down
    // the panel or the ball.
    try {
      tray?.destroy()
    } catch {
      // ignore
    }
    tray = null
    debug(`tray failed: ${String(error)}`)
  }
}


app.whenReady().then(() => {
  if (!hasLock) {
    debug('secondary instance; quitting')
    app.quit()
    return
  }
  log(
    `app ready v${app.getVersion()} packaged=${app.isPackaged} electron=${process.versions.electron}`
  )
  loginItem = createLoginItemController(
    {
      get: (options) => app.getLoginItemSettings(options).openAtLogin,
      set: (enabled, options) => {
        app.setLoginItemSettings({
          ...options,
          openAtLogin: enabled,
          // Windows: also flip the StartupApproved entry so Task Manager /
          // Settings show the same state. Defaults to true; pass it explicitly
          // so removal is unambiguous.
          enabled,
          // Keep dev and packaged entries separate in HKCU\...\Run.
          name: APP_USER_MODEL_ID
        })
      }
    },
    {
      packaged: app.isPackaged,
      execPath: process.execPath,
      appPath: app.getAppPath(),
      userDataDir: app.getPath('userData')
    },
    debug
  )
  // Read-only at startup: "default off" means the app never writes the login
  // item unless the user toggles it in the tray.
  debug(
    `login item enabled=${loginItem.isEnabled()} packaged=${app.isPackaged}`
  )
  const dataDir = join(app.getPath('userData'), 'data')
  updateStateStore = createUpdateStateStore(dataDir)
  const store = createTaskStore(dataDir)
  debug(`settings store ${settingsStore.file}`)
  // A settings entry without its file (manually deleted, failed copy) would
  // otherwise leave the UI claiming a custom orb that cannot be rendered.
  const initialSettings = settingsStore.load()
  if (initialSettings.orbImage) {
    const file = orbFile(initialSettings.orbImage)
    if (!file || !existsSync(file)) {
      settingsStore.save({
        orbImage: null,
        orbZoom: 1,
        orbX: 0,
        orbY: 0
      })
      debug(`orb file missing, reset to default: ${initialSettings.orbImage}`)
    }
  }
  debug(`task store ${store.file}`)
  try {
    const startupArchive = store.archiveDue()
    debug(
      `startup archive changed=${startupArchive.changed} archived=${startupArchive.board.archived.length}`
    )
  } catch (error) {
    debug(`startup archive failed: ${String(error)}`)
  }
  registerIpc(store, settingsStore)

  createBallWindow(settingsStore)
  try {
    createTray()
  } catch (error) {
    // A missing tray icon must not take down the ball or the panel.
    debug(`tray failed: ${String(error)}`)
  }
  log('windows + tray created')
  if (gpuProbePending) {
    // This launch reached the end of startup with GPU acceleration enabled, so
    // the next launch should try it again rather than falling back.
    gpuProbePending = false
    try {
      unlinkSync(gpuFallbackMarker)
    } catch {
      // ignore
    }
    debug('hardware acceleration startup probe succeeded')
  }

  // Unplugging a monitor must not strand the ball off-screen. Re-clamp (and
  // persist) whenever the display topology changes.
  screen.on('display-removed', () => clampBallToVisibleArea(settingsStore))
  screen.on('display-added', () => clampBallToVisibleArea(settingsStore))
  screen.on('display-metrics-changed', () =>
    clampBallToVisibleArea(settingsStore)
  )

  // Advisory update check: startup (after the windows settle) + once a day.
  // Nothing is downloaded or executed; the prompt only opens a download URL.
  if (UPDATE_FEED_URL) {
    updateInitialTimer = setTimeout(() => {
      updateInitialTimer = null
      void runUpdateCheck(false, true).catch((error) => {
        debug(`update check failed: ${String(error)}`)
      })
    }, 10_000)
    updateTimer = setInterval(() => {
      void runUpdateCheck(false, true).catch((error) => {
        debug(`update check failed: ${String(error)}`)
      })
    }, 24 * 60 * 60 * 1000)
  }

  archiveTimer = setInterval(() => {
    try {
      const { board, changed } = store.archiveDue()
      if (changed) {
        debug(`auto archive archived=${board.archived.length}`)
        broadcastTasks(null, board)
      }
      // A runtime quarantine changes no task data, yet it must still reach
      // the panel instead of staying in main-process memory forever.
      publishTaskNotice(store.notice())
    } catch (error) {
      debug(`auto archive failed: ${String(error)}`)
    }
  }, 60_000)

  app.on('activate', () => {
    openPanel()
  })

})

app.on('window-all-closed', () => {
  // Tray app: keep running until explicitly quit.
})

app.on('before-quit', (event) => {
  log('before-quit')
  isQuitting = true
  if (ballHoverTimer) {
    clearInterval(ballHoverTimer)
    ballHoverTimer = null
  }
  if (ballDragTimer) {
    clearInterval(ballDragTimer)
    ballDragTimer = null
  }
  if (archiveTimer) {
    clearInterval(archiveTimer)
    archiveTimer = null
  }
  if (ballDragWatchdog) {
    clearTimeout(ballDragWatchdog)
    ballDragWatchdog = null
  }
  if (panelRevealTimer) {
    clearTimeout(panelRevealTimer)
    panelRevealTimer = null
  }
  if (updateTimer) {
    clearInterval(updateTimer)
    updateTimer = null
  }
  if (updateInitialTimer) {
    clearTimeout(updateInitialTimer)
    updateInitialTimer = null
  }

  if (allowQuit) return
  const panelContents =
    panelWindow && !panelWindow.isDestroyed()
      ? panelWindow.webContents
      : null
  if (!panelContents || panelContents.isDestroyed()) {
    allowQuit = true
    return
  }

  // Give the renderer a chance to commit inline edits and flush its 180ms
  // debounced board save. Never hold shutdown hostage: cap the wait.
  event.preventDefault()
  if (quitFlushStarted) return
  quitFlushStarted = true
  let finished = false
  const finishQuit = (): void => {
    if (finished) return
    finished = true
    if (quitFlushTimer) {
      clearTimeout(quitFlushTimer)
      quitFlushTimer = null
    }
    allowQuit = true
    app.quit()
  }
  ipcMain.once('tasks:flush-done', finishQuit)
  quitFlushTimer = setTimeout(() => {
    log('flush before quit timed out')
    finishQuit()
  }, 1200)
  try {
    panelContents.send('tasks:flush-request')
  } catch {
    finishQuit()
  }
})

app.on('quit', () => {
  log('quit')
})
