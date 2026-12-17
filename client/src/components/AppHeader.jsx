import { ArrowRightIcon } from './Icons.jsx';

const STEPS = [
  { key: 'idle', number: '01', label: 'Upload' },
  { key: 'processing', number: '02', label: 'Build' },
  { key: 'success', number: '03', label: 'Preview' },
];

/** Sticky navigation. The brand and "01 Upload" act as "start over" controls. */
export default function AppHeader({ status, onHome, onPrimary }) {
  const activeStep = status === 'processing' ? 'processing' : status === 'success' ? 'success' : 'idle';
  const isBusy = status === 'processing';

  const ctaLabel = isBusy
    ? 'Building…'
    : status === 'success'
      ? 'Start over'
      : status === 'error'
        ? 'Try again'
        : 'Upload resume';

  const handleHome = (event) => {
    if (!onHome) return;
    event.preventDefault();
    onHome();
  };

  return (
    <header className="site-header">
      <div className="nav">
        <a
          className="brand"
          href="/"
          onClick={handleHome}
          aria-label={onHome ? 'Resume to Portfolio — start over' : 'Resume to Portfolio — home'}
        >
          <span className="brand-name">Resume to Portfolio</span>
        </a>

        <nav className="nav-steps" aria-label="Progress">
          {STEPS.map((step) => {
            const isActive = activeStep === step.key;
            const className = `nav-step${isActive ? ' nav-step--active' : ''}`;

            if (step.key === 'idle' && status !== 'idle') {
              return (
                <button
                  type="button"
                  key={step.key}
                  className={className}
                  onClick={onHome}
                  aria-label="Start over from the upload step"
                >
                  <span className="nav-step-num" aria-hidden="true">
                    {step.number}
                  </span>
                  {step.label}
                </button>
              );
            }

            return (
              <span
                key={step.key}
                className={className}
                aria-current={isActive ? 'step' : undefined}
              >
                <span className="nav-step-num" aria-hidden="true">
                  {step.number}
                </span>
                {step.label}
              </span>
            );
          })}
        </nav>

        <button type="button" className="nav-cta" onClick={onPrimary} disabled={isBusy}>
          {ctaLabel}
          {isBusy ? null : <ArrowRightIcon />}
        </button>
      </div>
    </header>
  );
}
