import { useEffect, useRef, useState } from 'react'

import type { Settings, Skin } from '../../shared/settings'
import defaultOrb from './assets/ddlorb-logo.png'

const DEFAULT_ACCENT = '#39c5bb'
const DEFAULT_TEXT = '#e8f7f5'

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
  onPickOrb: () => void
  onResetOrb: () => void
}

export function SettingsView({
  settings,
  orbUrl,
  orbBusy,
  orbMessage,
  onChange,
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
  const [crop, setCrop] = useState({
    zoom: settings.orbZoom,
    x: settings.orbX,
    y: settings.orbY
  })
  const cropRef = useRef(crop)
  cropRef.current = crop
  const stageRef = useRef<HTMLSpanElement>(null)
  const dragRef = useRef<{
    pointerX: number
    pointerY: number
    x: number
    y: number
  } | null>(null)

  useEffect(() => {
    setCrop({ zoom: settings.orbZoom, x: settings.orbX, y: settings.orbY })
  }, [settings.orbImage, settings.orbZoom, settings.orbX, settings.orbY])

  useEffect(() => {
    setBadge(settings.headerBadge)
    setTitle(settings.headerTitle)
  }, [settings.headerBadge, settings.headerTitle])

  useEffect(() => {
    let alive = true
    void window.mikuboard?.app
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
    const api = window.mikuboard?.app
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
    const api = window.mikuboard?.app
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

  const maxOffset = (crop.zoom - 1) * 50

  const commitCrop = (): void => {
    onChange({
      orbZoom: cropRef.current.zoom,
      orbX: cropRef.current.x,
      orbY: cropRef.current.y
    })
  }

  const changeZoom = (zoom: number): void => {
    const max = (zoom - 1) * 50
    setCrop((current) => ({
      zoom,
      x: Math.min(max, Math.max(-max, current.x)),
      y: Math.min(max, Math.max(-max, current.y))
    }))
  }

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
          <span className="set-card-title">实时预览</span>
        </div>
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
      </section>

      <section className="set-card">
        <div className="set-card-head">
          <span className="set-card-title">外观</span>
          <span className="set-card-value">
            {SKIN_LABELS[settings.skin].name}
          </span>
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
      </section>

      <section className="set-card">
        <div className="set-card-head">
          <span className="set-card-title">主题色 / 字体色</span>
          <span className="set-card-value">
            {isDefault ? '默认' : '自定义'}
          </span>
        </div>
        <div className="set-colors">
          <label className="set-color">
            <span className="set-color-label">主题色</span>
            <input
              className="set-color-input"
              type="color"
              value={settings.accentColor ?? DEFAULT_ACCENT}
              aria-label="主题色"
              onChange={(event) =>
                onChange({ accentColor: event.target.value })
              }
            />
            <span className="set-color-value">
              {settings.accentColor ?? '默认'}
            </span>
          </label>
          <label className="set-color">
            <span className="set-color-label">字体色</span>
            <input
              className="set-color-input"
              type="color"
              value={settings.foregroundColor ?? DEFAULT_TEXT}
              aria-label="字体色"
              onChange={(event) =>
                onChange({ foregroundColor: event.target.value })
              }
            />
            <span className="set-color-value">
              {settings.foregroundColor ?? '默认'}
            </span>
          </label>
          <button
            className="set-reset"
            type="button"
            disabled={isDefault}
            onClick={() =>
              onChange({ accentColor: null, foregroundColor: null })
            }
          >
            恢复默认
          </button>
        </div>
      </section>

      <section className="set-card">
        <div className="set-card-head">
          <span className="set-card-title">顶部标识</span>
          <span className="set-card-value">
            {settings.headerBadge === '01' &&
            settings.headerTitle === 'DASHBOARD'
              ? '默认'
              : '自定义'}
          </span>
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
                if (event.key === 'Enter') event.currentTarget.blur()
              }}
              aria-label="顶部标题文字"
            />
          </label>
        </div>
        <div className="set-identity-actions">
          <button
            className="set-reset"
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
                if (event.button !== 0) return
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
                const stage = stageRef.current
                if (!drag || !stage) return
                const size = stage.clientWidth || 1
                setCrop((current) => ({
                  ...current,
                  x: Math.min(
                    maxOffset,
                    Math.max(
                      -maxOffset,
                      drag.x + ((event.clientX - drag.pointerX) / size) * 100
                    )
                  ),
                  y: Math.min(
                    maxOffset,
                    Math.max(
                      -maxOffset,
                      drag.y + ((event.clientY - drag.pointerY) / size) * 100
                    )
                  )
                }))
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
              }}
            >
              <img
                src={orbUrl ?? defaultOrb}
                alt=""
                draggable={false}
                style={{
                  transform: `translate(${crop.x}%, ${crop.y}%) scale(${crop.zoom})`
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
