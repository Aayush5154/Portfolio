import { Router } from 'express';
import { config } from '../config.js';
import { AppError } from '../utils/AppError.js';
import { getPortfolio } from '../services/portfolioStore.js';

const router = Router();

const FRAME_ANCESTORS = ["'self'", ...config.clientOrigins].join(' ');

function portfolioCsp() {
  return [
    "default-src 'none'",
    "script-src 'unsafe-inline'",
    "style-src 'unsafe-inline'",
    'img-src data: blob:',
    "base-uri 'none'",
    "form-action 'none'",
    `frame-ancestors ${FRAME_ANCESTORS}`,
  ].join('; ');
}

function notFound() {
  return new AppError(
    'This portfolio link is invalid or has expired. Upload your resume again to create a new one.',
    { status: 404, code: 'PORTFOLIO_NOT_FOUND' }
  );
}

function downloadFilename(name) {
  const slug = String(name ?? '')
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40)
    .replace(/-$/g, '');

  return slug ? `portfolio-${slug}.html` : 'portfolio.html';
}

// GET /api/portfolio/:id/download — same HTML as an attachment.
router.get('/portfolio/:id/download', (req, res, next) => {
  const entry = getPortfolio(req.params.id);
  if (!entry) return next(notFound());

  res.set({
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Disposition': `attachment; filename="${downloadFilename(entry.data.name)}"`,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  });
  return res.send(entry.html);
});

// GET /api/portfolio/:id/resume — the uploaded PDF shown inline in the browser.
router.get('/portfolio/:id/resume', (req, res, next) => {
  const entry = getPortfolio(req.params.id);
  if (!entry) return next(notFound());
  if (!entry.resume?.buffer) {
    return next(
      new AppError('The original resume is not available for this portfolio anymore. Upload the resume again.', {
        status: 404,
        code: 'RESUME_NOT_FOUND',
      })
    );
  }

  const safeName = String(entry.resume.filename || 'resume.pdf')
    .replace(/[^\w.\- ]/g, '_')
    .replace(/\s+/g, ' ')
    .slice(0, 80) || 'resume.pdf';

  res.set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': `inline; filename="${safeName}"`,
    'Content-Length': String(entry.resume.buffer.length),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  });
  return res.send(entry.resume.buffer);
});

// GET /api/portfolio/:id — rendered HTML for the iframe preview and direct viewing.
router.get('/portfolio/:id', (req, res, next) => {
  const entry = getPortfolio(req.params.id);
  if (!entry) return next(notFound());

  res.set({
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': portfolioCsp(),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  });
  return res.send(entry.html);
});

export default router;
