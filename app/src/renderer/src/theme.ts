/**
 * v0.2 §3.7-C: the renderer derives every theme colour from the two colours the
 * user picks. `null` means "use the styles.css defaults", so anyone who never
 * opened settings keeps the exact shipped palette.
 *
 * The formulas are fixed by the plan; do not tune them here.
 */

import type { Skin } from '../../shared/settings'

export type ThemeVars = Record<string, string>

/** Which skins paint on a light background (see styles.css `[data-skin]`). */
export function isLightSkin(skin: Skin): boolean {
  return skin === 'mist' || skin === 'paper'
}

export const THEME_VAR_KEYS = [
  '--accent',
  '--accent-rgb',
  '--accent-bright',
  '--accent-dim',
  '--accent-fill',
  '--accent-raw',
  '--bg',
  '--bg-rgb',
  '--surface',
  '--surface-2',
  '--surface-3',
  '--text',
  '--text-rgb',
  '--text-dim',
  '--muted'
]

const HEX = /^#([0-9a-fA-F]{6})$/

function normalizeHex(input: string | null): string | null {
  if (!input) return null
  const match = HEX.exec(input.trim())
  return match ? `#${match[1].toLowerCase()}` : null
}

type Rgb = { r: number; g: number; b: number }

function hexToRgb(hex: string): Rgb {
  return {
    r: parseInt(hex.slice(1, 3), 16),
    g: parseInt(hex.slice(3, 5), 16),
    b: parseInt(hex.slice(5, 7), 16)
  }
}

function rgbTriplet({ r, g, b }: Rgb): string {
  return `${r}, ${g}, ${b}`
}

/** h in [0, 360), s and l in [0, 100]. */
function rgbToHsl({ r, g, b }: Rgb): { h: number; s: number; l: number } {
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const delta = max - min
  const l = (max + min) / 2
  let h = 0
  let s = 0
  if (delta !== 0) {
    s = delta / (1 - Math.abs(2 * l - 1))
    if (max === rn) h = ((gn - bn) / delta) % 6
    else if (max === gn) h = (bn - rn) / delta + 2
    else h = (rn - gn) / delta + 4
    h *= 60
    if (h < 0) h += 360
  }
  return { h, s: s * 100, l: l * 100 }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360
  const sat = clamp(s, 0, 100) / 100
  const light = clamp(l, 0, 100) / 100
  const c = (1 - Math.abs(2 * light - 1)) * sat
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1))
  const m = light - c / 2
  let r = 0
  let g = 0
  let b = 0
  if (hue < 60) [r, g, b] = [c, x, 0]
  else if (hue < 120) [r, g, b] = [x, c, 0]
  else if (hue < 180) [r, g, b] = [0, c, x]
  else if (hue < 240) [r, g, b] = [0, x, c]
  else if (hue < 300) [r, g, b] = [x, 0, c]
  else [r, g, b] = [c, 0, x]
  const toHex = (value: number): string =>
    Math.round((value + m) * 255)
      .toString(16)
      .padStart(2, '0')
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`
}

export function deriveThemeVars(
  accentColor: string | null,
  foregroundColor: string | null,
  skin: Skin = 'night'
): ThemeVars {
  const vars: ThemeVars = {}
  const light = isLightSkin(skin)

  const accent = normalizeHex(accentColor)
  if (accent) {
    const rgb = hexToRgb(accent)
    const { h, s, l } = rgbToHsl(rgb)
    vars['--accent-rgb'] = rgbTriplet(rgb)

    if (light) {
      // On white, the picked colour is usually too bright to read. Keep the hue
      // and saturation, pull the lightness down for text, borders and fills.
      // A near-neutral pick (white, grey) must stay neutral - forcing a minimum
      // saturation would turn white into a red-brown.
      const neutral = s < 8
      const ink = neutral
        ? hslToHex(0, 0, 42)
        : readableInk(
            h,
            Math.min(58, Math.max(26, s * 0.58)),
            Math.min(46, Math.max(24, l * 0.52))
          )
      const bright = neutral
        ? hslToHex(0, 0, 58)
        : hslToHex(h, Math.min(58, s * 0.6), Math.min(58, l * 0.72 + 10))
      const dim = neutral
        ? hslToHex(0, 0, 16)
        : hslToHex(h, Math.max(18, s - 12), Math.max(16, l * 0.35))
      // Bars and the orb ring use the fill token: they are large areas where the
      // picked colour can stay light, unlike text which needs the dark ink.
      const fill = neutral
        ? hslToHex(0, 0, 70)
        : hslToHex(h, Math.min(56, Math.max(28, s * 0.55)), Math.min(72, Math.max(56, l * 0.8)))
      vars['--accent'] = ink
      vars['--accent-bright'] = bright
      vars['--accent-dim'] = dim
      vars['--accent-fill'] = fill
      vars['--accent-raw'] = accent
      vars['--bg'] = hslToHex(h, Math.round(Math.max(4, s) * 0.12), skin === 'paper' ? 97 : 95)
      vars['--bg-rgb'] = rgbTriplet(hexToRgb(vars['--bg']))
      vars['--surface'] = hslToHex(h, Math.round(Math.max(4, s) * 0.08), 99)
      vars['--surface-2'] = hslToHex(h, Math.round(Math.max(4, s) * 0.1), 96)
      vars['--surface-3'] = hslToHex(h, Math.round(Math.max(4, s) * 0.12), 92)
      return finishText(vars, foregroundColor, light)
    }

    vars['--accent'] = accent
    vars['--accent-fill'] = accent
    vars['--accent-raw'] = accent
    vars['--accent-bright'] = hslToHex(
      h,
      Math.min(100, s + 6),
      Math.min(96, l + 18)
    )
    vars['--accent-dim'] = hslToHex(h, Math.max(0, s - 8), Math.max(8, l - 25))

    // Near-neutral accents (e.g. white/black) would otherwise produce a
    // perfectly neutral, slightly warm-looking dark UI on some displays.
    // Give low-saturation themes a very subtle cool tech tint.
    const toneHue = s < 8 ? 205 : h
    const toneSat = s < 8 ? Math.max(6, s) : s
    const bg = hslToHex(toneHue, Math.round(toneSat * 0.32), 5)
    vars['--bg'] = bg
    vars['--bg-rgb'] = rgbTriplet(hexToRgb(bg))
    vars['--surface'] = hslToHex(toneHue, Math.round(toneSat * 0.28), 9)
    vars['--surface-2'] = hslToHex(toneHue, Math.round(toneSat * 0.26), 13)
    vars['--surface-3'] = hslToHex(toneHue, Math.round(toneSat * 0.24), 17)
  }

  return finishText(vars, foregroundColor, light)
}

/**
 * Text colours. On a light background the picked colour has to be dark enough
 * to read, so anything brighter than ~55% lightness is pulled down instead of
 * being used as-is (the user still picks the hue).
 */
/**
 * WCAG relative luminance, 0 (black) to 1 (white).
 *
 * Used to guarantee that text stays readable: a bright pick (yellow, cyan) has a
 * high luminance no matter how "dark" its HSL lightness looks to the eye.
 */
function luminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex)
  const channel = (value: number): number => {
    const c = value / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

/** Above this luminance white text stops being readable (roughly 3:1). */
const MAX_TEXT_LUMINANCE = 0.26

/**
 * Steps the lightness down until the colour is dark enough to read on a light
 * background, keeping hue and saturation. 100 iterations is a safety net; in
 * practice this ends within ten steps.
 */
function readableInk(h: number, s: number, startLightness: number): string {
  let lightness = startLightness
  let hex = hslToHex(h, s, lightness)
  for (let i = 0; i < 100 && luminance(hex) > MAX_TEXT_LUMINANCE; i++) {
    lightness -= 1
    if (lightness < 4) break
    hex = hslToHex(h, s, lightness)
  }
  return hex
}

function finishText(
  vars: ThemeVars,
  foregroundColor: string | null,
  light: boolean
): ThemeVars {
  const text = normalizeHex(foregroundColor)
  if (!text) return vars

  const rgb = hexToRgb(text)
  const { h, s, l } = rgbToHsl(rgb)

  if (light) {
    // Yellow and cyan look "light" in HSL but are blinding on white, so the
    // lightness is walked down until the measured luminance is readable.
    const ink = readableInk(h, Math.min(60, s), Math.min(28, Math.max(8, l)))
    vars['--text'] = ink
    vars['--text-rgb'] = rgbTriplet(hexToRgb(ink))
    vars['--text-dim'] = hslToHex(h, Math.min(45, s), Math.min(45, Math.max(30, l + 14)))
    vars['--muted'] = hslToHex(h, Math.min(35, s), Math.min(58, Math.max(46, l + 26)))
    return vars
  }

  vars['--text'] = text
  vars['--text-rgb'] = rgbTriplet(rgb)
  vars['--text-dim'] = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.72)`
  vars['--muted'] = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.48)`
  return vars
}

/**
 * Writes the derived colours onto <html>. Any variable that is no longer
 * derived is removed so the styles.css default takes over again.
 */
export function applyTheme(
  accentColor: string | null,
  foregroundColor: string | null,
  skin: Skin = 'night'
): void {
  const root = document.documentElement
  root.dataset.skin = skin
  const vars = deriveThemeVars(accentColor, foregroundColor, skin)
  const style = root.style
  for (const key of THEME_VAR_KEYS) {
    if (!(key in vars)) style.removeProperty(key)
  }
  for (const [key, value] of Object.entries(vars)) {
    style.setProperty(key, value)
  }
}
