import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { upload } from '../middleware/upload.js';
import { AppError } from '../utils/AppError.js';
import { extractPdf } from '../services/pdfParser.js';
import { structureResume } from '../services/resumeService.js';
import { savePortfolioHtml } from '../services/portfolioStore.js';
import { renderPortfolio } from '../templates/portfolio.js';

const router = Router();

const PDF_MAGIC = Buffer.from('%PDF-', 'ascii');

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

/**
 * POST /api/upload
 * multipart/form-data with a single "resume" field.
 * Pipeline: validate -> extract text/links -> LLM or fallback -> validate/clean -> render
 * -> persist HTML in Vercel Blob. The response returns the same HTML for instant preview
 * and download plus a permanent shareUrl (/p/<id>) for the public portfolio page.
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

    const id = randomUUID();
    await savePortfolioHtml(id, html);

    res.status(201).json({
      id,
      filename: downloadFilename(data.name),
      shareUrl: `/p/${id}`,
      html,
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
