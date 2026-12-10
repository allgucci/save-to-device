import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { autoPrepareLimit } from './memory.js';
import { createMediaSaver, type MediaSaver, type MediaSaverOptions, type SaveResult, type SaverState } from './saver.js';

export interface UseMediaSaverOptions extends MediaSaverOptions {
  /**
   * Load files up to this size automatically (so a single tap opens the share sheet). Lowered on low-memory
   * devices and disabled under Data Saver (see `autoPrepareLimit`). Requires `expectedBytes`. Default: off.
   */
  autoPrepareMaxBytes?: number | null;
}

const IDLE: SaverState = { status: 'idle' };
const noSubscribe = () => () => undefined;
const idle = () => IDLE;

/**
 * React binding for `createMediaSaver`. A new saver is created when `url`, `fileName`, `mimeType` or `method`
 * change; the previous one is released (its object URL revoked). Pass `null` when there is nothing to save.
 *
 * Call `save()` directly in an `onClick` handler.
 */
export function useMediaSaver(options: UseMediaSaverOptions | null) {
  const key = options ? JSON.stringify([String(options.url), options.fileName, options.mimeType, options.method ?? 'auto']) : '';
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the saver is keyed by identity-defining options only
  const saver: MediaSaver | null = useMemo(() => (options ? createMediaSaver(options) : null), [key]);
  useEffect(() => () => saver?.release(), [saver]);

  const state = useSyncExternalStore(saver ? saver.subscribe : noSubscribe, saver ? saver.getState : idle, idle);

  const autoMax = options?.autoPrepareMaxBytes ?? null;
  const expected = options?.expectedBytes;
  useEffect(() => {
    if (!saver || autoMax === null || expected === undefined || saver.method === 'none') return;
    const limit = autoPrepareLimit(autoMax, saver.capabilities);
    if (limit !== null && expected <= limit) saver.prepare().catch(() => undefined);
  }, [saver, autoMax, expected]);

  const prepare = useCallback(() => (saver ? saver.prepare() : Promise.reject(new Error('Nothing to save.'))), [saver]);
  const save = useCallback(
    (): Promise<SaveResult> => (saver ? saver.save() : Promise.resolve({ outcome: 'unsupported', method: 'none' })),
    [saver],
  );
  const release = useCallback(() => saver?.release(), [saver]);

  return {
    state,
    method: saver?.method ?? 'none',
    capabilities: saver?.capabilities,
    /** Object URL of the loaded file for previews (undefined until loaded). */
    objectUrl: state.status === 'ready' ? saver?.getObjectUrl() : undefined,
    prepare,
    save,
    release,
  };
}
