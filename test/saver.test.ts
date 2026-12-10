import { describe, expect, it, vi } from 'vitest';
import { autoPrepareLimit, LOW_MEMORY_LIMIT_BYTES } from '../src/memory.js';
import { describeSaveResult } from '../src/messages.js';
import { createMediaSaver, type MediaSaverOptions } from '../src/saver.js';
import { fakeEnv, streamingFetch, UA } from './helpers.js';
import { objectUrls } from './setup.js';

const base = (env: ReturnType<typeof fakeEnv>, extra: Partial<MediaSaverOptions> = {}): MediaSaverOptions => ({
  url: 'https://media.example.com/clip.mp4',
  fileName: 'clip.mp4',
  mimeType: 'video/mp4',
  env,
  fetch: streamingFetch(200_000),
  ...extra,
});

describe('createMediaSaver', () => {
  it('chooses share on an iPhone and moves through loading to ready', async () => {
    const saver = createMediaSaver(base(fakeEnv({ userAgent: UA.iphoneSafari, share: 'files' })));
    expect(saver.method).toBe('share');
    const states: string[] = [];
    saver.subscribe(() => states.push(saver.getState().status));
    const file = await saver.prepare();
    expect(file.size).toBe(200_000);
    expect(states[0]).toBe('loading');
    expect(states.at(-1)).toBe('ready');
    expect(saver.getState()).toMatchObject({ status: 'ready', file });
  });

  it('prepare() is idempotent: one request for concurrent and repeated calls', async () => {
    const fetch = streamingFetch(1000);
    const saver = createMediaSaver(base(fakeEnv({ userAgent: UA.androidChrome, share: 'files' }), { fetch }));
    const [a, b] = await Promise.all([saver.prepare(), saver.prepare()]);
    expect(a).toBe(b);
    expect(await saver.prepare()).toBe(a);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('when the file is ready, save() opens the share sheet synchronously (within the tap)', async () => {
    const env = fakeEnv({ userAgent: UA.iphoneSafari, share: 'files' });
    const saver = createMediaSaver(base(env, { shareTitle: 'My clip' }));
    const file = await saver.prepare();
    const pending = saver.save();
    expect(env.navigator.share).toHaveBeenCalledTimes(1); // before any await resolved
    expect(env.navigator.share).toHaveBeenCalledWith({ files: [file], title: 'My clip' });
    expect(await pending).toEqual({ outcome: 'shared', method: 'share' });
  });

  it('when the tap expired during loading, asks for another tap and succeeds on the second one', async () => {
    const env = fakeEnv({ userAgent: UA.iphoneSafari, share: 'files', shareRejects: 'NotAllowedError' });
    const saver = createMediaSaver(base(env));
    const first = await saver.save();
    expect(first.outcome).toBe('needs-another-tap');
    expect(saver.getState().status).toBe('ready');
    env.navigator.share.mockImplementation(async () => undefined);
    expect((await saver.save()).outcome).toBe('shared');
  });

  it('reports cancellation from the share sheet', async () => {
    const saver = createMediaSaver(base(fakeEnv({ userAgent: UA.androidChrome, share: 'files', shareRejects: 'AbortError' })));
    await saver.prepare();
    expect(await saver.save()).toEqual({ outcome: 'cancelled', method: 'share' });
  });

  it('falls back to a download when the browser refuses this particular file at save time', async () => {
    const env = fakeEnv({ userAgent: UA.iphoneSafari, share: 'files' });
    const saver = createMediaSaver(base(env));
    const strict = createMediaSaver(base(env, { fallbackToDownload: false }));
    await saver.prepare();
    await strict.prepare();
    env.navigator.canShare.mockReturnValue(false);
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    expect(await saver.save()).toEqual({ outcome: 'download-started', method: 'download' });
    expect(click).toHaveBeenCalledTimes(1);

    expect((await strict.save()).outcome).toBe('unsupported');
  });

  it('downloads on desktop and on Android browsers without file sharing', async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    for (const env of [fakeEnv({ userAgent: UA.windowsChrome, share: 'files' }), fakeEnv({ userAgent: UA.firefoxAndroid, share: 'text' })]) {
      const saver = createMediaSaver(base(env));
      expect(saver.method).toBe('download');
      expect(await saver.save()).toEqual({ outcome: 'download-started', method: 'download' });
    }
    expect(click).toHaveBeenCalledTimes(2);
  });

  it('file picker: opens the dialog before loading, then writes', async () => {
    const env = fakeEnv({ userAgent: UA.windowsChrome, picker: true });
    const order: string[] = [];
    const writable = { write: vi.fn(async () => void order.push('write')), close: vi.fn(async () => undefined) };
    (env.window as unknown as { showSaveFilePicker: ReturnType<typeof vi.fn> }).showSaveFilePicker.mockImplementation(async () => {
      order.push('dialog');
      return { createWritable: async () => writable };
    });
    const fetch = streamingFetch(100);
    fetch.mockImplementationOnce(async (...args) => {
      order.push('fetch');
      return streamingFetch(100)(...args);
    });
    const saver = createMediaSaver(base(env, { allowFilePicker: true, fetch }));
    expect(saver.method).toBe('file-picker');
    expect(await saver.save()).toEqual({ outcome: 'saved', method: 'file-picker' });
    expect(order).toEqual(['dialog', 'fetch', 'write']);
  });

  it('file picker: cancelling the dialog loads nothing', async () => {
    const env = fakeEnv({ userAgent: UA.windowsChrome, picker: true });
    (env.window as unknown as { showSaveFilePicker: ReturnType<typeof vi.fn> }).showSaveFilePicker.mockRejectedValue(new DOMException('x', 'AbortError'));
    const fetch = streamingFetch(100);
    const saver = createMediaSaver(base(env, { allowFilePicker: true, fetch }));
    expect((await saver.save()).outcome).toBe('cancelled');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('load errors become an error state and a failed save', async () => {
    const saver = createMediaSaver(base(fakeEnv({ userAgent: UA.iphoneSafari, share: 'files' }), { fetch: streamingFetch(10, { status: 403 }) }));
    const result = await saver.save();
    expect(result.outcome).toBe('failed');
    expect(saver.getState()).toMatchObject({ status: 'error', error: { code: 'http-error', status: 403 } });
  });

  it('object URL: created once for previews, revoked by release(), and the saver can be prepared again', async () => {
    const saver = createMediaSaver(base(fakeEnv({ userAgent: UA.iphoneSafari, share: 'files' })));
    expect(saver.getObjectUrl()).toBeUndefined();
    await saver.prepare();
    const url = saver.getObjectUrl();
    expect(url).toBe(objectUrls.created[0]);
    expect(saver.getObjectUrl()).toBe(url);
    saver.release();
    expect(objectUrls.revoked).toEqual([url]);
    expect(saver.getState()).toEqual({ status: 'idle' });
    await saver.prepare();
    expect(saver.getState().status).toBe('ready');
  });

  it('release() cancels an in-flight load without reporting an error', async () => {
    const saver = createMediaSaver(base(fakeEnv({ userAgent: UA.iphoneSafari, share: 'files' }), { fetch: streamingFetch(50_000_000, { chunk: 1000 }) }));
    const p = saver.prepare();
    saver.release();
    await expect(p).rejects.toMatchObject({ code: 'aborted' });
    expect(saver.getState()).toEqual({ status: 'idle' });
  });

  it('returns the same state object until it changes', async () => {
    const saver = createMediaSaver(base(fakeEnv({ userAgent: UA.iphoneSafari, share: 'files' })));
    expect(saver.getState()).toBe(saver.getState());
  });

  it('method none: nothing to do', async () => {
    const env = { navigator: fakeEnv({ userAgent: UA.linuxFirefox }).navigator, window: undefined, document: { createElement: () => ({}) } as unknown as Document };
    const saver = createMediaSaver(base(env as never));
    expect(saver.method).toBe('none');
    expect(await saver.save()).toEqual({ outcome: 'unsupported', method: 'none' });
  });
});

describe('autoPrepareLimit', () => {
  it('keeps the preferred limit without hints, lowers it on low-memory devices and disables it under Data Saver', () => {
    expect(autoPrepareLimit(200e6, { deviceMemoryGb: undefined, saveData: false })).toBe(200e6);
    expect(autoPrepareLimit(200e6, { deviceMemoryGb: 8, saveData: false })).toBe(200e6);
    expect(autoPrepareLimit(200e6, { deviceMemoryGb: 2, saveData: false })).toBe(LOW_MEMORY_LIMIT_BYTES);
    expect(autoPrepareLimit(10e6, { deviceMemoryGb: 1, saveData: false })).toBe(10e6);
    expect(autoPrepareLimit(200e6, { deviceMemoryGb: 8, saveData: true })).toBeNull();
  });
});

describe('describeSaveResult', () => {
  it('never claims more than the browser reports', () => {
    expect(describeSaveResult({ outcome: 'shared' }, 'ios')).toMatch(/If you chose/);
    expect(describeSaveResult({ outcome: 'shared' }, 'android')).toMatch(/does not report/);
    expect(describeSaveResult({ outcome: 'download-started' }, 'android')).toMatch(/^Download started/);
    expect(describeSaveResult({ outcome: 'cancelled' }, 'ios')).toBeNull();
    expect(describeSaveResult({ outcome: 'needs-another-tap' }, 'ios')).toMatch(/tap Save again/);
  });

  it('accepts overrides (translations), platform-specific first', () => {
    expect(describeSaveResult({ outcome: 'shared' }, 'ios', { 'shared.ios': 'Listo.' })).toBe('Listo.');
    expect(describeSaveResult({ outcome: 'failed' }, 'desktop', { failed: 'Error.' })).toBe('Error.');
    expect(describeSaveResult({ outcome: 'cancelled' }, 'ios', { cancelled: 'Cancelled.' })).toBe('Cancelled.');
  });
});
