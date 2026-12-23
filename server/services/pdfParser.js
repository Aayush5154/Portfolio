import { CanvasFactory, getData } from 'pdf-parse/worker';
import { PDFParse } from 'pdf-parse';
import { AppError } from '../utils/AppError.js';
import { extractUrlsFromText, uniqueHttpLinks } from '../utils/links.js';

const MIN_MEANINGFUL_CHARS = 30;

// Serverless-safe worker setup (same process, inline worker source).
// The default setup lazily imports a worker file from node_modules, which can be
// missing from traced serverless bundles such as Vercel Functions.
PDFParse.setWorker(getData());

/** Tidy raw PDF text while keeping line breaks, which the fallback parser relies on. */
export function normalizeExtractedText(text) {
  return String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[\u200b-\u200d\ufeff]/gi, '')
    .replace(/\f/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function mapPdfError(error) {
  const name = error?.name ?? '';
  const message = String(error?.message ?? '').toLowerCase();

  if (name === 'PasswordException' || /password|encrypted/.test(message)) {
    return new AppError(
      'This PDF is password-protected. Remove the password, save a new copy, and upload it again.',
      { status: 422, code: 'PDF_PASSWORD_PROTECTED', cause: error }
    );
  }

  return new AppError(
    'This PDF could not be read. It may be damaged or corrupt. Export it again and retry.',
    { status: 422, code: 'PDF_CORRUPT', cause: error }
  );
}

/**
 * Extract plain text, embedded hyperlinks, and page count from a PDF buffer.
 * Throws AppError with PDF_PASSWORD_PROTECTED, PDF_CORRUPT, or PDF_NO_TEXT.
 */
export async function extractPdf(buffer) {
  const parser = new PDFParse({ data: buffer, CanvasFactory });

  try {
    const textResult = await parser.getText({
      pageJoiner: '', // no "-- 1 of 2 --" markers in the text
      cellSeparator: ' ',
      lineEnforce: true,
    });

    const text = normalizeExtractedText(textResult.text);
    let annotationLinks = [];

    // Link annotations are a bonus. A failure here must not discard readable text.
    try {
      const info = await parser.getInfo({ parsePageInfo: true });
      annotationLinks = (info.pages ?? []).flatMap((page) =>
        (page.links ?? []).map((link) => ({ url: link.url, text: link.text ?? '' }))
      );
    } catch {
      annotationLinks = [];
    }

    const textLinks = extractUrlsFromText(text).map((url) => ({ url, text: '' }));
    const links = uniqueHttpLinks([...annotationLinks, ...textLinks]);

    if (text.replace(/\s/g, '').length < MIN_MEANINGFUL_CHARS) {
      throw new AppError(
        'No selectable text was found in this PDF. It looks like a scanned or image-only file. Upload a text-based PDF exported from your resume editor.',
        { status: 422, code: 'PDF_NO_TEXT' }
      );
    }

    return { text, links, pages: textResult.total };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw mapPdfError(error);
  } finally {
    await parser.destroy().catch(() => {});
  }
}
