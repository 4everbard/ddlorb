/**
 * Update-notification contract (not an auto-installer).
 *
 * The main process fetches a small public `version.json`, compares it with
 * `app.getVersion()`, and offers a download link. It never downloads or runs an
 * installer, so the portable zip stays the distribution format.
 */

export type UpdateFeed = {
  version: string
  downloadUrl: string
  notes: string | null
}

export type UpdateCheckStatus = 'disabled' | 'up-to-date' | 'available' | 'error'

export type UpdateCheckResult = {
  status: UpdateCheckStatus
  currentVersion: string
  latestVersion: string | null
  downloadUrl: string | null
  notes: string | null
  error: string | null
  checkedAt: string
  feedConfigured: boolean
}
