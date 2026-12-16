import { build } from 'esbuild';
import { copyFile, mkdir, readdir, readFile, rename, stat } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const revision = '761b726dd34fb83930e26aab4e9ac3899aa1fa78';
const modelCache = '.model-cache/' + revision;
const modelDirectory = 'dist/models/multilingual-e5-small';
const modelFiles = ['config.json', 'tokenizer.json', 'tokenizer_config.json', 'onnx/model_quantized.onnx'];

await Promise.all([
  mkdir(modelCache + '/onnx', { recursive: true }),
  mkdir(modelDirectory + '/onnx', { recursive: true }),
  mkdir('dist/ort', { recursive: true }),
]);

const staticFiles = ['manifest.json', 'engine.html', 'popup.html', 'content.css', 'popup.css'];
const ortSource = 'node_modules/onnxruntime-web/dist';
const ortFiles = (await readdir(ortSource)).filter(name =>
  /^ort-wasm-simd-threaded(\.jsep)?\.(mjs|wasm)$/.test(name));
if (ortFiles.length !== 4) throw new Error('Missing ONNX Runtime WASM assets');

// Keep every locale in sync: the same message keys must exist in each _locales/<lang>/messages.json.
const locales = await readdir('_locales');
const messages = Object.fromEntries(await Promise.all(locales.map(async locale => {
  const parsed = JSON.parse(await readFile('_locales/' + locale + '/messages.json', 'utf8'));
  return [locale, new Set(Object.keys(parsed))];
})));
const [reference, ...others] = locales;
for (const locale of others) {
  const missing = [...messages[reference]].filter(key => !messages[locale].has(key));
  const extra = [...messages[locale]].filter(key => !messages[reference].has(key));
  if (missing.length || extra.length) {
    throw new Error('Locale ' + locale + ' does not match ' + reference +
      ' (missing: ' + missing.join(', ') + '; extra: ' + extra.join(', ') + ')');
  }
}

await Promise.all([
  build({
    entryPoints: ['src/background.js', 'src/content.js', 'src/engine.js', 'src/embedding.js', 'src/popup.js'],
    bundle: true,
    platform: 'browser',
    format: 'esm',
    outdir: 'dist',
    target: 'chrome116',
  }),
  ...staticFiles.map(name => copyFile(name === 'manifest.json' ? name : 'src/' + name, 'dist/' + name)),
  ...locales.map(async locale => {
    await mkdir('dist/_locales/' + locale, { recursive: true });
    await copyFile('_locales/' + locale + '/messages.json', 'dist/_locales/' + locale + '/messages.json');
  }),
  ...ortFiles.map(name => copyFile(ortSource + '/' + name, 'dist/ort/' + name)),
  ...modelFiles.map(async name => {
    const file = modelCache + '/' + name;
    if (!(await stat(file).catch(() => null))?.size) {
      const url = 'https://huggingface.co/Xenova/multilingual-e5-small/resolve/' + revision + '/' + name;
      await run('curl', ['-fLsS', '--retry', '3', '-o', file + '.partial', url]);
      await rename(file + '.partial', file);
    }
    await copyFile(file, modelDirectory + '/' + name);
  }),
]);
