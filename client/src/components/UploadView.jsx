import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRightIcon, LockIcon, ShieldIcon, UploadIcon } from './Icons.jsx';

const STEPS = [
  {
    number: '01',
    title: 'Upload your PDF',
    copy: 'Drag and drop, or pick a file. No manual data entry.',
    chips: ['Drag & drop', 'PDF · 5 MB max'],
  },
  {
    number: '02',
    title: 'We organise the details',
    copy: 'Education, experience, projects, skills, certifications and links.',
    chips: ['AI or local parser', 'Cleaned data'],
  },
  {
    number: '03',
    title: 'Preview & download',
    copy: 'Check the live site, then save it as one self-contained HTML file.',
    chips: ['Live preview', 'One HTML file'],
  },
];

/** Landing page: editorial hero plus the drag-and-drop upload zone. */
export default function UploadView({ onFile, registerPicker }) {
  const inputRef = useRef(null);
  const dragDepth = useRef(0);
  const [dragging, setDragging] = useState(false);

  const openPicker = useCallback(() => inputRef.current?.click(), []);

  useEffect(() => {
    registerPicker?.(openPicker);
    return () => registerPicker?.(null);
  }, [registerPicker, openPicker]);

  const handleChange = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) onFile(file);
  };

  const handleDragEnter = (event) => {
    event.preventDefault();
    dragDepth.current += 1;
    setDragging(true);
  };

  const handleDragOver = (event) => {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  };

  const handleDragLeave = (event) => {
    event.preventDefault();
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragging(false);
  };

  const handleDrop = (event) => {
    event.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    const file = event.dataTransfer?.files?.[0];
    if (file) onFile(file);
  };

  return (
    <main className="landing">
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-meta">
          <span>Resume-to-portfolio — PDF → HTML</span>
          <span>In-memory · No sign-up · 5 MB max</span>
        </div>

        <div className="hero-names">
          <h1 id="hero-title" className="hero-title">
            <span className="hero-line">Resume in.</span>
            <span className="hero-line hero-line--shift">Portfolio out.</span>
          </h1>
        </div>

        <div className="hero-foot">
          <p className="lede">
            Upload a PDF resume. We read it, organise your experience, projects and skills, then
            build a polished portfolio website you can preview and download.
          </p>
          <div className="hero-actions">
            <button type="button" className="btn-app btn-app--primary" onClick={openPicker}>
              Upload resume
              <ArrowRightIcon />
            </button>
            <a className="btn-app btn-app--outline" href="#how">
              How it works
            </a>
          </div>
        </div>
      </section>

      <section className="start" aria-label="Upload and how it works">
        <div className="upload-col" id="upload">
          <div className="upload-head">
            <div>
              <p className="card-kicker">Start here</p>
              <h2 id="upload-title">Upload resume</h2>
            </div>
            <span className="card-badge">PDF · 5 MB max</span>
          </div>

          <button
            type="button"
            className={`dropzone${dragging ? ' dropzone--active' : ''}`}
            onClick={openPicker}
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            aria-describedby="upload-hint"
          >
            <span className="dropzone-top">
              <span>PDF upload</span>
              <span>{dragging ? 'Release to start' : 'Click or drag'}</span>
            </span>

            <span className="dropzone-icon" aria-hidden="true">
              <UploadIcon />
            </span>

            <span className="dropzone-title">
              {dragging ? 'Release to upload' : 'Drop your resume here'}
            </span>
            <span className="dropzone-sub">
              or <span className="dropzone-browse">browse files</span>
            </span>

            <span className="dropzone-divider" aria-hidden="true" />
            <span className="dropzone-foot" id="upload-hint">
              <span>Text-based PDF</span>
              <span>Up to 5 MB</span>
              <span>No data entry</span>
            </span>
          </button>

          <input
            ref={inputRef}
            className="input-hidden"
            type="file"
            accept=".pdf,application/pdf"
            onChange={handleChange}
            tabIndex={-1}
            aria-hidden="true"
          />
        </div>

        <div className="how-col" id="how">
          <div className="section-head">
            <div>
              <p className="section-label">Process</p>
              <h2>How it works</h2>
            </div>
            <p className="section-note">Three steps, no manual entry</p>
          </div>

          <ol className="how-list" aria-label="How it works">
            {STEPS.map((step) => (
              <li key={step.number}>
                <span className="how-num" aria-hidden="true">
                  {step.number}
                </span>
                <div className="how-body">
                  <strong>{step.title}</strong>
                  <p>{step.copy}</p>
                </div>
                <span className="how-chips" aria-hidden="true">
                  {step.chips.map((chip) => (
                    <span className="chip" key={chip}>
                      {chip}
                    </span>
                  ))}
                </span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="privacy-band" id="privacy" aria-label="Privacy notes">
        <div className="privacy-inner">
          <p className="privacy-label">Privacy</p>
          <ul className="assurances">
            <li>
              <LockIcon />
              Processed in memory, not written to disk
            </li>
            <li>
              <ShieldIcon />
              No account or sign-up needed
            </li>
          </ul>
        </div>
      </section>
    </main>
  );
}
