import { afterEach, vi } from 'vitest';

// jsdom has no object URLs; a counting stand-in lets tests check creation and revocation.
export const objectUrls = { created: [] as string[], revoked: [] as string[] };
let n = 0;
Object.defineProperty(URL, 'createObjectURL', {
  configurable: true,
  value: vi.fn(() => {
    const url = `blob:test/${++n}`;
    objectUrls.created.push(url);
    return url;
  }),
});
Object.defineProperty(URL, 'revokeObjectURL', {
  configurable: true,
  value: vi.fn((url: string) => objectUrls.revoked.push(url)),
});

afterEach(() => {
  objectUrls.created.length = 0;
  objectUrls.revoked.length = 0;
});
