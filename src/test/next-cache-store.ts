// An in-memory stand-in for next/cache's unstable_cache (S7.1 T14, T16):
// Next's incremental cache is missing outside a Next server, so tests that
// reach the cached named lookup mock next/cache with this store. It keys an
// entry by the key parts and the arguments, honours `revalidate` against a
// clock the test moves, stores nothing when the function throws (as Next
// does) and returns a JSON copy, as Next's store does.
export interface NextCacheStore {
  readonly entries: Map<string, { readonly body: string; readonly at: number }>;
  readonly created: { keyParts: string[]; options: { revalidate?: number } }[];
  /** The clock, in ms; tests move it to expire entries. */
  now: number;
}

export function nextCacheStore(): NextCacheStore {
  return { entries: new Map(), created: [], now: 0 };
}

/** The module next/cache is mocked with, over `store`. */
export function nextCacheModule(store: NextCacheStore) {
  return {
    unstable_cache<A extends unknown[], R>(
      fn: (...args: A) => Promise<R>,
      keyParts: string[] = [],
      options: { revalidate?: number } = {},
    ) {
      store.created.push({ keyParts, options });
      return async (...args: A): Promise<R> => {
        const key = JSON.stringify([keyParts, args]);
        const hit = store.entries.get(key);
        const ttl = (options.revalidate ?? Infinity) * 1000;
        if (hit !== undefined && store.now - hit.at < ttl) {
          return JSON.parse(hit.body) as R;
        }
        const value = await fn(...args);
        store.entries.set(key, { body: JSON.stringify(value), at: store.now });
        return value;
      };
    },
  };
}
