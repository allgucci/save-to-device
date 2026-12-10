import { extensionFor } from './detect.js';
import { MediaSaveError } from './errors.js';

export interface LoadProgress {
  /** Bytes received so far. */
  loaded: number;
  /** Total bytes when known (Content-Length or `expectedBytes`). */
  total?: number;
}

export interface LoadOptions {
  /** File name for the saved file. Defaults to the Content-Disposition name, the URL's last path segment, or `download.<ext>`. */
  fileName?: string;
  /** MIME type of the file. Defaults to the response's Content-Type. Set it for videos (`video/mp4`) when the server is vague. */
  mimeType?: string;
  /** Refuse files larger than this (checked against Content-Length first, then while streaming). */
  maxBytes?: number;
  /** Size to report as `total` when the response has no Content-Length. */
  expectedBytes?: number;
  signal?: AbortSignal;
  onProgress?: (progress: LoadProgress) => void;
  /** Report progress at most once per this many bytes (default 256 KiB); the final value is always reported. */
  progressIntervalBytes?: number;
  /** Extra fetch options (headers, credentials, cache, referrerPolicy). `signal` is managed by the library. */
  fetchInit?: Omit<RequestInit, 'signal'>;
  /** fetch implementation (tests, instrumentation). */
  fetch?: typeof fetch;
}

const UNSAFE_NAME_CHARS = /[\u0000-\u001f\u007f<>:"/\\|?*]+/g;
/** Longest name or header value examined, so every pattern below runs on a small, bounded input. */
const MAX_INPUT = 1024;

const isTrimmable = (c: string) => c === '.' || c.trim() === '';
/** Removes leading and trailing dots and whitespace without a backtracking regular expression. */
function trimDotsAndSpace(s: string): string {
  let start = 0;
  let end = s.length;
  while (start < end && isTrimmable(s[start]!)) start++;
  while (end > start && isTrimmable(s[end - 1]!)) end--;
  return s.slice(start, end);
}

/** Makes a file name safe for every OS: no path separators or control characters, at most 200 characters. */
export function sanitizeFileName(name: string, fallbackExt = 'bin'): string {
  const cleaned = trimDotsAndSpace(trimDotsAndSpace(name.slice(0, MAX_INPUT).replace(UNSAFE_NAME_CHARS, '_')).slice(0, 200));
  return cleaned || `download.${fallbackExt}`;
}

function nameFromContentDisposition(raw: string | null): string | undefined {
  if (!raw) return undefined;
  const header = raw.slice(0, MAX_INPUT);
  const star = /filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/.exec(header);
  if (star) {
    try {
      return decodeURIComponent(star[1]!.trim().replace(/^"|"$/g, ''));
    } catch {
      /* fall through */
    }
  }
  const plain = /filename\s*=\s*("([^"]*)"|[^;]+)/.exec(header);
  return plain ? (plain[2] ?? plain[1]!).trim() : undefined;
}

function nameFromUrl(url: string): string | undefined {
  try {
    const last = new URL(url, 'https://x.invalid/').pathname.split('/').filter(Boolean).pop();
    return last ? decodeURIComponent(last) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Downloads a file into memory as a `File`, streaming with progress and a size limit.
 *
 * Holding the file in memory is what makes one-tap saving possible: the share sheet needs the actual file, and on
 * iOS it only opens while the tap that triggered it is still "active". Load the file *before* the tap (or show
 * progress and ask for a second tap). The same `File` can feed a preview through an object URL, so the media is
 * transferred once.
 */
export async function loadFile(url: string | URL, opts: LoadOptions = {}): Promise<File> {
  const doFetch = opts.fetch ?? globalThis.fetch;
  const href = String(url);
  let res: Response;
  try {
    res = await doFetch(href, { ...opts.fetchInit, signal: opts.signal });
  } catch (err) {
    if (opts.signal?.aborted || (err as Error)?.name === 'AbortError') throw new MediaSaveError('aborted', 'The load was cancelled.', undefined, { cause: err });
    throw new MediaSaveError('network', 'The file could not be requested (network or CORS error).', undefined, { cause: err });
  }
  if (!res.ok) {
    void res.body?.cancel().catch(() => undefined);
    throw new MediaSaveError('http-error', `The server answered ${res.status}.`, res.status);
  }

  const header = Number(res.headers.get('content-length'));
  const total = Number.isFinite(header) && header > 0 ? header : opts.expectedBytes;
  if (opts.maxBytes !== undefined && Number.isFinite(header) && header > opts.maxBytes) {
    void res.body?.cancel().catch(() => undefined);
    throw new MediaSaveError('too-large', `The file is ${header} bytes; the limit is ${opts.maxBytes}.`);
  }

  const type = (opts.mimeType ?? res.headers.get('content-type') ?? 'application/octet-stream').split(';')[0]!.trim() || 'application/octet-stream';
  const ext = extensionFor(type);
  const name = sanitizeFileName(opts.fileName ?? nameFromContentDisposition(res.headers.get('content-disposition')) ?? nameFromUrl(res.url || href) ?? `download.${ext}`, ext);

  const chunks: BlobPart[] = [];
  let loaded = 0;
  try {
    if (!res.body) {
      const blob = await res.blob();
      if (opts.maxBytes !== undefined && blob.size > opts.maxBytes) throw new MediaSaveError('too-large', `The file is larger than ${opts.maxBytes} bytes.`);
      chunks.push(blob);
      loaded = blob.size;
    } else {
      const reader = res.body.getReader();
      const every = opts.progressIntervalBytes ?? 256 * 1024;
      let lastReport = 0;
      opts.onProgress?.({ loaded: 0, total });
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        loaded += value.byteLength;
        if (opts.maxBytes !== undefined && loaded > opts.maxBytes) {
          await reader.cancel().catch(() => undefined);
          throw new MediaSaveError('too-large', `The file is larger than ${opts.maxBytes} bytes.`);
        }
        chunks.push(value as Uint8Array<ArrayBuffer>);
        if (loaded - lastReport >= every) {
          lastReport = loaded;
          opts.onProgress?.({ loaded, total });
        }
      }
    }
  } catch (err) {
    if (err instanceof MediaSaveError) throw err;
    if (opts.signal?.aborted || (err as Error)?.name === 'AbortError') throw new MediaSaveError('aborted', 'The load was cancelled.', undefined, { cause: err });
    throw new MediaSaveError('network', 'The download was interrupted.', undefined, { cause: err });
  }
  if (opts.signal?.aborted) throw new MediaSaveError('aborted', 'The load was cancelled.');
  opts.onProgress?.({ loaded, total: total ?? loaded });
  return new File(chunks, name, { type });
}
