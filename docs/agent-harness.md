# Agent harness 实践规范

这份文档说明 **agent harness**（运行 AI 编码代理的外壳：Claude Code、Codex CLI、Gemini CLI、
Orca worker、CI 里的机器人等）在本项目中应遵守的实践。目标只有一个：
让代理在被允许的环境里**独立完成可验证的工作**，同时不破坏这个扩展的离线、本地、低侵入特性。

`AGENTS.md` 是面向所有代理的入口摘要；本文件给出细节与边界。

## 1. 环境前提

### 1.1 需要什么

| 项 | 要求 | 说明 |
| --- | --- | --- |
| Node.js | 22+（当前验证版本 22.23.1） | `build.mjs` 使用 ESM 与 `fs/promises` |
| npm | 10+ | 只用 `npm ci` / `npm run build` |
| 浏览器 | Chrome / Edge 116+ | 仅人工验证时需要 |
| 网络 | 仅首次构建 | 下载固定 revision 的模型，之后全部本地 |

模型缓存位于 `.model-cache/<revision>/`，构建时复制进 `dist/models/multilingual-e5-small/`。
`build.mjs` 会校验 `onnxruntime-web` 的 4 个 WASM 文件是否齐全，缺任何一个都直接报错——
这是有意的失败模式，不要绕过。

### 1.2 代理的默认能力边界

代理默认**没有**：X 账号登录态、真实的 X 页面、可交互的 Chrome 窗口、对用户浏览器 profile 的写权限。
因此 harness 必须能让它在「没有这些」的情况下推进任务：

- 能读 `README.md`、`src/`、`build.mjs`、`manifest.json` 并据此判断需求。
- 能运行 `npm run build`、`node --check`，以及任何不依赖浏览器 API 的 Node 测试。
- 不能声称「已在 X 上验证」。需要真实页面时，输出可执行的验收步骤（见 §4）。

如果 harness 运行在带 GUI 或带 Chrome 远程调试的环境里（例如 Orca computer-use），
它**额外**获得的能力仅限于用户明确授权的浏览器操作；未授权时仍按默认边界工作。

## 2. 工作循环

1. **定位**：先读 `README.md` 的「行为」「代码入口」两节，再读要改的 `src/` 文件。
   不要根据文件名字猜测职责——入口表是约定。
2. **计划**：明确写出要改哪些文件、为什么、怎么验证（通常是 `npm run build`）。
3. **实现**：最小改动。复用现有的 `send()` / `request()` 消息桥、`validPost` 校验、
   `modelInput` 构造，不要另起协议或并行实现。
4. **验证**：运行 §3 的命令；失败就修，不要把失败的构建留给用户。
5. **收尾**：按 §5 的格式汇报。

### 2.1 改动前必须确认的不变量

- **离线**：新增代码不得引入 `fetch` / XHR / WebSocket / 远程 CDN。`manifest.json` 的 CSP
  限制 `connect-src 'self'`，但代理应在写代码时就守住这一点，而不是等 CSP 拦截。
- **局部侵入**：扩展只在帖子上添加 `.xlf-controls` 条。不得修改 X 的 DOM 结构语义、不得隐藏/移动
  X 自己的内容（时间线入口、推荐模块、正文照常显示）。
- **数据最小化**：未标记帖子只在内存/缓存中用于推理，不能写入 `chrome.storage.local`。
  清除记录（reset）必须同时清掉样本、分类器与推理缓存。
- **阈值与最少样本**：默认阈值 73（0–100 整数，见 `src/settings.js`）；训练要求每类 ≥ 8 条
  （`minimumPerClass`，见 `src/classifier.js`）。改这些数字等于改产品行为，必须同步 README。
- **存储契约**：`localFilter`（`{labels, model}`）与 `filterSettings`（`{predictions, debugScores, threshold}`）。
  改结构要写明旧数据如何兼容（参考 §「行为」里对旧标记的处理）。
- **模型冻结**：编码器只读。训练只更新 `classifier.js` 里的线性分类头。

### 2.2 禁止事项

- 不要把 `dist/`、`.model-cache/`、`node_modules/` 或任何几百 MB 的模型/种子文件提交进仓库。
- 不要为通过检查而修改 `build.mjs` 的断言（如 WASM 文件数量校验）、删除错误处理或吞掉异常。
- 不要提交 `.DS_Store`、编辑器临时文件、本地导出的标记 JSON。
- 不要把 E5（`main`）与 mDeBERTa 实验分支混在一起：不同的模型、维度（384 vs 768）、构建目录
  （`dist` vs `dist-mdeberta`）和存储键，不能共享数据。
- 不要在仓库里放置真实 X 用户数据；`data/` 只用于用户自己导出的本地样本，提交前确认可公开。

## 3. 验证规范

### 3.1 代理必须运行的

```sh
npm ci                 # 首次或 lockfile 变化时
npm run build          # 正式校验；必须 0 退出
node --check src/*.js  # 纯语法兜底
```

构建产物检查（可选但推荐）：

```sh
test -f dist/manifest.json
ls dist/models/multilingual-e5-small/onnx/model_quantized.onnx
ls dist/ort/ | wc -l   # 应为 4
```

### 3.2 可单元测试的部分

`src/classifier.js`、`src/model-input.js`、`src/settings.js` 是纯 ESM，无浏览器依赖，可直接导入：

```sh
node -e "import('./src/model-input.js').then(m => console.log(m.modelInput({author:'A',text:'hi',quotes:[]})))"
```

新增测试时：ESM、`node --test`、放在 `test/` 或用 `*.test.js` 命名，不引入新依赖。
目前仓库没有测试脚本，这意味着**构建通过是唯一被强制的自动校验**，代理新增测试是受鼓励的，
但不强制要求每个改动都补测试。

### 3.3 哪些验证代理不能做

以下事项必须交给用户在真实 Chrome 里确认，代理只能提供步骤，不得声称已通过：

- 在 `https://x.com/` 上按钮是否出现、位置是否正常。
- 动态加载 / 虚拟滚动下卡片是否重复或残留。
- offscreen 文档 + Worker 里 ONNX Runtime 是否成功加载（依赖真实 Chrome 扩展环境）。
- 推理耗时、内存占用、对 X 页面流畅度的影响。
- 弹窗导出 JSON / 清除记录后的实际存储状态。

验收步骤模板：

1. `npm run build`
2. 打开 `chrome://extensions`（或 `edge://extensions`），开启开发者模式，加载 `dist/` 目录。
3. 刷新 X 页面，检查……

## 4. 多代理与并行协作

当多个代理 / worker 同时工作（例如 Orca worktree 或并行子任务）时：

- **一个工作树一个任务**：使用独立 worktree/分支，不要把多个任务混在同一工作区。
- **集成者负责收尾**：由集成者（主代理）审阅最终 diff、统一跑 `npm run build`、写提交信息。
  子代理的结果必须先经集成者检查才能进入 `main`。
- **冲突点**：`README.md`、`manifest.json`、`package.json` 是最容易冲突的文件。约定由集成者合并，
  子代理不要在多个分支里同时改它们。
- **交接信息**：子代理返回「改了哪些文件、跑了哪些命令、还剩什么没验证」，不要只返回 diff。
- **不要用脚本批量改写正在被另一代理编辑的文件**。

## 5. 提交与汇报规范

### 5.1 提交信息

沿用仓库已有风格：第一行英文祈使句（≤ 72 字符），空一行后用 `- ` 列出 1–3 条要点，
写清**行为变化与原因**，不要列文件清单。

```
Keep legacy label vectors trainable after input format change

- Train on old vectors when the new-format sample set is not yet complete.
- Backfill source text when an old post is relabeled.
```

### 5.2 代理回复格式

任务结束时，最终回复包含：

- **改动**：文件清单与一句话说明。
- **验证**：实际运行的命令与结果（通过/失败）；没运行的不要写成已运行。
- **未验证 / 需人工**：明确列出，附可执行步骤。
- **风险**：任何可能影响现有用户数据（存储结构、阈值、样本兼容）的点。

## 6. 常见任务的做法

| 任务 | 做法 |
| --- | --- |
| 调整命中阈值 | 改 `src/settings.js` 的 `defaultThreshold`（并同步 README 的默认值）；区间 0–100 的校验不要动 |
| 改模型输入文本 | 只改 `src/model-input.js`；保留 800 字符上限与引文预留；README 同步 |
| 改分类器 | `src/classifier.js`；保持「每类 ≥ 8」与类别平衡；用 `node --test` 验证 `train`/`score` |
| 改 UI 文案 | `src/content.js` / `src/popup.js` / `src/*.html`；中文；不要改 X 自身元素 |
| 改存储结构 | 要写迁移/兼容逻辑，并在 README「行为」中说明旧数据怎么处理 |
| 升级依赖 | 单独提交，只动 `package.json` 与 `package-lock.json`，并重跑 `npm run build` |
| 引入新模型分支 | 新建独立分支与独立构建目录、存储键；不合入 `main` |
