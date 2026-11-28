/**
 * Login item ("开机自启") wiring.
 *
 * Electron exposes the OS login item through `app.getLoginItemSettings` /
 * `app.setLoginItemSettings`. On Windows that API writes only the current
 * user's `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` key, so it needs
 * no administrator rights.
 *
 * - The app never writes this setting at startup; it only reads it. Enabling is
 *   an explicit opt-in from the tray menu.
 * - Packaged builds register `MIKUBOARD.exe` with no extra arguments.
 * - Dev builds register `electron.exe` with the app path, the GPU-off switches
 *   this machine needs, and an explicit user-data directory so the autostarted
 *   dev instance opens the same profile.
 *
 * The Electron calls are injected so the option builder and state transitions
 * can be unit-tested without touching the real registry.
 */

export type LoginItemTarget = {
  packaged: boolean
  execPath: string
  appPath: string
  userDataDir: string
}

export type LoginItemOptions = {
  path: string
  args: string[]
}

export type LoginItemAdapter = {
  get: (options: LoginItemOptions) => boolean
  set: (enabled: boolean, options: LoginItemOptions) => void
}

export type LoginItemController = {
  readonly options: LoginItemOptions
  readonly label: string
  isEnabled: () => boolean
  setEnabled: (enabled: boolean) => boolean
}

/** The exact command line the OS should launch for this build. */
export function loginItemOptions(target: LoginItemTarget): LoginItemOptions {
  if (target.packaged) {
    return { path: target.execPath, args: [] }
  }

  return {
    path: target.execPath,
    args: [
      target.appPath,
      // Keep the dev Run value short: Windows startup handling can be unhappy
      // with very long command lines, and these two are the switches the
      // Oray / remote-display machine actually needs. `pnpm start` still uses
      // the full set for interactive dev.
      '--disable-gpu',
      '--no-sandbox',
      `--mikuboard-user-data=${target.userDataDir}`
    ]
  }
}

export function loginItemLabel(packaged: boolean): string {
  return packaged ? '开机自启' : '开机自启（dev）'
}

/**
 * Reads and writes the OS login item. `isEnabled` defaults to false when the
 * OS query fails; a failed write reports the state that is actually stored.
 */
export function createLoginItemController(
  adapter: LoginItemAdapter,
  target: LoginItemTarget,
  log: (message: string) => void = () => {}
): LoginItemController {
  const options = loginItemOptions(target)

  const isEnabled = (): boolean => {
    try {
      return adapter.get(options)
    } catch (error) {
      log(`login item read failed: ${String(error)}`)
      return false
    }
  }

  const setEnabled = (enabled: boolean): boolean => {
    try {
      adapter.set(enabled, options)
    } catch (error) {
      log(`login item write failed: ${String(error)}`)
    }
    // Read back instead of trusting the request: the tray checkbox must show
    // what the OS actually stored. A restricted token / policy can silently
    // reject the registry write, so this also makes that visible in the log.
    const actual = isEnabled()
    if (actual !== enabled) {
      log(`login item did not change: requested=${enabled} actual=${actual}`)
    }
    return actual
  }

  return {
    options,
    label: loginItemLabel(target.packaged),
    isEnabled,
    setEnabled
  }
}
