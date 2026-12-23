import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { AppError } from './utils/AppError.js';
import { errorHandler } from './middleware/errorHandler.js';
import { apiPortfolioRoutes, publicPortfolioRoutes } from './routes/portfolio.js';
import uploadRoutes from './routes/upload.js';

/** Build the Express app. Kept separate from index.js so it can be imported in tests. */
export function createApp() {
  const app = express();
  app.disable('x-powered-by');

  // Public portfolio pages (GET /p/:id) are mounted before CORS so anyone can
  // open a shared link directly from any browser or origin.
  app.use(publicPortfolioRoutes);

  app.use(
    cors({
      origin(origin, callback) {
        // No Origin header: curl, same-origin requests, or server-to-server calls.
        if (!origin) return callback(null, true);

        const normalized = origin.replace(/\/$/, '');
        if (config.clientOrigins.includes(normalized)) return callback(null, true);

        return callback(
          new AppError('This origin is not allowed to call the API.', {
            status: 403,
            code: 'CORS_NOT_ALLOWED',
          })
        );
      },
      methods: ['GET', 'POST', 'OPTIONS'],
      allowedHeaders: ['Content-Type'],
      maxAge: 600,
    })
  );

  app.use('/api', uploadRoutes);
  app.use('/api', apiPortfolioRoutes);

  app.use((req, res, next) => {
    next(new AppError('API route not found.', { status: 404, code: 'NOT_FOUND' }));
  });

  app.use(errorHandler);
  return app;
}
