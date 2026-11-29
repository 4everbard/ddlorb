import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { deriveThemeVars, isLightSkin } = require('../.tmp/store-test/renderer/src/theme.js')

/**
 * Colour derivation is the one piece of code that has been re-tuned the most,
 * and every regression so far was visible only by looking at a screenshot. These
 * assertions lock the rules that actually matter.
 */

const hex = (value) => {
  assert.match(value, /^#[0-9a-f]{6}$/, `not a hex colour: ${value}`)
  return value
}

/**
 * WCAG relative luminance, 0 (black) to 1 (white).
 *
 * Linearised on purpose: the raw weighted average says a dark olive is "bright",
 * because it treats sRGB values as if they were linear light.
 */
const linear = (value) => {
  const c = value / 255
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

const luma = (value) => {
  hex(value)
  return (
    0.2126 * linear(parseInt(value.slice(1, 3), 16)) +
    0.7152 * linear(parseInt(value.slice(3, 5), 16)) +
    0.0722 * linear(parseInt(value.slice(5, 7), 16))
  )
}

/** Contrast ratio against a white page, 1:1 to 21:1. */
const contrastOnWhite = (value) => 1.05 / (luma(value) + 0.05)

const isGrey = (value) => {
  hex(value)
  const r = value.slice(1, 3)
  const g = value.slice(3, 5)
  const b = value.slice(5, 7)
  return r === g && g === b
}

// 1. No colours picked -> no variables, so styles.css keeps its defaults.
for (const skin of ['night', 'mist', 'paper']) {
  assert.deepEqual(deriveThemeVars(null, null, skin), {})
}

// 2. A dark screen keeps the picked colour untouched.
{
  const vars = deriveThemeVars('#39c5bb', null, 'night')
  assert.equal(vars['--accent'], '#39c5bb')
  assert.equal(vars['--accent-raw'], '#39c5bb')
  assert.equal(vars['--accent-fill'], '#39c5bb')
  assert.ok(luma(vars['--bg']) < 0.12, `dark bg is too light: ${vars['--bg']}`)
}

// 3. A light screen keeps the raw colour for controls but darkens text.
{
  const raw = '#ff8800'
  const vars = deriveThemeVars(raw, null, 'mist')
  assert.equal(vars['--accent-raw'], raw, 'raw accent must never be altered')
  assert.ok(
    luma(vars['--accent']) < luma(raw),
    `accent for text must be darker than the pick: ${vars['--accent']}`
  )
  assert.ok(
    luma(vars['--accent-fill']) > luma(vars['--accent']),
    'the fill colour must stay lighter than the text colour'
  )
  assert.ok(luma(vars['--bg']) > 0.7, 'light skins need a light sheet')
}

// 4. Regression: white and grey used to turn red-brown.
//    (HSL hue 0 is red; forcing a minimum saturation coloured a neutral pick.)
for (const neutral of ['#ffffff', '#808080', '#f2f2f2']) {
  for (const skin of ['mist', 'paper']) {
    const vars = deriveThemeVars(neutral, null, skin)
    assert.ok(
      isGrey(vars['--accent']),
      `${neutral} on ${skin} produced ${vars['--accent']}, expected a grey`
    )
    assert.ok(isGrey(vars['--accent-fill']), `${neutral} fill should be grey`)
  }
}

// 5. A colour pick must not stay saturated at full strength on white.
{
  const vars = deriveThemeVars('#ff0000', null, 'mist')
  assert.ok(
    contrastOnWhite(vars['--accent']) >= 3,
    `accent text needs 3:1 on white, got ${contrastOnWhite(vars['--accent']).toFixed(2)}`
  )
}

// 6. Foreground: kept as-is on the dark skin, pulled down on the light ones.
{
  const dark = deriveThemeVars(null, '#ffdd00', 'night')
  assert.equal(dark['--text'], '#ffdd00')

  for (const skin of ['mist', 'paper']) {
    const vars = deriveThemeVars(null, '#ffdd00', skin)
    assert.ok(
      contrastOnWhite(vars['--text']) >= 3,
      `${skin} text needs at least 3:1 on white, got ${contrastOnWhite(vars['--text']).toFixed(2)} for ${vars['--text']}`
    )
    assert.ok(luma(vars['--text-dim']) > luma(vars['--text']), 'dim text stays lighter')
    assert.ok(luma(vars['--muted']) > luma(vars['--text-dim']), 'muted is the lightest')
  }
}

// 7. A neutral foreground on a light skin stays grey, not tinted.
{
  const vars = deriveThemeVars(null, '#ffffff', 'mist')
  assert.ok(isGrey(vars['--text']), `white text became ${vars['--text']}`)
}

// 8. Garbage input is ignored instead of producing NaN colours.
for (const bad of ['', '#fff', 'red', '#12345', '#gggggg']) {
  assert.deepEqual(deriveThemeVars(bad, bad, 'mist'), {})
}

// 9. The skin classifier matches the CSS blocks.
assert.equal(isLightSkin('night'), false)
assert.equal(isLightSkin('mist'), true)
assert.equal(isLightSkin('paper'), true)

// 10. The default skin parameter is the dark one.
assert.deepEqual(deriveThemeVars('#39c5bb', null), deriveThemeVars('#39c5bb', null, 'night'))

console.log('theme tests passed')
