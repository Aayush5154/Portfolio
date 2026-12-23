import { useCallback, useEffect, useRef, useState } from 'react';
import { uploadResume } from './api.js';
import AppHeader from './components/AppHeader.jsx';
import UploadView from './components/UploadView.jsx';
import ProcessingView from './components/ProcessingView.jsx';
import ErrorView from './components/ErrorView.jsx';
import ResultView from './components/ResultView.jsx';

const MAX_FILE_BYTES = 4 * 1024 * 1024;

function formatMegabytes(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Client-side pre-check for instant feedback. The server repeats every check. */
function validateFile(file) {
  if (!file) {
    return { code: 'NO_FILE', message: 'No file was selected. Choose a PDF resume and try again.' };
  }

  const hasPdfMime = file.type === 'application/pdf';
  const hasPdfExtension = /\.pdf$/i.test(file.name || '');
  if (!hasPdfMime || !hasPdfExtension) {
    return {
      code: 'UNSUPPORTED_FILE_TYPE',
      message: `“${file.name || 'That file'}” is not a PDF. Upload a PDF resume and try again.`,
    };
  }

  if (file.size === 0) {
    return {
      code: 'EMPTY_FILE',
      message: 'This file is empty. Choose a different PDF resume and try again.',
    };
  }

  if (file.size > MAX_FILE_BYTES) {
    return {
      code: 'FILE_TOO_LARGE',
      message: `“${file.name}” is ${formatMegabytes(file.size)}. The limit is 4 MB. Choose a smaller PDF and try again.`,
    };
  }

  return null;
}

export default function App() {
  const [status, setStatus] = useState('idle'); // idle | processing | success | error
  const [phase, setPhase] = useState('uploading'); // uploading | processing | done
  const [progress, setProgress] = useState(0);
  const [fileInfo, setFileInfo] = useState(null);
  const [resumeFile, setResumeFile] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const runToken = useRef(0);
  const openPickerRef = useRef(null);

  // While the server extracts and renders, ease the bar forward without claiming an exact percent.
  useEffect(() => {
    if (status !== 'processing' || phase !== 'processing') return undefined;

    const timer = window.setInterval(() => {
      setProgress((current) => {
        if (current >= 92) return current;
        return Math.min(92, current + Math.max(1, Math.ceil((92 - current) * 0.12)));
      });
    }, 400);

    return () => window.clearInterval(timer);
  }, [status, phase]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [status]);

  const reset = useCallback(() => {
    runToken.current += 1;
    setStatus('idle');
    setPhase('uploading');
    setProgress(0);
    setFileInfo(null);
    setResumeFile(null);
    setResult(null);
    setError(null);
  }, []);

  const registerPicker = useCallback((open) => {
    openPickerRef.current = open;
  }, []);

  const handlePrimary = useCallback(() => {
    if (status === 'idle') {
      openPickerRef.current?.();
    } else if (status !== 'processing') {
      reset();
    }
  }, [status, reset]);

  const handleFile = useCallback(async (file) => {
    const token = runToken.current + 1;
    runToken.current = token;

    const clientError = validateFile(file);
    if (clientError) {
      setError({ ...clientError, fileName: file?.name || '' });
      setStatus('error');
      return;
    }

    setFileInfo({ name: file.name, size: file.size });
    setResumeFile(file);
    setError(null);
    setResult(null);
    setProgress(6);
    setPhase('uploading');
    setStatus('processing');

    try {
      const response = await uploadResume(file, {
        onProgress: (fraction) => {
          if (runToken.current !== token) return;

          if (fraction >= 1) {
            setPhase('processing');
            setProgress((current) => Math.max(current, 36));
          } else {
            setProgress((current) => Math.max(current, Math.round(6 + fraction * 28)));
          }
        },
      });

      if (runToken.current !== token) return;

      setProgress(100);
      setPhase('done');
      // Let the completed bar render for a moment before switching views.
      await new Promise((resolve) => window.setTimeout(resolve, 280));
      if (runToken.current !== token) return;

      setResult(response);
      setStatus('success');
    } catch (uploadError) {
      if (runToken.current !== token) return;
      setError({
        code: uploadError?.code || 'REQUEST_FAILED',
        message: uploadError?.message || 'Something went wrong while building your portfolio. Please try again.',
        fileName: file.name,
      });
      setStatus('error');
    }
  }, []);

  return (
    <div className={`app app--${status}`}>
      <AppHeader
        status={status}
        onHome={status === 'idle' ? undefined : reset}
        onPrimary={handlePrimary}
      />

      {status === 'idle' ? <UploadView onFile={handleFile} registerPicker={registerPicker} /> : null}

      {status === 'processing' ? (
        <ProcessingView fileInfo={fileInfo} phase={phase} progress={progress} />
      ) : null}

      {status === 'error' ? <ErrorView error={error} onReset={reset} /> : null}

      {status === 'success' && result ? (
        <ResultView result={result} resumeFile={resumeFile} onReset={reset} />
      ) : null}
    </div>
  );
}
