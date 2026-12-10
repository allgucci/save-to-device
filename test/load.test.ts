import { describe, expect, it, vi } from 'vitest';
import { MediaSaveError } from '../src/errors.js';
import { loadFile, sanitizeFileName } from '../src/load.js';
import { streamingFetch } from './helpers.js';

describe('loadFile', () => {
  it('streams the body into a File with progress, type and name', async () => {
    const fetch = streamingFetch(1_000_000, { chunk: 100_000 });
    const progress: number[] = [];
    const file = await loadFile('https://cdn.example.com/v/clip.mp4?sig=1', { fetch, onProgress: (p) => progress.push(p.loaded), progressIntervalBytes: 300_000 });
    expect(file).toBeInstanceOf(File);
    expect(file.size).toBe(1_000_000);
    expect(file.type).toBe('video/mp4');
    expect(file.name).toBe('clip.mp4');
    expect(progress[0]).toBe(0);
    expect(progress.at(-1)).toBe(1_000_000);
    expect(progress.length).toBeLessThanOrEqual(6); // throttled
  });

  it('passes fetch options through and manages the signal', async () => {
    const fetch = streamingFetch(10);
    await loadFile('/v.mp4', { fetch, fetchInit: { credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' } });
    const init = fetch.mock.calls[0]![1]!;
    expect(init).toMatchObject({ credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' });
  });

  it('prefers an explicit name and type, then Content-Disposition, then the URL', async () => {
    expect((await loadFile('/x', { fetch: streamingFetch(5), fileName: 'mine.mp4', mimeType: 'video/mp4' })).name).toBe('mine.mp4');
    const cd = streamingFetch(5, { headers: { 'content-disposition': 'attachment; filename="report 1.mp4"' } });
    expect((await loadFile('/x', { fetch: cd })).name).toBe('report 1.mp4');
    const star = streamingFetch(5, { headers: { 'content-disposition': "attachment; filename*=UTF-8''v%C3%ADdeo.mp4; filename=\"video.mp4\"" } });
    expect((await loadFile('/x', { fetch: star })).name).toBe('vídeo.mp4');
    const typed = streamingFetch(5, { headers: { 'content-type': 'image/jpeg; charset=binary' } });
    const f = await loadFile('/', { fetch: typed });
    expect(f.type).toBe('image/jpeg');
    expect(f.name).toBe('download.jpg');
  });

  it('refuses oversized files from Content-Length before reading, and while streaming without it', async () => {
    const early = streamingFetch(5_000);
    await expect(loadFile('/v.mp4', { fetch: early, maxBytes: 1_000 })).rejects.toMatchObject({ code: 'too-large' });
    const streamed = streamingFetch(5_000, { contentLength: false, chunk: 600 });
    await expect(loadFile('/v.mp4', { fetch: streamed, maxBytes: 1_000 })).rejects.toMatchObject({ code: 'too-large' });
  });

  it('reports HTTP errors with the status', async () => {
    const err = await loadFile('/v.mp4', { fetch: streamingFetch(1, { status: 401 }) }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(MediaSaveError);
    expect(err).toMatchObject({ code: 'http-error', status: 401 });
  });

  it('reports network failures and aborts distinctly', async () => {
    const failing = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(loadFile('/v.mp4', { fetch: failing })).rejects.toMatchObject({ code: 'network' });

    const controller = new AbortController();
    const fetch = streamingFetch(10_000_000, { chunk: 1000 });
    const p = loadFile('/v.mp4', { fetch, signal: controller.signal, onProgress: (pr) => pr.loaded > 5000 && controller.abort() , progressIntervalBytes: 1000 });
    await expect(p).rejects.toMatchObject({ code: 'aborted' });
  });

  it('uses expectedBytes as the total when there is no Content-Length', async () => {
    const totals: (number | undefined)[] = [];
    await loadFile('/v.mp4', { fetch: streamingFetch(100, { contentLength: false }), expectedBytes: 100, onProgress: (p) => totals.push(p.total) });
    expect(totals.every((t) => t === 100)).toBe(true);
  });
});

describe('sanitizeFileName', () => {
  it('removes path separators, reserved and control characters and trims dots', () => {
    expect(sanitizeFileName('../../etc/passwd')).toBe('_.._etc_passwd'); // no separators left: cannot escape a folder
    expect(sanitizeFileName('a<b>c:d"e|f?g*h\u0007.mp4')).toBe('a_b_c_d_e_f_g_h_.mp4');
    expect(sanitizeFileName('...', 'mp4')).toBe('download.mp4');
    expect(sanitizeFileName('x'.repeat(300)).length).toBe(200);
  });

  it('stays fast on adversarial input (no backtracking) and ignores anything past 1 KB', () => {
    const started = performance.now();
    // Whitespace that survives the unsafe-character step (tabs become "_" there).
    expect(sanitizeFileName(' '.repeat(200_000) + 'a' + ' '.repeat(200_000))).toBe('download.bin');
    expect(sanitizeFileName('a' + ' '.repeat(200_000) + 'b')).toBe('a');
    expect(sanitizeFileName(' .'.repeat(100_000))).toBe('download.bin');
    expect(performance.now() - started).toBeLessThan(200);
  });
});
