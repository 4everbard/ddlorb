/**
 * Orb crop maths.
 *
 * `object-fit: cover` cannot be used for the orb: it crops the picture to the
 * square box *before* any transform, so a wide or tall picture can never be
 * panned back into view - the sides are gone for good. Instead the <img> is laid
 * out at its cover size (one axis fills the circle, the other overflows) and
 * only translated, which keeps every pixel reachable.
 */

export type Size = { width: number; height: number }

/** Layout size of the picture so that it covers `box` on its shorter axis. */
export function coverSize(natural: Size, box: Size): Size {
  if (!natural.width || !natural.height || !box.width || !box.height) {
    return { width: box.width, height: box.height }
  }
  const scale = Math.max(box.width / natural.width, box.height / natural.height)
  return { width: natural.width * scale, height: natural.height * scale }
}

/**
 * Largest horizontal / vertical shift (px) that still covers the box. Zero on an
 * axis where the picture has no overflow.
 */
export function panLimit(base: Size, box: Size, zoom: number): Size {
  return {
    width: Math.max(0, (base.width * zoom - box.width) / 2),
    height: Math.max(0, (base.height * zoom - box.height) / 2)
  }
}

/**
 * Stored offsets are a percentage of the *box* (the format older versions wrote),
 * so both the old and the new values keep working.
 */
export function offsetToPx(
  off: { x: number; y: number },
  box: Size,
  limit: Size
): { x: number; y: number } {
  const clamp = (value: number, max: number): number =>
    Math.max(-max, Math.min(max, value))
  return {
    x: clamp((off.x / 100) * box.width, limit.width),
    y: clamp((off.y / 100) * box.height, limit.height)
  }
}
