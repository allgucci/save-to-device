import { act, StrictMode, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { useMediaSaver, type UseMediaSaverOptions } from '../src/react.js';
import { fakeEnv, streamingFetch, UA } from './helpers.js';
import { objectUrls } from './setup.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
let container: HTMLDivElement | undefined;
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = undefined;
});

type Api = ReturnType<typeof useMediaSaver>;

function mount(element: React.ReactNode) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root!.render(<StrictMode>{element}</StrictMode>));
}

const flush = () => act(async () => new Promise((r) => setTimeout(r, 20)));

describe('useMediaSaver', () => {
  it('auto-prepares small files, exposes an object URL for the preview and revokes it on unmount', async () => {
    const env = fakeEnv({ userAgent: UA.iphoneSafari, share: 'files' });
    let api!: Api;
    function Probe() {
      api = useMediaSaver({ url: '/clip.mp4', fileName: 'clip.mp4', mimeType: 'video/mp4', env, fetch: streamingFetch(5000), expectedBytes: 5000, autoPrepareMaxBytes: 10_000 });
      return <video src={api.objectUrl} />;
    }
    mount(<Probe />);
    await flush();
    expect(api.method).toBe('share');
    expect(api.state.status).toBe('ready');
    expect(api.objectUrl).toMatch(/^blob:test\//);
    expect(container!.querySelector('video')!.getAttribute('src')).toBe(api.objectUrl);
    const url = api.objectUrl;
    act(() => root!.unmount());
    root = undefined;
    expect(objectUrls.revoked).toContain(url);
  });

  it('does not auto-prepare files above the limit or under Data Saver', async () => {
    let api!: Api;
    function Probe({ opts }: { opts: UseMediaSaverOptions }) {
      api = useMediaSaver(opts);
      return null;
    }
    const big = { url: '/a.mp4', fileName: 'a.mp4', mimeType: 'video/mp4', fetch: streamingFetch(10), expectedBytes: 20_000, autoPrepareMaxBytes: 10_000 };
    mount(<Probe opts={{ ...big, env: fakeEnv({ userAgent: UA.androidChrome, share: 'files' }) }} />);
    await flush();
    expect(api.state.status).toBe('idle');
    act(() => root!.unmount());
    mount(<Probe opts={{ ...big, expectedBytes: 5, env: fakeEnv({ userAgent: UA.androidChrome, share: 'files', saveData: true }) }} />);
    await flush();
    expect(api.state.status).toBe('idle');
    expect(big.fetch).not.toHaveBeenCalled();
  });

  it('a new URL releases the previous file; save() shares from a click', async () => {
    const env = fakeEnv({ userAgent: UA.androidChrome, share: 'files' });
    let api!: Api;
    let setUrl!: (u: string) => void;
    function Probe() {
      const [url, set] = useState('/one.mp4');
      setUrl = set;
      api = useMediaSaver({ url, fileName: 'clip.mp4', mimeType: 'video/mp4', env, fetch: streamingFetch(100) });
      return null;
    }
    mount(<Probe />);
    await act(async () => void (await api.prepare()));
    const first = api.objectUrl;
    expect(first).toBeDefined();
    act(() => setUrl('/two.mp4'));
    await flush();
    expect(objectUrls.revoked).toContain(first);
    expect(api.state.status).toBe('idle');
    let outcome = '';
    await act(async () => void (outcome = (await api.save()).outcome));
    expect(outcome).toBe('shared');
    expect(env.navigator.share).toHaveBeenCalledTimes(1);
  });

  it('null options: nothing to save', async () => {
    let api!: Api;
    function Probe() {
      api = useMediaSaver(null);
      return null;
    }
    mount(<Probe />);
    expect(api.state).toEqual({ status: 'idle' });
    expect(api.method).toBe('none');
    expect(await api.save()).toEqual({ outcome: 'unsupported', method: 'none' });
  });
});
