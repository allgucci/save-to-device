import type { Platform } from './detect.js';
import type { SaveOutcome, SaveResult } from './saver.js';

export type MessageKey = `${SaveOutcome}` | `${SaveOutcome}.${Platform}`;
export type Messages = Partial<Record<MessageKey, string | null>>;

/**
 * Default English messages. They never claim more than the browser reports: a completed share sheet or a started
 * download does not prove the file reached Photos, the gallery or the Downloads folder.
 */
export const DEFAULT_MESSAGES: Messages = {
  'shared.ios': 'Share sheet completed. If you chose “Save Video” or “Save Image”, it is in Photos.',
  'shared.android': 'Share sheet completed. Android does not report which app received the file.',
  shared: 'Share sheet completed.',
  cancelled: null,
  'needs-another-tap': 'Ready - tap Save again to open the share sheet.',
  'download-started.ios': 'Download started. When it finishes, find the file in the Files app › Downloads.',
  'download-started.android': 'Download started. When it finishes, find the file in Files › Downloads; gallery apps usually list it under Download.',
  'download-started': 'Download started.',
  saved: 'Saved.',
  unsupported: 'This browser cannot save the file. Try opening the page in Safari (iPhone) or Chrome (Android).',
  failed: 'Saving failed. Please try again.',
};

/** A user-facing message for a save result, or null when none should be shown (e.g. cancelled). */
export function describeSaveResult(result: Pick<SaveResult, 'outcome'>, platform: Platform, overrides: Messages = {}): string | null {
  const messages = { ...DEFAULT_MESSAGES, ...overrides };
  const specific = `${result.outcome}.${platform}` as MessageKey;
  if (specific in messages) return messages[specific] ?? null;
  return messages[result.outcome] ?? null;
}
