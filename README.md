# 墨韵 EPUB 阅读器 (EPUB Reader)

> [!TIP]
> **Windows 独立便携版直接下载（无需安装 / 无需构建环境）：**
> - **直接下载 `.exe`：** [EPUB-Reader-0.1.0-portable.exe](https://github.com/xiaolongzhu44/epub-reader/releases/download/v0.1.0/EPUB-Reader-0.1.0-portable.exe)（Windows x64，`105.71 MiB` / `110,840,591` bytes）
> - **Releases 页面：** [v0.1.0 Release](https://github.com/xiaolongzhu44/epub-reader/releases/tag/v0.1.0) · [全部版本 (Releases)](https://github.com/xiaolongzhu44/epub-reader/releases)
> - **SHA256：** `5B84558B986CA9AA0F3C55512BDBE63C7D8B44A471BDC27C25FAF9BEE05A9BC6`

一款支持 **Web 端** 与 **Windows 桌面端（Electron）** 的轻量现代 EPUB 2 / EPUB 3 阅读器，主打全量元数据解析、无目录自动补齐、沉浸式阅读体验与本地持久化笔记管理。

## 核心功能

- **读取 EPUB 全部元信息**
  - 完整解析 EPUB 2 / EPUB 3 结构（`META-INF/container.xml` → OPF）。
  - 展示全部 Dublin Core 字段、原始/扩展 `<meta>` 标签（包含 `name` / `property` / `refines`）、Manifest 清单、Spine 书脊顺序、Guide / Landmarks、封面图片以及资源文件统计。
- **无目录自动补齐**
  - 优先解析 EPUB 3 `nav` 文档与 EPUB 2 `toc.ncx`。
  - 当书籍缺失目录、目录为空或原生目录覆盖不全时，自动扫描章节 XHTML 中的 `h1`–`h6`、`role="heading"`、`epub:type` 标题与 `<title>`，构建层级目录并注入稳定锚点，同时标注自动补齐状态。
- **阅读记录与进度恢复**
  - 基于 IndexedDB 本地持久化存储书架、阅读进度（章节索引、滚动比例、总进度百分比）与累计阅读时长。
  - 自动记录每次阅读会话时间线（开始/结束时间、时长、起止进度与章节），重启应用或刷新页面后无缝恢复上次阅读位置。
- **划词笔记 / 高亮与导出**
  - 阅读时选中文本即可快速多色高亮、添加或编辑批注，并在重进章节时精准还原高亮定位。
  - 支持将单本书籍的元数据、书签与划词笔记一键导出为 **Markdown (`.md`)** 或 **JSON (`.json`)**。
- **书签与个性化阅读**
  - 支持随时添加/编辑/删除书签并快速跳转、全书关键词检索，以及多款主题（宣纸、浅色、护眼、深色）、字体、字号、行高与页宽调节。
- **Windows 桌面端 `.exe`**
  - 基于 Electron 封装，支持直接将本地 `.epub` 文件通过命令行或“打开方式”导入，数据持久化保存在独立的 `userData` 目录中。

## 技术栈

- **前端框架**：React 18 + TypeScript 5 + Vite 6
- **EPUB 解析**：JSZip + 原生 DOM/XML 解析引擎
- **数据持久化**：IndexedDB（含稳定封装层与 `localStorage` 辅助）
- **图标与界面**：Lucide React + 自定义主题 CSS
- **桌面端打包**：Electron 45 + electron-builder（Windows Portable `.exe`）
- **测试体系**：Vitest + jsdom + fake-indexeddb + Playwright

## 本地开发

> 环境要求：Node.js 20+（推荐 Node.js 24）

```bash
# 安装依赖
npm install

# 启动 Web 开发服务器
npm run dev

# 启动 Electron 桌面端开发模式
npm run electron:dev
```

## 运行测试

```bash
# 运行全部单元测试（EPUB 解析、章节加载、持久化存储等）
npm test

# 监听模式运行测试
npm run test:watch
```

## 构建与打包 Windows `.exe`

```bash
# 仅构建 Web 静态产物（输出到 dist/）
npm run build

# 自动生成应用图标、构建前端并打包 Windows 便携版 .exe（输出到 release/）
npm run build:exe
```

打包完成后，便携版可执行文件位于 `release/EPUB-Reader-<version>-portable.exe`。图标文件 `build/icon.ico` 与 `build/icon.png` 由 `scripts/generate-icon.mjs` 在打包时自动生成，无需手动维护二进制图标。

## GitHub Actions 自动构建与发布 `.exe`

由于便携版 `.exe` 体积超过 GitHub 单文件 100 MB 限制，本项目通过 `.github/workflows/build-windows.yml` 在 GitHub Actions（`windows-latest` + Node 24）自动完成测试与打包：

1. **自动构建产物（Artifact）**：每次推送到 `main`、发起 Pull Request，或在 GitHub 仓库的 **Actions → Build Windows Desktop App** 页面点击 **Run workflow** 手动触发时，流水线都会运行 `npm install`、`npm test`、`npm run build`、`npm run build:exe`，并将 `release/*portable*.exe` 上传为 Workflow Artifact 供直接下载。
2. **自动发布 Release**：当推送 `v*` 格式的版本标签时，流水线会自动创建对应的 GitHub Release 并附带 Windows 便携版 `.exe`：

```bash
git tag v0.1.0
git push origin v0.1.0
```

## 目录结构

```text
├── .github/workflows/   # GitHub Actions Windows 自动构建与发布配置
├── electron/            # Electron 主进程与 preload 脚本
├── scripts/             # 桌面开发启动脚本与应用图标生成脚本
├── src/
│   ├── components/      # 书架、阅读器、目录、书签、笔记、元数据弹窗等 UI 组件
│   ├── lib/
│   │   ├── epub/        # EPUB 2/3 解析、目录自动补齐与章节加载引擎
│   │   └── storage/     # IndexedDB 书架、阅读记录、书签、笔记与导出模块
│   ├── styles/          # 阅读排版与多主题样式
│   └── types/           # TypeScript 类型定义
└── tests/e2e/           # Web 与 Electron 端到端验证脚本
```
