import { AlertIcon, ArrowRightIcon, CheckIcon, FileTextIcon } from './Icons.jsx';

const TIPS = [
  'Upload a PDF file, not a Word document or an image.',
  'Keep the file at 4 MB or smaller.',
  'Use a text-based PDF with selectable text, not a scan or photo.',
  'Remove any password or export the resume again if it is damaged.',
];

/** Error state with a clear message and a single recovery action. */
export default function ErrorView({ error, onReset }) {
  return (
    <main className="center-stage">
      <section className="error-card" role="alert" aria-labelledby="error-title">
        <div className="section-head error-head">
          <div>
            <p className="section-label">Upload failed</p>
            <h1 id="error-title">We couldn’t build your portfolio.</h1>
          </div>
          <span className="error-icon" aria-hidden="true">
            <AlertIcon />
          </span>
        </div>

        <p className="error-message">{error?.message || 'Something went wrong. Please try again.'}</p>

        {error?.fileName ? (
          <p className="error-file">
            <FileTextIcon />
            <span>{error.fileName}</span>
          </p>
        ) : null}

        <div className="error-tips">
          <p className="error-tips-title">What works best</p>
          <ul>
            {TIPS.map((tip) => (
              <li key={tip}>
                <CheckIcon />
                <span>{tip}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="error-actions">
          <button type="button" className="btn-app btn-app--primary" onClick={onReset}>
            Try another resume
            <ArrowRightIcon />
          </button>
        </div>
      </section>
    </main>
  );
}
