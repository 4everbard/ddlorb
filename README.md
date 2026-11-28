<div align="center">

![DDLORB](app/resources/icon.png)

# DDLORB

**住在桌面边缘的待办球 + 一块小型 DDL 看板。**

深色、常驻、不打扰。任务完成时盖一枚 KO 印章。

</div>

![任务栏](docs/screenshots/v02-tasks.png)

---

## 它是什么

一个 **86px 的透明悬浮球**钉在桌面边上：不用打开任何窗口，就能看见今天还剩什么、几条逾期。  
点球展开 420×680 的面板，就是一块完整的 DDL 看板。

它刻意很小：

- **进度条是手拖的**，不是系统算出来的。你说了算，正反馈也是你自己给的。
- **没有提醒、没有通知、没有推送**。逾期只做一点点样式提示，不制造焦虑。
- **没有账号、没有云、没有遥测**。所有数据是本地一个 JSON 文件。

---

## 四个栏

| 栏      | 能做什么                                                                                     |
| ------ | ---------------------------------------------------------------------------------------- |
| **任务** | 标题、截止（日期 + 可选时间）、手动进度、**不重复 / 每天 / 每周几** 三种周期、KO；拖拽排序、按截止时间一次性排序、多选后「关联到笔记」或批量删除         |
| **笔记** | 长文本笔记，可关联 0–n 个任务；记录创建与修改时间；卡片内联编辑；`+` 选择器关联任务                                           |
| **日历** | 单页滚动：点一天，下面依次是「标注 → 已完成/归档 → 未完成 → 笔记」四组；格子左上角四类形状标记（● 标注 / ■ 已完成 / □ 未完成 / ▬ 笔记），颜色跟随主题 |
| **设置** | 主题色 + 字体色；顶部标识；悬浮球图标（可拖动裁剪、1–3 倍缩放）；进度环开关；开机自启与桌面快捷方式                                    |

<div align="center">

|                        笔记                        |                          日历                         |                          设置                         |
| :----------------------------------------------: | :-------------------------------------------------: | :-------------------------------------------------: |
| <img src="docs/screenshots/v02-notes.png" width="240"> | <img src="docs/screenshots/v02-calendar.png" width="240"> | <img src="docs/screenshots/v02-settings.png" width="240"> |

![悬浮球（橙色主题 + 自定义球心）](docs/screenshots/v02-ball-theme.png)

</div>

---

## 换成你自己的样子

- **主题色 / 字体色**：你只选两个颜色，明暗层次（高亮、边框、背景）自动派生。  
  对比度由你把握——选完立刻能看到效果。
- **悬浮球图标**：上传任意图片，拖动裁切、1–3 倍缩放，可以关掉外面的进度环。
- **顶部标识**：左上角的两字标识和标题都能改。

---

## 下载与安装

**暂未发布公开安装包**（正在整理首个公开版本）。打包版是免安装的便携 zip：  
解压后双击 `DDLORB.exe`，不需要管理员权限。

从源码运行：

```powershell
cd app
pnpm install
pnpm build
pnpm start
```

> `pnpm dev` 在部分虚拟显示环境（如 Oray 远程桌面）会让 Electron 启动前崩溃；  
> `pnpm start` 用 detached 启动 + GPU-off 规避。详见 [app/README.md](app/README.md)。

---

## 数据与隐私

**所有数据都在你自己电脑上**，一个 JSON 文件，随时可以备份或整体拷走。

| 内容                | 位置                                 |
| ----------------- | ---------------------------------- |
| 任务 / 笔记 / 标注 / 归档 | `%APPDATA%\DDLORB\data\tasks.json` |
| 设置                | `%APPDATA%\DDLORB\settings.json`   |
| 自定义球心             | `%APPDATA%\DDLORB\orb.<ext>`       |

写入采用「临时文件 + 改名」，并保留一份 `.bak`；文件损坏会被隔离并回退到默认数据，  
不会静默丢数据。

> **从旧版（MIKUBOARD）升级**：应用名改动后数据目录变成 `%APPDATA%\DDLORB`，  
> 旧数据仍在 `%APPDATA%\MIKUBOARD`——**不是丢了**。退出应用后复制一次即可：
>
> ```powershell
> robocopy "$env:APPDATA\MIKUBOARD" "$env:APPDATA\DDLORB" /E
> ```

---

## 开发

```
ddlorb/
├─ app/                 # Electron 应用（main / preload / renderer）
│  ├─ src/              # 源码
│  ├─ scripts/          # 启动 / 测试 / 截图脚本
│  ├─ design/           # 截图
│  ├─ release/          # 打包产物（zip，不进 git）
│  └─ README.md         # ⭐ 构建、测试、数据位置、已知限制
├─ docs/                # 设计记录与开发史
└─ LICENSE
```

```powershell
cd app
pnpm typecheck      # TypeScript
pnpm test:store     # 本地 JSON 存储：原子写 / .bak / 坏文件恢复
pnpm test:l3        # 开机自启 / 托盘
pnpm test:update    # 更新检查的版本比较与 feed 校验
pnpm build
```

技术栈：Electron + React + TypeScript，主进程持有全部数据，渲染层通过 preload 白名单 IPC 访问。  
**没有数据库**——数据规模小，JSON + 原子写足够，也方便你直接看、直接备份。

- 整体架构与数据流：[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- 构建与已知限制：[app/README.md](app/README.md)
- 关键技术决策：[app/DECISIONS.md](app/DECISIONS.md)

---

## 已知限制

- **暂时只有 Windows**（Linux / macOS 未支持）。
- **暂时不做提醒和通知**
- **暂时不做同步和多端**

---

## 许可

[MIT](LICENSE)。
