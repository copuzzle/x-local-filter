import { t } from './i18n.js';
import { modelInput } from './model-input.js';
import { minimumPerClass, score, train } from './classifier.js';

let worker;
const cache = new Map();

function embed(texts) {
  worker ??= new Worker('embedding.js', { type: 'module' });
  return new Promise((resolve, reject) => {
    worker.onmessage = ({ data }) => {
      if (data.error) reject(new Error(data.error));
      else resolve(data.vectors);
    };
    worker.onerror = event => {
      worker.terminate();
      worker = undefined;
      reject(new Error(event.message || t('errorEngineStart')));
    };
    worker.postMessage(texts);
  });
}

async function vectorsFor(posts) {
  const inputs = posts.map(post => ({ id: post.id, text: modelInput(post) }));
  const missing = inputs.filter(({ id, text }) => cache.get(id)?.text !== text);
  if (missing.length) {
    const vectors = await embed(missing.map(({ text }) => text));
    missing.forEach(({ id, text }, index) => {
      cache.delete(id);
      cache.set(id, { text, vector: vectors[index] });
    });
  }
  const vectors = posts.map(({ id }) => cache.get(id).vector);
  while (cache.size > 200) cache.delete(cache.keys().next().value);
  return vectors;
}

function status({ labels, model }) {
  const entries = Object.values(labels);
  const fewer = entries.filter(sample => sample.label === 1).length;
  return { fewer, keep: entries.length - fewer, ready: !!model, minimumPerClass };
}

function update(labels) {
  const nextState = { labels, model: train(Object.values(labels)) };
  return { nextState, result: status(nextState) };
}

async function handle(message) {
  const state = message.state ?? { labels: {}, model: null };
  if (message.action === 'status') return { result: status(state) };
  if (message.action === 'reset') {
    cache.clear();
    return update({});
  }
  if (message.action === 'label') {
    const { post, label } = message;
    if (!validPost(post) || ![0, 1].includes(label)) throw new Error(t('errorInvalidLabel'));
    const [vector] = await vectorsFor([post]);
    const { author, text, quotes, repostContext } = post;
    const source = { author, text, quotes, repostContext };
    return update({ ...state.labels, [post.id]: { label, vector, source } });
  }
  if (message.action === 'predict') {
    const posts = message.posts.slice(0, 4).filter(validPost);
    const pending = state.model ? posts.filter(post => !state.labels[post.id]) : [];
    const vectors = pending.length ? await vectorsFor(pending) : [];
    const scores = Object.fromEntries(pending.map(({ id }, i) => [id, score(state.model, vectors[i])]));
    const result = Object.fromEntries(posts.map(({ id }) => {
      const sample = state.labels[id];
      const label = sample?.label;
      const value = sample && message.includeLabeled && state.model
        ? score(state.model, sample.vector)
        : scores[id];
      return [id, { label, score: value }];
    }));
    return { result };
  }
  throw new Error(t('errorUnknownAction'));
}

function validPost(post) {
  return /^\d{1,25}$/.test(post?.id ?? '') &&
    typeof post.author === 'string' && typeof post.text === 'string' &&
    typeof post.repostContext === 'string' && Array.isArray(post.quotes) &&
    post.quotes.every(quote => typeof quote?.author === 'string' &&
      typeof quote.text === 'string' && quote.text.length > 0) &&
    (post.text.length > 0 || post.quotes.length > 0);
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.target !== 'engine' || sender.id !== chrome.runtime.id || sender.tab) return;
  handle(message).then(respond, error => respond({ error: error.message }));
  return true;
});
