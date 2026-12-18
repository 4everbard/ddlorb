/**
 * Pure update-feed validation and version comparison.
 *
 * Kept independent of Electron so it can be unit-tested with a fake fetch.
 * A check is advisory only: it never downloads or executes anything.
 */

import type { UpdateCheckResult, UpdateFeed } from '../shared/update'

export class UpdateFeedError extends Error {}

type ParsedVersion = {
  numbers: [number, number, number]
  prerelease: string[] | null
}

const VERSION_PATTERN = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/

function parseVersion(raw: string): ParsedVersion {
  const match = raw.trim().match(VERSION_PATTERN)
  if (!match) {
    throw new UpdateFeedError(
      `版本号格式不正确：${raw.trim().slice(0, 40) || '(空)'}`
    )
  }
  return {
    numbers: [Number(match[1]), Number(match[2]), Number(match[3])],
    prerelease: match[4] ? match[4].split('.') : null
  }
}

function comparePrerelease(a: string[], b: string[]): number {
  const length = Math.max(a.length, b.length)
  for (let index = 0; index < length; index += 1) {
    const left = a[index]
    const right = b[index]
    if (left === undefined) return -1
    if (right === undefined) return 1
    const leftNumber = /^\d+$/.test(left) ? Number(left) : null
    const rightNumber = /^\d+$/.test(right) ? Number(right) : null
    if (leftNumber !== null && rightNumber !== null) {
      if (leftNumber !== rightNumber) return leftNumber < rightNumber ? -1 : 1
      continue
    }
    if (leftNumber !== null) return -1
    if (rightNumber !== null) return 1
    if (left !== right) return left < right ? -1 : 1
  }
  return 0
}

/** Semver-ish comparison; returns -1, 0, 1. */
export function compareVersions(a: string, b: string): number {
  const left = parseVersion(a)
  const right = parseVersion(b)
  for (let index = 0; index < 3; index += 1) {
    if (left.numbers[index] !== right.numbers[index]) {
      return left.numbers[index] < right.numbers[index] ? -1 : 1
    }
  }
  if (!left.prerelease && !right.prerelease) return 0
  if (!left.prerelease) return 1
  if (!right.prerelease) return -1
  return comparePrerelease(left.prerelease, right.prerelease)
}

export function isNewerVersion(latest: string, current: string): boolean {
  return compareVersions(latest, current) > 0
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function parseUrl(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new UpdateFeedError('更新源缺少下载地址。')
  }
  const value = raw.trim()
  try {
    const url = new URL(value)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new Error('unsupported protocol')
    }
    return value
  } catch {
    throw new UpdateFeedError('更新源的下载地址不是有效的 http(s) URL。')
  }
}

export function parseUpdateFeed(input: unknown): UpdateFeed {
  if (!isRecord(input)) {
    throw new UpdateFeedError('更新源格式不正确。')
  }
  if (typeof input.version !== 'string' || !input.version.trim()) {
    throw new UpdateFeedError('更新源缺少版本号。')
  }
  // Validate eagerly so a malformed feed cannot be treated as "up to date".
  parseVersion(input.version)
  const downloadUrl = parseUrl(input.downloadUrl ?? input.url)
  const notes =
    typeof input.notes === 'string' && input.notes.trim()
      ? input.notes.trim().slice(0, 1000)
      : null
  return {
    version: input.version.trim().replace(/^v/, ''),
    downloadUrl,
    notes
  }
}

export type CheckUpdateOptions = {
  feedUrl: string
  currentVersion: string
  /** Injectable for tests; production uses global fetch. */
  fetchImpl?: typeof fetch
  now?: () => Date
  timeoutMs?: number
}

const DEFAULT_TIMEOUT_MS = 8000

function errorMessage(error: unknown): string {
  if (error instanceof UpdateFeedError) return error.message
  if (error instanceof Error && error.name === 'AbortError') {
    return '检查更新超时，请稍后重试。'
  }
  return '检查更新失败，请稍后重试。'
}

export async function checkUpdateFeed(
  options: CheckUpdateOptions
): Promise<UpdateCheckResult> {
  const now = options.now ?? (() => new Date())
  const checkedAt = now().toISOString()
  const base = {
    currentVersion: options.currentVersion,
    latestVersion: null,
    downloadUrl: null,
    notes: null,
    error: null,
    checkedAt,
    feedConfigured: Boolean(options.feedUrl.trim())
  }

  if (!options.feedUrl.trim()) {
    return { ...base, status: 'disabled' }
  }

  try {
    const feedUrl = new URL(options.feedUrl.trim())
    if (feedUrl.protocol !== 'http:' && feedUrl.protocol !== 'https:') {
      throw new UpdateFeedError('更新源地址必须是 http(s) URL。')
    }
    feedUrl.searchParams.set('_', String(now().getTime()))

    const controller = new AbortController()
    const timer = setTimeout(
      () => controller.abort(),
      options.timeoutMs ?? DEFAULT_TIMEOUT_MS
    )
    try {
      const fetchImpl = options.fetchImpl ?? fetch
      const response = await fetchImpl(feedUrl.toString(), {
        signal: controller.signal,
        headers: { accept: 'application/json' }
      })
      if (!response.ok) {
        throw new UpdateFeedError(
          `更新源请求失败（HTTP ${response.status}）。`
        )
      }
      // Keep the abort timer alive while the response body is read: a server
      // that sends headers and then stalls must not hang the check forever.
      const feed = parseUpdateFeed(await response.json())
      const available = isNewerVersion(feed.version, options.currentVersion)
      return {
        ...base,
        status: available ? 'available' : 'up-to-date',
        latestVersion: feed.version,
        downloadUrl: feed.downloadUrl,
        notes: feed.notes
      }
    } finally {
      clearTimeout(timer)
    }
  } catch (error) {
    return {
      ...base,
      status: 'error',
      error: errorMessage(error)
    }
  }
}
