const engineUrl = chrome.runtime.getURL('engine.html');
let creatingEngine;
let queue = Promise.resolve();

async function ensureEngine() {
  if (creatingEngine) return creatingEngine;
  creatingEngine = (async () => {
    const existing = await chrome.runtime.getContexts({
      contextTypes: ['OFFSCREEN_DOCUMENT'],
      documentUrls: [engineUrl],
    });
    if (!existing.length) {
      await chrome.offscreen.createDocument({
        url: 'engine.html',
        reasons: ['WORKERS'],
        justification: 'Run the packaged E5 model in a local dedicated worker.',
      });
    }
  })().finally(() => { creatingEngine = undefined; });
  return creatingEngine;
}

async function handle(message) {
  const { localFilter } = await chrome.storage.local.get('localFilter');
  if (message.action === 'predict' && !localFilter?.model) return {};
  await ensureEngine();
  const response = await chrome.runtime.sendMessage({
    ...message,
    target: 'engine',
    state: localFilter,
  });
  if (!response || response.error) throw new Error(response?.error || chrome.i18n.getMessage('errorEngineNoResponse'));
  if (response.nextState) await chrome.storage.local.set({ localFilter: response.nextState });
  return response.result;
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.target !== 'background' || sender.id !== chrome.runtime.id) return;
  if (!sender.url?.startsWith('https://x.com/') &&
      sender.url !== chrome.runtime.getURL('popup.html')) return;
  const task = queue.then(() => handle(message));
  queue = task.catch(() => {});
  task.then(respond, error => respond({ error: error.message }));
  return true;
});
