import { httpUrlKey, normalizeHttpUrl } from '../services/validator.js';

// Absolute http(s) URLs, www URLs, and common profile URLs written without a scheme.
const URL_SOURCE = String.raw`\b(?:https?:\/\/|www\.)[^\s<>"'\x60]+|\b(?:linkedin\.com|github\.com|gitlab\.com|behance\.net|dribbble\.com|medium\.com|leetcode\.com|kaggle\.com|huggingface\.co)\/[A-Za-z0-9_./#?=&%~+-]+`;

function urlRegex(flags = 'gi') {
  return new RegExp(URL_SOURCE, flags);
}

/** Remove punctuation that belongs to the sentence, not to the URL. */
function trimUrlPunctuation(candidate) {
  let url = candidate.trim();

  for (;;) {
    const before = url;
    url = url.replace(/[.,;:!?]+$/, '');

    for (const [open, close] of [
      ['(', ')'],
      ['[', ']'],
      ['{', '}'],
    ]) {
      while (url.endsWith(close)) {
        const opens = url.split(open).length - 1;
        const closes = url.split(close).length - 1;
        if (closes <= opens) break;
        url = url.slice(0, -1);
      }
    }

    if (url === before) break;
  }

  return url;
}

/** Find http(s) URLs in free text. */
export function extractUrlsFromText(text) {
  const urls = [];
  for (const match of String(text ?? '').matchAll(urlRegex())) {
    const candidate = trimUrlPunctuation(match[0]);
    const normalized = normalizeHttpUrl(candidate);
    if (normalized) urls.push(normalized);
  }
  return urls;
}

/** Remove URLs from a line before parsing contact or location text. */
export function stripUrls(text) {
  return String(text ?? '').replace(urlRegex(), ' ');
}

/**
 * Merge PDF annotation links and links found in text.
 * The result uses { url, text } pairs; "text" is the PDF overlay text or an empty string.
 */
export function uniqueHttpLinks(rawLinks, limit = 40) {
  const byKey = new Map();

  for (const rawLink of rawLinks) {
    const rawUrl = typeof rawLink === 'string' ? rawLink : rawLink?.url;
    const url = normalizeHttpUrl(rawUrl);
    if (!url) continue;

    const key = httpUrlKey(url);
    const label = String(typeof rawLink === 'string' ? '' : rawLink?.text ?? rawLink?.label ?? '')
      .replace(/\s+/g, ' ')
      .trim();

    const existing = byKey.get(key);
    if (existing) {
      if (!existing.text && label) existing.text = label;
    } else if (byKey.size < limit) {
      byKey.set(key, { url, text: label });
    }
  }

  return [...byKey.values()];
}
