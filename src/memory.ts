import type { Capabilities } from './detect.js';

/** Devices reporting this much memory or less (Chromium's `navigator.deviceMemory`, in GB) get a lower limit. */
export const LOW_MEMORY_GB = 2;
/** Automatic loading limit on low-memory devices. */
export const LOW_MEMORY_LIMIT_BYTES = 50 * 1024 * 1024;

/**
 * The largest file that should be loaded into memory automatically (ahead of the tap), or null for "only when the
 * user asks". Never above `preferredLimitBytes`; lower on low-memory devices; off when the user enabled Data Saver.
 * Browsers without these hints (Safari, Firefox) get `preferredLimitBytes` unchanged.
 */
export function autoPrepareLimit(preferredLimitBytes: number, caps: Pick<Capabilities, 'deviceMemoryGb' | 'saveData'>): number | null {
  if (caps.saveData) return null;
  if (caps.deviceMemoryGb !== undefined && caps.deviceMemoryGb <= LOW_MEMORY_GB) return Math.min(preferredLimitBytes, LOW_MEMORY_LIMIT_BYTES);
  return preferredLimitBytes;
}
