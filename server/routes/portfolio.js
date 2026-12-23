import { Router } from 'express';
import { AppError } from '../utils/AppError.js';
import { getPortfolioHtml } from '../services/portfolioStore.js';

export const publicPortfolioRoutes = Router();
export const apiPortfolioRoutes = Router();

// Matches the CSP meta tag emitted by server/templates/portfolio.js. Sending it
// as a response header too keeps protection active even if the meta is stripped.
const PORTFOLIO_CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; base-uri 'none'; form-action 'none'";

function renderMessagePage({ title, heading, message }) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
  <title>${title}</title>
  <style>
    :root { color-scheme: light; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      padding: 24px;
      background: #f7faf8;
      color: #0a1410;
      font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
    }
    main {
      width: min(100%, 480px);
      padding: 32px 28px;
      border: 1px solid #d5e2da;
      border-radius: 20px;
      background: #ffffff;
      box-shadow: 0 18px 44px -30px rgba(10, 20, 16, 0.4);
    }
    .eyebrow {
      margin: 0 0 10px;
      color: #166534;
      font-size: 0.7rem;
      font-weight: 700;
      letter-spacing: 0.14em;
      text-transform: uppercase;
    }
    h1 { margin: 0 0 12px; font-size: clamp(1.5rem, 4vw, 2rem); line-height: 1.1; }
    p { margin: 0; color: #52645b; line-height: 1.7; font-size: 0.95rem; }
    a {
      display: inline-flex;
      align-items: center;
      min-height: 44px;
      margin-top: 22px;
      padding: 0 20px;
      border-radius: 999px;
      background: #0a1410;
      color: #ffffff;
      font-size: 0.78rem;
      font-weight: 600;
      letter-spacing: 0.06em;
      text-decoration: none;
      text-transform: uppercase;
    }
    a:hover { background: #166534; }
  </style>
</head>
<body>
  <main>
    <p class="eyebrow">Resume to Portfolio</p>
    <h1>${heading}</h1>
    <p>${message}</p>
    <a href="/">Create your own portfolio</a>
  </main>
</body>
</html>`;
}

function sendPortfolioHtml(res, html) {
  res.set({
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': PORTFOLIO_CSP,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'public, max-age=31536000, immutable',
  });
  res.status(200).send(html);
}

function sendHtmlError(res, status, { title, heading, message }) {
  res.status(status).set({
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy':
      "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'",
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'no-store',
  });
  res.send(renderMessagePage({ title, heading, message }));
}

/**
 * GET /p/:id
 * Public, permanent portfolio page. A valid id returns the exact HTML that was
 * generated and stored; unknown ids get a friendly 404 page.
 */
publicPortfolioRoutes.get('/p/:id', async (req, res, next) => {
  try {
    const html = await getPortfolioHtml(req.params.id);
    if (!html) {
      sendHtmlError(res, 404, {
        title: 'Portfolio not found · Resume to Portfolio',
        heading: 'Portfolio not found.',
        message:
          'This portfolio link does not exist or may have been mistyped. Check the link and try again.',
      });
      return;
    }
    sendPortfolioHtml(res, html);
  } catch (error) {
    if (!(error instanceof AppError)) return next(error);
    sendHtmlError(res, error.status, {
      title: 'Portfolio unavailable · Resume to Portfolio',
      heading: 'Portfolio temporarily unavailable.',
      message:
        'We could not load this portfolio right now. Please refresh the page and try again in a moment.',
    });
  }
});

/**
 * GET /api/portfolio/:id
 * Same stored HTML served under the API namespace. Missing ids return the
 * standard JSON error shape so API clients can handle them consistently.
 */
apiPortfolioRoutes.get('/portfolio/:id', async (req, res, next) => {
  try {
    const html = await getPortfolioHtml(req.params.id);
    if (!html) {
      next(new AppError('Portfolio not found.', { status: 404, code: 'PORTFOLIO_NOT_FOUND' }));
      return;
    }
    sendPortfolioHtml(res, html);
  } catch (error) {
    next(error);
  }
});


