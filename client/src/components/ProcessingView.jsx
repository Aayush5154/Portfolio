import { FileTextIcon } from './Icons.jsx';

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0\u00A0KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))}\u00A0KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}\u00A0MB`;
}

/** Loading state with a real upload fraction, then a progress indicator while the server works. */
export default function ProcessingView({ fileInfo, phase, progress }) {
  const uploadDone = phase !== 'uploading';
  const allDone = phase === 'done';
  const percent = Math.max(0, Math.min(100, Math.round(progress)));

  const steps = [
    {
      key: 'upload',
      state: uploadDone ? 'done' : 'active',
      label: 'Uploading your PDF',
      detail: fileInfo
        ? `${fileInfo.name} · ${formatBytes(fileInfo.size)}`
        : 'Sending your resume over a secure request.',
    },
    {
      key: 'build',
      state: allDone ? 'done' : uploadDone ? 'active' : 'pending',
      label: 'Reading and building your portfolio',
      detail: 'Extracting content, cleaning it, and rendering a responsive HTML site.',
    },
  ];

  const statusText = allDone
    ? 'Complete'
    : phase === 'uploading'
      ? 'Uploading'
      : 'Reading and rendering';

  const stateLabel = { active: 'In progress', done: 'Done', pending: 'Queued' };

  return (
    <main className="center-stage">
      <section className="processing-card" aria-labelledby="processing-title" aria-busy={!allDone}>
        <div className="section-head">
          <div>
            <p className="section-label">Build</p>
            <h1 id="processing-title">Building your portfolio</h1>
          </div>
          <p className="section-note">Usually takes a few seconds</p>
        </div>

        <p className="processing-lede">
          We are turning your resume into a clean, responsive website. This usually takes a few
          seconds, and can take up to a minute with AI extraction.
        </p>

        {fileInfo ? (
          <div className="file-chip">
            <FileTextIcon />
            <span className="file-chip-name">{fileInfo.name}</span>
            <span className="file-chip-size">{formatBytes(fileInfo.size)}</span>
          </div>
        ) : null}

        <div className="progress-wrap">
          <div className="progress-top" aria-hidden="true">
            <span className="progress-status">{statusText}</span>
            <span className="progress-percent">
              {percent}
              <small>%</small>
            </span>
          </div>
          <div
            className="progress-track"
            role="progressbar"
            aria-label="Portfolio generation progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            aria-valuetext={`${statusText}, ${percent} percent`}
          >
            <div className="progress-fill" style={{ width: `${percent}%` }} />
          </div>
        </div>

        <ol className="pipeline" aria-label="Progress steps">
          {steps.map((step, index) => (
            <li
              key={step.key}
              className={`pipe pipe--${step.state}`}
              aria-current={step.state === 'active' ? 'step' : undefined}
            >
              <span className="pipe-circle" aria-hidden="true">
                {String(index + 1).padStart(2, '0')}
              </span>
              <span className="pipe-copy">
                <span className="pipe-label">{step.label}</span>
                <span className="pipe-detail">{step.detail}</span>
                <span className="pipe-status" aria-hidden="true">
                  {stateLabel[step.state]}
                </span>
              </span>
            </li>
          ))}
        </ol>

        <p className="processing-footnote">Keep this tab open while we work.</p>
      </section>
    </main>
  );
}
