import { spawn } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  unlinkSync,
  writeFileSync
} from 'node:fs'
import { join } from 'node:path'

// Start the built app without attaching it to the current console.
// On this machine Electron crashes when its stdio is inherited from the
// DSH / remote terminal; a detached child with NUL stdio starts normally.
const root = process.cwd()
const electron = join(root, 'node_modules', 'electron', 'dist', 'electron.exe')
if (!existsSync(electron)) {
  console.error(`electron.exe not found: ${electron}`)
  process.exit(1)
}

const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE
env.DDLORB_DEV = '1'
const args = [
  process.env.DDLORB_ENTRY || '.',
  '--disable-gpu',
  // Electron cannot start its Chromium sandbox inside this stripped dev
  // environment (it exits silently before our main process runs). This flag
  // is for `pnpm start` only; packaged builds keep the renderer sandbox on.
  '--no-sandbox',
  '--disable-crash-reporter',
  '--disable-breakpad'
]
// Keep dev data separate from the packaged app; a stale instance holding the
// same profile/lock would otherwise make a new launch quit immediately.
function isWritableDirectory(path) {
  const probe = join(path, `.write-test-${process.pid}`)
  try {
    mkdirSync(path, { recursive: true })
    writeFileSync(probe, 'ok', 'utf8')
    unlinkSync(probe)
    return true
  } catch {
    try {
      unlinkSync(probe)
    } catch {
      // probe was never created
    }
    return false
  }
}

const preferredUserData =
  process.env.DDLORB_USER_DATA ||
  join(process.env.APPDATA || root, 'DDLORB-dev')
// Running from the DSH workspace-write sandbox cannot write %APPDATA%. Fall
// back to a workspace path so settings / tasks still persist locally.
const userData =
  process.env.DDLORB_USER_DATA || isWritableDirectory(preferredUserData)
    ? preferredUserData
    : join(root, '.tmp', 'dev-userdata')
if (userData !== preferredUserData) {
  console.log(`userData fallback: ${userData}`)
}
mkdirSync(userData, { recursive: true })
env.DDLORB_USER_DATA = userData
if (process.env.DDLORB_DEBUG_PORT) {
  args.push(`--remote-debugging-port=${process.env.DDLORB_DEBUG_PORT}`)
}

const child = spawn(electron, args, {
  cwd: root,
  detached: true,
  stdio: 'ignore',
  env
})
child.unref()
console.log(`DDLORB started (pid ${child.pid}) userData=${userData}`)
