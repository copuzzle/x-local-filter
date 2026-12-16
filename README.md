# X Local Filter

English | [中文](README.zh-CN.md)

A Chromium extension prototype that works only on `https://x.com/`. The first build downloads a
pinned multilingual E5-small INT8 model; the built extension then runs offline. Loading the model
needs no X API, keys, or local server.

## Install

1. Open `chrome://extensions` or `edge://extensions` and turn on Developer mode.
2. Choose "Load unpacked" and select this project's `dist` directory.
3. Open or refresh X. Each post gets "See less" and "Keep this" buttons. Click the extension icon to
   see the label counts, toggle model hints or debug scores, change the hit threshold, and export or
   clear local label records.

To rebuild, run in this directory:

```sh
npm ci
npm run build
```

Building needs Node.js, npm, and `curl`. The first build needs network access to download the
dependencies and the model (a pinned multilingual-e5-small INT8 checkpoint, about 131 MB: `config.json`,
`tokenizer.json`, `tokenizer_config.json`, and `onnx/model_quantized.onnx`). It is cached in
`.model-cache/<revision>/` and not committed; later builds are offline. See
[docs/model.md](docs/model.md) for the file list, download URLs, and offline pre-seeding steps.
After updating code, rebuild, click "Reload" on the extensions page, and refresh X.

## Behavior

- The extension only adds labels and buttons next to posts. X's timeline entries, recommendation
  modules, and post text are shown as usual.
- "See less" and "Keep this" both show your label next to the post; labeling the same post again
  replaces the old label. Once each class has 8 labels, high-scoring unlabeled posts show
  "Model hint: you may want to see less of this". You can read the original post and then label it
  to confirm or correct. The hit threshold in the popup defaults to 73 and accepts integers 0 to
  100; a post is a hit when its score reaches the threshold. Changes apply immediately to existing
  scores, and settings are saved in the current browser.
- "Show debug scores" is off by default. When on, posts not yet scored show "Pending", and scored
  posts show the score and hit state, including results below the current threshold. Manually
  labeled posts also show a score, marked "training sample". A failed scoring shows an error; toggle
  debug scores off and on again to retry. Debug mode shows results even when normal model hints are
  off.
- X renders the post text first. The extension adds label buttons to posts near the viewport during
  later idle time. When a classifier exists, it then asynchronously generates hints for unscored
  posts. Auto-scoring pauses while the tab is in the background. Images, videos, and link target
  pages are not scored.
- Labeling saves the post ID, label, a 384-dimensional vector, and the display name, text, quotes,
  and repost context that the page makes available. Unlabeled posts are used for inference only in
  local memory. The popup can export labeled text and labels as JSON. Clearing records deletes the
  samples, classifier, and inference cache.
- Model input uses "author: text". A native repost uses the original author and text; repost context
  is saved separately. A quoted post also adds "quote: quoted author: quoted text". Model input is
  limited to 800 characters, with room reserved for the quote. Saved text is not subject to this
  model-input limit. Long posts that are not expanded yet only save the part the page provides.
- Old labels only have a label and vector, and still train. After relabeling an old post, its text
  and author are saved and its vector is recomputed from the new input. Exported old posts without
  source text yet have `null`.

## Code entry points

| File | Responsibility |
| --- | --- |
| `src/content.js` | Detect dynamically loaded posts and show feedback buttons, personal labels, and model hints |
| `src/background.js` | Serialize requests, connect the inference document, and read/write browser local storage |
| `src/post.js`, `src/model-input.js` | Extract the post, author, and quote, and build the E5 input |
| `src/engine.js` | Handle labels and predictions, cache vectors, and call the classifier |
| `src/embedding.js` | Call the bundled E5 model in a Worker and encode locally with WASM |
| `src/classifier.js` | Train an L2-regularized binary logistic regression, balancing the two label weights |
| `src/i18n.js`, `_locales/` | Extension UI translations via Chrome's native i18n |
| `AGENTS.md`, `docs/agent-harness.md` | Practices for AI coding agents working in this repository |
| `docs/model.md` | Model file list, download URLs, cache location, offline setup |

The model comes from [Xenova/multilingual-e5-small](https://huggingface.co/Xenova/multilingual-e5-small).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). The project is MIT licensed (see [LICENSE](LICENSE)).
