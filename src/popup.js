import { defaultThreshold, validThreshold } from './settings.js';

const predictions = document.querySelector('#predictions');
const debugScores = document.querySelector('#debugScores');
const threshold = document.querySelector('#threshold');
const settingsError = document.querySelector('#settingsError');
const status = document.querySelector('#status');
const exportButton = document.querySelector('#export');
const reset = document.querySelector('#reset');

async function request(action) {
  const response = await chrome.runtime.sendMessage({ target: 'background', action });
  if (!response || response.error) throw new Error(response?.error || '本地引擎未响应');
  return response;
}

function show({ fewer, keep, ready, minimumPerClass }) {
  status.textContent = '少看 ' + fewer + ' 条 · 保留 ' + keep + ' 条。' +
    (ready ? '分类器已训练。' : '每类达到 ' + minimumPerClass + ' 条后开始训练。');
  exportButton.disabled = reset.disabled = fewer + keep === 0;
}

function report(error) {
  status.textContent = error.message;
}

async function exportLabels() {
  const { localFilter } = await chrome.storage.local.get('localFilter');
  const records = Object.entries(localFilter?.labels ?? {}).map(([id, sample]) => ({
    id,
    label: sample.label === 1 ? '少看这种' : '这条应保留',
    source: sample.source ?? null,
  }));
  const file = new Blob([JSON.stringify(records, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'x-标记记录.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function start() {
  const { filterSettings } = await chrome.storage.local.get('filterSettings');
  predictions.checked = filterSettings?.predictions ?? true;
  debugScores.checked = filterSettings?.debugScores ?? false;
  let savedThreshold = validThreshold(filterSettings?.threshold) ? filterSettings.threshold : defaultThreshold;
  threshold.value = savedThreshold;

  function saveSettings() {
    chrome.storage.local.set({
      filterSettings: {
        predictions: predictions.checked,
        debugScores: debugScores.checked,
        threshold: savedThreshold,
      },
    }).catch(report);
  }

  for (const field of [predictions, debugScores, threshold]) field.disabled = false;
  predictions.addEventListener('change', saveSettings);
  debugScores.addEventListener('change', saveSettings);
  threshold.addEventListener('input', () => { settingsError.hidden = true; });
  threshold.addEventListener('change', () => {
    if (!validThreshold(threshold.valueAsNumber)) {
      threshold.value = savedThreshold;
      settingsError.textContent = '请输入 0 到 100 的整数。';
      settingsError.hidden = false;
      return;
    }
    savedThreshold = threshold.valueAsNumber;
    saveSettings();
  });
  exportButton.addEventListener('click', () => exportLabels().catch(report));
  reset.addEventListener('click', async () => {
    if (!confirm('清除所有本地标记和已训练的分类器？')) return;
    reset.disabled = true;
    try {
      show(await request('reset'));
    } catch (error) {
      report(error);
      reset.disabled = false;
    }
  });
  show(await request('status'));
}

start().catch(report);
