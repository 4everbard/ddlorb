import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent
} from 'react'

import defaultOrb from './assets/ddlorb-logo.png'
import { coverSize, offsetToPx, panLimit } from './orb-fit'
import { averageProgress, remainingCount } from './store'
import { useTasks } from './useTasks'
import { applyTheme } from './theme'

/**
 * The floating ball window: a ring, the orb artwork and drag handling.
 *
 * It lives in its own file because it is a separate window (?win=ball) with its
 * own data needs - it only reads the board and never edits it.
 */
export function Ball() {
  const [hover, setHover] = useState(false)
  const [orbUrl, setOrbUrl] = useState<string | null>(null)
  const [orbCrop, setOrbCrop] = useState({ zoom: 1, x: 0, y: 0 })
  const [orbRing, setOrbRing] = useState(true)
  const [natural, setNatural] = useState({ width: 0, height: 0 })
  const [coreSize, setCoreSize] = useState(74)
  const coreRef = useRef<HTMLSpanElement>(null)
  const dragRef = useRef<{ pointerId: number } | null>(null)
  const { tasks } = useTasks({ readOnly: true })

  // The orb picture is laid out at its cover size and then translated, so the
  // natural size and the circle size drive the crop (see orb-fit.ts).
  useEffect(() => {
    setNatural({ width: 0, height: 0 })
    if (!orbUrl) {
      return
    }
    const image = new Image()
    image.onload = () =>
      setNatural({ width: image.naturalWidth, height: image.naturalHeight })
    image.onerror = () => setNatural({ width: 0, height: 0 })
    image.src = orbUrl
  }, [orbUrl])

  useEffect(() => {
    const node = coreRef.current
    if (node && node.clientWidth > 0) setCoreSize(node.clientWidth)
  }, [])

  const box = { width: coreSize, height: coreSize }
  const base = coverSize(natural, box)
  const offsetPx = offsetToPx(
    { x: orbCrop.x, y: orbCrop.y },
    box,
    panLimit(base, box, orbCrop.zoom)
  )

  // The ball window follows the same accent / text colours and orb image as
  // the panel, refreshed whenever the main process broadcasts a settings save.
  useEffect(() => {
    const settingsApi = window.ddlorb?.settings
    const orbApi = window.ddlorb?.orb
    let alive = true
    const refreshOrb = (): void => {
      void orbApi
        ?.get()
        .then((url) => {
          if (alive) setOrbUrl(url)
        })
        .catch(() => {
          // The built-in orb stays as a fallback.
        })
    }
    void settingsApi
      ?.get()
      .then((loaded) => {
        if (!alive) return
        applyTheme(loaded.accentColor, loaded.foregroundColor, loaded.skin)
        setOrbCrop({
          zoom: loaded.orbZoom,
          x: loaded.orbX,
          y: loaded.orbY
        })
        setOrbRing(loaded.orbRing)
        refreshOrb()
      })
      .catch(() => {
        // Defaults already apply.
      })
    const unsubscribe = settingsApi?.onChanged?.((next) => {
      applyTheme(next.accentColor, next.foregroundColor, next.skin)
      setOrbCrop({ zoom: next.orbZoom, x: next.orbX, y: next.orbY })
      setOrbRing(next.orbRing)
    })
    // A new file can reuse the same orb.* name, so the image refresh has its
    // own signal instead of riding on every settings broadcast (colour,
    // position and display changes used to re-read up to 8 MB each time).
    const unsubscribeOrb = orbApi?.onChanged?.(() => refreshOrb())
    return () => {
      alive = false
      unsubscribe?.()
      unsubscribeOrb?.()
    }
  }, [])
  const summary = useMemo(
    () => ({
      remaining: remainingCount(tasks),
      pct: averageProgress(tasks)
    }),
    [tasks]
  )

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0 || dragRef.current) return
    event.preventDefault()
    dragRef.current = { pointerId: event.pointerId }
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // Capture is a convenience; the main process tracks the cursor itself.
    }
    window.ddlorb?.dragStart()
  }

  const finishDrag = (
    event: ReactPointerEvent<HTMLDivElement>,
    openPanelIfClick: boolean
  ): void => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      try {
        event.currentTarget.releasePointerCapture(event.pointerId)
      } catch {
        // The window may have moved enough to drop capture already.
      }
    }
    endDrag(openPanelIfClick)
  }

  const endDrag = (openPanelIfClick: boolean): void => {
    if (!dragRef.current) return
    dragRef.current = null
    const api = window.ddlorb
    if (!api?.dragEnd) return
    void api
      .dragEnd()
      .then((moved) => {
        if (openPanelIfClick && !moved) api.togglePanel?.()
      })
      .catch(() => {
        // A failed drag-end must not throw into React's event handler.
      })
  }

  // Pointer capture can be dropped when the window moves under the cursor.
  // Keep a window-level fallback so a release still ends the drag.
  useEffect(() => {
    const onUp = (): void => endDrag(true)
    const onCancel = (): void => endDrag(false)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      window.removeEventListener('mouseup', onUp)
    }
  }, [])

  return (
    <div
      className={`ball-root ${hover ? 'hover' : ''}`}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onPointerDown={onPointerDown}
      onPointerUp={(event) => finishDrag(event, true)}
      onPointerCancel={(event) => finishDrag(event, false)}
      aria-label={`DDLORB 悬浮球，${summary.remaining} 件待办，进度 ${summary.pct}%，单击打开`}
    >
      <div
        className="orb"
        data-pct={summary.pct}
        data-remaining={summary.remaining}
      >
        {orbRing && (
          <span
            className="orb-ring"
            style={{ '--p': summary.pct } as CSSProperties}
          />
        )}
        <span className="orb-core" ref={coreRef}>
          <img
            className="orb-art"
            src={orbUrl ?? defaultOrb}
            alt=""
            draggable={false}
            style={{
              width: `${base.width * orbCrop.zoom}px`,
              height: `${base.height * orbCrop.zoom}px`,
              transform: `translate(-50%, -50%) translate(${offsetPx.x}px, ${offsetPx.y}px)`
            }}
          />
        </span>
      </div>
    </div>
  )
}
