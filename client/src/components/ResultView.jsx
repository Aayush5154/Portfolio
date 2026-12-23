import { useEffect, useRef, useState } from 'react';
import { apiUrl } from '../api.js';
import {
  CheckIcon,
  CodeIcon,
  CopyIcon,
  DownloadIcon,
  ExpandIcon,
  ExternalLinkIcon,
  FileTextIcon,
  InfoIcon,
  LockIcon,
  SparkleIcon,
  UploadIcon,
} from './Icons.jsx';

/** Copy text using the Clipboard API with a fallback for older/insecure contexts. */
async function copyTextToClipboard(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to the legacy textarea approach.
    }
  }

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '0';
  textarea.style.left = '-9999px';
  document.body.appendChild(textarea);
  textarea.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  textarea.remove();
  return ok;
}

/** Result view: iframe preview, public link, download action, and upload-another action. */
export default function ResultView({ result, resumeFile, onReset }) {
  const [frameLoaded, setFrameLoaded] = useState(false);
  const [urls, setUrls] = useState({ html: '', resume: '' });
  const [copyState, setCopyState] = useState('idle');
  const shareInputRef = useRef(null);

  useEffect(() => {
    setFrameLoaded(false);
    setCopyState('idle');
  }, [result.id]);

  useEffect(() => {
    if (copyState !== 'copied') return undefined;
    const timer = setTimeout(() => setCopyState('idle'), 2400);
    return () => clearTimeout(timer);
  }, [copyState]);

  // Preview, full-screen viewing, download, and the original resume are served from
  // client-side Blob URLs so the live preview and the downloaded copy stay byte-identical.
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

  const sharePath = typeof result.shareUrl === 'string' ? result.shareUrl : '';
  const shareLink = sharePath
    ? new URL(apiUrl(sharePath), window.location.origin).href
    : '';
  const previewLabel = shareLink ? shareLink.replace(/^https?:\/\//, '') : 'portfolio.html';

  const heading = firstName
    ? `Your portfolio is ready, ${firstName}.`
    : 'Your portfolio is ready.';

  const fallbackMessage = !isAi ? meta.fallbackMessage : '';

  async function handleCopyLink() {
    if (!shareLink) return;
    const ok = await copyTextToClipboard(shareLink);
    setCopyState(ok ? 'copied' : 'failed');
    if (!ok) {
      shareInputRef.current?.focus();
      shareInputRef.current?.select();
    }
  }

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
              Preview the generated site below, share its permanent public link, or download it
              as one self-contained HTML file.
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

        {shareLink ? (
          <section className="share-panel" aria-label="Public portfolio link">
            <div className="share-intro">
              <span className="share-badge">
                <span className="live-dot" aria-hidden="true" />
                Public link is live
              </span>
              <p className="share-text">
                Anyone with this link can open your portfolio. It stays online permanently, so
                you can share it anywhere.
              </p>
            </div>
            <div className="share-controls">
              <input
                ref={shareInputRef}
                className="share-url"
                type="text"
                readOnly
                value={shareLink}
                aria-label="Public portfolio URL"
                onFocus={(event) => event.currentTarget.select()}
              />
              <div className="share-buttons">
                <button
                  type="button"
                  className="btn-app btn-app--primary"
                  onClick={handleCopyLink}
                >
                  {copyState === 'copied' ? <CheckIcon /> : <CopyIcon />}
                  {copyState === 'copied' ? 'Link copied' : 'Copy link'}
                </button>
                <a
                  className="btn-app btn-app--outline"
                  href={shareLink}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ExternalLinkIcon />
                  Open public page
                </a>
              </div>
              <p className="share-feedback" role="status" aria-live="polite">
                {copyState === 'copied'
                  ? 'Copied! Share this link anywhere.'
                  : copyState === 'failed'
                    ? 'Could not copy automatically. The link is selected above — press Ctrl+C or ⌘C.'
                    : ''}
              </p>
            </div>
          </section>
        ) : null}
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
            <span>{previewLabel}</span>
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
        Your portfolio is saved permanently at the public link above. The downloaded copy is one
        HTML file with inline CSS and a small inline script for drag-to-reorder projects.
      </p>
    </main>
  );
}
