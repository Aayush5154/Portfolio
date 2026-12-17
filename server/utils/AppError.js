/**
 * Error with an HTTP status and a stable machine-readable code.
 * The error middleware turns this into { error: { code, message } }.
 */
export class AppError extends Error {
  constructor(message, { status = 500, code = 'INTERNAL_ERROR', cause } = {}) {
    super(message, cause ? { cause } : undefined);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
  }
}
