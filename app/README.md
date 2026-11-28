# DDLORB · v0.2

Windows 桌面待办球。默认深色青绿，保留 KO 印章；四栏「任务 / 笔记 / 日历 / 设置」。

![任务页](../docs/screenshots/v02-tasks.png)

> 截图摄于 2026-11-28，v0.2.1 实际界面，示意数据；保留透明窗口边缘（与真实显示一致）。
> 重新生成：`node scripts/cdp-shot-current.mjs`（见「截图」）。

![悬浮球](../docs/screenshots/v02-ball-theme.png)

## 状态

- **版本 0.2.1，已打包为便携 zip（2026-11-28）**：`release/DDLORB-0.2.1-win.zip`（约 148 MB）；上一版 0.2.0（2026-11-28 的便携 zip），更早 0.1.0（2026-10-18）。
- 整体架构、数据流、加功能该改哪儿：见 [`../docs/ARCHITECTURE.md`](../docs/ARCHITECTURE.md)。

## 四栏

| 栏 | 能力 |
|---|---|
| **任务** | 新建（标题 / 截止日期 / 可选时间 / 每天 / 每周几循环）；点标题展开详情；进度条手动拖；完成盖 KO；次日自动归档；拖拽排序；多选后关联到笔记或批量删除；铅笔改标题（Enter / 失焦保存，Esc 取消） |
| **笔记** | 新建 / 编辑纯文本；可关联 0..n 个任务（卡片内联编辑，关联任务用 + 号选择）；创建与修改时间；按任务筛选；跳转到关联任务 |
| **日历** | 单页滚动：月视图（左上角四类形状标记：● 标注 / ■ 已完成 / □ 未完成 / ▬ 笔记）→ 选中日期的四张折叠卡「标注 / 已完成·归档任务 / 未完成任务 / 笔记」；标注可增改删；任务与笔记只读，可跳转或删除 |
| **设置** | 实时预览；主题色与字体色；顶部圆形标识与标题；悬浮球图标上传（拖动裁剪 + 1–3 倍缩放）；进度环开关；开机自启与桌面快捷方式 |

**悬浮球**：透明窗口，显示进度环；拖动 / 贴边 / 圆外点击穿透；单击开关面板。球窗口与面板读取同一份设置和同一张球心图，改色 / 换图立即同步。拖动结束把位置（`ballX` / `ballY` + 显示器 id）写进设置，重启回到原处；启动和显示器增减时按 `getAllDisplays()` 夹回可见区域。

**桌面集成**：托盘菜单（打开面板 / 显示球 / 开机自启 / 退出）、`Ctrl+Shift+Space` 全局快捷键、单实例、开机自启、自动更新提示（只提示，不自动替换）。

## 跑起来

```powershell
cd app
pnpm install
pnpm build
pnpm start
```

这台机器是 **OrayIddDriver 虚拟显示**，`pnpm dev` 会让 Electron 在启动前崩（`0x80000003`）。`pnpm start` 用 detached 启动（不继承终端 stdio）+ GPU-off + 独立 dev `userData`。

## 构建 / 测试

```powershell
pnpm typecheck
pnpm test:store   # JSON 持久化 / .bak / 按段容错 / 整份隔离提示 / 首启空 board
pnpm test:l3      # 开机自启参数 / 默认关 / 失败回读 / 托盘菜单模型
pnpm test:update  # 更新版本比较 / feed 校验 / 本地 HTTP
pnpm build
```

真实 Electron + CDP 截图脚本（需要完整访问权限，Electron 的 Mojo IPC 用命名管道）：

```powershell
node scripts/cdp-shot-current.mjs     # 重新生成 ../docs/screenshots/v02-*.png
node scripts/cdp-shot-v021.mjs        # 重新生成 ../docs/screenshots/v021-*.png（空状态 / 快捷方式结果）
```

> 开发过程中的其它一次性 CDP 验证脚本没有随开源版发布——它们绑定当时的界面结构，
> 留着只会误导。需要时按当前界面重写即可。

## 数据 / 设置

`<userData>` 为应用数据目录：

- dev：`%APPDATA%\MIKUBOARD-dev`；当前 DSH 沙箱不能写 `%APPDATA%` 时，`pnpm start` 回退到 `app\.tmp\dev-userdata`。
- 打包版：`%APPDATA%\DDLORB`（旧版 `%APPDATA%\MIKUBOARD` 不会自动迁移；复制命令见根 README）。
- 任务 / 笔记 / 标注 / 归档：`<userData>\data\tasks.json`，信封 `{ tasks, archived, notes, annotations }`。保存先写 `.tmp` 再 rename，旧文件留 `.bak`。**首启写空 board，不写演示数据**。读文件时按段容错：某一段（例如 `tasks` 不是数组）坏了只回退那一段，笔记 / 标注 / 归档照常读出，面板顶部显示提示；只有整个文件不是合法 JSON 时才改名为 `.corrupt-<timestamp>` 整份隔离，并在提示里给完整路径。旧字段（已移除的功能）读时丢弃，不做迁移。
- 设置：`<userData>\settings.json`，字段 `accentColor / foregroundColor / orbImage / orbRing / headerBadge / headerTitle / ballX / ballY / ballDisplayId`（旧文件里的 `fontScale` 读时忽略）；同样原子写 + `.bak` + 坏文件隔离。`ball*` 是悬浮球最后一次拖放的位置，启动时按当前显示器校正。
- 自定义球心：`<userData>\orb.<ext>`（单文件；重新选择会先删旧文件）。

主题色 / 字体色在渲染层按固定公式派生 `--accent* / --bg / --surface* / --text*` 写到 `<html>`；字段为 `null` 时使用 `styles.css` 的默认值。

## 已知限制

- `pnpm dev` 在本机不可用，用 `pnpm build && pnpm start`。
- `pnpm dist` 生成 `release/DDLORB-<version>-win.zip`（zip 不进 git）；执行前确认版本号，发版后再更新 Gist 的下载链接。
- 不做系统通知：截止前 / 今日摘要 / 完成都没有；逾期只做样式提示。
- 循环只有「每天」和「每周几」，没有每月 / 工作日。
- 只选日期时内部存当天 23:59；显式选 23:59 也按「只选日期」显示。
- 任务栏的「按 DDL 排序」开关尚未实现，目前只有拖拽排序。
- 球心只支持 png / jpg / jpeg / webp，单张 ≤ 8MB；裁剪由 CSS 完成，没有手动裁切 UI。
- Windows 11 托盘图标可能在通知区 `^` 里；`Ctrl+Shift+Space` 可直接开面板。
- 窗口阴影、托盘位置、多显示器跨屏拖拽需要在本机桌面上亲手确认。
- 更新提示读取公开 Gist 的 `version.json`，当前基线仍是 0.1.0；发新版时更新 Gist 的下载链接。

## 截图

当前（2026-11-28，v0.2.1 修复批 A）：

| 文件 | 内容 |
|---|---|
| `../docs/screenshots/v021-empty-state.png` | 首启空状态（磁盘上是空 board，没有演示任务） |
| `../docs/screenshots/v021-shortcut-dialog.png` | 创建桌面快捷方式后的结果提示（截图脚本使用临时 profile 和临时桌面目录） |
| `../docs/screenshots/v02-tasks.png` | 任务页 |
| `../docs/screenshots/v02-notes.png` | 笔记页 |
| `../docs/screenshots/v02-calendar.png` | 日历页 |
| `../docs/screenshots/v02-settings.png` | 设置页 |
| `../docs/screenshots/v02-ball-theme.png` | 橙色主题 + 自定义球心 |

历史截图（不要当现状）：`panel.png`、`panel-current.png`、`ball.png` 是 **v0.1**；`settings.png`、`font-*.png`、`calendar-*.png`、`notes-*.png`、`tasks-no-groups.png`、`theme-*.png`、`orb-*.png` 等是 **v0.2 过程截图**。

```powershell
cd app
pnpm build
node scripts/cdp-shot-current.mjs
node scripts/cdp-shot-v021.mjs
```

`cdp-shot-current.mjs` 使用临时 `userData`（`app/.tmp/shot-v02`），在启动后通过 `tasks.save` 把示意数据注入**自己的临时 profile**，不会碰真实任务，也不依赖 `seed`；四页用默认主题，球图用橙色主题 + `resources/icon.png` 演示自定义球心。
`cdp-shot-v021.mjs` 使用 `app/.tmp/shot-v021`，先验证首启确实是空 board 再截空状态；快捷方式写到 `app/.tmp/shot-v021/desktop`（`MIKUBOARD_SHORTCUT_TEST_DIR` 测试钩子），不碰真实桌面。

## 目录

```text
app/
  src/main/        Electron 主进程、托盘、窗口、任务 / 设置持久化、球心文件与 IPC、自启动、更新检查
  src/preload/     contextBridge 白名单（tasks / settings / orb / app）
  src/renderer/    React 面板、悬浮球、四个栏、主题派生
  src/shared/      任务 / 笔记 / 标注模型、设置类型、更新类型
  resources/       应用图标
  scripts/         CDP 冒烟 / 截图 / 测试 / 启动脚本
  design/          截图
  release/         打包产物（不进 git）
```

## 版权

代码与文档以 **MIT** 授权（见仓库根目录 `LICENSE`）。

仓库内**不包含任何第三方角色素材**：默认球心与图标是本项目自己的标志（`DDLORB`）。
如果你自己上传第三方图片作为球心自用，请自行确认授权，且不要把带第三方素材的安装包对外分发。
