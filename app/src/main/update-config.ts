/**
 * Public update feed for the "new version available" notification.
 *
 * This is intentionally a plain JSON file, not an installer feed. The raw URL
 * below is intentionally **unpinned** (no revision hash): editing the Gist
 * changes the feed without rebuilding the app.
 *
 * Example:
 *   https://gist.githubusercontent.com/<user>/<id>/raw/version.json
 *
 * `DDLORB_UPDATE_URL` is an override for local tests; production builds
 * use the public Gist below.
 */
import { app } from 'electron'

export const UPDATE_FEED_URL =
  (!app.isPackaged ? process.env.DDLORB_UPDATE_URL : undefined) ??
  'https://gist.githubusercontent.com/4everbard/603067249f6336c51528ddc69dd4bf85/raw/version.json'
