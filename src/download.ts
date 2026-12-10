import { resolveEnv, type SaveEnvironment } from './env.js';
import { MediaSaveError } from './errors.js';

/** How long a temporary download URL stays valid. Revoking immediately can cancel the download in some browsers. */
export const DOWNLOAD_URL_LIFETIME_MS = 60_000;

/**
 * Saves an in-memory file through the browser's download manager: no network request, no navigation, no new
 * window. Using a `blob:` URL also avoids the cross-origin restriction on `<a download>` and makes Firefox for
 * Android honour the file name. Browsers do not report when a download finishes, so treat this as "started".
 */
export function downloadFile(file: Blob, fileName: string, env?: SaveEnvironment): void {
  const { document: doc } = resolveEnv(env);
  if (!doc?.body) throw new MediaSaveError('unsupported', 'Downloads need a document.');
  const url = URL.createObjectURL(file);
  const a = doc.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  a.style.display = 'none';
  doc.body.appendChild(a);
  try {
    a.click();
  } finally {
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), DOWNLOAD_URL_LIFETIME_MS);
  }
}

type FileSystemWritable = { write(data: Blob): Promise<void>; close(): Promise<void>; abort?(): Promise<void> };
type SaveFilePickerWindow = Window & {
  showSaveFilePicker?: (options?: { suggestedName?: string; types?: { description?: string; accept: Record<string, string[]> }[] }) => Promise<{
    createWritable(): Promise<FileSystemWritable>;
  }>;
};

export type PickedFileTarget = { write(file: Blob): Promise<void> } | null;

/**
 * Opens the "Save as" dialog (`showSaveFilePicker`) and returns a writer for the chosen location, or null when the
 * user cancels. Must be called during a tap/click; the file itself can be loaded afterwards.
 */
export async function pickSaveTarget(fileName: string, mimeType: string, env?: SaveEnvironment): Promise<PickedFileTarget> {
  const win = resolveEnv(env).window as SaveFilePickerWindow | undefined;
  if (typeof win?.showSaveFilePicker !== 'function') throw new MediaSaveError('unsupported', 'showSaveFilePicker is not available.');
  const ext = fileName.includes('.') ? `.${fileName.split('.').pop()}` : '';
  let handle;
  try {
    handle = await win.showSaveFilePicker({ suggestedName: fileName, types: ext ? [{ accept: { [mimeType]: [ext] } }] : undefined });
  } catch (err) {
    if ((err as { name?: string } | null)?.name === 'AbortError') return null;
    throw err;
  }
  return {
    async write(file: Blob) {
      const writable = await handle.createWritable();
      try {
        await writable.write(file);
        await writable.close();
      } catch (err) {
        await writable.abort?.().catch(() => undefined);
        throw err;
      }
    },
  };
}
