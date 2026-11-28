# 架构

> 一页讲清它怎么跑起来。读完应该知道：数据在哪、谁能改、加功能该改哪儿。

## 一句话

**两个窗口（悬浮球 + 面板）、一个主进程、一份 JSON 文件。**

悬浮球和面板是同一份前端代码的两个视图，靠 URL 参数区分；数据全部由主进程持有，  
渲染层只拿到副本，任何改动都要绕一圈回到主进程才落盘。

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
用户操作 → 渲染层算出新 BoardData → window.api.tasks.save(board)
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
顶部标识、球心图片与裁剪、进度环开关、球位置。

## 存储

实现在 `app/src/main/data-store.ts` / `settings-store.ts`，两处同一套策略：

| 策略   | 做法                                              |
| ---- | ----------------------------------------------- |
| 原子写  | 先写 `.tmp`，再 `rename` 覆盖，断电不会写坏主体                |
| 备份   | 每次写入前保留一份 `.bak`                                |
| 按段容错 | 某个数组段坏了只回退那一段，其它段照读                             |
| 整份损坏 | 只有解析不了才隔离成 `tasks.json.corrupt-<时间戳>`，并在界面上告知路径 |

**没有数据库**：数据量在千条以内，JSON + 原子写足够，而且用户可以直接打开看、  
直接复制备份——这比省几毫秒更重要。

运行时日志**不在仓库里**：写到 `<userData>/logs/main.log`（超过 1 MB 轮转一份 `.1`）。

## 时间

日期统一用**本地日期键** `YYYY-MM-DD`（`localDateKey`），不存 UTC 时间戳。  
原因：用户眼里的一天是本地的一天，跨时区/夏令时不该改变“今天”的含义。

截止时间可以是「只有日期」或「日期 + 时间」，两者用同一个字段 `dueAt` 表达，  
比较时缺失的时间部分补齐到当天 23:59。

## 主题

`app/src/renderer/src/theme.ts`：

```
用户选两个颜色（accent / foreground）
  → deriveThemeVars() 派生：亮色、暗色、低透明度、背景近黑
  → 写成 CSS 变量（--accent / --accent-rgb / --accent-bright / --surface-* ...）
```

界面里只允许用变量，不硬编码颜色；字号同理走 `--fs-title/body/meta/caption`。  
这条约束是「换主题不炸」的唯一保证。

## 目录

```
app/src/
├─ main/        index.ts（窗口与 IPC）、data-store.ts、settings-store.ts、
│               tray-state.ts、login-item.ts、update-*.ts
├─ preload/     index.ts（白名单 IPC）
├─ renderer/src/
│   ├─ App.tsx            窗口分支 + 全局状态 + 面板骨架
│   ├─ useTasks.ts        BoardData 的读取与提交
│   ├─ NotesView / CalendarView / Calendar / SettingsView / TabBar
│   ├─ theme.ts           颜色派生
│   └─ styles.css         全部样式（token 在顶部）
└─ shared/      tasks.ts（模型 + 纯函数）、settings.ts
```

## 加东西时改哪里

| 想加      | 改动                                                            |
| ------- | ------------------------------------------------------------- |
| 任务上的新字段 | `shared/tasks.ts` 的类型 + `normalizeBoard` 的解析 + 界面             |
| 新设置项    | `shared/settings.ts` 的 `Settings` + 设置页 + 主进程默认值              |
| 新的系统能力  | `preload/index.ts` 加一个通道 + `main/index.ts` 的 `ipcMain.handle` |
| 新的栏     | `TabBar` 加一项、`App.tsx` 的分支、新建一个 `*View.tsx`                   |

**所有写操作都必须经过主进程**——不要在渲染层直接改状态然后只在本地保存，那会破坏  
双窗口一致性（这是本项目最容易踩的坑）。

## 明确不做

不做：提醒/通知、账号、云同步、多端、子任务、标签系统、数据库、自动更新替换（只提示，不静默升级）。
