import multer from 'multer';
import { config } from '../config.js';
import { AppError } from '../utils/AppError.js';

/**
 * Memory storage keeps the uploaded file off disk. The 4 MB limit is enforced here,
 * and the MIME type is checked before the buffer reaches the route.
 * The route checks the %PDF- magic bytes as a second layer.
 */
export const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: config.maxFileSizeBytes,
    files: 1,
    fields: 5,
    fieldSize: 1024,
  },
  fileFilter(req, file, callback) {
    if (file.mimetype !== 'application/pdf') {
      callback(
        new AppError('That file is not a PDF. Upload a PDF resume and try again.', {
          status: 415,
          code: 'UNSUPPORTED_FILE_TYPE',
        })
      );
      return;
    }
    callback(null, true);
  },
});
