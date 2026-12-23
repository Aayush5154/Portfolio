import { useEffect, useState } from 'react';
import {
  CodeIcon,
  DownloadIcon,
  ExpandIcon,
  FileTextIcon,
  InfoIcon,
  LockIcon,
  SparkleIcon,
  UploadIcon,
} from './Icons.jsx';

/** Result view: iframe preview, download action, and upload-another action. */
export default function ResultView({ result, resumeFile, onReset }) {
  const [frameLoaded, setFrameLoaded] = useState(false);
  const [urls, setUrls] = useState({ html: '', resume: '' });

  useEffect(() => {
    setFrameLoaded(false);
  }, [result.id]);

  // Preview, full-screen viewing, download, and the original resume are all served
  // from client-side Blob URLs, so no server-side storage is needed.
  useEffect(() => {
    const htmlUrl = URL.createObjectURL(new Blob([result.html], { type: 'text/html' }));
    const resumeUrl = resumeFile ? URL.createObjectURL(resumeFile) : '';
    setUrls({ html: htmlUrl, resume: resumeUrl });
    return () => {
      URL.revokeObjectURL(htmlUrl);
      if (resumeUrl) URL.revokeObjectURL(resumeUrl);
    };
  }, [result.id, result.html, resumeFile]);

  const data = result.data ?? {};
  const meta = result.meta ?? {};
  const name = String(data.name ?? '').trim();
  const firstName = name ? name.split(/\s+/)[0] : '';
  const isAi = meta.extractor === 'groq' || meta.extractor === 'gemini';
  const aiLabel = meta.extractor === 'gemini' ? 'Gemini' : 'Groq';
  const pageCount = Number(meta.pages) || 0;
  const downloadName = result.filename || 'portfolio.html';

  const heading = firstName
    ? `Your portfolio is ready, ${firstName}.`
    : 'Your portfolio is ready.';

  const fallbackMessage = !isAi ? meta.fallbackMessage : '';

  return (
    <main className="result-shell">
      <section className="result-head" aria-labelledby="result-title">
        <div className="section-head">
          <div>
            <p className="section-label">Ready</p>
            <h1 id="result-title">{heading}</h1>
          </div>
          <p className="section-note">Preview, download, done</p>
        </div>

        <div className="result-bar">
          <div className="result-copy">
            <p className="result-lede">
              Preview the generated site below, then download it as one self-contained HTML file.
            </p>

            <div className="result-tags">
              <span className={`status-pill${isAi ? ' status-pill--ai' : ''}`}>
                {isAi ? <SparkleIcon /> : <CodeIcon />}
                {isAi ? `Structured with ${aiLabel}` : 'Built with the local parser'}
              </span>
              {pageCount > 0 ? (
                <span className="status-pill status-pill--plain">
                  {pageCount} {pageCount === 1 ? 'page' : 'pages'} processed
                </span>
              ) : null}
            </div>

            {fallbackMessage ? (
              <p className="result-note">
                <InfoIcon />
                <span>{fallbackMessage}</span>
              </p>
            ) : null}
          </div>

          <div className="result-actions">
            <a
              className="btn-app btn-app--primary"
              href={urls.html || undefined}
              download={downloadName}
              aria-disabled={!urls.html}
            >
              <DownloadIcon />
              Download HTML
            </a>
            {urls.resume ? (
              <a
                className="btn-app btn-app--outline"
                href={urls.resume}
                target="_blank"
                rel="noopener noreferrer"
              >
                <FileTextIcon />
                View resume
              </a>
            ) : null}
            <a
              className="btn-app btn-app--outline"
              href={urls.html || undefined}
              target="_blank"
              rel="noopener noreferrer"
              aria-disabled={!urls.html}
            >
              <ExpandIcon />
              View full screen
            </a>
            <button type="button" className="btn-app btn-app--outline" onClick={onReset}>
              <UploadIcon />
              Upload another
            </button>
          </div>
        </div>
      </section>

      <section className="preview-shell" aria-label="Portfolio preview">
        <div className="preview-bar">
          <div className="preview-dots" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <div className="preview-url">
            <LockIcon />
            <span>portfolio.html</span>
          </div>
          <span className="preview-live">
            <span className="live-dot" aria-hidden="true" />
            Live preview
          </span>
        </div>

        <div className="preview-body">
          {!frameLoaded ? (
            <div className="preview-loading" role="status">
              <span className="mini-spinner" aria-hidden="true" />
              Loading preview…
            </div>
          ) : null}
          <iframe
            key={result.id}
            className="preview-frame"
            title={`Portfolio preview${name ? ` for ${name}` : ''}`}
            srcDoc={result.html}
            sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
            onLoad={() => setFrameLoaded(true)}
          />
        </div>
      </section>

      <p className="result-footnote">
        The download is one HTML file with inline CSS and a small inline script for drag-to-reorder
        projects. It needs no server, database, or external scripts.
      </p>
    </main>
  );
}
