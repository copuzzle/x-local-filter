# AGENTS.md

This file is for AI coding agents working in this repository (Claude Code, Codex, Gemini CLI,
Cursor, and others). Together with `docs/agent-harness.md` it defines the agent harness practices
for this project. Read this file before changing code.

## Project at a glance

`x-local-filter` is a Chromium Manifest V3 extension that works only on `https://x.com/`. It adds
"See less" / "Keep this" buttons next to posts, embeds post text with a locally bundled
multilingual-e5-small INT8 model, and trains a binary logistic regression on-device to hint which
posts you may want to see less of.

- Flow: `src/content.js` (content script) → `src/background.js` (service worker queue) →
  `src/engine.js` (offscreen document for inference and training) → `src/embedding.js`
  (transformers.js + WASM in a Worker).
- Build: `npm run build` (`build.mjs`; esbuild bundles, copies static files and locales, copies the
  quantized model from `.model-cache`, and only downloads the pinned revision when it is missing).
  Output goes to `dist/`.
- Requirements: Node 22+, npm; the first build needs `curl` and network, after which everything is
  offline. The model is a pinned multilingual-e5-small INT8 checkpoint (about 131 MB:
  `config.json`, `tokenizer.json`, `tokenizer_config.json`, `onnx/model_quantized.onnx`) cached in
  `.model-cache/<revision>/`; it is not committed. See [docs/model.md](docs/model.md) for URLs and
  offline pre-seeding.

### Hard constraints (check before editing)

1. Work on the E5-small line that `main` represents. Do not merge experimental branches such as
   `codex/mdeberta-v3-base`, and do not mix their build directories or storage keys.
2. The extension is offline: no network requests, X API calls, or keys at runtime; CSP is
   `connect-src 'self'`.
3. The browser storage shape and field names (`localFilter`, `filterSettings`,
   `labels[id] = {label, vector, source}`) are a public contract. Changing them requires a README
   update and a description of how old data stays compatible.
4. The model is **frozen**: training only updates the linear classifier head. Do not change the
   model, dtype, pooling, or input prefix (`query: `) in `src/embedding.js`, and do not localize
   the fixed `引用：` literal in `src/model-input.js` — it is part of the model input format.
5. `dist/`, `dist-mdeberta/`, and `.model-cache/` are git-ignored and must not be committed; model
   files (hundreds of MB) stay out of the repository.
6. Inference stays in local memory; unlabeled posts must not be written to storage. Only labeled
   samples save their text.

## Verification commands

Run at least these after a change and mention the result in the commit message or PR:

```sh
npm run build          # must succeed; the primary automated check
node --check src/*.js  # syntax
```

`build.mjs` also fails if any `_locales/<lang>/messages.json` differs in key set from the others.

Pure modules (`src/classifier.js`, `src/model-input.js`, `src/settings.js`) do not depend on
browser APIs and can be imported directly with `node --test` or `node -e`. There is no test suite
yet; if you add tests, keep them ESM, inside the repository, and do not add runtime dependencies
(esbuild is the only devDependency).

Do not claim a fix is verified by loading `dist/` in Chrome yourself: agents cannot check the real
X page. When browser verification is needed, put the steps in your summary for the user
(`chrome://extensions` → Load unpacked → `dist/`).

## Agent workflow

1. **Read first**: read `README.md` and the relevant `src/` files before editing. The "Behavior"
   section of `README.md` is the authoritative spec (threshold, 8 labels per class, 800-character
   limit, existing X UI untouched, etc.).
2. **Small commits**: one commit does one thing. Follow the existing style: an English imperative
   subject line plus `- ` bullets explaining what changed and why (not a diff recap).
3. **Keep docs in sync**: when behavior, the entry-point table, the default threshold, or the
   storage format changes, update `README.md` (English) and `README.zh-CN.md` in the same commit.
4. **Language**: source code, comments, commit messages, and GitHub collaboration docs in English.
   User-facing extension strings live in `_locales/<locale>/messages.json`; add every new key to
   every locale. Chinese README stays available as `README.zh-CN.md`.
5. **Don't drift**: don't upgrade dependencies as a side effect, don't touch `node_modules`, don't
   add build steps or tooling.
6. **Stay clean**: don't commit `.DS_Store`, logs, or temporary files.

### Pre-commit checklist

- [ ] `npm run build` passes, and `package-lock.json` is unchanged (unless the upgrade is intentional and explained)
- [ ] No `dist/`, `.model-cache/`, or `node_modules/` committed
- [ ] README (and `README.zh-CN.md`) match the new behavior
- [ ] New user-facing strings exist in every `_locales/` language
- [ ] No browser-only APIs (`chrome.*`, DOM) added to pure modules

## Working with the agent harness

See [`docs/agent-harness.md`](docs/agent-harness.md) for details on the harness, independent
verification, and collaboration rules. Key points:

- An agent should be able to implement and verify work without touching the user's browser or
  calling X; all judgment is based on repository files and `npm run build` output.
- If something needs a real X session or loading the extension in Chrome, mark it as "needs manual
  verification" — never fabricate a pass.
- Before finishing, list in your final reply: which files changed, which commands ran, and which
  conclusions were inferred rather than executed.
