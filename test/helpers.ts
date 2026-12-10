import { vi } from 'vitest';
import type { SaveEnvironment } from '../src/env.js';

/** Real-world user agents (one per environment the library distinguishes). */
export const UA = {
  iphoneSafari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
  ipadOS: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15',
  macSafari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15',
  androidChrome: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36',
  samsungInternet: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile Safari/537.36',
  firefoxAndroid: 'Mozilla/5.0 (Android 15; Mobile; rv:145.0) Gecko/145.0 Firefox/145.0',
  androidWebView: 'Mozilla/5.0 (Linux; Android 15; Pixel 9; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/142.0.0.0 Mobile Safari/537.36',
  instagramIOS: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 400.0.0.0.0 (iPhone16,2; iOS 18_5; en_US)',
  facebookAndroid: 'Mozilla/5.0 (Linux; Android 15; Pixel 9 Build/AP3A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/142.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/500.0.0.0;]',
  tiktokIOS: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 musical_ly_40.0.0 JsSdk/2.0 BytedanceWebview/d8a21c6',
  windowsChrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36',
  linuxFirefox: 'Mozilla/5.0 (X11; Linux x86_64; rv:145.0) Gecko/20100101 Firefox/145.0',
};

export interface FakeNavigatorOptions {
  userAgent: string;
  maxTouchPoints?: number;
  /** Web Share support: 'files' (share + canShare with files), 'text' (share, files refused), 'none'. */
  share?: 'files' | 'text' | 'none';
  /** Error name the share call rejects with (AbortError, NotAllowedError, ...). */
  shareRejects?: string;
  deviceMemory?: number;
  saveData?: boolean;
  standalone?: boolean;
}

export function fakeNavigator(o: FakeNavigatorOptions) {
  const nav: Record<string, unknown> = { userAgent: o.userAgent, maxTouchPoints: o.maxTouchPoints ?? 0 };
  const support = o.share ?? 'none';
  if (support !== 'none') {
    nav.share = vi.fn(async () => {
      if (o.shareRejects) throw new DOMException('rejected', o.shareRejects);
    });
    nav.canShare = vi.fn((data?: ShareData) => (data?.files?.length ? support === 'files' : true));
  }
  if (o.deviceMemory !== undefined) nav.deviceMemory = o.deviceMemory;
  if (o.saveData !== undefined) nav.connection = { saveData: o.saveData };
  if (o.standalone !== undefined) nav.standalone = o.standalone;
  return nav as unknown as Navigator & { share: ReturnType<typeof vi.fn>; canShare: ReturnType<typeof vi.fn> };
}

export function fakeEnv(o: FakeNavigatorOptions & { picker?: boolean; secure?: boolean }): SaveEnvironment & { navigator: ReturnType<typeof fakeNavigator> } {
  const win = {
    isSecureContext: o.secure ?? true,
    matchMedia: (q: string) => ({ matches: false, media: q }),
    ...(o.picker ? { showSaveFilePicker: vi.fn() } : {}),
  } as unknown as Window;
  return { navigator: fakeNavigator(o), window: win, document };
}

/** A fetch mock that streams `bytes` in `chunk`-sized pieces, with optional headers/status. */
export function streamingFetch(bytes: number, opts: { chunk?: number; headers?: Record<string, string>; status?: number; contentLength?: boolean } = {}) {
  return vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
    const chunk = opts.chunk ?? 64 * 1024;
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (init?.signal?.aborted) {
          controller.error(new DOMException('aborted', 'AbortError'));
          return;
        }
        if (sent >= bytes) {
          controller.close();
          return;
        }
        const n = Math.min(chunk, bytes - sent);
        controller.enqueue(new Uint8Array(n).fill(sent % 251));
        sent += n;
      },
    });
    const headers: Record<string, string> = { 'content-type': 'video/mp4', ...opts.headers };
    if (opts.contentLength !== false) headers['content-length'] = String(bytes);
    return new Response(body, { status: opts.status ?? 200, headers });
  });
}
