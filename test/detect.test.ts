import { describe, expect, it } from 'vitest';
import { canShareFileType, chooseSaveMethod, detectCapabilities, detectInAppBrowser, detectPlatform, extensionFor } from '../src/detect.js';
import { fakeEnv, fakeNavigator, UA } from './helpers.js';

describe('detectPlatform', () => {
  it.each([
    ['iPhone Safari', UA.iphoneSafari, 0, 'ios'],
    ['iPadOS (desktop user agent with touch)', UA.ipadOS, 5, 'ios'],
    ['Mac Safari (no touch)', UA.macSafari, 0, 'desktop'],
    ['Android Chrome', UA.androidChrome, 5, 'android'],
    ['Samsung Internet', UA.samsungInternet, 5, 'android'],
    ['Firefox for Android', UA.firefoxAndroid, 5, 'android'],
    ['Windows Chrome', UA.windowsChrome, 0, 'desktop'],
    ['Linux Firefox', UA.linuxFirefox, 0, 'desktop'],
    ['unknown', 'curl/8.0', 0, 'unknown'],
  ] as const)('%s', (_name, ua, touch, expected) => {
    expect(detectPlatform({ navigator: fakeNavigator({ userAgent: ua, maxTouchPoints: touch }) })).toBe(expected);
  });

  it('uses userAgentData when the user agent is reduced', () => {
    const nav = { userAgent: 'Mozilla/5.0 (Linux; K) AppleWebKit/537.36', maxTouchPoints: 5, userAgentData: { platform: 'Android' } } as unknown as Navigator;
    expect(detectPlatform({ navigator: nav })).toBe('android');
  });
});

describe('detectInAppBrowser', () => {
  it.each([
    [UA.instagramIOS, 'instagram'],
    [UA.facebookAndroid, 'facebook'],
    [UA.tiktokIOS, 'tiktok'],
    [UA.androidWebView, 'android-webview'],
    [UA.iphoneSafari, null],
    [UA.androidChrome, null],
  ] as const)('%s -> %s', (ua, expected) => {
    expect(detectInAppBrowser({ navigator: fakeNavigator({ userAgent: ua }) })).toBe(expected);
  });
});

describe('canShareFileType', () => {
  it('asks canShare about a probe file of the given type with a matching extension', () => {
    const nav = fakeNavigator({ userAgent: UA.iphoneSafari, share: 'files' });
    expect(canShareFileType('video/mp4', undefined, { navigator: nav })).toBe(true);
    const probe = (nav.canShare.mock.calls[0]![0] as ShareData).files![0]!;
    expect(probe.name).toBe('probe.mp4');
    expect(probe.type).toBe('video/mp4');
  });

  it('is false when files cannot be shared, the API is missing, or canShare throws', () => {
    expect(canShareFileType('video/mp4', undefined, { navigator: fakeNavigator({ userAgent: UA.firefoxAndroid, share: 'text' }) })).toBe(false);
    expect(canShareFileType('video/mp4', undefined, { navigator: fakeNavigator({ userAgent: UA.androidWebView }) })).toBe(false);
    const throwing = fakeNavigator({ userAgent: UA.androidChrome, share: 'files' });
    throwing.canShare.mockImplementation(() => {
      throw new TypeError('bad');
    });
    expect(canShareFileType('video/mp4', undefined, { navigator: throwing })).toBe(false);
  });
});

describe('extensionFor', () => {
  it('maps common media types and ignores parameters', () => {
    expect(extensionFor('video/mp4')).toBe('mp4');
    expect(extensionFor('video/quicktime')).toBe('mov');
    expect(extensionFor('image/jpeg; charset=binary')).toBe('jpg');
    expect(extensionFor('application/x-unknown')).toBe('bin');
  });
});

describe('detectCapabilities', () => {
  it('reports memory and data-saver hints, standalone mode and secure context', () => {
    const caps = detectCapabilities(fakeEnv({ userAgent: UA.androidChrome, share: 'files', deviceMemory: 2, saveData: true, standalone: true }));
    expect(caps).toMatchObject({ platform: 'android', standalone: true, secureContext: true, shareApi: true, anchorDownload: true, deviceMemoryGb: 2, saveData: true, inAppBrowser: null });
    expect(caps.canShareFiles('video/mp4')).toBe(true);
  });

  it('leaves hints undefined where browsers do not expose them (Safari)', () => {
    const caps = detectCapabilities(fakeEnv({ userAgent: UA.iphoneSafari, share: 'files' }));
    expect(caps.deviceMemoryGb).toBeUndefined();
    expect(caps.saveData).toBe(false);
  });

  it('works without any browser globals (server-side rendering)', () => {
    const caps = detectCapabilities({ navigator: undefined, window: undefined, document: undefined } as never);
    expect(caps.platform === 'unknown' || caps.platform === 'desktop').toBe(true);
  });
});

describe('chooseSaveMethod', () => {
  const method = (env: ReturnType<typeof fakeEnv>, opts: Partial<Parameters<typeof chooseSaveMethod>[1]> = {}) =>
    chooseSaveMethod(detectCapabilities(env), { mimeType: 'video/mp4', ...opts });

  it('shares on iPhone and Android when the browser can share the file type', () => {
    expect(method(fakeEnv({ userAgent: UA.iphoneSafari, share: 'files' }))).toBe('share');
    expect(method(fakeEnv({ userAgent: UA.androidChrome, share: 'files' }))).toBe('share');
    expect(method(fakeEnv({ userAgent: UA.samsungInternet, share: 'files' }))).toBe('share');
  });

  it('downloads where files cannot be shared (Firefox for Android, Android WebView / in-app browsers)', () => {
    expect(method(fakeEnv({ userAgent: UA.firefoxAndroid, share: 'text' }))).toBe('download');
    expect(method(fakeEnv({ userAgent: UA.androidWebView }))).toBe('download');
    expect(method(fakeEnv({ userAgent: UA.facebookAndroid }))).toBe('download');
  });

  it('downloads on desktop even when the share sheet exists, unless shareOnDesktop is set', () => {
    const env = fakeEnv({ userAgent: UA.windowsChrome, share: 'files' });
    expect(method(env)).toBe('download');
    expect(method(env, { shareOnDesktop: true })).toBe('share');
  });

  it('uses the save dialog only when allowed and available', () => {
    expect(method(fakeEnv({ userAgent: UA.windowsChrome, picker: true }), { allowFilePicker: true })).toBe('file-picker');
    expect(method(fakeEnv({ userAgent: UA.windowsChrome, picker: true }))).toBe('download');
    // Sharing still wins on phones.
    expect(method(fakeEnv({ userAgent: UA.androidChrome, share: 'files', picker: true }), { allowFilePicker: true })).toBe('share');
  });

  it('respects the file type the browser accepts', () => {
    const env = fakeEnv({ userAgent: UA.iphoneSafari, share: 'files' });
    env.navigator.canShare.mockImplementation((d?: ShareData) => !d?.files?.length || d.files[0]!.type.startsWith('image/'));
    expect(method(env, { mimeType: 'video/webm' })).toBe('download');
    expect(method(env, { mimeType: 'image/jpeg' })).toBe('share');
  });

  it('reports none without a document or share support', () => {
    const caps = detectCapabilities({ navigator: fakeNavigator({ userAgent: UA.linuxFirefox }), window: undefined, document: { createElement: () => ({}) } as unknown as Document });
    expect(chooseSaveMethod(caps, { mimeType: 'video/mp4' })).toBe('none');
  });
});
