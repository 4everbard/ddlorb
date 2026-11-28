/**
 * Public runtime status for the renderer.
 *
 * This intentionally contains no secrets and no task data. It exists so the
 * panel can show / debug tray and login-item state, and so the CDP smoke test
 * can verify those main-process features without reading the OS registry.
 */

export type AppStatus = {
  packaged: boolean
  loginItemEnabled: boolean
  trayCreated: boolean
  ballVisible: boolean
  panelVisible: boolean
  shortcutRegistered: boolean
  updateStatus: 'idle' | 'disabled' | 'up-to-date' | 'available' | 'error'
  latestVersion: string | null
  updateFeedConfigured: boolean
  lastUpdateCheck: string | null
}
