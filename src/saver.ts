import { chooseSaveMethod, detectCapabilities, type Capabilities, type SaveMethod } from './detect.js';
import { downloadFile, pickSaveTarget } from './download.js';
import type { SaveEnvironment } from './env.js';
import { MediaSaveError } from './errors.js';
import { loadFile, type LoadOptions } from './load.js';
import { shareFile, type ShareResult } from './share.js';

/**
 * - `shared`: the share sheet completed (the browser does not say which action was chosen);
 * - `cancelled`: the user closed the share sheet or the save dialog;
 * - `needs-another-tap`: the browser refused to open the share sheet because the original tap had expired while the
 *   file was loading. The file is ready now; ask the user to tap again;
 * - `download-started`: the browser's download manager took the file (completion is not reported);
 * - `saved`: written to the location chosen in the save dialog;
 * - `unsupported`: no way to save this file here;
 * - `failed`: loading or saving failed (`error` holds the reason).
 */
export type SaveOutcome = 'shared' | 'cancelled' | 'needs-another-tap' | 'download-started' | 'saved' | 'unsupported' | 'failed';

export interface SaveResult {
  outcome: SaveOutcome;
  /** The method actually used (a share that is impossible for this file falls back to `download`). */
  method: SaveMethod;
  error?: unknown;
}

export type SaverState =
  | { status: 'idle' }
  | { status: 'loading'; loaded: number; total?: number }
  | { status: 'ready'; file: File }
  | { status: 'error'; error: MediaSaveError };

export interface MediaSaverOptions extends Omit<LoadOptions, 'signal' | 'onProgress' | 'fileName' | 'mimeType'> {
  url: string | URL;
  /** File name shown in the share sheet / used for the download, e.g. `clip.mp4`. */
  fileName: string;
  /** MIME type, e.g. `video/mp4`. Decides whether the share sheet can take the file. */
  mimeType: string;
  /** Force a method, or `auto` (default) to use `chooseSaveMethod`. */
  method?: SaveMethod | 'auto';
  shareOnDesktop?: boolean;
  allowFilePicker?: boolean;
  /** If the browser refuses to share this particular file at save time, download it instead. Default true. */
  fallbackToDownload?: boolean;
  /** Title passed to the share sheet. */
  shareTitle?: string;
  env?: SaveEnvironment;
  /** Precomputed capabilities (otherwise detected once at creation). */
  capabilities?: Capabilities;
}

export interface MediaSaver {
  readonly method: SaveMethod;
  readonly capabilities: Capabilities;
  /** Current state. The same object is returned until the state changes (safe for `useSyncExternalStore`). */
  getState(): SaverState;
  subscribe(listener: () => void): () => void;
  /** Loads the file into memory (idempotent; concurrent calls share one request). */
  prepare(): Promise<File>;
  /**
   * An object URL for the loaded file, created on first use and revoked by `release()`. Use it as a `<video>`
   * source to preview the same bytes that will be saved (one transfer instead of two).
   */
  getObjectUrl(): string | undefined;
  /** Saves the file. Call it directly from a tap/click handler. */
  save(): Promise<SaveResult>;
  /** Cancels loading, drops the file and revokes its object URL. The saver can be prepared again afterwards. */
  release(): void;
}

/**
 * Creates a saver for one media file: detects the best method once, loads the file on demand (or ahead of time),
 * and saves it with the right gesture handling for iOS and Android.
 */
export function createMediaSaver(options: MediaSaverOptions): MediaSaver {
  const caps = options.capabilities ?? detectCapabilities(options.env);
  const method: SaveMethod =
    options.method && options.method !== 'auto'
      ? options.method
      : chooseSaveMethod(caps, { mimeType: options.mimeType, fileName: options.fileName, shareOnDesktop: options.shareOnDesktop, allowFilePicker: options.allowFilePicker });
  const fallbackToDownload = options.fallbackToDownload !== false;

  let state: SaverState = { status: 'idle' };
  let inflight: Promise<File> | undefined;
  let abort: AbortController | undefined;
  let objectUrl: string | undefined;
  const listeners = new Set<() => void>();

  const setState = (next: SaverState) => {
    state = next;
    for (const l of [...listeners]) l();
  };
  const readyFile = () => (state.status === 'ready' ? state.file : undefined);

  const prepare = (): Promise<File> => {
    const file = readyFile();
    if (file) return Promise.resolve(file);
    if (inflight) return inflight;
    const controller = new AbortController();
    abort = controller;
    setState({ status: 'loading', loaded: 0, total: options.expectedBytes });
    const { url, fileName, mimeType, method: _m, shareOnDesktop: _s, allowFilePicker: _a, fallbackToDownload: _f, shareTitle: _t, env: _e, capabilities: _c, ...load } = options;
    const p = loadFile(url, {
      ...load,
      fileName,
      mimeType,
      signal: controller.signal,
      onProgress: ({ loaded, total }) => {
        if (abort === controller) setState({ status: 'loading', loaded, total });
      },
    }).then(
      (loaded) => {
        if (abort === controller) {
          inflight = undefined;
          setState({ status: 'ready', file: loaded });
        }
        return loaded;
      },
      (err: unknown) => {
        const error = err instanceof MediaSaveError ? err : new MediaSaveError('network', 'Loading failed.', undefined, { cause: err });
        if (abort === controller) {
          inflight = undefined;
          setState(error.code === 'aborted' ? { status: 'idle' } : { status: 'error', error });
        }
        throw error;
      },
    );
    inflight = p;
    return p;
  };

  const download = (file: File): SaveResult => {
    try {
      downloadFile(file, file.name, options.env);
      return { outcome: 'download-started', method: 'download' };
    } catch (error) {
      return { outcome: 'failed', method: 'download', error };
    }
  };

  const fromShare = (file: File, r: ShareResult): SaveResult => {
    switch (r.outcome) {
      case 'shared':
      case 'cancelled':
        return { outcome: r.outcome, method: 'share' };
      case 'needs-user-gesture':
        return { outcome: 'needs-another-tap', method: 'share', error: r.error };
      case 'unsupported':
        return fallbackToDownload && caps.anchorDownload ? download(file) : { outcome: 'unsupported', method: 'share', error: r.error };
      default:
        return { outcome: 'failed', method: 'share', error: r.error };
    }
  };

  const save = async (): Promise<SaveResult> => {
    if (method === 'none') return { outcome: 'unsupported', method };

    if (method === 'share') {
      const ready = readyFile();
      // Already loaded: share synchronously within the user's gesture (no await before navigator.share).
      if (ready) return shareFile(ready, { title: options.shareTitle, env: options.env }).then((r) => fromShare(ready, r));
      let file: File;
      try {
        file = await prepare();
      } catch (error) {
        return { outcome: 'failed', method, error };
      }
      // The gesture may have expired while loading; Android Chrome usually still allows it, iOS usually does not.
      return fromShare(file, await shareFile(file, { title: options.shareTitle, env: options.env }));
    }

    if (method === 'file-picker') {
      try {
        // The dialog must open during the gesture; the file can be loaded after the user picked a location.
        const target = await pickSaveTarget(options.fileName, options.mimeType, options.env);
        if (!target) return { outcome: 'cancelled', method };
        await target.write(await prepare());
        return { outcome: 'saved', method };
      } catch (error) {
        return { outcome: 'failed', method, error };
      }
    }

    try {
      return download(readyFile() ?? (await prepare()));
    } catch (error) {
      return { outcome: 'failed', method, error };
    }
  };

  const release = () => {
    abort?.abort();
    abort = undefined;
    inflight = undefined;
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = undefined;
    if (state.status !== 'idle') setState({ status: 'idle' });
  };

  return {
    method,
    capabilities: caps,
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    prepare,
    getObjectUrl() {
      const file = readyFile();
      if (!file) return undefined;
      objectUrl ??= URL.createObjectURL(file);
      return objectUrl;
    },
    save,
    release,
  };
}
