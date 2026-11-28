/**
 * Pure tray-menu model.
 *
 * Keeping labels and checked flags out of `Menu.buildFromTemplate` makes the
 * menu state testable without creating a real `Tray` (which can fail on some
 * Windows shells and must never take down the panel or the shortcut).
 */

export type TrayStateInput = {
  packaged: boolean
  loginItemEnabled: boolean
  ballVisible: boolean
}

export type TrayMenuModel = {
  openPanel: string
  ball: {
    label: string
    checked: boolean
  }
  loginItem: {
    label: string
    checked: boolean
  }
  quit: string
}

export function buildTrayMenuModel(input: TrayStateInput): TrayMenuModel {
  return {
    openPanel: '打开面板',
    ball: {
      label: '显示悬浮球',
      checked: input.ballVisible
    },
    loginItem: {
      label: input.packaged ? '开机自启' : '开机自启（dev）',
      checked: input.loginItemEnabled
    },
    quit: '退出 DDLORB'
  }
}
