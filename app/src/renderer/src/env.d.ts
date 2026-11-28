/// <reference types="vite/client" />

import type { BoardData, DataNotice } from '../../shared/tasks'
import type { AppStatus } from '../../shared/app'
import type { OrbPickResult, Settings } from '../../shared/settings'
import type { UpdateCheckResult } from '../../shared/update'

export {}

declare global {
  interface Window {
    mikuboard?: {
      tasks?: {
        get: () => Promise<BoardData>
        getNotice: () => Promise<DataNotice | null>
        save: (data: BoardData) => Promise<BoardData>
        onChanged: (callback: (data: BoardData) => void) => () => void
      }
      app?: {
        getStatus: () => Promise<AppStatus>
        setLoginItemEnabled: (enabled: boolean) => Promise<boolean>
        setBallVisible: (visible: boolean) => Promise<boolean>
        checkForUpdates: () => Promise<UpdateCheckResult>
        createDesktopShortcut: () => Promise<boolean>
      }
      settings?: {
        get: () => Promise<Settings>
        save: (patch: Partial<Settings>) => Promise<Settings>
        onChanged: (callback: (next: Settings) => void) => () => void
      }
      orb?: {
        get: () => Promise<string | null>
        pick: () => Promise<OrbPickResult>
        reset: () => Promise<Settings>
      }
      setBallIgnore: (ignore: boolean) => void
      openPanel: () => void
      closePanel: () => void
      togglePanel: () => void
      dragStart: () => void
      dragEnd: () => Promise<boolean>
      quit: () => void
    }
  }
}
