# Contributing

Thanks for helping improve X Local Filter. This project is a small, offline-first Chromium
extension, so the contribution rules are short and strict.

## Ground rules

- **Offline only.** The extension must not make network requests, call X APIs, or ask for keys.
- **Model stays frozen.** Training only updates the logistic-regression head; the E5 encoder and
  `model-input.js` text format are fixed. Changing them invalidates existing vectors.
- **Small changes.** One pull request, one concern. Do not bundle dependency upgrades or reformatting
  with behavior changes.
- **Do not commit** `dist/`, `dist-mdeberta/`, `.model-cache/`, `node_modules/`, exported labels, or any
  model/seed files.

## Setup

Requirements: Node.js 22+, npm 10+, and `curl` for the first build.

```sh
npm ci
npm run build
```

The first build downloads a pinned multilingual-e5-small checkpoint (about 131 MB) into
`.model-cache/`; later builds are fully offline. File list, URLs, and offline pre-seeding are in
[docs/model.md](docs/model.md). Load `dist/` via `chrome://extensions` → Developer mode → Load unpacked.

## Before you open a PR

```sh
npm run build
node --check src/*.js
```

`npm run build` is the required check. It also verifies that every locale under `_locales/` has the
same message keys.

## Translations

The extension UI uses Chrome's native i18n (`_locales/<locale>/messages.json`). To add a language:

1. Copy `_locales/en/messages.json` to `_locales/<locale>/messages.json` and translate the `message`
   values. Keep the keys, `$1`/`$2` placeholders, and `description` fields.
2. Keep `default_locale` in `manifest.json` as `zh_CN`.
3. Run `npm run build`; the build fails if any key is missing or extra.

Some text is intentionally **not** localized: the `引用：` prefix in `src/model-input.js` is part of the
model input and must stay fixed so old vectors remain valid.

## Commit messages

Use an English imperative first line followed by `- ` bullets that explain behavior and why, e.g.:

```
Add English locale for the popup

- Translate popup strings via _locales/en so non-Chinese users see localized UI.
```

## Pull request checklist

- [ ] `npm run build` passes
- [ ] No `dist/`, model, or exported-data files committed
- [ ] README updated if behavior or the entry table changed
- [ ] New/changed strings translated in every locale under `_locales/`
