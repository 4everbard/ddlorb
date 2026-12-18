# DDLORB

v0.2.3-trial.4（本地试用构建，公开下载仍为 v0.2.2）

## 它是什么

**放置在桌面边缘的悬浮球**（直径 86px）+ **一块小型 DDL 看板**（420×680）。

实用性强，方便快捷，设计精巧，自由定制美丽外观，超易上手，完美符合广大学生与工作人群需求，功能不断优化完善已经很成熟了。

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

完成的任务会在**完成当天的后一天**自动移出列表、进入归档；带周期的任务不会归档，而是按周期重置。

托盘菜单里有：打开面板、显示悬浮球、开机自启、检查更新、退出。

悬浮球上点右键还有快捷菜单：隐藏悬浮球、退出 DDLORB。面板里右键没有任何反应。任务卡整张都能点了（包括卡片边缘和留白）。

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
├─ docs/                # 架构说明
├─ screenshots/         # README 截图
├─ assets/              # README 支持区图片
└─ LICENSE
```

改代码需要先装 [Node.js](https://nodejs.org) 和 [pnpm](https://pnpm.io)。改完跑这两个  
（在仓库根目录执行；已在 `app/` 里就跳过第一行）：

```powershell
cd app
pnpm test       # 六套单元测试：存储与恢复 / 开机自启 / 更新 / 任务周期 / 颜色 / 球心裁剪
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
- **联网**：应用启动后会向公开的版本号 JSON 发一次检查更新请求（之后每天一次），不上传任何本地数据。

---

## 许可

[MIT](LICENSE)。

这是一个大学生用 dsh vibe coding 出来的小工具。欢迎提 Issue，暂不接受 PR。

---

## 外观

设置里可以换三种外观，主题色和字体色仍然自己调：

| 外观 | 感觉 |
|---|---|
| **极夜** | 默认。深色底，科幻风格 |
| **晨雾** | 明亮，玻璃质感，柔和泛光 |
| **纸** | 暖米色纸面，细边框，极简 |

## 支持

如果它帮到你了：

- 点个 **Star** ⭐ —— 这对我最有帮助
- 或者请我喝杯奶茶

![微信赞赏码](assets/wechat-reward.jpg)
