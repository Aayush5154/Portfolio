import { get, put } from '@vercel/blob';
import { AppError } from '../utils/AppError.js';

// Portfolio IDs are random UUIDv4 values. Validating the shape keeps arbitrary
// pathnames out of Blob requests and makes unknown/malformed links a clean 404.
const PORTFOLIO_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// One year is the longest cache lifetime we need; each ID is written once and
// never overwritten, so the stored document can be cached aggressively.
const IMMUTABLE_CACHE_SECONDS = 365 * 24 * 60 * 60;

export function isPortfolioId(value) {
  return typeof value === 'string' && PORTFOLIO_ID_PATTERN.test(value);
}

function pathnameFor(id) {
  return `portfolios/${id.toLowerCase()}.html`;
}

/**
 * Persist the rendered portfolio HTML in Vercel Blob (public, no TTL).
 * Only the generated HTML is stored; the uploaded PDF never leaves request memory.
 * @param {string} id
 * @param {string} html
 */
export async function savePortfolioHtml(id, html) {
  if (!isPortfolioId(id)) {
    throw new AppError('The generated portfolio id is invalid.', {
      status: 500,
      code: 'INVALID_PORTFOLIO_ID',
    });
  }

  try {
    const blob = await put(pathnameFor(id), html, {
      access: 'public',
      contentType: 'text/html; charset=utf-8',
      addRandomSuffix: false,
      allowOverwrite: false,
      cacheControlMaxAge: IMMUTABLE_CACHE_SECONDS,
    });
    return { id: id.toLowerCase(), pathname: blob.pathname, url: blob.url };
  } catch (error) {
    console.error('[storage] Failed to save portfolio:', error?.name || 'Error');
    throw new AppError(
      'Your portfolio was generated but could not be saved for sharing. Please try again.',
      { status: 502, code: 'PORTFOLIO_SAVE_FAILED' }
    );
  }
}

/**
 * Read a stored portfolio's HTML. Returns null when the id is malformed or the
 * portfolio does not exist; storage/network failures throw an AppError.
 * @param {string} id
 * @returns {Promise<string | null>}
 */
export async function getPortfolioHtml(id) {
  if (!isPortfolioId(id)) return null;

  try {
    const result = await get(pathnameFor(id), { access: 'public' });
    if (!result || result.statusCode !== 200 || !result.stream) return null;
    return await new Response(result.stream).text();
  } catch (error) {
    console.error('[storage] Failed to load portfolio:', error?.name || 'Error');
    throw new AppError('This portfolio could not be loaded right now. Please try again in a moment.', {
      status: 502,
      code: 'PORTFOLIO_LOAD_FAILED',
    });
  }
}
