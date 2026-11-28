export class AppError extends Error {
  constructor(readonly code: string, message = code, readonly status = 409) {
    super(message); this.name = 'AppError';
  }
}
export function ensure(condition: unknown, code: string, message = code, status = 409): asserts condition {
  if (!condition) throw new AppError(code, message, status);
}
export function synchronous<T>(callback: () => T): T {
  const result = callback();
  if (result !== null && (typeof result === 'object' || typeof result === 'function') && 'then' in result) {
    // Consume rejection without allowing an async result to commit a SQL transaction.
    void Promise.resolve(result).catch(() => {});
    throw new TypeError('SQL transaction callbacks must be synchronous');
  }
  return result;
}
