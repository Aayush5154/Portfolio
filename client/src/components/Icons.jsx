const baseProps = {
  viewBox: '0 0 24 24',
  width: '1em',
  height: '1em',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': 'true',
  focusable: 'false',
};

export function UploadIcon(props) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M12 16V4" />
      <path d="m7 9 5-5 5 5" />
      <path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
    </svg>
  );
}

export function DownloadIcon(props) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M12 4v12" />
      <path d="m7 11 5 5 5-5" />
      <path d="M4 20h16" />
    </svg>
  );
}

export function SparkleIcon(props) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M12 3.5c.7 4.2 2.8 6.3 7 7-4.2.7-6.3 2.8-7 7-.7-4.2-2.8-6.3-7-7 4.2-.7 6.3-2.8 7-7Z" />
      <path d="M19 16.5c.25 1.5 1 2.25 2.5 2.5-1.5.25-2.25 1-2.5 2.5-.25-1.5-1-2.25-2.5-2.5 1.5-.25 2.25-1 2.5-2.5Z" />
    </svg>
  );
}

export function LockIcon(props) {
  return (
    <svg {...baseProps} {...props}>
      <rect x="5" y="10.5" width="14" height="10" rx="2.5" />
      <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
      <path d="M12 14.5v2.5" />
    </svg>
  );
}

export function ShieldIcon(props) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M12 3.5 5 6.3v5.2c0 4.2 2.8 7.5 7 9 4.2-1.5 7-4.8 7-9V6.3L12 3.5Z" />
      <path d="m9 12 2.1 2.1L15.2 10" />
    </svg>
  );
}

export function FileTextIcon(props) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M7 3.5h7l4 4v13H7a1.5 1.5 0 0 1-1.5-1.5V5A1.5 1.5 0 0 1 7 3.5Z" />
      <path d="M14 3.5v4h4" />
      <path d="M9 12h5.5M9 15.5h5.5" />
    </svg>
  );
}

export function AlertIcon(props) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M12 4 3.8 18.2a1 1 0 0 0 .9 1.5h14.6a1 1 0 0 0 .9-1.5L12 4Z" />
      <path d="M12 9.5v4.5" />
      <path d="M12 17h.01" />
    </svg>
  );
}

export function InfoIcon(props) {
  return (
    <svg {...baseProps} {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11v5" />
      <path d="M12 8h.01" />
    </svg>
  );
}

export function CheckIcon(props) {
  return (
    <svg {...baseProps} {...props}>
      <path d="m5 12.5 4.2 4.2L19 7" />
    </svg>
  );
}

export function ArrowRightIcon(props) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M5 12h14" />
      <path d="m13 6 6 6-6 6" />
    </svg>
  );
}

export function ExpandIcon(props) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M14 4h6v6" />
      <path d="M20 4 13 11" />
      <path d="M10 20H4v-6" />
      <path d="M4 20 11 13" />
    </svg>
  );
}

export function CopyIcon(props) {
  return (
    <svg {...baseProps} {...props}>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
    </svg>
  );
}

export function ExternalLinkIcon(props) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M14 4h6v6" />
      <path d="M20 4 11 13" />
      <path d="M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10" />
    </svg>
  );
}

export function CodeIcon(props) {
  return (
    <svg {...baseProps} {...props}>
      <path d="m8.5 8-4 4 4 4" />
      <path d="m15.5 8 4 4-4 4" />
      <path d="m13.5 5-3 14" />
    </svg>
  );
}
