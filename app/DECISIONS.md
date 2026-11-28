# DECISIONS

> ## ⚠️ 这是 v0.1 的决策记录（历史）
>
> **下列决策已被 v0.2 推翻，只作历史参考：**
>
> - **AI 相关全部作废**（DeepSeek / mock / BYOK / Key / 预览确认 / AI 工具语义 / AI 页）
>   → v0.2 **整栏删除**，源码、IPC、preload、脚本、`ai-settings.json` 均已移除。
> - **子任务与占比**（含「合计必须 100% 才能 KO」）
>   → v0.2 **整体移除**，进度改为纯手动。
> - **备忘 / 档案页**
>   → 由「笔记」与「日历」取代。
> - **内置皮肤 DIVA-01 / LILY-00**
>   → v0.1 未实现，v0.2 也不做。
>
> **现行决策见 [`../docs/ARCHITECTURE.md`](../docs/ARCHITECTURE.md)。**
> 本文件保留的价值：记录 v0.1 为什么这样选（窗口 / 拖拽 / 持久化 / 托盘等仍然有效）。


- 2026-10-17：**自用**。不做公开发行、签名、商店素材、商标 / 授权。
- 2026-10-17：**Electron**，不用 Tauri。当前机器没有 Rust；全 TS 迭代快。
- 2026-10-17：**DeepSeek**，默认 `deepseek-flash`；Key 只进主进程 / `safeStorage`，不进渲染层。
- 2026-10-17：**无 slogan**。界面只保留 `MIKUBOARD` 字标。
- 2026-10-17：**深色单色青绿**。唯一彩色 `#39C5BB`；不用红 / 金 / 绯。
- 2026-10-17：**保留 KO 印章**。任务完成时显示，右上方，青描边 + 旋转。
- 2026-10-17：**早期球心曾使用本地自备图片**（裁成透明圆形、去水印）。该素材已在开源整理时移除；现在默认球心为本项目自己的标志。
- 2026-10-18：**只保留座舱球心**（原图去水印 / 去头发红粉反光，保留原图）。立绘和图标切换器已删除，L0 定稿。
- 2026-10-17：**面板 18px 圆角 + 卡片化任务 + 青色高光**；比早期方角海报更耐看。
- 2026-10-17：**去掉球与面板的矩形外阴影**。原因是 CSS 外阴影被透明窗口裁切，加上 Windows 原生窗口阴影；改用内阴影 + `thickFrame:false`。
- 2026-10-18：L0 定稿：只保留座舱球心，重打包。
- 2026-10-17：**早期曾计划内置角色皮肤**；最终未实现，相关角色素材已在开源整理时全部移除。
- 2026-10-17：v0.1 只做 3+1：任务与截止、子任务与进度、AI 一句话、每日开关。不做提醒 / COMBO / 多主题 / 统计 / 云同步 / 语音。
- 2026-10-17：数据先用 `localStorage`；L1 迁主进程 JSON，之后视情况上 SQLite。
- 2026-10-18：**L1 数据落主进程 JSON**（`userData/data/tasks.json`，`.tmp` 原子写 + `.bak` + `.corrupt-*` 隔离回 seed）。不引入 SQLite / 原生编译。`overdue` 改为由 `dueAt` 派生，不再落盘；删除任务改为确认弹层（同日替换撤销 toast）。
- 2026-10-18：**本机用 `pnpm start` 验收，不用 `pnpm dev`**。OrayIddDriver 虚拟显示 + electron-vite 继承终端 stdio 会让 Electron 启动前崩（`0x80000003`）。`start-electron.mjs` detached 启动、GPU-off、独立 dev userData、dev 跳过单实例锁；生产保留单实例锁并调用 `app.disableHardwareAcceleration()`。
- 2026-10-18：**球的点击穿透由主进程轮询光标**（50ms，半径 45px），不依赖渲染层 `mousemove`；托盘创建失败不阻断面板 / 快捷键。原因是 Oray 远程显示下转发 mousemove 不可靠，球会一直保持 click-through。
- 2026-10-18：按用户要求去掉球上的剩余数字徽标；删除面板顶部“今日”横幅与“待办 / 完成”统计，主体字号略放大。保留进度环、深色青绿、卡片结构与 KO。
- 2026-10-18：任务标题支持展开后用铅笔图标内联编辑；Enter / 失焦保存，Esc 取消，空标题不覆盖。子任务标题同日追加（见下一条）。
- 2026-10-18：**分组 / 排序**：`tasks.json` 升级为 `{ tasks, groups }`（旧裸数组自动迁移）；`Task.groupId`，分组含 `title/collapsed`。条目最右侧三横杠用 Pointer 事件拖拽排序（任务只在同组内换位，子任务 / 分组同理）；上下箭头删除，避免和拖拽重复。任务 / 子任务 / 分组的编辑入口统一用铅笔图标，不再用“改 / 改标题”文字。
- 2026-10-18：**子任务占比**：`Subtask.percent` 整数，手动锁定；任务进度 = 已完成子任务占比之和。改一个不自动改其他；合计不是 100% 时任务行 / 详情提示，且 `isDone` 返回 false，任务不能 KO，直到合计调回 100。增删子任务保留其余值，可能触发提示；旧数据没有占比字段时自动均分。
- 2026-10-18：**球拖拽后点击命中**：球窗口在不同 DPI / 显示器间可能被系统改宽，`.ball-root` 改为 100% 铺满并居中；命中半径用半窗（≈56px）而不是固定 45；drag-end 后立即按光标位置重算 ignore，拖拽中保持 interactive，并加 10 秒 watchdog 防 pointerup 丢失。
- 2026-10-18：任务 / 子任务 / 分组删除统一用垃圾桶图标 + 确认弹层（取消 / 删除）；撤销 toast 删除。任务展开箭头删除，点击任务主体（标题 / 元信息 / 截止）展开或折叠，进度条和编辑输入框不触发展开。
- 2026-10-18：**L2 前置**：底部导航“任务 / AI 助手（占位）/ 档案 / 备忘”；多选支持全选、移动分组 / 未分组 / 新建分组、批量删除确认。
- 2026-10-18：**归档自动化**：`BoardData` 扩展 `{ archived, memos }`，`Task.completedAt` 在变成 KO 时写入、取消完成时清空；主进程在启动、`tasks:get/save`、每分钟调用 `archiveDue()`，按**完成日**把跨天 KO 移入档案。没有手动归档 / 恢复；归档删除永久。今天完成的任务今天不归档。
- 2026-10-18：**备忘**：`Memo { id, text, date, createdAt }`，`date` 为空是普通备忘，有日期是日程；备忘页月历按日期计数，创建 / 删除 / 筛选，不做系统通知、时间和重复规则。AI 页当时只占位，同日后续完成 mock + BYOK provider。
- 2026-10-18：**L2 AI 先 mock 后 BYOK**。Provider 抽象为 `complete()`；`MockAiProvider` 用于本地演示，`ByokAiProvider` 调 OpenAI-compatible `/chat/completions`，带工具 schema，不做代理服务。真实 Key 验收已用 `scripts/cdp-byok-real.mjs` 通过。
- 2026-10-18：**BYOK 请求安全**：Key 只放在主进程 Authorization header；45 秒超时；HTTP 401/403/404/429/5xx 映射为友好错误，provider 返回的错误文本按 Key 脱敏；兼容 legacy `function_call`；不打印请求 / 响应。
- 2026-10-18：**真实 Key 验收通过**：DeepSeek `https://api.deepseek.com` + `deepseek-flash` 的 `ask_today`、`create_task` 预览 / 确认 / 撤销都通过。真实 Key 测试用临时 userData，并复制 `Local State`（OSCrypt 元数据），否则 safeStorage 无法解密；用户实际设置里的 mode 当时仍是 mock，日常使用需手动切 BYOK。
- 2026-10-18：**L2 重打包**：用户明确要求后执行 `pnpm dist`，生成 `release/MIKUBOARD-0.1.0-win.zip`（155,749,509 bytes，20:53）。包含 L0-L2 + AI mock/BYOK + Key 睁眼开关 + 悬浮球拖拽 / 边缘贴边 + 面板打开闪屏 + 点球切换面板；不含用户数据 / Key。打包版使用独立 `%APPDATA%\MIKUBOARD` profile。
- 2026-10-18：**AI 写操作 = 预览计划 + 确认后原子应用**。工具调用先在主进程解析为 `AiOperation[]`，预览期间不改任务；确认时在克隆上顺序校验 / 应用，写盘成功后广播。一次撤销使用执行前任务快照：恢复被改任务、删除本次新建任务，不恢复归档 / 备忘。AI 操作不直接改渲染层任务数组。
- 2026-10-18：**AI Key 只用主进程 `safeStorage`**。`userData/data/ai-settings.json` 存加密后的 Key（无 `.bak`），渲染层只拿 `configured`；Key 不进日志、错误、preview、聊天内容。默认模式 `mock`，DeepSeek 预设 `https://api.deepseek.com` + `deepseek-flash`，baseUrl / model 都可改；以后加 proxy 只实现同一 provider 接口。
- 2026-10-18：**AI 工具语义**：`set_progress` 对无子任务设 manual，对有子任务只允许 0 / 100（全部取消 / 勾选）；`add_subtask` 会重新分配占比保证合计 100，预览标注“均分 / 按比例调整”；`ask_today` 只读。
- 2026-10-18：**悬浮球拖拽改为主进程光标轮询**。渲染层 pointermove / screenX 在 Oray 和 150% DPI 下会在窗口移动时断掉，导致拖拽卡住。现在 `ball:drag-start` 由主进程记录真实光标和窗口原点，16ms 轮询 `screen.getCursorScreenPoint()` 并移动窗口；拖动时按**所有显示器工作区并集**夹取，不按光标所在显示器夹取；每帧固定回 112 逻辑尺寸，边界允许透明留白出界，让可见球心贴边；松手不再保留 14px 边距。renderer 只发 start / end，`drag-end` 返回 `moved` 决定点击还是拖拽。`cdp-ball-drag-check.mjs` 用真实 OS 鼠标验证 -120/-80 DIP、左边缘贴边、反向拖回和点击开面板。
- 2026-10-18：**点球切换面板**：面板隐藏时点球 `panel:toggle` 打开，已打开时再点收起；`ball:drag-start` 不再立即关面板，只有拖拽超过 3px 才关，避免点击时“先关再开”。`cdp-ball-drag-check.mjs` 验证第一下打开、第二下收起。
- 2026-10-18：**面板打开不闪**：移除 `.sheet` 的 `panel-in` 入场动画（隐藏窗口首次显示会重播，造成整块面板闪一下）；`openPanel` 先 opacity 0 + show，30ms 后 opacity 1，让透明窗口先出透明帧；`closePanel` 恢复 opacity 1。新增 `cdp-panel-open-check.mjs` 验证连续打开无 `panel-in` 重播。
- 2026-10-18：**AI 页**：输入、加载态、错误态、设置面板、预览卡、确认 / 取消、一次撤销；AI 组件常驻（`hidden` 切页）以保留会话和待确认预览。
- 2026-10-18：**L3 托盘菜单**：打开面板 / 显示悬浮球（checkbox）/ 开机自启（checkbox）/ 退出；菜单状态变化后重建。托盘创建或菜单重建失败只写 debug log，不阻断面板、球和 `Ctrl+Shift+Space`。`Ctrl+Shift+Space` 仍是唯一全局快捷键，托盘菜单里显示同一个组合键。
- 2026-10-18：**L3 开机自启用 `app.setLoginItemSettings`**，只写 HKCU（`...\CurrentVersion\Run` + StartupApproved），不需要管理员权限。默认关；启动时只读不写；只在托盘手动勾选时写。打包版注册 `MIKUBOARD.exe`，无参数；dev 注册 `electron.exe` + app 路径 + `--disable-gpu --no-sandbox --mikuboard-user-data=<dev profile>`，主进程启动时解析该参数，dev 用独立 AUMID `com.mikuboard.app.dev` 避免覆盖打包版条目。写入后读回 OS 实际状态；权限 / 策略拒绝时复选框回到实际值并写日志，不假装成功。
- 2026-10-18：**L3 不做系统通知**（用户选择“都不做”）：没有截止前 / 今日摘要 / 完成通知，也没有云推送；L1 的“逾期只做样式”保持不变。以后要加，先重新确认做哪些、去重规则。
- 2026-10-18：**L3 测试**：`pnpm test:l3` 单测自启参数 / 默认关 / 失败读回 / 托盘模型；`scripts/cdp-l3-check.mjs` 用模拟自启命令行跑真实 Electron。当前 DSH 令牌禁止写 HKCU，真实自启开关与重启拉起步在普通桌面手动验收；不为此改发布策略或引入安装器 / 管理员权限。
- 2026-10-18：**桌面验收补充**：重启后 Windows per-monitor 缩放被重置为 100%（`DpiValue=-2`）；MIKUBOARD 源码没有 DPI / 显示注册表写入，已备份原值并恢复 150%（`DpiValue=0` + `SPI_SETLOGICALDPIOVERRIDE(0)`），属于 Windows / Oray 显示环境问题，不是应用行为。自启项 `com.mikuboard.app = D:\mikuboard_L3.0\MIKUBOARD.exe` 存在，主进程 21:53:57 由 Explorer 拉起（Windows 启动项有延迟）；`Ctrl+Shift+Space` 用合成按键验证可开合面板。
- 2026-10-18：**L3 重打包**：用户明确要求“直接打 zip”后执行 `pnpm dist`，生成 `release/MIKUBOARD-0.1.0-win.zip`（155,750,114 bytes，21:39，SHA256 `BF755678…874C5A`）；旧 L2 包备份为 `MIKUBOARD-0.1.0-win-l2.zip`。zip 含 `MIKUBOARD.exe` / `resources/app.asar`，无 `tasks.json` / `ai-settings.json` / `data/`；`app.asar` 只有生产依赖 + `out` + `package.json`。`scripts/cdp-packaged-check.mjs` 验证打包版 `packaged=true` / `trayCreated=true`。打包版快捷键注册测试时被旧 dev 实例占用，验收前先退出旧实例。
- 2026-10-18：**快速自启（系统层，不改应用代码）**：用户反馈 Run 启动项延迟超过 1 分钟。已设 `HKCU\...\Explorer\Serialize\StartupDelayInMSec=0`，并用一次 UAC 创建当前用户 `ONLOGON` 任务 `MIKUBOARD-Autostart`（交互式、允许电池、无延迟）。任务调用 `%APPDATA%\MIKUBOARD\autostart.ps1`；助手读取 Run 项，只有托盘“开机自启”开着才启动，启动前把 Run 项在 `StartupApproved` 写成 `03 00…`（禁用 Explorer 重复启动），已运行则跳过。手动从停止状态运行任务约 5 秒拉起应用；`loginItemEnabled` 仍为 true，托盘开关状态一致。源码 `scripts/fast-autostart.ps1`、一键重建 `scripts/install-fast-autostart.ps1` / `.cmd`，日志 `%APPDATA%\MIKUBOARD\autostart.log`。任务创建需要管理员，已获用户同意；zip 未因此改动。
- 2026-10-18：**L3 验收完成**：用户确认重启后快速自启、托盘菜单、`Ctrl+Shift+Space`、球拖拽 / 贴边、面板、AI mock、BYOK 全部通过。
- 2026-10-18：**一键重建快速自启**：新增 `scripts/install-fast-autostart.ps1` + `install-fast-autostart.cmd`。脚本自提权（一次 UAC），写 `%APPDATA%\MIKUBOARD\autostart.ps1`、启用 HKCU Run 项、注册 `MIKUBOARD-Autostart`（ONLOGON、当前用户、交互、允许电池、无延迟）、把 Run 项写 `StartupApproved=03`；支持 `-Remove`（移除快速任务，保留普通 Run 自启）和 `-DryRun`。已用临时任务名实测重建并删除，正式任务未动；安装日志 `%APPDATA%\MIKUBOARD\fast-autostart-install.log`。脚本不在 zip 里，换机器时随 zip 一起发。
- 2026-10-18：**L4 自动更新选 A（只提示，不自动替换）**：保持 zip 分发，不加安装器 / 签名 / 管理员。主进程请求公开 `version.json`，有新版本时托盘 + 一次弹窗提示，点下载只打开浏览器。`UPDATE_FEED_URL` 已指向公开 Gist 的**不带 revision** raw 地址（改 Gist 内容不用重编译）；私有 GitHub 仓库不能匿名检查。检查启动 10 秒后 + 每 24 小时；托盘“检查更新…”手动检查。测试 `pnpm test:update` / `scripts/cdp-update-check.mjs` 通过。代码已打进 23:53 的 L4.1 zip。
- 2026-10-18：**GitHub**：本地 git 仓库初始化并提交（main），早期 push 到私有仓库作备份；匿名读取被要求登录验证为 Private。zip 不进 git（155MB > GitHub 100MB 单文件限制），走 Releases / 网盘。**公开仓库前必须替换球心 / 角色素材并重建历史**——2026-11-28 已执行：角色素材全部移除，公开仓库以单次提交建立。
- 2026-10-18：**手动每天循环**：`daily` 开关加到新建表单和任务详情。主进程 `rollDailyTask()` 在 `archiveDue()` 里跨天重置：清 `completedAt`、`manual=0`、子任务 `done=false`，dueAt 滚到今天（日期型 23:59，带时间保留时分）；daily 任务永不进档案。只做“每天”，不做每周 / 每月 / 工作日；AI 新建任务仍默认 `daily=false`。
- 2026-10-18：**截止只选日期**：新建 / 详情改为“日期 + 可选时间”；时间留空存当天 23:59，按日期型显示（`10.20` / `今天` / `明天`，不带时间）；填时间才显示时分。新增 `toDateLocal` / `toTimeLocal` / `fromDateAndTimeLocal` / `isDateOnlyDue`。`formatDueAt` 的日期型“昨天”也不显示 23:59。验收 `pnpm test:store` + `scripts/cdp-daily-date-check.mjs`。
- 2026-10-18：**L4.1 重打包**：用户明确要求后执行 `pnpm dist`，生成 `release/MIKUBOARD-0.1.0-win.zip`（155,754,172 bytes，23:53，SHA256 `6AA19240…5BB5C4`），包含每天循环、日期截止、自动更新提示（`UPDATE_FEED_URL` 已指向公开 Gist）、托盘 / 开机自启、AI mock/BYOK；zip 78 项，含 `MIKUBOARD.exe` / `resources/app.asar`，无 `tasks.json` / `ai-settings.json` / `data/`；`app.asar` 101 项。L3 备份 `MIKUBOARD-0.1.0-win-l3.zip`，L2 备份 `MIKUBOARD-0.1.0-win-l2.zip`。打包版冒烟 `packaged=true` / `trayCreated=true` / `updateFeedConfigured=true`。
- 2026-10-19 00:08：**自动更新检查验收成功**。Gist `version=0.1.0`、`downloadUrl` 先指向 `https://github.com/4everbard/mikuboard/releases`；用户桌面点托盘“检查更新…”显示“已是最新版本 v0.1.0”，不再报下载地址无效。基线不提示更新；真正发 0.1.1 时再把 `downloadUrl` 换成公开 / 网盘 zip 链接。
- 2026-11-28：**v0.2.1 修复批 A（6 条）**。
  - **快捷方式异步化**：`spawnSync(powershell, timeout 15000)` 会冻结主进程，改成 `promisify(execFile)` + 5 秒超时，IPC handler 变 async；保留 `shell.writeShortcutLink` 兜底。用 CDP 验证创建期间第二个 IPC 仍 0ms 返回、面板可关闭。
  - **数据按段容错**：`normalizeBoardSections()` 在 load 时逐段 try/catch，某段坏了只回退该段；只有整份 JSON 不可解析才改名为 `.corrupt-*`。`TaskStore.notice()` 把损坏段或隔离路径交给面板顶部 `role=alert` 提示，不再静默 seed。保存仍走严格 `normalizeBoard()`，坏 IPC 负载不会写盘。
  - **Escape 归渲染层**：删除 main 的 `before-input-event` 全局 hide；面板按「确认弹层 > 关联弹层 > 打开中的日期/时间/重复/关联菜单 > 文本框 > 关闭面板」处理。笔记 textarea 的 Esc 取消编辑且不落盘（blur 保存加 skip 标志）；日期/时间菜单补 window 级 Esc（portal 里也能关）。
  - **首启不写演示数据**：`createSeedBoard()` 改为空 board，删除 4 条演示任务（含旧产品名「发布 mikuboard v0.1」）。截图脚本改为在自己的临时 profile 里 `tasks.save` 注入演示数据；当时另写了一个 `cdp-shot-v021.mjs` 验证首启 0 条任务，**该脚本与它产出的两张图后来一并删除**（一次性验证，界面改了就失效）。
  - **悬浮球位置持久化**：`Settings` 增加 `ballX / ballY / ballDisplayId`；drag-end 落盘，启动和 `display-removed / added / metrics-changed` 时按 `getAllDisplays()` 夹回可见工作区并回写。真机 CDP + OS 光标拖拽验证重启保持。
  - **日期头跨午夜**：`useMemo(formatDate, [localDateKey(now)])`，30 秒定时器跨日后标题日期跟着变；CDP 假时钟 +24h 验证。
- 2026-11-28：**v0.2.1 收尾与打包**。
  - **设置页顺序**：「实时预览」移到「主题色 / 字体色」上方，调色时先看到预览；`cdp-shot-current.mjs` 的设置页截图改为滚到顶部。
  - **术语统一**：日历里“给某一天写一条内容”的功能一律叫**标注**（卡片标题、按钮、aria、提示都已是 `标注`）；**标记**只指日期左上角的点 / 形状。设置页的「圆形标记」改成「圆形标识」，避免和日历标记混淆；README 同步。
  - **版本 0.2.1**：`package.json` / header 从 0.2.0 bump 到 0.2.1，重新生成全部截图。
  - **打包**：`pnpm dist` 生成 `release/DDLORB-0.2.1-win.zip`（2026-11-28 20:13，155,405,719 bytes，SHA256 `CE76C15D…D7D749`），80 项，含 `DDLORB.exe` / `resources/app.asar`，无 `tasks.json` / `settings.json` / `data/`。打包版冒烟 `packaged=true` / `trayCreated=true` / header `v0.2.1` / 首启空 board；zip 不进 git。
  - **去掉全局快捷键**：`Ctrl+Shift+Space` 实际用得很少，删掉 `globalShortcut` 的注册与注销、托盘「打开面板」的 accelerator，以及 `AppStatus.shortcutRegistered` 字段；相关注释同步改掉。托盘菜单的「打开面板」仍然可用。
