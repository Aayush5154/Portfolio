const API_BASE = String(import.meta.env.VITE_API_BASE_URL ?? '')
  .trim()
  .replace(/\/+$/, '');

/** Build a URL for an API path, or pass through an absolute URL. */
export function apiUrl(path) {
  if (!path) return '';
  if (/^https?:\/\//i.test(path)) return path;
  return `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
}

export class ApiError extends Error {
  constructor(message, code = 'REQUEST_FAILED', status = 0) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
  }
}

/**
 * Upload the PDF with XMLHttpRequest instead of fetch, so the UI can show real
 * upload progress. Once the upload finishes, the server extracts and renders.
 * @param {File} file
 * @param {{ onProgress?: (fraction: number) => void }} options
 */
export function uploadResume(file, { onProgress } = {}) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', apiUrl('/api/upload'));
    xhr.timeout = 120_000;
    xhr.responseType = 'text';

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && typeof onProgress === 'function') {
        onProgress(Math.min(event.loaded / event.total, 0.999));
      }
    };

    xhr.upload.onload = () => {
      if (typeof onProgress === 'function') onProgress(1);
    };

    xhr.onerror = () => {
      reject(
        new ApiError(
          'We could not reach the server. Check your connection and make sure the API server is running, then try again.',
          'NETWORK_ERROR'
        )
      );
    };

    xhr.ontimeout = () => {
      reject(
        new ApiError(
          'The request took too long to finish. Try again with a shorter or simpler PDF.',
          'CLIENT_TIMEOUT'
        )
      );
    };

    xhr.onabort = () => {
      reject(new ApiError('The upload was cancelled. Try again.', 'ABORTED'));
    };

    xhr.onload = () => {
      let body = null;
      try {
        body = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        body = null;
      }

      if (xhr.status >= 200 && xhr.status < 300 && body) {
        resolve(body);
        return;
      }

      const code = body?.error?.code || (xhr.status >= 500 ? 'SERVER_UNAVAILABLE' : 'REQUEST_FAILED');
      const message =
        body?.error?.message ||
        (xhr.status >= 500
          ? 'The server could not complete the request. Make sure the API server is running, then try again.'
          : 'The upload could not be completed. Please try again.');

      reject(new ApiError(message, code, xhr.status));
    };

    const formData = new FormData();
    formData.append('resume', file);
    xhr.send(formData);
  });
}
