const maxInputLength = 800;

function withAuthor(author, text) {
  return author ? author.slice(0, 100) + '\uFF1A' + text : text;
}

export function modelInput({ author, text, quotes }) {
  const primary = text ? withAuthor(author, text) : author.slice(0, 100);
  // Fixed literal, not localized: model inputs must stay identical to existing vectors.
  const quoted = quotes.map(quote => '引用：' + withAuthor(quote.author, quote.text)).join('\n');
  if (!quoted) return primary.slice(0, maxInputLength);
  if (!primary) return quoted.slice(0, maxInputLength);
  // Keep room for the quoted post even when the outer post is long.
  const separator = '\n';
  const available = maxInputLength - separator.length;
  const main = primary.slice(0, available - Math.min(quoted.length, 280));
  return main + separator + quoted.slice(0, available - main.length);
}
