import { t } from './i18n.js';
import { defaultThreshold, validThreshold } from './settings.js';

document.documentElement.lang = chrome.i18n.getUILanguage();
const predictions = document.querySelector('#predictions');
const debugScores = document.querySelector('#debugScores');
const threshold = document.querySelector('#threshold');
const settingsError = document.querySelector('#settingsError');
const status = document.querySelector('#status');
const exportButton = document.querySelector('#export');
const reset = document.querySelector('#reset');

async function request(action) {
  const response = await chrome.runtime.sendMessage({ target: 'background', action });
  if (!response || response.error) throw new Error(response?.error || t('errorEngineNoResponse'));
  return response;
}

function show({ fewer, keep, ready, minimumPerClass }) {
  status.textContent = t('popupStatus', fewer, keep) +
    (ready ? t('popupStatusReady') : t('popupStatusNotReady', minimumPerClass));
  exportButton.disabled = reset.disabled = fewer + keep === 0;
}

function report(error) {
  status.textContent = error.message;
}

async function exportLabels() {
  const { localFilter } = await chrome.storage.local.get('localFilter');
  const records = Object.entries(localFilter?.labels ?? {}).map(([id, sample]) => ({
    id,
    label: sample.label === 1 ? t('exportLabelLess') : t('exportLabelKeep'),
    source: sample.source ?? null,
  }));
  const file = new Blob([JSON.stringify(records, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = t('popupExportFileName');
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
      settingsError.textContent = t('popupThresholdError');
      settingsError.hidden = false;
      return;
    }
    savedThreshold = threshold.valueAsNumber;
    saveSettings();
  });
  exportButton.addEventListener('click', () => exportLabels().catch(report));
  reset.addEventListener('click', async () => {
    if (!confirm(t('popupResetConfirm'))) return;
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
