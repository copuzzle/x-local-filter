// Thin wrapper around chrome.i18n so messages render as text when a key is missing.
export function t(key, ...substitutions) {
  const message = chrome.i18n.getMessage(key, substitutions.length ? substitutions.map(String) : undefined);
  return message || key;
}
