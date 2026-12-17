import { Router } from 'express';
import { upload } from '../middleware/upload.js';
import { AppError } from '../utils/AppError.js';
import { extractPdf } from '../services/pdfParser.js';
import { structureResume } from '../services/resumeService.js';
import { renderPortfolio } from '../templates/portfolio.js';
import { savePortfolio } from '../services/portfolioStore.js';

const router = Router();

const PDF_MAGIC = Buffer.from('%PDF-', 'ascii');

/**
 * POST /api/upload
 * multipart/form-data with a single "resume" field.
 * Pipeline: validate -> extract text/links -> LLM or fallback -> validate/clean -> render -> store.
 */
router.post('/upload', upload.single('resume'), async (req, res, next) => {
  try {
    const file = req.file;

    if (!file) {
      throw new AppError('No file was uploaded. Choose a PDF resume and try again.', {
        status: 400,
        code: 'NO_FILE',
      });
    }

    // MIME type was checked by multer. Check the real file signature too.
    if (file.buffer.length < PDF_MAGIC.length || !file.buffer.subarray(0, PDF_MAGIC.length).equals(PDF_MAGIC)) {
      throw new AppError(
        'That file is not a valid PDF. Check that it is a real PDF, not a renamed file, and try again.',
        { status: 415, code: 'INVALID_PDF' }
      );
    }

    const { text, links, pages } = await extractPdf(file.buffer);
    const { data, meta } = await structureResume({ text, links });
    const html = renderPortfolio(data);
    const id = savePortfolio({
      data,
      html,
      meta,
      resume: { buffer: file.buffer, filename: file.originalname || 'resume.pdf' },
    });

    res.status(201).json({
      id,
      previewUrl: `/api/portfolio/${id}`,
      downloadUrl: `/api/portfolio/${id}/download`,
      resumeUrl: `/api/portfolio/${id}/resume`,
      data,
      meta: {
        ...meta,
        pages,
        linksFound: links.length,
      },
    });
  } catch (error) {
    next(error);
  }
});

export default router;
