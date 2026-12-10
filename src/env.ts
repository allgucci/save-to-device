/**
 * The browser objects the library reads. Everything defaults to the real globals; tests and server-side rendering
 * pass their own (any missing object simply means "not available").
 */
export interface SaveEnvironment {
  navigator?: Navigator;
  window?: Window;
  document?: Document;
}

export interface ResolvedEnvironment {
  navigator: Navigator | undefined;
  window: Window | undefined;
  document: Document | undefined;
}

export function resolveEnv(env?: SaveEnvironment): ResolvedEnvironment {
  return {
    navigator: env?.navigator ?? (typeof navigator === 'undefined' ? undefined : navigator),
    window: env?.window ?? (typeof window === 'undefined' ? undefined : window),
    document: env?.document ?? (typeof document === 'undefined' ? undefined : document),
  };
}
