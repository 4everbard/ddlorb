# DDLORB

v0.2.2

## 它是什么

**放置在桌面边缘的悬浮球**（直径 86px）+ **一块小型 DDL 看板**（420×680）。

深色、常驻、不打扰。

![任务栏](screenshots/tasks.png)

![悬浮球（默认外观）](screenshots/ball.png)

---

## 它能做什么

| 底栏     | 功能                                                              |
| ------ | --------------------------------------------------------------- |
| **任务** | 写入任务名称、截止（日期 + 时刻）、周期；拉进度条，勾选完成；拖拽排序、按截止时间一次性排序、多选后「关联到笔记」或批量删除 |
| **笔记** | 写笔记；可关联多个任务；记录创建与修改时间                                           |
| **日历** | 格子左上角四类形状标记（● 标注 / ■ 已完成 / □ 未完成 / ▬ 笔记）；点具体日期进入当日的记录           |
| **设置** | 自定义主题色 + 字体色，顶部标识，悬浮球图标（可拖动裁剪、1–3 倍缩放），进度环开关；开机自启与桌面快捷方式        |

托盘菜单里有：打开面板、显示悬浮球、开机自启、检查更新、退出。

**调色提示**：取色器里往右上是更亮、更饱和；主题色和字体色都建议往浅里调，因为默认背景是深色。

---

## 下载与安装

**[下载 DDLORB 0.2.2](https://github.com/4everbard/ddlorb/releases/latest)**（Windows 便携版，约 137 MB）

解压后双击 `DDLORB.exe` 即可。

> 应用没有代码签名，所以首次运行时 Windows SmartScreen 可能提示「Windows 已保护你的电脑」，
> 点「**更多信息 → 仍要运行**」即可。

也可以从源码跑（在仓库根目录打开终端，也就是能看到 `README.md` 和 `app/` 的那一层）：

```powershell
cd app
pnpm install
pnpm build
pnpm start
```

---

## 数据与隐私

**所有数据都在你自己电脑上**，随时可以备份或整体拷走。

下表的 `%APPDATA%` 是 Windows 的用户数据目录，实际路径是 `C:\Users\<你的用户名>\AppData\Roaming`  
（在 PowerShell 里写 `$env:APPDATA` 效果相同）。

| 内容                | 位置                                 |
| ----------------- | ---------------------------------- |
| 任务 / 笔记 / 标注 / 归档 | `%APPDATA%\DDLORB\data\tasks.json` |
| 设置                | `%APPDATA%\DDLORB\settings.json`   |
| 自定义球心             | `%APPDATA%\DDLORB\orb.<ext>`       |

卸载：删掉程序目录，再删 `%APPDATA%\DDLORB` 即可。如果开过开机自启，先在托盘里关掉——它会清掉对应的注册项。

---

## 开发

```
ddlorb/
├─ app/                 # Electron 应用
│  ├─ src/              # 源码：main / preload / renderer / shared
│  ├─ scripts/          # 启动 / 测试 / 截图脚本
│  └─ release/          # 打包产物（zip，不进 git）
├─ docs/                # 架构说明、截图、标志源文件
└─ LICENSE
```

改代码需要先装 [Node.js](https://nodejs.org) 和 [pnpm](https://pnpm.io)。改完跑这两个  
（在仓库根目录执行；已在 `app/` 里就跳过第一行）：

```powershell
cd app
pnpm test       # 单元测试：数据存储 / 开机自启 / 更新检查
pnpm typecheck  # 类型检查，只检查不改文件
```

要生成便携 zip 用 `pnpm dist`，产物在 `app/release/DDLORB-<版本>-win.zip`（不进 git）。

技术栈：Electron + React + TypeScript，主进程持有全部数据，渲染层通过 preload 白名单 IPC 访问。

- 整体架构、数据流、加功能该改哪儿：[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

---

## 它不能

- **提醒你**：没有通知、没有推送、没有红点。
- **跨平台**：目前只有 Windows。
- **同步或多端**：没有账号、没有云、没有遥测，数据是本地文件，要同步自己同步那几个文件。

---

## 许可

[MIT](LICENSE)。

这是一个大学生用 dsh vibe coding 出来的小工具。欢迎提 Issue，暂不接受 PR。

---

## 外观

设置里可以换三种外观，主题色和字体色仍然自己调：

| 外观 | 感觉 |
|---|---|
| **极夜** | 默认。深色底，青色描边和网格 |
| **晨雾** | 明亮玻璃：半透明白卡片、柔和泛光 |
| **纸** | 暖米色纸面：扁平、细边框、直角 |

明亮外观下，主题色会自动压暗成可读的文字色；进度条和悬浮球进度环仍用你选的原色。
