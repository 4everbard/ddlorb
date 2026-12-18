# 架构

> 一页讲清它怎么跑起来。读完应该知道：数据在哪、谁能改、加功能该改哪儿。

## 一句话

**两个窗口（悬浮球 + 面板）、一个主进程、一份 JSON 文件。**

悬浮球和面板是同一份前端代码的两个视图，靠 URL 参数区分；数据全部由主进程持有，  
渲染层只拿到副本，任何改动都要绕一圈回到主进程才落盘。面板窗口是**首次打开时才创建**的，
不打开面板时只有悬浮球一个窗口常驻。

## 进程与窗口

```
┌──────────────── 主进程 (app/src/main) ────────────────┐
│  窗口管理 · IPC · 数据读写 · 托盘/自启/更新 · 日志      │
└───────▲───────────────────────────────▲──────────────┘
        │ preload (contextBridge)       │
┌───────┴────────┐              ┌───────┴────────┐
│ 面板 420×680    │              │ 悬浮球 112×112  │
│ ?win=panel     │              │ ?win=ball      │
└────────────────┘              └────────────────┘
        同一个 renderer bundle（App.tsx 按 win 分支）
```

| 层        | 目录                 | 职责                               |
| -------- | ------------------ | -------------------------------- |
| main     | `app/src/main`     | 唯一的数据写者、窗口生命周期、系统集成              |
| preload  | `app/src/preload`  | 白名单 IPC，`contextIsolation` 下唯一的桥 |
| renderer | `app/src/renderer` | 界面与状态，不直接碰文件系统                   |
| shared   | `app/src/shared`   | 数据模型与纯函数（主/渲染都 import）           |

## 数据流

```
用户操作 → 渲染层算出新 BoardData → window.ddlorb.tasks.save(board)
        → IPC 'tasks:save' → 主进程 TaskStore.save()
        → JSON 原子写（tmp + rename）+ .bak
        → 广播 'tasks:changed' → 两个窗口各自 reload
```

**单向、可预测**：界面永远不是数据的真相来源。

这条绕路是有意的：

- 两个窗口天然一致（球上的进度环和面板里的任务列表永远同一份数据）
- 崩溃和并发都收敛到一个写入点
- 校验（`normalizeBoard`）集中在一处，旧的坏字段在读取时被丢弃

## 数据模型

定义在 `app/src/shared/tasks.ts`：

```ts
BoardData = { tasks: Task[], notes: Note[], annotations: Annotation[], archived: Task[] }

Task   = { id, title, dueAt, dueLabel?, daily, weeklyDay, manual, completedAt, pinned }
Note   = { id, text, taskIds[], createdAt, updatedAt }
Annotation = { id, date, text }        // date 是本地日期键 'YYYY-MM-DD'
```

- **进度是手填的**（`manual: 0–100`），没有父子任务、没有自动汇总。
- **周期**：`daily` 为真表示每天；`weeklyDay`（0=周日..6=周六）表示每周几；  
  两者都为假即不重复。每天任务跨天重置完成；每周任务在选定那天重置并把截止时间  
  滚到下一次；都不进归档。
- **笔记与任务是 0..n 关系**，存 `taskIds`。删除任务时只从 `taskIds` 里摘掉 id，笔记保留。
- **归档**按完成时间进入 `archived`，日历按完成日展示。
- `pinned` 的任务排在列表最前。

设置是另一份独立文件（`settings.json`），只有少数几个键：主题色、字体色、  
顶部标识、球心图片与裁剪、进度环开关、球位置、硬件加速开关（默认开，修改后重启生效）。

## 文件在哪

`<userData>` 由 Electron 按应用名给出：开发是 `%APPDATA%\DDLORB-dev`，打包版是 `%APPDATA%\DDLORB`。

| 文件 | 内容 |
|---|---|
| `<userData>\data\tasks.json` | 信封 `{ tasks, archived, notes, annotations }` |
| `<userData>\settings.json` | `skin / accentColor / foregroundColor / orbImage / orbZoom / orbX / orbY / orbRing / headerBadge / headerTitle / ballX / ballY / ballDisplayId` |
| `<userData>\orb.<ext>` | 用户上传的球心，单文件；换图时先删旧的 |

球心只接受 png / jpg / jpeg / webp，单张 ≤ 8MB，以 data URL 传给渲染层（不把文件路径暴露给页面）。

## 存储

实现在 `app/src/main/data-store.ts` / `settings-store.ts`，两处同一套策略：

| 策略   | 做法                                              |
| ---- | ----------------------------------------------- |
| 原子写  | 先写 `.tmp` 并 `fsync`，再 `rename` 覆盖                  |
| 备份   | 旧主文件能解析时才原子轮转为 `.bak`；主文件损坏/缺失时自动从 `.bak` 恢复 |
| 按段容错 | 某个数组段坏了只回退那一段，其它段照读                             |
| 整份损坏 | 只有解析不了才隔离成 `tasks.json.corrupt-<时间戳>`，并在界面上告知路径 |

**没有数据库**：数据量在千条以内，JSON + 原子写足够，而且用户可以直接打开看、  
直接复制备份——这比省几毫秒更重要。

运行时日志**不在仓库里**：写到 `<userData>/logs/main.log`（超过 1 MB 轮转一份 `.1`）。

## 时间

日期统一用**本地日期键** `YYYY-MM-DD`（`localDateKey`），不存 UTC 时间戳。  
原因：用户眼里的一天是本地的一天，跨时区/夏令时不该改变“今天”的含义。

截止时间可以是「只有日期」或「日期 + 时间」，两者用同一个字段 `dueAt` 表达，  
比较时缺失的时间部分补齐到当天 23:59。只选了日期时内部就存 23:59，所以显式选 23:59  
和只选日期在界面上是同一种显示。

## 外观与主题

两件事分开：**外观（skin）** 决定底色和质感，**主题色 / 字体色** 决定强调色和文字色。

```
skin 三选一（night / mist / paper）→ <html data-skin="..."> → styles.css 里该皮肤的一段变量
用户选两个颜色（accent / foreground）
  → deriveThemeVars(accent, foreground, skin)
  → 写成 CSS 变量：--accent / --accent-fill / --accent-raw / --accent-rgb / --surface-* ...
```

| 外观 | 底色 | 卡片 | 装饰 |
|---|---|---|---|
| `night` | 近黑 | 半透明深色 | 网格 + 颗粒 + 扫描线 |
| `mist` | 冷白玻璃 | 半透明白 + 立体边 | 顶部泛光 |
| `paper` | 暖米 | 米白 + 1px 边框 | 无 |

强调色拆成三个用途，**不要混用**：

| 变量 | 用途 | 明亮外观下的值 |
|---|---|---|
| `--accent` | 文字、边框 | 压暗到可读（上限 58% 饱和度） |
| `--accent-fill` | 进度条、预览条 | 浅一档 |
| `--accent-raw` | 滑杆、悬浮球进度环 | **用户选的原色，不改** |

中性色（白、灰）走单独分支：HSL 里白色 h=0 就是红色，强行加饱和度会变成红棕。

界面里只允许用变量，不硬编码颜色；字号同理走 `--fs-title/body/meta/caption`。  
这条约束是「换主题不炸」的唯一保证。

## 目录

```
app/src/
├─ main/        index.ts（窗口与 IPC）、json-file.ts（原子写 / 备份 / 隔离）、
│               data-store.ts、settings-store.ts、tray-state.ts、
│               login-item.ts、update-*.ts
├─ preload/     index.ts（白名单 IPC）
├─ renderer/src/
│   ├─ App.tsx            窗口分支 + 面板状态与视图
│   ├─ BallView.tsx       悬浮球窗口（只读数据）
│   ├─ RepeatField.tsx    周期选择器
│   ├─ orb-fit.ts         球心裁剪数学（两个窗口共用）
│   ├─ useTasks.ts        BoardData 的读取与提交
│   ├─ NotesView / CalendarView / Calendar / SettingsView / TabBar
│   ├─ theme.ts           颜色派生（按 skin 分支）
│   └─ styles.css         全部样式（token 在顶部，皮肤变量在后面）
└─ shared/      tasks.ts（模型 + 纯函数）、settings.ts、panel-fit.ts
```

## 跑起来 / 打包

```powershell
cd app
pnpm install
pnpm build
pnpm start        # 启动（dev profile 与打包版互不影响）
```

`pnpm dev` 在部分虚拟显示驱动（如 Oray 远程桌面）下会让 Electron 启动前崩溃（`0x80000003`）；
`pnpm start` 用 detached 启动（不继承终端 stdio）并继续给 dev 加 GPU-off 规避。
打包版默认开启硬件加速；若开启后启动流程没有走完（例如该环境不兼容），下次启动会自动切回软件渲染并记住关闭，
设置 → 系统 → 硬件加速可再次开启。也可以在启动参数里加 `--disable-gpu` 临时强制软件渲染。

| 命令 | 作用 |
|---|---|
| `pnpm test` | 六个 node 测试一起跑（存储 / 面板尺寸 / 更新检查 / 日期与周期 / 颜色派生 / 球心裁剪） |
| `pnpm typecheck` | 类型检查，不产出 |
| `pnpm build` | 编译到 `app/out/` |
| `pnpm dist` | 打包成 `app/release/DDLORB-<版本>-win.zip`（不进 git） |

测试脚本在 `app/scripts/test-*.mjs`，**不在打包范围内**（`build.files` 只有 `out/**/*`），
所以它们不会进 Release。

## 加东西时改哪里

| 想加      | 改动                                                            |
| ------- | ------------------------------------------------------------- |
| 任务上的新字段 | `shared/tasks.ts` 的类型 + `normalizeBoard` 的解析 + 界面             |
| 新设置项    | `shared/settings.ts` 的 `Settings` + 设置页 + 主进程默认值              |
| 新外观     | `styles.css` 里加一段 `[data-skin='x']` 变量 + `shared/settings.ts` 的 `Skin` + 设置页那一行 |
| 新的系统能力  | `preload/index.ts` 加一个通道 + `main/index.ts` 的 `ipcMain.handle` |
| 新的栏     | `TabBar` 加一项、`App.tsx` 的分支、新建一个 `*View.tsx`                   |

**所有写操作都必须经过主进程**——不要在渲染层直接改状态然后只在本地保存，那会破坏  
双窗口一致性（这是本项目最容易踩的坑）。

## 明确不做

不做：提醒/通知、账号、云同步、多端、子任务、标签系统、数据库、自动更新替换（只提示，不静默升级）。
