import { defaultThreshold, validThreshold } from './settings.js';

(() => {
  const articleSelector = 'article[data-testid="tweet"]';
  const cards = new Map();
  const tracked = new Set();
  const nearViewport = new Set();
  const dirty = new Set();
  const changedBranches = new Set();
  const predictionQueue = new Set();
  let showPredictions = true;
  let showScores = false;
  let threshold = defaultThreshold;
  let labels = {};
  let modelReady = false;
  let generation = 0;
  let scheduled = false;
  let predicting = false;

  function send(action, fields = {}) {
    return chrome.runtime.sendMessage({ target: 'background', action, ...fields }).then(result => {
      if (!result || result.error) throw new Error(result?.error || '本地引擎未响应');
      return result;
    });
  }

  function readPost(article) {
    const time = article.querySelector('time');
    const link = time?.closest('a[href]') ??
      article.querySelector('[data-testid="User-Name"] a[href*="/status/"]');
    const id = link?.getAttribute('href')?.match(/\/status\/(\d+)(?:[/?#]|$)/)?.[1];
    const text = [...article.querySelectorAll('[data-testid="tweetText"]')]
      .map(node => node.textContent.trim()).filter(Boolean).join('\n引用：').slice(0, 800);
    return id && text ? { id, text } : null;
  }

  function button(label, action) {
    const element = document.createElement('button');
    element.type = 'button';
    element.textContent = label;
    element.addEventListener('click', event => {
      if (!event.isTrusted) return;
      event.preventDefault();
      event.stopPropagation();
      action();
    });
    return element;
  }

  function scoringEnabled() {
    return modelReady && (showPredictions || showScores);
  }

  function render(card) {
    const { label, score } = card.result ?? {};
    const suggested = Number.isFinite(score) && score >= threshold / 100;
    const notice = label === 1 ? '已标记：少看这种' :
      label === 0 ? '已标记：应保留' :
      showPredictions && suggested ? '模型提示：可能想少看' : '';
    let diagnostic = '';
    if (showScores) {
      if (Number.isFinite(score)) {
        const outcome = label !== undefined ? ' · 训练样本' : suggested ? ' · 命中' : ' · 未命中';
        diagnostic = '模型分数 ' + (score * 100).toFixed(2) + outcome;
      } else if (card.predictionFailed) {
        diagnostic = '判断失败';
      } else {
        diagnostic = modelReady ? '待判断' : '分类器未训练';
      }
    }
    card.diagnostic.hidden = !diagnostic;
    card.diagnostic.textContent = diagnostic;
    card.notice.hidden = !notice;
    card.notice.textContent = notice;
    card.less.setAttribute('aria-pressed', String(card.result?.label === 1));
    card.keep.setAttribute('aria-pressed', String(card.result?.label === 0));
  }

  function addCard(article, post) {
    const bar = document.createElement('div');
    bar.className = 'xlf-controls';
    const labelValue = labels[post.id];
    const result = labelValue === undefined ? undefined : { label: labelValue };
    const card = { article, post, bar, checked: -1, result };
    const label = async value => {
      card.less.disabled = card.keep.disabled = true;
      card.feedback.textContent = '正在保存…';
      try {
        await send('label', { post, label: value });
        card.result = { label: value };
        card.feedback.textContent = '';
        render(card);
        schedule();
      } catch (error) {
        card.feedback.textContent = error.message;
      } finally {
        card.less.disabled = card.keep.disabled = false;
      }
    };
    card.notice = document.createElement('span');
    card.notice.className = 'xlf-marker';
    card.notice.setAttribute('role', 'status');
    card.diagnostic = document.createElement('span');
    card.diagnostic.className = 'xlf-score';
    card.feedback = document.createElement('span');
    card.feedback.setAttribute('role', 'status');
    card.less = button('少看这种', () => label(1));
    card.keep = button('这条应保留', () => label(0));
    bar.append(card.notice, card.diagnostic, card.less, card.keep, card.feedback);
    article.after(bar);
    render(card);
    return card;
  }

  function discard(card) {
    card.bar.remove();
    cards.delete(card.article);
    predictionQueue.delete(card);
  }

  function syncCard(article) {
    const post = readPost(article);
    const old = cards.get(article);
    if (old && old.post.id === post?.id && old.post.text === post.text && old.bar.isConnected) return;
    if (old) discard(old);
    if (!post) return;
    const card = addCard(article, post);
    cards.set(article, card);
    if (scoringEnabled()) predictionQueue.add(card);
  }

  function track(article) {
    if (article.isConnected && article.matches(articleSelector)) {
      if (!tracked.has(article)) {
        tracked.add(article);
        visibility.observe(article);
      }
      if (nearViewport.has(article)) dirty.add(article);
      return;
    }
    if (!tracked.delete(article)) return;
    visibility.unobserve(article);
    nearViewport.delete(article);
    dirty.delete(article);
    const card = cards.get(article);
    if (card) discard(card);
  }

  const visibility = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting && tracked.has(target)) {
        nearViewport.add(target);
        dirty.add(target);
        const card = cards.get(target);
        if (card && scoringEnabled()) predictionQueue.add(card);
      } else {
        nearViewport.delete(target);
        dirty.delete(target);
        predictionQueue.delete(cards.get(target));
      }
    }
    schedule();
  }, { rootMargin: '240px 0px' });

  function inspectBranch(element) {
    if (tracked.has(element) || element.matches(articleSelector)) track(element);
    const parent = element.closest(articleSelector);
    if (parent && parent !== element) track(parent);
    // Mutations within a tweet cannot introduce a separate timeline item.
    if (parent) return;
    for (const article of element.querySelectorAll(articleSelector)) track(article);
  }

  async function predict() {
    if (!scoringEnabled() || predicting || document.hidden) return;
    const pending = [];
    for (const card of predictionQueue) {
      predictionQueue.delete(card);
      if (!nearViewport.has(card.article) || !card.article.isConnected ||
          card.checked === generation || (!showScores && labels[card.post.id] !== undefined)) continue;
      pending.push(card);
      if (pending.length === 2) break;
    }
    if (!pending.length) return;
    predicting = true;
    const current = generation;
    for (const card of pending) {
      card.checked = current;
      card.predictionFailed = false;
      render(card);
    }
    try {
      const results = await send('predict', { posts: pending.map(card => card.post), includeLabeled: showScores });
      if (current === generation) {
        for (const card of pending) {
          if (cards.get(card.article) !== card) continue;
          const result = results[card.post.id];
          card.predictionFailed = !Number.isFinite(result?.score);
          if (result) card.result = result;
          render(card);
        }
      }
    } catch (error) {
      if (current === generation) {
        for (const card of pending) {
          card.predictionFailed = true;
          card.feedback.textContent = error.message;
          render(card);
        }
      }
    } finally {
      predicting = false;
      schedule();
    }
  }

  function schedule() {
    if (scheduled || document.hidden) return;
    scheduled = true;
    // Give X a paint opportunity before adding controls or submitting inference.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      requestIdleCallback(flush, { timeout: 300 });
    }));
  }

  function flush(deadline) {
    scheduled = false;
    if (document.hidden) return;
    let processed = 0;
    // Submit only previously rendered cards; new buttons can paint first.
    void predict();
    for (const branch of changedBranches) {
      changedBranches.delete(branch);
      inspectBranch(branch);
      if (++processed >= 8 || deadline.timeRemaining() < 2) break;
    }
    processed = 0;
    for (const article of dirty) {
      dirty.delete(article);
      if (!article.isConnected) track(article);
      else syncCard(article);
      if (++processed >= 4 || deadline.timeRemaining() < 2) break;
    }
    if (changedBranches.size || dirty.size ||
        (scoringEnabled() && !predicting && predictionQueue.size)) schedule();
  }

  function queueVisiblePredictions() {
    predictionQueue.clear();
    for (const article of nearViewport) {
      const card = cards.get(article);
      if (card && scoringEnabled() && card.checked !== generation) predictionQueue.add(card);
    }
    schedule();
  }

  function applySettings(next) {
    showPredictions = next?.predictions ?? true;
    threshold = validThreshold(next?.threshold) ? next.threshold : defaultThreshold;
    const retryDebug = !showScores && !!next?.debugScores;
    showScores = next?.debugScores ?? false;
    for (const card of cards.values()) {
      if (retryDebug && card.predictionFailed) {
        card.predictionFailed = false;
        card.checked = -1;
        card.feedback.textContent = '';
      }
      render(card);
    }
    queueVisiblePredictions();
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.filterSettings) applySettings(changes.filterSettings.newValue);
    if (changes.localFilter) {
      modelReady = !!changes.localFilter.newValue?.model;
      updateLabels(changes.localFilter.newValue?.labels);
      for (const card of cards.values()) {
        const label = labels[card.post.id];
        card.result = label === undefined ? undefined : { label };
        card.predictionFailed = false;
        render(card);
      }
      generation++;
      queueVisiblePredictions();
    }
  });
  chrome.storage.local.get(['filterSettings', 'localFilter']).then(({ filterSettings, localFilter }) => {
    modelReady = !!localFilter?.model;
    updateLabels(localFilter?.labels);
    applySettings(filterSettings);
    observePage();
  });

  function updateLabels(entries = {}) {
    labels = Object.fromEntries(Object.entries(entries).map(([id, sample]) => [id, sample.label]));
  }

  function observePage() {
    const ownControls = element => element?.closest('.xlf-controls');
    new MutationObserver(records => {
      for (const { target, addedNodes, removedNodes } of records) {
        const element = target.nodeType === Node.ELEMENT_NODE ? target : target.parentElement;
        if (!element || ownControls(element)) continue;
        if (!addedNodes.length && !removedNodes.length) {
          const article = element.closest(articleSelector);
          if (article) changedBranches.add(article);
          continue;
        }
        const changed = [...addedNodes, ...removedNodes].filter(node => !ownControls(
          node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement,
        ));
        if (!changed.length) continue;
        const article = element.closest(articleSelector);
        if (article) changedBranches.add(article);
        for (const node of changed) {
          if (node.nodeType === Node.ELEMENT_NODE) changedBranches.add(node);
        }
      }
      if (changedBranches.size) schedule();
    }).observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['href', 'data-testid'],
    });
    changedBranches.add(document.body);
    schedule();
  }

  document.addEventListener('visibilitychange', schedule);
})();
