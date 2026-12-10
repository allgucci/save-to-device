import { resolveEnv, type SaveEnvironment } from './env.js';

/**
 * - `shared`: the share sheet closed after the user picked an action. Browsers do not report *which* action, so
 *   this does not prove the file reached Photos or the gallery.
 * - `cancelled`: the user dismissed the share sheet.
 * - `needs-user-gesture`: the browser refused because the tap that started it was no longer active (typical on iOS
 *   when the file was still loading). Ask for another tap; the file is ready by then.
 * - `unsupported`: this browser cannot share this file.
 * - `failed`: any other error (`error` holds it).
 */
export type ShareOutcome = 'shared' | 'cancelled' | 'needs-user-gesture' | 'unsupported' | 'failed';

export interface ShareResult {
  outcome: ShareOutcome;
  error?: unknown;
}

export interface ShareFileOptions {
  /**
   * Title for the share sheet. Only files and a title are sent: adding `text` or `url` can make some share targets
   * treat the share as a message instead of a file.
   */
  title?: string;
  env?: SaveEnvironment;
}

/**
 * Opens the native share sheet with the file. Call it directly from a tap/click handler, before any other `await`:
 * browsers only allow sharing while the user's gesture is active.
 */
export async function shareFile(file: File, opts: ShareFileOptions = {}): Promise<ShareResult> {
  const nav = resolveEnv(opts.env).navigator;
  if (!nav || typeof nav.share !== 'function') return { outcome: 'unsupported' };
  const data: ShareData = opts.title ? { files: [file], title: opts.title } : { files: [file] };
  try {
    if (typeof nav.canShare === 'function' && !nav.canShare(data)) return { outcome: 'unsupported' };
  } catch (error) {
    return { outcome: 'unsupported', error };
  }
  try {
    await nav.share(data);
    return { outcome: 'shared' };
  } catch (error) {
    const name = (error as { name?: string } | null)?.name;
    if (name === 'AbortError') return { outcome: 'cancelled' };
    if (name === 'NotAllowedError') return { outcome: 'needs-user-gesture', error };
    if (name === 'DataError' || name === 'TypeError') return { outcome: 'unsupported', error };
    return { outcome: 'failed', error };
  }
}
