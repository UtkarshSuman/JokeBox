/**
 * Custom error helper and async route wrapper.
 * Eliminates repetitive try/catch blocks and ensures consistent HTTP status codes.
 */

export class AppError extends Error {
  constructor(message, statusCode = 500) {
    super(message);
    this.statusCode = statusCode;
    this.name = "AppError";
  }
}

export const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};
