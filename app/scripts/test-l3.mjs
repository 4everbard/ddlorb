import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const {
  createLoginItemController,
  loginItemLabel,
  loginItemOptions
} = require('../.tmp/store-test/main/login-item.js')
const { buildTrayMenuModel } = require('../.tmp/store-test/main/tray-state.js')

// 1. Packaged builds register the app executable with no extra arguments.
const packagedTarget = {
  packaged: true,
  execPath: 'C:\\Apps\\MIKUBOARD\\MIKUBOARD.exe',
  appPath: 'C:\\Apps\\MIKUBOARD\\resources\\app.asar',
  userDataDir: 'C:\\Users\\me\\AppData\\Roaming\\MIKUBOARD'
}
assert.deepEqual(loginItemOptions(packagedTarget), {
  path: packagedTarget.execPath,
  args: []
})

// 2. Dev builds register electron.exe + app path + GPU-off switches + the
//    exact dev profile, because a login-item launch has no environment.
const devTarget = {
  packaged: false,
  execPath: 'C:\\repo\\node_modules\\electron\\dist\\electron.exe',
  appPath: 'C:\\repo',
  userDataDir: 'C:\\repo\\.tmp\\dev-userdata'
}
const devOptions = loginItemOptions(devTarget)
assert.equal(devOptions.path, devTarget.execPath)
assert.equal(devOptions.args[0], devTarget.appPath)
for (const flag of ['--disable-gpu', '--no-sandbox']) {
  assert.ok(devOptions.args.includes(flag), `missing ${flag}`)
}
assert.ok(
  devOptions.args.includes(
    `--mikuboard-user-data=${devTarget.userDataDir}`
  )
)
assert.ok(
  devOptions.args.length <= 4,
  'dev Run value must stay short for Windows startup handling'
)

// 3. Default is off, and the app never writes until setEnabled is called.
let stored = false
const calls = []
const adapter = {
  get: (options) => {
    calls.push(['get', options])
    return stored
  },
  set: (enabled, options) => {
    calls.push(['set', enabled, options])
    stored = enabled
  }
}
const controller = createLoginItemController(adapter, packagedTarget)
assert.equal(controller.isEnabled(), false)
assert.equal(calls.filter((call) => call[0] === 'set').length, 0)
assert.equal(controller.setEnabled(true), true)
assert.equal(controller.setEnabled(true), true)
assert.equal(controller.setEnabled(false), false)
assert.equal(stored, false)
assert.deepEqual(controller.options, loginItemOptions(packagedTarget))

// 4. A failed OS read is treated as "off" and never throws.
const logs = []
const brokenRead = createLoginItemController(
  {
    get: () => {
      throw new Error('registry denied')
    },
    set: () => {}
  },
  packagedTarget,
  (message) => logs.push(message)
)
assert.equal(brokenRead.isEnabled(), false)
assert.ok(logs.some((message) => message.includes('read failed')))

// 5. A failed write reports the state actually stored by the OS.
logs.length = 0
const brokenWrite = createLoginItemController(
  {
    get: () => false,
    set: () => {
      throw new Error('denied')
    }
  },
  packagedTarget,
  (message) => logs.push(message)
)
assert.equal(brokenWrite.setEnabled(true), false)
assert.ok(logs.some((message) => message.includes('write failed')))

// 5b. A silently ignored write (restricted token / policy) must report the
//     actual OS state and log the mismatch.
logs.length = 0
const silent = createLoginItemController(
  {
    get: () => false,
    set: () => {}
  },
  packagedTarget,
  (message) => logs.push(message)
)
assert.equal(silent.setEnabled(true), false)
assert.ok(logs.some((message) => message.includes('did not change')))

// 6. Labels distinguish packaged and dev.
assert.equal(loginItemLabel(true), '开机自启')
assert.equal(loginItemLabel(false), '开机自启（dev）')
assert.equal(controller.label, '开机自启')

// 7. Tray model drives labels and checked flags without a real Tray.
assert.deepEqual(
  buildTrayMenuModel({
    packaged: true,
    loginItemEnabled: true,
    ballVisible: true
  }),
  {
    openPanel: '打开面板',
    ball: { label: '显示悬浮球', checked: true },
    loginItem: { label: '开机自启', checked: true },
    quit: '退出 DDLORB'
  }
)
const devMenu = buildTrayMenuModel({
  packaged: false,
  loginItemEnabled: false,
  ballVisible: false
})
assert.equal(devMenu.ball.checked, false)
assert.equal(devMenu.loginItem.checked, false)
assert.equal(devMenu.loginItem.label, '开机自启（dev）')

console.log('l3 tests passed')
