import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { coverSize, panLimit, offsetToPx } = require('../.tmp/store-test/renderer/src/orb-fit.js')
const { normalizeSettings } = require('../.tmp/store-test/shared/settings.js')

/**
 * `object-fit: cover` used to throw the sides of a non-square picture away.
 * The <img> is now laid out at its cover size and only translated, so these
 * three functions decide what the user can reach when they drag.
 */

const box = { width: 74, height: 74 }
const close = (a, b) => Math.abs(a - b) < 0.001

// 1. A square picture fills the circle exactly and has no overflow.
{
  const base = coverSize({ width: 300, height: 300 }, box)
  assert.ok(close(base.width, 74) && close(base.height, 74))
  const limit = panLimit(base, box, 1)
  assert.ok(close(limit.width, 0) && close(limit.height, 0))
  const zeroed = offsetToPx({ x: 100, y: -100 }, box, limit)
  assert.ok(close(zeroed.x, 0) && close(zeroed.y, 0))
}

// 2. A 3:1 picture overflows horizontally at zoom 1 (this is the case that broke:
//    the saved offset used to be clamped to zero before it reached the renderer).
{
  const base = coverSize({ width: 900, height: 300 }, box)
  assert.ok(close(base.width, 222), `expected 222, got ${base.width}`)
  assert.ok(close(base.height, 74))
  const limit = panLimit(base, box, 1)
  assert.ok(close(limit.width, 74), `limit should be 74px, got ${limit.width}`)
  assert.ok(close(limit.height, 0))
  // A 100% offset (percent of the circle) lands exactly on the far edge.
  const edge = offsetToPx({ x: 100, y: 0 }, box, limit)
  assert.ok(close(edge.x, 74), `100% should be the full 74px, got ${edge.x}`)
  assert.ok(close(edge.y, 0), 'a picture with no vertical overflow cannot move vertically')
  // Values beyond the limit are clamped.
  assert.ok(close(offsetToPx({ x: 500, y: 0 }, box, limit).x, 74))
}

// 3. A portrait picture overflows vertically instead.
{
  const base = coverSize({ width: 300, height: 900 }, box)
  assert.ok(close(base.width, 74) && close(base.height, 222))
  const limit = panLimit(base, box, 1)
  assert.ok(close(limit.width, 0) && close(limit.height, 74))
  assert.ok(close(offsetToPx({ x: 0, y: -100 }, box, limit).y, -74))
}

// 4. Zooming multiplies the overflow on both axes.
{
  const base = coverSize({ width: 900, height: 300 }, box)
  const limit = panLimit(base, box, 3)
  assert.ok(close(limit.width, (222 * 3 - 74) / 2), `got ${limit.width}`)
  assert.ok(close(limit.height, (74 * 3 - 74) / 2))
}

// 5. Before the image has loaded there is no natural size: it falls back to the
//    circle and nothing can be panned.
{
  const base = coverSize({ width: 0, height: 0 }, box)
  assert.deepEqual(base, { width: 74, height: 74 })
  const limit = panLimit(base, box, 1)
  assert.deepEqual(limit, { width: 0, height: 0 })
}

// 6. Offsets are a percentage of the circle, so the same stored value means the
//    same thing at every size (this is the format older versions wrote).
{
  const base = coverSize({ width: 900, height: 300 }, box)
  const limit = panLimit(base, box, 1)
  assert.ok(close(offsetToPx({ x: 50, y: 0 }, box, limit).x, 37))
  assert.ok(close(offsetToPx({ x: -50, y: 0 }, box, limit).x, -37))
}

// 7. A wide picture at high zoom legitimately needs an offset above 1000%.
//    The persisted value must survive normalization; otherwise the slider
//    snaps back and the edge becomes unreachable again.
for (const [width, height, zoom] of [
  [1200, 150, 3],
  [3000, 100, 1]
]) {
  const base = coverSize({ width, height }, box)
  const limit = panLimit(base, box, zoom)
  const wanted = (limit.width / box.width) * 100
  const saved = normalizeSettings({ orbZoom: zoom, orbX: wanted }).orbX
  assert.ok(close(saved, wanted), `${width}x${height} zoom ${zoom}: ${saved} != ${wanted}`)
  const reached = offsetToPx({ x: saved, y: 0 }, box, limit).x
  assert.ok(close(reached, limit.width), 'the stored percent must reach the edge')
}
assert.equal(normalizeSettings({ orbX: 1e15 }).orbX, 1_000_000_000)

// 8. Regression guard for the DOM clip: the img is stretched to cover size, so
//    it must not apply its own percentage radius. Only the circular parent may
//    clip it; a percentage radius turned the 3:1 rectangle into an ellipse and
//    cut chunks out of the top/bottom when panned to an edge.
{
  const css = readFileSync(
    new URL('../src/renderer/src/styles.css', import.meta.url),
    'utf8'
  )
  const rule = /\.orb-art\s*\{([^}]*)\}/.exec(css)
  assert.ok(rule, '.orb-art rule must exist')
  assert.ok(
    !/border-radius\s*:\s*(50%|[0-9.]+%)/.test(rule[1]),
    '.orb-art must not clip a stretched image with a percentage border radius'
  )
  // The spinning ring is a liked part of the design; only the hover-scale
  // enlargement was unwanted. Keep both preferences pinned by a regression test.
  const ringRule = /\.orb-ring\s*\{([^}]*)\}/.exec(css)
  assert.ok(ringRule, '.orb-ring rule must exist')
  assert.match(ringRule[1], /animation\s*:\s*spin\s+32s\s+linear\s+infinite/)
  assert.ok(
    !css.includes('.ball-root.hover .orb'),
    'hovering the ball must not enlarge it'
  )
}

console.log('orb-fit tests passed')
