# AGENTS.md

本文件面向在本仓库中工作的 AI 编码代理（Claude Code、Codex、Gemini CLI、Cursor 等）。
它与 `docs/agent-harness.md` 一起构成这个工程的 agent harness 实践规范。开始改代码前请先读完本文件。

## 项目速览

`x-local-filter` 是一个只支持 `https://x.com/` 的 Chromium Manifest V3 扩展：
在帖子旁提供「少看这种」/「这条应保留」按钮，用浏览器本地缓存的 multilingual-e5-small INT8
模型做 embedding，再在本机训练一个二分类逻辑回归来提示「可能想少看」。

- 入口：`src/content.js`（内容脚本）→ `src/background.js`（service worker 串行队列）→
  `src/engine.js`（offscreen 文档里跑推理与训练）→ `src/embedding.js`（Worker 内调 transformers.js + WASM）。
- 构建：`npm run build`（`build.mjs`，esbuild 打包、复制静态文件、从 `.model-cache` 复制量化模型，
  首次缺模型时才联网下载固定 revision）。产物在 `dist/`。
- 依赖：Node 22+、npm；首次构建需要 `curl` 和网络，之后完全离线。

### 关键约束（改代码前务必确认）

1. 只改 `main` 分支对应的 E5-small 版本；如果本机还存在 `codex/mdeberta-v3-base`
   之类的实验分支，不要把它合入，也不要混用两套构建目录和存储键。
2. 扩展离线运行：运行时不允许任何网络请求、X API 调用或密钥；`connect-src 'self'`。
3. 浏览器存储结构与字段名（`localFilter`、`filterSettings`、`labels[id] = {label, vector, source}`）
   属于对外契约。改动它们必须同步 README，并写清旧数据兼容方式。
4. 模型是**冻结**的：训练只更新线性分类头的权重，不要改 `src/embedding.js` 里的模型、dtype、
   池化或输入前缀（`query: `）。
5. `dist/` 与 `.model-cache/` 已被 `.gitignore` 忽略，不得提交；模型文件（数百 MB）不进仓库。
6. 推理必须留在本地内存，未标记帖子不得写入存储。只有标记样本才保存正文。

## 验证命令

改动后至少执行以下检查，并在提交信息或 PR 里写明结果：

```sh
npm run build          # 必须成功；构建是唯一的正式校验入口
node --check src/*.js  # 语法
```

纯逻辑模块（`src/classifier.js`、`src/model-input.js`、`src/settings.js`）不依赖浏览器 API，
可用 `node --test` 或 `node -e` 直接导入验证。当前仓库没有测试套件；如果你新增测试，
放在仓库内并与源码同语言（ESM），不要引入新的运行时依赖，esbuild 已是唯一 devDependency。

不要通过「把 `dist/` 手动拷到 Chrome」来证明修复：代理无法验证真实 X 页面，
需要浏览器验证时把步骤写进结论，交给用户操作（`chrome://extensions` → 加载 `dist/`）。

## 代理工作流

1. **先读再改**：改动前读 `README.md` 与相关 `src/` 文件；`README.md` 的「行为」小节是需求的
   权威描述（阈值、每类最少 8 条、800 字符、时间线入口不改动等）。
2. **小步提交**：一个提交只做一件事；提交信息沿用现有风格——英文祈使句标题 + 若干条 `-` 要点，
   说明「为什么」而不是复述 diff。
3. **同步文档**：行为、入口表、阈值默认值或存储格式变了，`README.md` 必须在同一提交里更新。
4. **本地化**：界面文案与 README 用中文；代码标识符、注释用英文。不要出现未要求的 i18n 框架。
5. **不越界**：不要顺手升级依赖、不要改 `node_modules`、不要新增构建步骤或工具链。
6. **保持无痕**：不要提交 macOS 的 `.DS_Store`、日志、`data/` 之外的临时文件。

### 提交前自检清单

- [ ] `npm run build` 通过，且没有改动 `package-lock.json`（除非有意升级依赖并单独说明）
- [ ] 没有提交 `dist/`、`.model-cache/`、`node_modules/`
- [ ] README 的行为描述与新代码一致
- [ ] 没有把浏览器真实 API（`chrome.*`、DOM）引入纯逻辑模块

## 与 agent harness 配合的约定

详细的 harness 用法、独立验证与协作规则见 [`docs/agent-harness.md`](docs/agent-harness.md)。
要点：

- 代理应能在**不触碰用户浏览器、不联网到 X** 的前提下完成实现与验证；所有判断以仓库内文件和
  `npm run build` 输出为准。
- 遇到需要真实 X 登录态或 Chrome 加载扩展才能确认的部分，明确标为「待人工验证」，不要臆造通过。
- 一次任务结束前，在最终回复里列出：改了哪些文件、跑了哪些命令、哪些结论来自推断而非运行。
