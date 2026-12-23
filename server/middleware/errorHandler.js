import multer from 'multer';
import { AppError } from '../utils/AppError.js';

/** Convert multer's upload errors into stable API errors. */
function normalizeMulterError(error) {
  switch (error.code) {
    case 'LIMIT_FILE_SIZE':
      return new AppError('Your file is larger than 4 MB. Upload a smaller PDF and try again.', {
        status: 413,
        code: 'FILE_TOO_LARGE',
      });
    case 'LIMIT_UNEXPECTED_FILE':
    case 'LIMIT_FILE_COUNT':
      return new AppError('Upload one PDF file in the "resume" field.', {
        status: 400,
        code: 'INVALID_UPLOAD',
      });
    default:
      return error;
  }
}

/** Central error handler: every API error leaves through this function. */
// eslint-disable-next-line no-unused-vars -- Express identifies error middleware by its 4 arguments.
export function errorHandler(error, req, res, next) {
  const normalized = error instanceof multer.MulterError ? normalizeMulterError(error) : error;

  if (normalized instanceof AppError) {
    return res.status(normalized.status).json({
      error: { code: normalized.code, message: normalized.message },
    });
  }

  // Malformed JSON bodies or other client-side request errors.
  if (normalized?.type === 'entity.parse.failed') {
    return res.status(400).json({
      error: { code: 'INVALID_REQUEST', message: 'The request body is not valid JSON.' },
    });
  }

  console.error('[server] Unhandled error:', normalized);
  return res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'Something went wrong on the server. Please try again.',
    },
  });
}
