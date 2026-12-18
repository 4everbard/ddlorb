import { useEffect, useRef, useState } from 'react'

import type { Settings, Skin } from '../../shared/settings'
import defaultOrb from './assets/ddlorb-logo.png'
import { coverSize, offsetToPx, panLimit } from './orb-fit'

const DEFAULT_ACCENT = '#39c5bb'
const DEFAULT_TEXT_BY_SKIN: Record<Skin, string> = {
  night: '#e8f7f5',
  mist: '#14181a',
  paper: '#1d1c19'
}

const SKIN_OPTIONS: Array<{ id: Skin; name: string }> = [
  { id: 'night', name: '极夜' },
  { id: 'mist', name: '晨雾' },
  { id: 'paper', name: '纸' }
]

const SKIN_LABELS: Record<Skin, { name: string }> = {
  night: { name: '极夜' },
  mist: { name: '晨雾' },
  paper: { name: '纸' }
}

type SettingsViewProps = {
  settings: Settings
  orbUrl: string | null
  orbBusy: boolean
  orbMessage: string | null
  onChange: (patch: Partial<Settings>) => void
  onPreview: (patch: Partial<Settings>) => void
  onPickOrb: () => void
  onResetOrb: () => void
}

export function SettingsView({
  settings,
  orbUrl,
  orbBusy,
  orbMessage,
  onChange,
  onPreview,
  onPickOrb,
  onResetOrb
}: SettingsViewProps) {
  const isDefault =
    settings.accentColor === null && settings.foregroundColor === null
  const [badge, setBadge] = useState(settings.headerBadge)
  const [title, setTitle] = useState(settings.headerTitle)
  const [loginItemEnabled, setLoginItemEnabled] = useState(false)
  const [loginBusy, setLoginBusy] = useState(false)
  const [shortcutBusy, setShortcutBusy] = useState(false)
  const [shortcutMessage, setShortcutMessage] = useState<string | null>(null)
  const colorTimerRef = useRef<number | null>(null)
  const pendingColorRef = useRef<Partial<Settings>>({})
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange
  const [crop, setCrop] = useState({
    zoom: settings.orbZoom,
    x: settings.orbX,
    y: settings.orbY
  })
  const cropRef = useRef(crop)
  cropRef.current = crop
  const stageRef = useRef<HTMLSpanElement>(null)
  const [natural, setNatural] = useState({ width: 0, height: 0 })
  const [stage, setStage] = useState(132)
  const dragRef = useRef<{
    pointerX: number
    pointerY: number
    x: number
    y: number
  } | null>(null)

  // The preview is laid out at the picture's cover size, so its natural size and
  // the box size are needed for every offset calculation.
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
    const node = stageRef.current
    if (node && node.clientWidth > 0) setStage(node.clientWidth)
  }, [settings.orbImage])

  const box = { width: stage, height: stage }
  const base = coverSize(natural, box)
  // Before the picture has decoded, `base` temporarily means a square. Any
  // clamp in that window would write the wrong offset back, so editing stays
  // disabled until the real natural size is known.
  const naturalReady = natural.width > 0 && natural.height > 0

  const toPercent = (
    px: { x: number; y: number },
    zoom: number
  ): { x: number; y: number } => {
    const limit = panLimit(base, box, zoom)
    const clamp = (value: number, max: number): number =>
      Math.max(-max, Math.min(max, value))
    return {
      x: box.width ? (clamp(px.x, limit.width) / box.width) * 100 : 0,
      y: box.height ? (clamp(px.y, limit.height) / box.height) * 100 : 0
    }
  }

  useEffect(() => {
    setCrop({ zoom: settings.orbZoom, x: settings.orbX, y: settings.orbY })
  }, [settings.orbImage, settings.orbZoom, settings.orbX, settings.orbY])

  useEffect(() => {
    setBadge(settings.headerBadge)
    setTitle(settings.headerTitle)
  }, [settings.headerBadge, settings.headerTitle])

  useEffect(() => {
    let alive = true
    void window.ddlorb?.app
      ?.getStatus()
      .then((status) => {
        if (alive) setLoginItemEnabled(status.loginItemEnabled)
      })
      .catch(() => {
        // The tray remains the fallback if status cannot be read.
      })
    return () => {
      alive = false
    }
  }, [])

  const toggleLoginItem = async (): Promise<void> => {
    const api = window.ddlorb?.app
    if (!api || loginBusy) return
    setLoginBusy(true)
    try {
      const actual = await api.setLoginItemEnabled(!loginItemEnabled)
      setLoginItemEnabled(actual)
    } catch {
      // Keep the previous state; the tray menu reads the same OS value.
    } finally {
      setLoginBusy(false)
    }
  }

  const createShortcut = async (): Promise<void> => {
    const api = window.ddlorb?.app
    if (!api || shortcutBusy) return
    setShortcutBusy(true)
    setShortcutMessage(null)
    try {
      const ok = await api.createDesktopShortcut()
      setShortcutMessage(
        ok ? '已在桌面创建 DDLORB 快捷方式。' : '创建失败，请检查桌面权限。'
      )
    } catch {
      setShortcutMessage('创建失败，请检查桌面权限。')
    } finally {
      setShortcutBusy(false)
    }
  }

  const commitHeader = (): void => {
    const nextBadge = badge.trim().slice(0, 2) || '01'
    const nextTitle = title.trim().slice(0, 20) || 'DASHBOARD'
    setBadge(nextBadge)
    setTitle(nextTitle)
    if (
      nextBadge !== settings.headerBadge ||
      nextTitle !== settings.headerTitle
    ) {
      onChange({ headerBadge: nextBadge, headerTitle: nextTitle })
    }
  }

  // Native colour pickers fire continuously while the user drags. Preview
  // locally on every event, but only persist one merged patch after a short
  // pause instead of rewriting settings.json (and waking both windows) per frame.
  const flushColors = (): void => {
    if (colorTimerRef.current !== null) {
      window.clearTimeout(colorTimerRef.current)
      colorTimerRef.current = null
    }
    const patch = pendingColorRef.current
    pendingColorRef.current = {}
    if (Object.keys(patch).length > 0) onChange(patch)
  }

  const scheduleColor = (patch: Partial<Settings>): void => {
    onPreview(patch)
    pendingColorRef.current = { ...pendingColorRef.current, ...patch }
    if (colorTimerRef.current !== null) {
      window.clearTimeout(colorTimerRef.current)
    }
    colorTimerRef.current = window.setTimeout(() => {
      colorTimerRef.current = null
      const pending = pendingColorRef.current
      pendingColorRef.current = {}
      if (Object.keys(pending).length > 0) onChange(pending)
    }, 220)
  }

  useEffect(
    () => () => {
      if (colorTimerRef.current !== null) {
        window.clearTimeout(colorTimerRef.current)
        colorTimerRef.current = null
      }
      const pending = pendingColorRef.current
      pendingColorRef.current = {}
      if (Object.keys(pending).length > 0) onChangeRef.current(pending)
    },
    []
  )

  const commitCrop = (): void => {
    if (!naturalReady) return
    onChange({
      orbZoom: cropRef.current.zoom,
      orbX: cropRef.current.x,
      orbY: cropRef.current.y
    })
  }

  const changeZoom = (zoom: number): void => {
    if (!naturalReady) return
    setCrop((current) => {
      const limit = panLimit(base, box, zoom)
      const px = offsetToPx({ x: current.x, y: current.y }, box, limit)
      return { zoom, ...toPercent(px, zoom) }
    })
  }

  const offsetPx = offsetToPx(
    { x: crop.x, y: crop.y },
    box,
    panLimit(base, box, crop.zoom)
  )

  return (
    <section className="settings-view">
      <div className="view-head">
        <div>
          <div className="view-kicker">SETTINGS</div>
          <h2 className="view-title">设置</h2>
        </div>
      </div>

      <section className="set-card">
        <div className="set-card-head">
          <span className="set-card-title">外观 / 配色</span>
          <span className="set-card-value">
            {SKIN_LABELS[settings.skin].name} · {isDefault ? '默认色' : '自定义'}
          </span>
        </div>
        {/* The skin picker shares this card: the colour dialog is a popup that
            cannot leave the window, so every row above it pushes it further down
            and closer to being clipped. */}
        <div className="set-preview">
          <div className="set-preview-row">
            <span className="set-preview-check" />
            <span className="set-preview-title">DDLORB</span>
            <span className="set-preview-pct">60%</span>
          </div>
          <div className="set-preview-bar">
            <span style={{ width: '60%' }} />
          </div>
        </div>
        <div className="set-skins" role="radiogroup" aria-label="外观">
          {SKIN_OPTIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={settings.skin === option.id}
              className={`set-skin ${settings.skin === option.id ? 'on' : ''}`}
              onClick={() => onChange({ skin: option.id })}
            >
              <span className={`set-skin-swatch sw-${option.id}`} />
              <span className="set-skin-name">{option.name}</span>
            </button>
          ))}
        </div>
        <div className="set-colors">
          <label className="set-color">
            <span className="set-color-label">字体色</span>
            <input
              className="set-color-input"
              type="color"
              value={
                settings.foregroundColor ?? DEFAULT_TEXT_BY_SKIN[settings.skin]
              }
              aria-label="字体色"
              onChange={(event) =>
                scheduleColor({ foregroundColor: event.target.value })
              }
              onBlur={flushColors}
            />
            <span className="set-color-value">
              {settings.foregroundColor ?? '默认'}
            </span>
          </label>
          <label className="set-color">
            <span className="set-color-label">主题色</span>
            <input
              className="set-color-input"
              type="color"
              value={settings.accentColor ?? DEFAULT_ACCENT}
              aria-label="主题色"
              onChange={(event) =>
                scheduleColor({ accentColor: event.target.value })
              }
              onBlur={flushColors}
            />
            <span className="set-color-value">
              {settings.accentColor ?? '默认'}
            </span>
          </label>
          <button
            className="set-reset"
            type="button"
            disabled={isDefault}
            onClick={() => {
              if (colorTimerRef.current !== null) {
                window.clearTimeout(colorTimerRef.current)
                colorTimerRef.current = null
              }
              pendingColorRef.current = {}
              onChange({ accentColor: null, foregroundColor: null })
            }}
          >
            恢复默认
          </button>
        </div>
      </section>




      <section className="set-card">
        <div className="set-card-head">
          <span className="set-card-title">悬浮球图标</span>
          <span className="set-card-value">
            {settings.orbImage ? '自定义' : '默认'}
          </span>
        </div>
        <p className="set-card-hint">
          拖动图片选择圆形区域，滑杆缩放；支持 png / jpg / jpeg / webp，最大 8MB。
        </p>
        <div className="set-orb">
          {settings.orbImage ? (
            <span
              className="set-orb-crop"
              ref={stageRef}
              onPointerDown={(event) => {
                if (event.button !== 0 || !naturalReady) return
                event.preventDefault()
                event.currentTarget.setPointerCapture(event.pointerId)
                dragRef.current = {
                  pointerX: event.clientX,
                  pointerY: event.clientY,
                  x: crop.x,
                  y: crop.y
                }
              }}
              onPointerMove={(event) => {
                const drag = dragRef.current
                if (!drag) return
                setCrop((current) => {
                  const limit = panLimit(base, box, current.zoom)
                  const from = offsetToPx({ x: drag.x, y: drag.y }, box, limit)
                  const next = {
                    x: from.x + (event.clientX - drag.pointerX),
                    y: from.y + (event.clientY - drag.pointerY)
                  }
                  return { ...current, ...toPercent(next, current.zoom) }
                })
              }}
              onPointerUp={(event) => {
                if (dragRef.current) {
                  dragRef.current = null
                  commitCrop()
                }
                if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                  event.currentTarget.releasePointerCapture(event.pointerId)
                }
              }}
              onPointerCancel={() => {
                dragRef.current = null
                setCrop({
                  zoom: settings.orbZoom,
                  x: settings.orbX,
                  y: settings.orbY
                })
              }}
            >
              <img
                src={orbUrl ?? defaultOrb}
                alt=""
                draggable={false}
                style={{
                  width: `${base.width * crop.zoom}px`,
                  height: `${base.height * crop.zoom}px`,
                  transform: `translate(-50%, -50%) translate(${offsetPx.x}px, ${offsetPx.y}px)`
                }}
              />
            </span>
          ) : (
            <span className="set-orb-preview">
              <img src={orbUrl ?? defaultOrb} alt="" draggable={false} />
            </span>
          )}
          <div className="set-orb-actions">
            <button
              className="set-orb-pick"
              type="button"
              disabled={orbBusy}
              onClick={onPickOrb}
            >
              {orbBusy ? '处理中…' : '选择图片'}
            </button>
            <button
              className="set-reset"
              type="button"
              disabled={orbBusy || !settings.orbImage}
              onClick={onResetOrb}
            >
              恢复默认
            </button>
          </div>
        </div>
        {settings.orbImage && (
          <label className="set-orb-zoom">
            <span>缩放 {Math.round(crop.zoom * 100)}%</span>
            <input
              type="range"
              min="1"
              max="3"
              step="0.05"
              value={crop.zoom}
              disabled={!naturalReady}
              onChange={(event) => changeZoom(Number(event.target.value))}
              onPointerUp={commitCrop}
              onKeyUp={commitCrop}
              onBlur={commitCrop}
            />
          </label>
        )}
        <button
          className={`set-switch ${settings.orbRing ? 'on' : ''}`}
          type="button"
          role="switch"
          aria-checked={settings.orbRing}
          onClick={() => onChange({ orbRing: !settings.orbRing })}
        >
          <span className="set-switch-track" aria-hidden="true">
            <span className="set-switch-thumb" />
          </span>
          <span>显示悬浮球进度环</span>
        </button>
        {orbMessage && <p className="set-orb-message">{orbMessage}</p>}
      </section>

      <section className="set-card">
        <div className="set-card-head">
          <span className="set-card-title">顶部标识</span>
          <button
            className="set-link"
            type="button"
            disabled={
              settings.headerBadge === '01' &&
              settings.headerTitle === 'DASHBOARD'
            }
            onClick={() => {
              setBadge('01')
              setTitle('DASHBOARD')
              onChange({ headerBadge: '01', headerTitle: 'DASHBOARD' })
            }}
          >
            恢复默认
          </button>
        </div>
        <div className="set-identity">
          <label>
            <span>圆形标识</span>
            <input
              value={badge}
              maxLength={2}
              onChange={(event) => setBadge(event.target.value)}
              onBlur={commitHeader}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing) return
                if (event.key === 'Enter') event.currentTarget.blur()
              }}
              aria-label="顶部圆形标识文字"
            />
          </label>
          <label className="set-identity-wide">
            <span>标题</span>
            <input
              value={title}
              maxLength={20}
              onChange={(event) => setTitle(event.target.value)}
              onBlur={commitHeader}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing) return
                if (event.key === 'Enter') event.currentTarget.blur()
              }}
              aria-label="顶部标题文字"
            />
          </label>
        </div>
      </section>


      <section className="set-card">
        <div className="set-card-head">
          <span className="set-card-title">系统</span>
          <span className="set-card-value">
            {loginItemEnabled ? '开机自启已开' : '开机自启未开'}
          </span>
        </div>
        <button
          className={`set-switch ${loginItemEnabled ? 'on' : ''}`}
          type="button"
          role="switch"
          aria-checked={loginItemEnabled}
          disabled={loginBusy}
          onClick={() => void toggleLoginItem()}
        >
          <span className="set-switch-track" aria-hidden="true">
            <span className="set-switch-thumb" />
          </span>
          <span>开机自启</span>
        </button>
        <button
          className={`set-switch ${settings.hardwareAcceleration ? 'on' : ''}`}
          type="button"
          role="switch"
          aria-checked={settings.hardwareAcceleration}
          onClick={() =>
            onChange({ hardwareAcceleration: !settings.hardwareAcceleration })
          }
        >
          <span className="set-switch-track" aria-hidden="true">
            <span className="set-switch-thumb" />
          </span>
          <span>硬件加速（重启后生效）</span>
        </button>
        <p className="set-card-hint">
          开启后由显卡渲染动画，通常更省 CPU。若开启后程序没能正常启动，下次启动会自动切回软件渲染。修改后请重新启动 DDLORB。
        </p>
        <div className="set-system-actions">
          <button
            className="set-orb-pick"
            type="button"
            disabled={shortcutBusy}
            onClick={() => void createShortcut()}
          >
            {shortcutBusy ? '创建中…' : '创建桌面快捷方式'}
          </button>
        </div>
        {shortcutMessage && (
          <p className="set-orb-message">{shortcutMessage}</p>
        )}
      </section>

      <div className="set-credit" aria-hidden="true">
        <img src={defaultOrb} alt="" />
      </div>
    </section>
  )
}
