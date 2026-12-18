/**
 * Public runtime status for the renderer.
 *
 * This intentionally contains no secrets and no task data. It exists so the
 * panel can show / debug tray and login-item state, and so the CDP smoke test
 * can verify those main-process features without reading the OS registry.
 */

export type AppStatus = {
  /** app.getVersion(); the panel shows this instead of a hardcoded number. */
  version: string
  packaged: boolean
  loginItemEnabled: boolean
  trayCreated: boolean
  ballVisible: boolean
  panelVisible: boolean
  updateStatus: 'idle' | 'disabled' | 'up-to-date' | 'available' | 'error'
  latestVersion: string | null
  updateFeedConfigured: boolean
  lastUpdateCheck: string | null
  /** Non-null when this launch fell back after a hardware-acceleration failure. */
  gpuFallbackNotice: string | null
}
