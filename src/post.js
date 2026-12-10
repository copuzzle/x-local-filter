export const articleSelector = 'article[data-testid="tweet"]';
const embeddedPostSelector = '[data-testid="quoteTweet"], [role="link"]:not(a), ' + articleSelector;
const authorSelector = '[data-testid="User-Name"]';

function textFrom(node) {
  if (!node) return '';
  if (node.nodeType === Node.TEXT_NODE) return node.textContent;
  if (node.nodeName === 'BR') return '\n';
  if (node.nodeName === 'IMG') return node.getAttribute('alt') ?? '';
  return Array.from(node.childNodes, textFrom).join('');
}

function embeddedPost(node, article) {
  const container = node.parentElement?.closest(embeddedPostSelector);
  return container && container !== article && article.contains(container) ? container : null;
}

function postLink(container, article) {
  const links = [...container.querySelectorAll('time')].map(time => time.closest('a[href]'));
  links.push(...container.querySelectorAll(authorSelector + ' a[href*="/status/"]'));
  return links.find(link => link && embeddedPost(link, article) === (container === article ? null : container) &&
    /\/status\/\d+(?:[/?#]|$)/.test(link.getAttribute('href')));
}

function authorName(container, article, permalink) {
  const scope = container === article ? null : container;
  const header = [...container.querySelectorAll(authorSelector)]
    .find(node => embeddedPost(node, article) === scope);
  if (!header) return '';

  const profile = permalink?.getAttribute('href')?.match(/^(?:https?:\/\/[^/]+)?\/([^/]+)\/status\//)?.[1];
  const links = [...header.querySelectorAll('a[href]')];
  const names = links
    .map(link => ({
      path: link.getAttribute('href').replace(/^https?:\/\/[^/]+/, ''),
      name: textFrom(link).trim(),
    }))
    .filter(({ path, name }) => name && !name.startsWith('@') && /^\/[\w]+\/?$/.test(path));
  return (names.find(({ path }) => path.replace(/\/$/, '').toLowerCase() === '/' + profile?.toLowerCase())
    ?? names[0])?.name ??
    (container === article ? '' : [...header.querySelectorAll('span')]
      .map(node => textFrom(node).trim())
      .find(name => name && !name.startsWith('@')) ?? '');
}

export function readPost(article) {
  const permalink = postLink(article, article);
  const id = permalink?.getAttribute('href')?.match(/\/status\/(\d+)(?:[/?#]|$)/)?.[1];
  if (!id) return null;

  const body = [];
  const embedded = new Map();
  for (const node of article.querySelectorAll('[data-testid="tweetText"]')) {
    const text = textFrom(node).trim();
    if (!text) continue;
    const container = embeddedPost(node, article);
    if (!container) {
      body.push(text);
    } else {
      if (!embedded.has(container)) embedded.set(container, []);
      embedded.get(container).push(text);
    }
  }

  const quotes = [...embedded].map(([container, parts]) => ({
    author: authorName(container, article, postLink(container, article)),
    text: parts.join('\n'),
  }));
  if (!body.length && !quotes.length) return null;

  const socialContext = textFrom(article.querySelector('[data-testid="socialContext"]')).trim();
  const repostContext = /\breposted\b|\bretweeted\b|转发|轉發|轉推|リポスト|リツイート/iu.test(socialContext)
    ? socialContext : '';
  return {
    id,
    author: authorName(article, article, permalink),
    text: body.join('\n'),
    quotes,
    repostContext,
  };
}
