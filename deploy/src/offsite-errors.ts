export type OffsiteKind = 'database' | 'photos';
export type OffsiteCode = 'settings' | 'source' | 'pack' | 'encrypt' | 'upload' | 'check';

export class OffsiteError extends Error {
  readonly code: OffsiteCode;

  constructor(code: OffsiteCode, message: string) {
    super(message);
    this.name = 'OffsiteError';
    this.code = code;
  }
}

export const asOffsiteError = (error: unknown, fallback: OffsiteCode): OffsiteError => {
  if (error instanceof OffsiteError) return error;
  return new OffsiteError(fallback, `${fallback} failed`);
};
