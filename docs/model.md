# Model download

The extension needs one pinned model to run. It is **not** committed to this repository; the
build script downloads it the first time and caches it locally. After that, builds are offline.

## What gets downloaded

Source: [Xenova/multilingual-e5-small at revision `761b726dd34fb83930e26aab4e9ac3899aa1fa78`](https://huggingface.co/Xenova/multilingual-e5-small/tree/761b726dd34fb83930e26aab4e9ac3899aa1fa78)

| File | Size (approx.) | Purpose |
| --- | --- | --- |
| `config.json` | 0.7 KB | Model config |
| `tokenizer.json` | 17 MB | Tokenizer vocabulary |
| `tokenizer_config.json` | 0.4 KB | Tokenizer settings |
| `onnx/model_quantized.onnx` | 113 MB | Quantized INT8 encoder weights |

Total: about 131 MB on disk. The revision is pinned in `build.mjs` (`const revision = ...`).

## Where it goes

```
.model-cache/761b726dd34fb83930e26aab4e9ac3899aa1fa78/
├── config.json
├── tokenizer.json
├── tokenizer_config.json
└── onnx/
    └── model_quantized.onnx
```

`.model-cache/` is git-ignored. The build copies the files into
`dist/models/multilingual-e5-small/` and the extension loads them from there (no network at
runtime).

## Automatic download

Run:

```sh
npm ci
npm run build
```

If a cached file is missing or empty, `build.mjs` downloads it with `curl` from

```
https://huggingface.co/Xenova/multilingual-e5-small/resolve/<revision>/<file>
```

Each download goes to `<file>.partial` first and is renamed on success, so an interrupted build
does not leave a truncated cache file that later builds would trust.

This needs `curl` and network access on the first build only.

## Offline / pre-seeded setup

To build without network access, place the four files in the cache directory yourself:

```sh
REV=761b726dd34fb83930e26aab4e9ac3899aa1fa78
mkdir -p .model-cache/$REV/onnx
curl -fLsS -o .model-cache/$REV/config.json \
  https://huggingface.co/Xenova/multilingual-e5-small/resolve/$REV/config.json
curl -fLsS -o .model-cache/$REV/tokenizer.json \
  https://huggingface.co/Xenova/multilingual-e5-small/resolve/$REV/tokenizer.json
curl -fLsS -o .model-cache/$REV/tokenizer_config.json \
  https://huggingface.co/Xenova/multilingual-e5-small/resolve/$REV/tokenizer_config.json
curl -fLsS -o .model-cache/$REV/onnx/model_quantized.onnx \
  https://huggingface.co/Xenova/multilingual-e5-small/resolve/$REV/onnx/model_quantized.onnx
npm run build
```

Copy the populated `.model-cache/` folder to another machine if you need the same offline build
there. Do not commit it.

## Verifying a cache

After a successful build, the four files should exist and be non-empty:

```sh
ls -lh .model-cache/761b726dd34fb83930e26aab4e9ac3899aa1fa78 \
       .model-cache/761b726dd34fb83930e26aab4e9ac3899aa1fa78/onnx
ls -lh dist/models/multilingual-e5-small \
       dist/models/multilingual-e5-small/onnx
```

`dist/models/multilingual-e5-small/onnx/model_quantized.onnx` should be about 113 MB.

## Why not commit the model?

The onnx file alone is over 100 MB — beyond what belongs in a git repository. The model is also
pinned to a specific revision, so a fresh checkout always gets the same bytes.

## Where the download happens in code

- `build.mjs`: `revision`, `modelFiles`, the `curl` command, and the cache path
  `.model-cache/<revision>/`.
- `src/embedding.js`: loads the model from `dist/models/` with `env.allowRemoteModels = false`;
  the extension itself never downloads anything.
