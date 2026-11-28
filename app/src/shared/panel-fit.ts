/**
 * Panel geometry.
 *
 * The panel is designed at 420x680, but a small or high-DPI display can have a
 * work area shorter than that. Clamping here keeps the title bar and the close
 * button on screen; the panel body scrolls when it gets squeezed.
 */

export type WorkArea = { x: number; y: number; width: number; height: number }
export type PanelSize = { width: number; height: number }

export const PANEL_DESIGN: PanelSize = { width: 420, height: 680 }

/** Keep the panel fully inside the work area, with a 12px margin on each side. */
export function fitPanelToWorkArea(area: WorkArea): PanelSize {
  return {
    width: Math.min(PANEL_DESIGN.width, Math.max(240, area.width - 24)),
    height: Math.min(PANEL_DESIGN.height, Math.max(320, area.height - 24))
  }
}
