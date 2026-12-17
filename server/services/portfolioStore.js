import { randomUUID } from 'node:crypto';
import { config } from '../config.js';

/**
 * In-memory portfolio store. No database and no files on disk.
 * Entries expire after config.portfolioTtlMs, and the oldest entries are evicted past the limit.
 * The full resume text is never stored here: only cleaned data, rendered HTML, and the
 * uploaded PDF buffer so the user can view the original resume during the TTL.
 */
const MAX_ENTRIES = 200;
const portfolios = new Map();

function removeExpired(now = Date.now()) {
  for (const [id, entry] of portfolios) {
    if (now - entry.createdAt > config.portfolioTtlMs) portfolios.delete(id);
  }
}

export function savePortfolio({ data, html, meta, resume }) {
  const now = Date.now();
  removeExpired(now);

  while (portfolios.size >= MAX_ENTRIES) {
    const oldestId = portfolios.keys().next().value;
    portfolios.delete(oldestId);
  }

  const id = randomUUID();
  portfolios.set(id, {
    data,
    html,
    meta,
    resume: resume ?? null,
    createdAt: now,
  });

  return id;
}

export function getPortfolio(id) {
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) return null;

  removeExpired();
  const entry = portfolios.get(id);
  if (!entry) return null;

  return entry;
}
