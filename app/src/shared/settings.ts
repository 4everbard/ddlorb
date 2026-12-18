/**
 * User settings shared by the main process and the renderer.
 *
 * v0.2 slice 9a removed the user-selectable font scale; `fontScale` in an old
 * settings.json is simply ignored (no migration), and only these fields remain.
 */

export type Skin = 'night' | 'mist' | 'paper'

export type Settings = {
  /** Look of the whole app: dark (default), frosted light, or flat light paper. */
  skin: Skin
  accentColor: string | null
  foregroundColor: string | null
  orbImage: string | null
  /** Extra zoom over the circle-filling cover crop (1 = fill). */
  orbZoom: number
  /** Pan offsets in percent of the circle box; real pan limit is in orb-fit.ts. */
  orbX: number
  orbY: number
  /** Draw the rotating progress ring around the floating orb. */
  orbRing: boolean
  /** Short text in the round header badge (default "01"). */
  headerBadge: string
  /** Header wordmark (default "DASHBOARD"). */
  headerTitle: string
  /** Last dragged ball position in screen DIP; null = built-in default spot. */
  ballX: number | null
  ballY: number | null
  /** Display the ball was last dropped on; used to survive monitor changes. */
  ballDisplayId: number | null
  /** Let Chromium use the GPU; read before app ready, so changes need a restart. */
  hardwareAcceleration: boolean
}

/**
 * v0.2 §3.7-B: result of the native "pick an orb image" dialog. The renderer
 * only ever receives a reason or the refreshed settings, never a file path.
 */
export type OrbPickResult =
  | { ok: true; settings: Settings }
  | {
      ok: false
      reason: 'cancelled' | 'unsupported' | 'too-large' | 'failed'
      size?: number
      max?: number
      message?: string
    }

export const DEFAULT_SETTINGS: Settings = {
  skin: 'night',
  accentColor: null,
  foregroundColor: null,
  orbImage: null,
  orbZoom: 1,
  orbX: 0,
  orbY: 0,
  orbRing: true,
  headerBadge: '01',
  headerTitle: 'DASHBOARD',
  ballX: null,
  ballY: null,
  ballDisplayId: null,
  hardwareAcceleration: true
}

/** Screen coordinates are DIPs; keep absurd values out of the window manager. */
const BALL_COORD_LIMIT = 100_000

function cleanBallCoord(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return Math.max(-BALL_COORD_LIMIT, Math.min(BALL_COORD_LIMIT, Math.round(value)))
}

function cleanDisplayId(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return Math.round(value)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function clampNumber(
  value: unknown,
  min: number,
  max: number,
  fallback: number
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.round(value * 100) / 100))
}

function cleanLabel(value: unknown, max: number, fallback: string): string {
  if (typeof value !== 'string') return fallback
  const trimmed = value.trim()
  return trimmed ? trimmed.slice(0, max) : fallback
}

const SKINS: readonly Skin[] = ['night', 'mist', 'paper']

function cleanSkin(value: unknown): Skin {
  return SKINS.includes(value as Skin) ? (value as Skin) : 'night'
}

function cleanColor(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed.toLowerCase() : null
}

/** Accepts an untrusted JSON payload and returns safe settings. */
export function normalizeSettings(input: unknown): Settings {
  if (!isRecord(input)) return { ...DEFAULT_SETTINGS }
  const orbImage =
    typeof input.orbImage === 'string' && input.orbImage.trim()
      ? input.orbImage.trim()
      : null
  const orbZoom = clampNumber(input.orbZoom, 1, 3, 1)
  // The renderer owns the real pan limit (orb-fit.ts panLimit): it is the only
  // side that knows the picture's aspect ratio. Offsets are percent of the
  // circle box, so an 8:1 picture at 3x zoom legitimately needs 1150%. Keep
  // this ceiling so high that no decodable image can hit it, while still
  // keeping a garbled settings file in a safe numeric range.
  const maxOffset = 1_000_000_000
  return {
    skin: cleanSkin(input.skin),
    accentColor: cleanColor(input.accentColor),
    foregroundColor: cleanColor(input.foregroundColor),
    orbImage,
    orbZoom,
    orbX: clampNumber(input.orbX, -maxOffset, maxOffset, 0),
    orbY: clampNumber(input.orbY, -maxOffset, maxOffset, 0),
    orbRing: input.orbRing !== false,
    headerBadge: cleanLabel(input.headerBadge, 2, '01'),
    headerTitle: cleanLabel(input.headerTitle, 20, 'DASHBOARD'),
    ballX: cleanBallCoord(input.ballX),
    ballY: cleanBallCoord(input.ballY),
    ballDisplayId: cleanDisplayId(input.ballDisplayId),
    hardwareAcceleration: input.hardwareAcceleration !== false
  }
}
