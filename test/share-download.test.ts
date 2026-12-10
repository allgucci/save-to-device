import { afterEach, describe, expect, it, vi } from 'vitest';
import { DOWNLOAD_URL_LIFETIME_MS, downloadFile, pickSaveTarget } from '../src/download.js';
import { shareFile } from '../src/share.js';
import { fakeEnv, fakeNavigator, UA } from './helpers.js';
import { objectUrls } from './setup.js';

const video = () => new File([new Uint8Array(10)], 'clip.mp4', { type: 'video/mp4' });

describe('shareFile', () => {
  it('shares only the file and an optional title', async () => {
    const nav = fakeNavigator({ userAgent: UA.iphoneSafari, share: 'files' });
    const file = video();
    expect(await shareFile(file, { title: 'Clip', env: { navigator: nav } })).toEqual({ outcome: 'shared' });
    expect(nav.share).toHaveBeenCalledWith({ files: [file], title: 'Clip' });
    await shareFile(file, { env: { navigator: nav } });
    expect(nav.share).toHaveBeenLastCalledWith({ files: [file] });
  });

  it.each([
    ['AbortError', 'cancelled'],
    ['NotAllowedError', 'needs-user-gesture'],
    ['DataError', 'unsupported'],
    ['TypeError', 'unsupported'],
    ['OperationError', 'failed'],
  ] as const)('maps %s to %s', async (errorName, outcome) => {
    const nav = fakeNavigator({ userAgent: UA.iphoneSafari, share: 'files', shareRejects: errorName });
    expect((await shareFile(video(), { env: { navigator: nav } })).outcome).toBe(outcome);
  });

  it('is unsupported without the API or when canShare refuses the file', async () => {
    expect((await shareFile(video(), { env: { navigator: fakeNavigator({ userAgent: UA.androidWebView }) } })).outcome).toBe('unsupported');
    const nav = fakeNavigator({ userAgent: UA.firefoxAndroid, share: 'text' });
    expect((await shareFile(video(), { env: { navigator: nav } })).outcome).toBe('unsupported');
    expect(nav.share).not.toHaveBeenCalled();
  });

  it('calls navigator.share synchronously (inside the caller’s gesture)', () => {
    const nav = fakeNavigator({ userAgent: UA.iphoneSafari, share: 'files' });
    void shareFile(video(), { env: { navigator: nav } });
    expect(nav.share).toHaveBeenCalledTimes(1);
  });
});

describe('downloadFile', () => {
  afterEach(() => vi.useRealTimers());

  it('clicks a hidden blob-URL link with the file name, removes it and revokes the URL later', () => {
    vi.useFakeTimers();
    const clicks: HTMLAnchorElement[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicks.push(this);
    });
    downloadFile(video(), 'clip.mp4');
    expect(click).toHaveBeenCalledTimes(1);
    const a = clicks[0]!;
    expect(a.download).toBe('clip.mp4');
    expect(a.href).toBe(objectUrls.created[0]);
    expect(a.isConnected).toBe(false);
    expect(objectUrls.revoked).toEqual([]);
    vi.advanceTimersByTime(DOWNLOAD_URL_LIFETIME_MS);
    expect(objectUrls.revoked).toEqual([objectUrls.created[0]]);
  });

  it('throws an unsupported error without a document body', () => {
    expect(() => downloadFile(video(), 'x.mp4', { document: {} as Document })).toThrow(/document/);
  });
});

describe('pickSaveTarget', () => {
  it('returns null when the user cancels the dialog', async () => {
    const env = fakeEnv({ userAgent: UA.windowsChrome, picker: true });
    (env.window as unknown as { showSaveFilePicker: ReturnType<typeof vi.fn> }).showSaveFilePicker.mockRejectedValue(new DOMException('x', 'AbortError'));
    expect(await pickSaveTarget('clip.mp4', 'video/mp4', env)).toBeNull();
  });

  it('writes the file to the chosen location and suggests the name and type', async () => {
    const env = fakeEnv({ userAgent: UA.windowsChrome, picker: true });
    const writable = { write: vi.fn(async () => undefined), close: vi.fn(async () => undefined), abort: vi.fn(async () => undefined) };
    const picker = (env.window as unknown as { showSaveFilePicker: ReturnType<typeof vi.fn> }).showSaveFilePicker;
    picker.mockResolvedValue({ createWritable: async () => writable });
    const target = await pickSaveTarget('clip.mp4', 'video/mp4', env);
    const file = video();
    await target!.write(file);
    expect(picker).toHaveBeenCalledWith({ suggestedName: 'clip.mp4', types: [{ accept: { 'video/mp4': ['.mp4'] } }] });
    expect(writable.write).toHaveBeenCalledWith(file);
    expect(writable.close).toHaveBeenCalled();
  });

  it('aborts the writable when writing fails', async () => {
    const env = fakeEnv({ userAgent: UA.windowsChrome, picker: true });
    const writable = { write: vi.fn(async () => Promise.reject(new Error('disk full'))), close: vi.fn(), abort: vi.fn(async () => undefined) };
    (env.window as unknown as { showSaveFilePicker: ReturnType<typeof vi.fn> }).showSaveFilePicker.mockResolvedValue({ createWritable: async () => writable });
    const target = await pickSaveTarget('clip.mp4', 'video/mp4', env);
    await expect(target!.write(video())).rejects.toThrow('disk full');
    expect(writable.abort).toHaveBeenCalled();
    expect(writable.close).not.toHaveBeenCalled();
  });

  it('throws when the dialog is not available', async () => {
    await expect(pickSaveTarget('a.mp4', 'video/mp4', fakeEnv({ userAgent: UA.iphoneSafari }))).rejects.toMatchObject({ code: 'unsupported' });
  });
});
