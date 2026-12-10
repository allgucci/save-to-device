export type MediaSaveErrorCode =
  /** The server answered with a non-2xx status. `status` holds it. */
  | 'http-error'
  /** The file is larger than `maxBytes`. */
  | 'too-large'
  /** The load was cancelled (`AbortSignal`, `release()`). */
  | 'aborted'
  /** The request failed before a response arrived (offline, DNS, CORS). */
  | 'network'
  /** No save method is available in this browser. */
  | 'unsupported';

/** Error thrown by `loadFile` and reported by savers. `code` is stable; `message` is for developers, not users. */
export class MediaSaveError extends Error {
  override readonly name = 'MediaSaveError';
  constructor(
    readonly code: MediaSaveErrorCode,
    message: string,
    readonly status?: number,
    options?: { cause?: unknown },
  ) {
    super(message, options);
  }
}

export function isMediaSaveError(err: unknown): err is MediaSaveError {
  return err instanceof MediaSaveError;
}
