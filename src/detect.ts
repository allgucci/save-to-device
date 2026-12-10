import { resolveEnv, type SaveEnvironment } from './env.js';

export type Platform = 'ios' | 'android' | 'desktop' | 'unknown';

/** Apps whose built-in browsers commonly open links. Their sharing support differs from the system browser. */
export type InAppBrowser = 'instagram' | 'facebook' | 'tiktok' | 'snapchat' | 'x' | 'line' | 'wechat' | 'android-webview';

export interface Capabilities {
  platform: Platform;
  /** Running as an installed home-screen app (`display-mode: standalone`, or iOS `navigator.standalone`). */
  standalone: boolean;
  /** HTTPS or localhost. The Web Share API only exists in secure contexts. */
  secureContext: boolean;
  /** Recognised in-app browser, or null. Detection is by user agent and therefore best-effort. */
  inAppBrowser: InAppBrowser | null;
  /** `navigator.share` exists (it may still be unable to share files). */
  shareApi: boolean;
  /**
   * Whether the browser says it can share a file of this type, by asking `navigator.canShare` about a one-byte
   * probe file. This is the browser's own answer; it is the most reliable signal available before a real share.
   */
  canShareFiles(mimeType: string, fileName?: string): boolean;
  /** `<a download>` is supported (used with in-memory `blob:` URLs, which also works for cross-origin media). */
  anchorDownload: boolean;
  /** `window.showSaveFilePicker` exists (Chromium desktop, Chrome for Android 132+). */
  saveFilePicker: boolean;
  /** `navigator.userActivation` exists, so `hasUserActivation()` can be checked before sharing. */
  userActivationApi: boolean;
  /** `navigator.deviceMemory` in GB when the browser exposes it (Chromium only; bucketed values). */
  deviceMemoryGb: number | undefined;
  /** The user asked the browser to reduce data use (`navigator.connection.saveData`, Chromium only). */
  saveData: boolean;
}

type UaDataNavigator = Navigator & {
  userAgentData?: { platform?: string; mobile?: boolean };
  standalone?: boolean;
  deviceMemory?: number;
  connection?: { saveData?: boolean };
  userActivation?: unknown;
};

const EXTENSIONS: Record<string, string> = {
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
  'video/x-m4v': 'm4v',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/avif': 'avif',
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'audio/aac': 'aac',
  'audio/wav': 'wav',
  'application/pdf': 'pdf',
};

/** A sensible file extension for a MIME type (without the dot), or `bin`. */
export function extensionFor(mimeType: string): string {
  return EXTENSIONS[mimeType.split(';')[0]!.trim().toLowerCase()] ?? 'bin';
}

export function detectPlatform(env?: SaveEnvironment): Platform {
  const nav = resolveEnv(env).navigator as UaDataNavigator | undefined;
  if (!nav) return 'unknown';
  const ua = nav.userAgent ?? '';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
  // iPadOS 13+ Safari reports a Mac user agent; real Macs have no multi-touch screen.
  if (/Macintosh/.test(ua) && (nav.maxTouchPoints ?? 0) > 1) return 'ios';
  if (/Android/i.test(ua) || nav.userAgentData?.platform === 'Android') return 'android';
  if (/Windows|Macintosh|Linux|CrOS|X11/i.test(ua)) return 'desktop';
  return 'unknown';
}

export function detectInAppBrowser(env?: SaveEnvironment): InAppBrowser | null {
  const ua = resolveEnv(env).navigator?.userAgent ?? '';
  if (/Instagram/i.test(ua)) return 'instagram';
  if (/FBAN|FBAV|FB_IAB|FBIOS|FB4A/.test(ua)) return 'facebook';
  if (/musical_ly|BytedanceWebview|TikTok/i.test(ua)) return 'tiktok';
  if (/Snapchat/i.test(ua)) return 'snapchat';
  if (/Twitter/i.test(ua)) return 'x';
  if (/\bLine\//.test(ua)) return 'line';
  if (/MicroMessenger/i.test(ua)) return 'wechat';
  if (/Android/i.test(ua) && /;\s*wv\)/.test(ua)) return 'android-webview';
  return null;
}

/**
 * Asks the browser whether it can share a file of this type. Never throws; false when the Web Share API or
 * `File` is missing, or when the browser rejects the probe.
 */
export function canShareFileType(mimeType: string, fileName?: string, env?: SaveEnvironment): boolean {
  const nav = resolveEnv(env).navigator;
  if (!nav || typeof nav.share !== 'function' || typeof nav.canShare !== 'function' || typeof File === 'undefined') return false;
  try {
    const name = fileName ?? `probe.${extensionFor(mimeType)}`;
    return nav.canShare({ files: [new File([new Uint8Array(1)], name, { type: mimeType })] });
  } catch {
    return false;
  }
}

export function detectCapabilities(env?: SaveEnvironment): Capabilities {
  const e = resolveEnv(env);
  const nav = e.navigator as UaDataNavigator | undefined;
  const win = e.window;
  const doc = e.document;
  const standalone = nav?.standalone === true || win?.matchMedia?.('(display-mode: standalone)').matches === true;
  const memory = typeof nav?.deviceMemory === 'number' && nav.deviceMemory > 0 ? nav.deviceMemory : undefined;
  return {
    platform: detectPlatform(e),
    standalone,
    secureContext: win?.isSecureContext === true,
    inAppBrowser: detectInAppBrowser(e),
    shareApi: typeof nav?.share === 'function',
    canShareFiles: (mimeType, fileName) => canShareFileType(mimeType, fileName, e),
    anchorDownload: !!doc && typeof doc.createElement === 'function' && 'download' in doc.createElement('a'),
    saveFilePicker: typeof (win as (Window & { showSaveFilePicker?: unknown }) | undefined)?.showSaveFilePicker === 'function',
    userActivationApi: !!nav && 'userActivation' in nav && !!nav.userActivation,
    deviceMemoryGb: memory,
    saveData: nav?.connection?.saveData === true,
  };
}

export type SaveMethod = 'share' | 'download' | 'file-picker' | 'none';

export interface ChooseMethodOptions {
  mimeType: string;
  fileName?: string;
  /**
   * Use the system share sheet on desktop too. Off by default: on Windows/macOS the share sheet sends files to
   * other apps rather than saving them, so a download is what people expect.
   */
  shareOnDesktop?: boolean;
  /** Offer `showSaveFilePicker` where available when sharing is not used. Off by default. */
  allowFilePicker?: boolean;
}

/**
 * Picks how a file should be saved on this device:
 * - `share`: phones (and tablets) whose browser can share this file type open the native share sheet, where iOS
 *   offers "Save Video"/"Save Image" (Photos) and Android offers Photos, Files and other apps;
 * - `file-picker`: opt-in, where `showSaveFilePicker` exists;
 * - `download`: everything else saves through the browser's download manager;
 * - `none`: nothing usable (very old browsers, non-browser environments).
 */
export function chooseSaveMethod(caps: Capabilities, opts: ChooseMethodOptions): SaveMethod {
  const mobile = caps.platform === 'ios' || caps.platform === 'android';
  if ((mobile || opts.shareOnDesktop) && caps.canShareFiles(opts.mimeType, opts.fileName)) return 'share';
  if (opts.allowFilePicker && caps.saveFilePicker) return 'file-picker';
  if (caps.anchorDownload) return 'download';
  return 'none';
}
