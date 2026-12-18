import { contextBridge, ipcRenderer } from 'electron'
import type { IpcRendererEvent } from 'electron'

import type { BoardData, DataNotice } from '../shared/tasks'
import type { AppStatus } from '../shared/app'
import type { OrbPickResult, Settings } from '../shared/settings'
import type { UpdateCheckResult } from '../shared/update'

const tasks = {
  get: (): Promise<BoardData> =>
    ipcRenderer.invoke('tasks:get') as Promise<BoardData>,
  getNotice: (): Promise<DataNotice | null> =>
    ipcRenderer.invoke('tasks:notice') as Promise<DataNotice | null>,
  save: (next: BoardData): Promise<BoardData> =>
    ipcRenderer.invoke('tasks:save', next) as Promise<BoardData>,
  onChanged: (callback: (next: BoardData) => void): (() => void) => {
    const listener = (_event: IpcRendererEvent, next: BoardData): void => {
      callback(next)
    }
    ipcRenderer.on('tasks:changed', listener)
    return () => {
      ipcRenderer.removeListener('tasks:changed', listener)
    }
  },
  onNotice: (callback: (notice: DataNotice | null) => void): (() => void) => {
    const listener = (
      _event: IpcRendererEvent,
      notice: DataNotice | null
    ): void => {
      callback(notice)
    }
    ipcRenderer.on('tasks:notice-changed', listener)
    return () => {
      ipcRenderer.removeListener('tasks:notice-changed', listener)
    }
  },
  onFlushRequest: (callback: () => void | Promise<void>): (() => void) => {
    const listener = (): void => {
      void Promise.resolve()
        .then(() => callback())
        .catch(() => {
          // The main process still gets the done signal and a save error is
          // surfaced in the UI by the hook itself.
        })
        .finally(() => {
          ipcRenderer.send('tasks:flush-done')
        })
    }
    ipcRenderer.on('tasks:flush-request', listener)
    return () => {
      ipcRenderer.removeListener('tasks:flush-request', listener)
    }
  }
}

/** Settings live in the main process; the renderer never touches the file. */
const settings = {
  get: (): Promise<Settings> =>
    ipcRenderer.invoke('settings:get') as Promise<Settings>,
  save: (patch: Partial<Settings>): Promise<Settings> =>
    ipcRenderer.invoke('settings:save', patch) as Promise<Settings>,
  onChanged: (callback: (next: Settings) => void): (() => void) => {
    const listener = (_event: IpcRendererEvent, next: Settings): void => {
      callback(next)
    }
    ipcRenderer.on('settings:changed', listener)
    return () => {
      ipcRenderer.removeListener('settings:changed', listener)
    }
  }
}

/**
 * v0.2 §3.7-B: the main process owns the file and only hands back a data URL,
 * never a path. Picking opens the native dialog inside the main process.
 */
const orb = {
  get: (): Promise<string | null> =>
    ipcRenderer.invoke('orb:get') as Promise<string | null>,
  pick: (): Promise<OrbPickResult> =>
    ipcRenderer.invoke('orb:pick') as Promise<OrbPickResult>,
  reset: (): Promise<Settings> =>
    ipcRenderer.invoke('orb:reset') as Promise<Settings>,
  onChanged: (callback: () => void): (() => void) => {
    const listener = (): void => callback()
    ipcRenderer.on('orb:changed', listener)
    return () => {
      ipcRenderer.removeListener('orb:changed', listener)
    }
  }
}

/**
 * App-level status and the login-item / ball toggles that the tray exposes.
 * Whitelisted calls only; no raw ipcRenderer and no secrets.
 */
const app = {
  getStatus: (): Promise<AppStatus> =>
    ipcRenderer.invoke('app:status') as Promise<AppStatus>,
  setLoginItemEnabled: (enabled: boolean): Promise<boolean> =>
    ipcRenderer.invoke('app:login-item:set', enabled) as Promise<boolean>,
  setBallVisible: (visible: boolean): Promise<boolean> =>
    ipcRenderer.invoke('app:ball:set-visible', visible) as Promise<boolean>,
  checkForUpdates: (): Promise<UpdateCheckResult> =>
    ipcRenderer.invoke('app:update:check') as Promise<UpdateCheckResult>,
  createDesktopShortcut: (): Promise<boolean> =>
    ipcRenderer.invoke('app:desktop-shortcut:create') as Promise<boolean>
}

const api = {
  tasks,
  settings,
  orb,
  app,
  setBallIgnore: (ignore: boolean): void => {
    ipcRenderer.send('ball:set-ignore', ignore)
  },
  openPanel: (): void => {
    ipcRenderer.send('panel:open')
  },
  closePanel: (): void => {
    ipcRenderer.send('panel:close')
  },
  togglePanel: (): void => {
    ipcRenderer.send('panel:toggle')
  },
  showBallMenu: (): void => {
    ipcRenderer.send('ball:show-menu')
  },
  dragStart: (): void => {
    ipcRenderer.send('ball:drag-start')
  },
  dragEnd: (): Promise<boolean> =>
    ipcRenderer.invoke('ball:drag-end') as Promise<boolean>,
  quit: (): void => {
    ipcRenderer.send('app:quit')
  }
}

contextBridge.exposeInMainWorld('ddlorb', api)

export type DdlorbApi = typeof api
