import { describe, it, expect, vi } from 'vitest';

// AU9: when a refresh is refused, the store registers a handler that clears every RTK Query cache,
// so the next account on the same tab never sees the previous account's data.
const registered = vi.hoisted(() => ({ handler: null as null | (() => void) }));
vi.mock('@/lib/token-refresh', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/token-refresh')>()),
  setOnSessionExpired: (handler: () => void) => {
    registered.handler = handler;
  },
}));

import { allApis, store } from './store';

describe('store: session expiry resets every cache', () => {
  it('registers a session-expired handler that dispatches resetApiState for every API and the campaign draft', () => {
    expect(registered.handler).toBeTypeOf('function');
    const dispatch = vi.spyOn(store, 'dispatch');
    registered.handler?.();
    expect(dispatch).toHaveBeenCalledTimes(allApis.length + 1);
    for (const api of allApis) {
      expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: `${api.reducerPath}/resetApiState` }));
    }
    dispatch.mockRestore();
  });
});
