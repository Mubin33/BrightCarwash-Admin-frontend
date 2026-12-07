// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';

/*
 * The real SocketProvider (not a copy of its logic): it connects to the notifications gateway
 * with the bare access token, follows connect/disconnect, refreshes the token once on an auth
 * error, and disconnects on unmount or when the user changes.
 */
type Handler = (arg?: unknown) => unknown;
const h = vi.hoisted(() => {
  const sockets: Array<{
    url: string;
    opts: Record<string, unknown>;
    handlers: Record<string, (arg?: unknown) => unknown>;
    auth?: unknown;
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
    on: (event: string, fn: (arg?: unknown) => unknown) => void;
  }> = [];
  return {
    sockets,
    user: { current: { id: 'u1' } as { id: string } | null },
    token: { current: 'tok-1' as string | null },
    refresh: vi.fn(),
    io: vi.fn((url: string, opts: Record<string, unknown>) => {
      const s = {
        url,
        opts,
        handlers: {} as Record<string, (arg?: unknown) => unknown>,
        auth: opts.auth,
        connect: vi.fn(),
        disconnect: vi.fn(),
        on(event: string, fn: (arg?: unknown) => unknown) {
          s.handlers[event] = fn;
        },
      };
      sockets.push(s);
      return s;
    }),
  };
});

vi.mock('socket.io-client', () => ({ io: h.io }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: h.user.current }) }));
vi.mock('@/lib/auth-client', () => ({ getAccessToken: () => h.token.current }));
vi.mock('@/lib/token-refresh', () => ({ refreshAccessToken: h.refresh }));

import { SocketProvider, useNotificationSocket } from './SocketContext';

function Probe() {
  const { socket, isConnected } = useNotificationSocket();
  return <p data-testid="state">{`${socket ? 'socket' : 'none'}:${isConnected ? 'up' : 'down'}`}</p>;
}
const state = () => screen.getByTestId('state').textContent;
const mount = async () => {
  const utils = render(
    <SocketProvider>
      <Probe />
    </SocketProvider>,
  );
  await act(async () => {}); // flush the queueMicrotask that publishes the socket
  return utils;
};
const authData = (s: (typeof h.sockets)[number]) => {
  let out: unknown;
  (s.auth as (cb: (d: unknown) => void) => void)((d) => (out = d));
  return out;
};
const fire = (s: (typeof h.sockets)[number], event: string, arg?: unknown) =>
  act(async () => {
    await (s.handlers[event] as Handler)(arg);
  });

beforeEach(() => {
  h.sockets.length = 0;
  h.user.current = { id: 'u1' };
  h.token.current = 'tok-1';
  h.refresh.mockReset();
  h.io.mockClear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('SocketProvider', () => {
  it('stays disconnected without a signed-in user', async () => {
    h.user.current = null;
    await mount();
    expect(h.io).not.toHaveBeenCalled();
    expect(state()).toBe('none:down');
  });

  it('stays disconnected without an access token', async () => {
    h.token.current = null;
    await mount();
    expect(h.io).not.toHaveBeenCalled();
    expect(state()).toBe('none:down');
  });

  it('connects to the notifications namespace and answers the handshake with the current bare token', async () => {
    await mount();
    expect(h.io).toHaveBeenCalledTimes(1);
    const s = h.sockets[0];
    expect(s.url).toMatch(/\/notifications$/);
    expect(s.opts).toMatchObject({ reconnection: true, reconnectionAttempts: Infinity, autoConnect: true });
    expect(state()).toBe('socket:down');
    h.token.current = 'tok-2'; // the token is read again on every handshake
    expect(authData(s)).toEqual({ token: 'tok-2', accessToken: 'tok-2', authorization: 'Bearer tok-2' });
  });

  it('follows connect and disconnect', async () => {
    await mount();
    await fire(h.sockets[0], 'connect');
    expect(state()).toBe('socket:up');
    await fire(h.sockets[0], 'disconnect');
    expect(state()).toBe('socket:down');
  });

  it('disconnects on unmount', async () => {
    const { unmount } = await mount();
    unmount();
    expect(h.sockets[0].disconnect).toHaveBeenCalledTimes(1);
  });

  it('opens a new socket and closes the old one when the user changes', async () => {
    const { rerender } = await mount();
    h.user.current = { id: 'u2' };
    rerender(
      <SocketProvider>
        <Probe />
      </SocketProvider>,
    );
    await act(async () => {});
    expect(h.sockets).toHaveLength(2);
    expect(h.sockets[0].disconnect).toHaveBeenCalled();
    expect(state()).toBe('socket:down');
  });

  describe('connect_error', () => {
    it.each(['Unauthorized', 'jwt expired', 'invalid token', 'auth failed', 'Forbidden'])(
      'refreshes the token and reconnects on "%s"',
      async (message) => {
        h.refresh.mockResolvedValue('fresh');
        await mount();
        const s = h.sockets[0];
        await fire(s, 'connect_error', new Error(message));
        expect(h.refresh).toHaveBeenCalledTimes(1);
        expect(s.connect).toHaveBeenCalledTimes(1);
        expect(authData(s)).toEqual({ token: 'fresh', accessToken: 'fresh', authorization: 'Bearer fresh' });
      },
    );

    it('does not refresh on a network error', async () => {
      await mount();
      await fire(h.sockets[0], 'connect_error', new Error('xhr poll error'));
      expect(h.refresh).not.toHaveBeenCalled();
    });

    it('treats an error without a message as not an auth error', async () => {
      await mount();
      await fire(h.sockets[0], 'connect_error', undefined);
      await fire(h.sockets[0], 'connect_error', {});
      expect(h.refresh).not.toHaveBeenCalled();
    });

    it('does not reconnect when the refresh gives no token', async () => {
      h.refresh.mockResolvedValue(null);
      await mount();
      await fire(h.sockets[0], 'connect_error', new Error('Unauthorized'));
      expect(h.sockets[0].connect).not.toHaveBeenCalled();
    });

    it('warns and can try again when the refresh throws', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      h.refresh.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce('later');
      await mount();
      const s = h.sockets[0];
      await fire(s, 'connect_error', new Error('Unauthorized'));
      expect(warn).toHaveBeenCalledWith('WebSocket reconnection token refresh failed:', expect.any(Error));
      expect(s.connect).not.toHaveBeenCalled();
      await fire(s, 'connect_error', new Error('Unauthorized')); // the guard was released
      expect(s.connect).toHaveBeenCalledTimes(1);
    });

    it('ignores a second auth error while a refresh is in flight', async () => {
      let release: (t: string) => void = () => {};
      h.refresh.mockReturnValue(new Promise<string>((r) => (release = r)));
      await mount();
      const s = h.sockets[0];
      const first = fire(s, 'connect_error', new Error('Unauthorized'));
      await fire(s, 'connect_error', new Error('Unauthorized'));
      expect(h.refresh).toHaveBeenCalledTimes(1);
      release('fresh');
      await first;
      expect(s.connect).toHaveBeenCalledTimes(1);
    });
  });
});

describe('useNotificationSocket without a provider', () => {
  it('reports no socket and not connected', () => {
    render(<Probe />);
    expect(state()).toBe('none:down');
  });
});
