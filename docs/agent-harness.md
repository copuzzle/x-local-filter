# Agent harness practices

This document describes the practices that **agent harnesses** — the hosts that run AI coding
agents (Claude Code, Codex CLI, Gemini CLI, Orca workers, CI bots) — should follow in this project.
There is one goal: let an agent **independently complete verifiable work** within the environment it
is given, without breaking the extension's offline, local, low-intrusion properties.

`AGENTS.md` is the entry-level summary for all agents; this file gives the details and boundaries.

## 1. Environment assumptions

### 1.1 What you need

| Item | Requirement | Notes |
| --- | --- | --- |
| Node.js | 22+ (verified on 22.23.1) | `build.mjs` uses ESM and `fs/promises` |
| npm | 10+ | Only `npm ci` / `npm run build` |
| Browser | Chrome / Edge 116+ | Needed only for manual verification |
| Network | First build only | Downloads the pinned model revision; everything after is local |

The model cache lives in `.model-cache/<revision>/` and is copied to
`dist/models/multilingual-e5-small/` at build time. `build.mjs` also checks that the four
`onnxruntime-web` WASM files exist and that every locale has the same message keys; any failure is
intentional — do not bypass these checks.

### 1.2 Default capability boundary for agents

By default an agent has **no** X login session, no real X page, no interactive Chrome window, and
no write access to the user's browser profile. The harness must therefore let it make progress
without those:

- It can read `README.md`, `src/`, `build.mjs`, `manifest.json`, and `_locales/` to judge
  requirements.
- It can run `npm run build`, `node --check`, and any Node test that does not depend on browser APIs.
- It must not claim "verified on X". When the real page is needed, output executable acceptance
  steps instead (see §3.3).

If the harness runs with a GUI or remote-debugging Chrome (for example Orca computer-use), its
extra capability is limited to browser actions the user explicitly authorized; without
authorization it still works within the default boundary.

## 2. Work loop

1. **Locate**: first read the "Behavior" and "Code entry points" sections of `README.md`, then the
   `src/` files you will change. Do not guess responsibilities from file names — the entry table
   is the contract.
2. **Plan**: state which files will change, why, and how you will verify (usually `npm run build`).
3. **Implement**: smallest change. Reuse the existing `send()` / `request()` message bridge,
   `validPost` validation, and `modelInput` construction; do not invent a parallel protocol.
4. **Verify**: run the commands in §3; fix failures rather than leaving a broken build.
5. **Wrap up**: report in the format of §5.2.

### 2.1 Invariants to confirm before editing

- **Offline**: new code must not add `fetch` / XHR / WebSocket / remote CDNs. The `manifest.json`
  CSP limits `connect-src 'self'`, but hold this line while writing code rather than waiting for
  the browser to block it.
- **Low intrusion**: the extension only adds a `.xlf-controls` bar next to posts. It must not
  alter the semantics of X's DOM or hide/move X's own content (timeline entries, recommendation
  modules, and post text stay visible).
- **Data minimization**: unlabeled posts stay in memory/cache for inference and must not be written
  to `chrome.storage.local`. Reset must clear samples, classifier, and the inference cache.
- **Threshold and minimum samples**: default threshold is 73 (integer 0–100, in `src/settings.js`);
  training needs ≥ 8 samples per class (`minimumPerClass` in `src/classifier.js`). Changing these
  numbers changes product behavior and requires a README update.
- **Storage contract**: `localFilter` (`{labels, model}`) and `filterSettings`
  (`{predictions, debugScores, threshold}`). Changing the shape requires explaining how old data
  stays compatible (see the legacy-label handling in the README "Behavior" section).
- **Frozen model**: the encoder is read-only. Training only updates the linear head in
  `classifier.js`. The `引用：` literal in `src/model-input.js` is part of the input format and is
  not localized.

### 2.2 Prohibited

- Do not commit `dist/`, `.model-cache/`, `node_modules/`, or any hundred-MB model/seed files.
- Do not weaken `build.mjs` assertions (e.g. WASM file count or locale key parity), delete error
  handling, or swallow exceptions just to pass checks.
- Do not commit `.DS_Store`, editor temp files, or locally exported label JSON.
- Do not mix E5 (`main`) with experimental mDeBERTa branches: different models, dimensions (384
  vs 768), build directories (`dist` vs `dist-mdeberta`), and storage keys; their data must not mix.
- Do not put real X user data in the repository; `data/` is only for a user's own exported samples
  and must be confirmed public before committing.

## 3. Verification standards

### 3.1 What an agent must run

```sh
npm ci                 # first time or when the lockfile changed
npm run build          # the formal check; must exit 0
node --check src/*.js  # syntax backstop
```

Optional but recommended output checks:

```sh
test -f dist/manifest.json
ls dist/models/multilingual-e5-small/onnx/model_quantized.onnx
ls dist/ort/ | wc -l      # should be 4
ls dist/_locales/          # should list every source locale
```

### 3.2 Parts that can be unit tested

`src/classifier.js`, `src/model-input.js`, and `src/settings.js` are pure ESM with no browser
dependency and can be imported directly:

```sh
node -e "import('./src/model-input.js').then(m => console.log(m.modelInput({author:'A',text:'hi',quotes:[]})))"
```

When adding tests: ESM, `node --test`, placed under `test/` or named `*.test.js`, with no new
dependencies. There is no test script yet, so **a passing build is the only enforced automated
check**. New tests are encouraged, not required for every change.

### 3.3 Verification agents cannot do

The following must be confirmed by the user in real Chrome; the agent can only provide steps and
must not claim they passed:

- Whether the buttons appear on `https://x.com/` and sit in the right place.
- Whether cards duplicate or linger under dynamic loading / virtual scrolling.
- Whether ONNX Runtime loads inside the offscreen document + Worker (needs a real Chrome extension
  environment).
- Inference latency, memory use, and impact on X page smoothness.
- Actual storage state after popup export / reset.

Acceptance-step template:

1. `npm run build`
2. Open `chrome://extensions` (or `edge://extensions`), enable Developer mode, load the `dist/`
   directory.
3. Refresh the X page and check …

## 4. Multi-agent and parallel collaboration

When several agents/workers run at once (for example Orca worktrees or parallel subtasks):

- **One worktree, one task**: use a separate worktree/branch; don't mix tasks in one workspace.
- **The integrator finishes up**: the integrator (main agent) reviews the final diff, runs
  `npm run build` once, and writes the commit message. Subagent results enter `main` only after
  integrator review.
- **Conflict points**: `README.md`, `README.zh-CN.md`, `manifest.json`, `package.json`, and
  `_locales/*/messages.json` are the most conflict-prone files. Let the integrator merge them;
  subagents should not edit them in parallel on different branches.
- **Hand-off info**: a subagent returns "which files changed, which commands ran, what remains
  unverified" — not just a diff.
- **Don't batch-rewrite files another agent is editing.**

## 5. Commit and report standards

### 5.1 Commit messages

Follow the repository style: an English imperative first line (≤ 72 chars), a blank line, then 1–3
`- ` bullets that explain **behavior change and why**, not a file list.

```
Keep legacy label vectors trainable after input format change

- Train on old vectors when the new-format sample set is not yet complete.
- Backfill source text when an old post is relabeled.
```

### 5.2 Agent reply format

The final reply should include:

- **Changes**: file list with a one-line note each.
- **Verification**: commands actually run and their results (pass/fail); never report an unrun
  command as run.
- **Unverified / needs a human**: list explicitly with executable steps.
- **Risks**: anything that may affect existing user data (storage shape, threshold, sample
  compatibility).

## 6. How to handle common tasks

| Task | Approach |
| --- | --- |
| Change the hit threshold | Change `defaultThreshold` in `src/settings.js` and update the default in both READMEs; keep the 0–100 validation |
| Change model input text | Only `src/model-input.js`; keep the 800-char limit and quote reservation; update the READMEs |
| Change the classifier | `src/classifier.js`; keep "≥ 8 per class" and class balancing; verify `train`/`score` with `node --test` |
| Change UI text | Edit `_locales/*/messages.json` (every locale); use `t('key')` or `__MSG_key__`; never touch X's own elements |
| Change storage shape | Write migration/compatibility logic and describe legacy data handling in both READMEs |
| Upgrade dependencies | Separate commit touching only `package.json` and `package-lock.json`; rerun `npm run build` |
| Add a model branch | New branch with its own build directory and storage keys; do not merge into `main` |
