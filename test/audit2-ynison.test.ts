/**
 * Second audit (realtime layer): event de-duplication across runs and empty
 * frames, `lastStateAgeMs` semantics, frame-shape hardening, `connect()`
 * re-entry, a prompt `stop()` on a half-dead pipe.
 */
import { createHash } from 'node:crypto';
import { createServer, type AddressInfo, type Server, type Socket } from 'node:net';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import {
  RealtimeClient,
  YnisonClient,
  YnisonError,
  YnisonUnauthorizedError,
  parseRedirectFrame,
  parseStateFrame,
  type Track,
  type YnisonState,
} from '../src/index.js';
import { FakeYnisonServer, UNAUTHORIZED_FRAME, sendFramesThenClose, serveStateForever, stateFrame } from './helpers/fakeYnison.js';

let server: FakeYnisonServer;

beforeEach(async () => {
  server = await FakeYnisonServer.start();
});

afterEach(async () => {
  await server.close();
});

function realtime(extra: Record<string, unknown> = {}): RealtimeClient {
  return new RealtimeClient({ token: 'secret-token', ynison: { ...server.ynisonOptions, connectTimeoutMs: 2000 }, ...extra });
}

function waitEvent<T = unknown[]>(rt: RealtimeClient, event: string, timeoutMs = 3000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timed out waiting for "${event}"`)), timeoutMs);
    (rt as unknown as { once(e: string, l: (...a: unknown[]) => void): void }).once(event, (...args) => {
      clearTimeout(timer);
      resolve(args as T);
    });
  });
}

/** Poll `cond` every 10 ms; rejects after `timeoutMs`. */
async function until(cond: () => boolean, timeoutMs = 3000): Promise<void> {
  const end = Date.now() + timeoutMs;
  while (!cond()) {
    if (Date.now() > end) {
      throw new Error('condition not met in time');
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

function makeState(playableId: string | null): YnisonState {
  return {
    playableList: playableId ? [{ playableId }] : [],
    currentPlayableIndex: playableId ? 0 : -1,
    entityId: null,
    entityType: null,
    paused: false,
    durationMs: 0,
    progressMs: 0,
    playbackSpeed: 1,
    timestampMs: Date.now(),
  };
}

describe('trackChange de-duplication', () => {
  test('an empty frame forgets the last track, so a replay emits trackChange again', async () => {
    const rt = new RealtimeClient({ token: 'x', resolveTrack: async () => null });
    const changes: string[] = [];
    rt.on('trackChange', (e) => changes.push(e.playableId));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const handle = (s: YnisonState) => (rt as any).handleState(s) as Promise<void>;

    await handle(makeState('a'));
    await handle(makeState('a')); // same track: no repeat
    await handle(makeState(null)); // nothing playing
    await handle(makeState('a')); // replayed from scratch

    expect(changes).toEqual(['a', 'a']);
    expect(rt.nowPlaying?.playableId).toBe('a');
  });

  test('a new start() reports the current track and play state again', async () => {
    const rt = realtime();
    server.stateScripts.push(serveStateForever(stateFrame('1000')), serveStateForever(stateFrame('1000')));

    const first = rt.start();
    const [[firstEvent]] = await Promise.all([waitEvent<[{
      playableId: string;
    }]>(rt, 'trackChange'), waitEvent(rt, 'open')]);
    expect(firstEvent.playableId).toBe('1000');
    rt.stop();
    await first;

    const second = rt.start();
    const [[again]] = [await waitEvent<[{
      playableId: string;
    }]>(rt, 'trackChange')];
    expect(again.playableId).toBe('1000');
    rt.stop();
    await second;
  });

  test('no trackChange is emitted once stop() ran during the track resolve', async () => {
    let release!: (t: Track | null) => void;
    const rt = new RealtimeClient({
      token: 'x',
      resolveTrack: () =>
        new Promise<Track | null>((resolve) => {
          release = resolve;
        }),
    });
    const changes: string[] = [];
    rt.on('trackChange', (e) => changes.push(e.playableId));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const pending = (rt as any).handleState(makeState('a')) as Promise<void>;
    rt.stop();
    release(null);
    await pending;
    expect(changes).toEqual([]);
  });
});

describe('lastStateAgeMs', () => {
  test('counts from the last real frame, not from the latest reconnect attempt', async () => {
    const rt = realtime({ reconnectMaxMs: 100 });
    // Session 1 delivers a frame and closes; the next ones close without a frame.
    const closeSilently = (ws: { once(e: 'message', l: () => void): void; close(): void }) => ws.once('message', () => ws.close());
    server.stateScripts.push(sendFramesThenClose(stateFrame('1')), closeSilently, closeSilently, closeSilently);
    const reconnects: number[] = [];
    let frameAt = 0;
    rt.on('state', () => {
      frameAt = Date.now();
    });
    rt.on('reconnect', (ms) => reconnects.push(ms));
    const run = rt.start();
    await until(() => reconnects.length >= 2);
    const now = Date.now();
    // At least one backoff (>= 100 ms) passed since the frame, and two sessions
    // since then delivered nothing: the age must include all of that time.
    expect(now - frameAt).toBeGreaterThanOrEqual(100);
    expect(rt.lastStateAgeMs).toBeGreaterThanOrEqual(now - frameAt);
    rt.stop();
    await run;
  });
});

describe('frame shape hardening', () => {
  test('a non-array playable_list is an empty queue instead of a TypeError', () => {
    const frame = JSON.stringify({ player_state: { player_queue: { playable_list: 'oops', current_playable_index: 0 } } });
    expect(parseStateFrame(frame).playableList).toEqual([]);
    expect(parseStateFrame(frame).currentPlayableIndex).toBe(0);
  });

  test('ids are strings or null, never numbers or empty strings', () => {
    const frame = JSON.stringify({
      player_state: {
        player_queue: {
          playable_list: [{ playable_id: 42 }, { playable_id: '' }, { other: 1 }],
          entity_id: 777,
          entity_type: 'playlist',
        },
      },
    });
    const state = parseStateFrame(frame);
    expect(state.playableList.map((p) => p.playableId)).toEqual(['42', null, null]);
    expect(state.entityId).toBe('777');
    expect(state.entityType).toBe('playlist');
  });

  test('parseRedirectFrame rejects non-object frames and non-string fields with YnisonError', () => {
    expect(() => parseRedirectFrame('null')).toThrow(YnisonError);
    expect(() => parseRedirectFrame('[]')).toThrow(YnisonError);
    expect(() => parseRedirectFrame(JSON.stringify({ host: {}, redirect_ticket: 't', session_id: 1 }))).toThrow(
      /invalid redirect frame/,
    );
    expect(() => parseRedirectFrame(JSON.stringify({ host: 'h', redirect_ticket: ['t'], session_id: 1 }))).toThrow(
      /invalid redirect frame/,
    );
    expect(parseRedirectFrame(JSON.stringify({ host: 'h', redirect_ticket: 't', session_id: 1 })).host).toBe('h');
  });
});

describe('YnisonClient.connect', () => {
  test('a concurrent second connect() is rejected instead of leaking the first session', async () => {
    const client = new YnisonClient({ token: 'secret-token', ...server.ynisonOptions, connectTimeoutMs: 2000 });
    const first = client.connect();
    await expect(client.connect()).rejects.toThrow(/already in progress/);
    client.disconnect();
    await first.catch(() => undefined);
  });
});

describe('token refresh hook', () => {
  test('a throwing onUnauthorized hook is reported on error, then the loop stops', async () => {
    const rt = realtime({
      onUnauthorized: () => {
        throw new Error('refresh backend down');
      },
    });
    server.stateScripts.push(sendFramesThenClose(UNAUTHORIZED_FRAME));
    const errors: Error[] = [];
    rt.on('error', (e) => errors.push(e));
    await rt.start();
    expect(errors.map((e) => e.constructor)).toEqual([YnisonUnauthorizedError, Error]);
    expect(errors[1]!.message).toBe('refresh backend down');
    expect(rt.terminalError).toBeInstanceOf(YnisonUnauthorizedError);
    expect(server.stateCount).toBe(1);
  });
});

describe('device identity', () => {
  test('ynison.deviceInfo is used when the top-level override is not set', async () => {
    const rt = realtime({
      ynison: {
        ...server.ynisonOptions,
        connectTimeoutMs: 2000,
        deviceInfo: { title: 'Kitchen', type: 'WEB', headerType: '1', appName: 'my-app' },
      },
    });
    server.stateScripts.push(serveStateForever(stateFrame()));
    const run = rt.start();
    await waitEvent(rt, 'open');
    rt.stop();
    await run;
    const info = (server.received[0] as {
      updateFullState: { device: { info: { title: string; appName: string } } };
    }).updateFullState.device.info;
    expect(info).toMatchObject({ title: 'Kitchen', appName: 'my-app' });
  });
});

describe('stop()', () => {
  /**
   * A WebSocket endpoint that completes the handshake and then ignores
   * everything, close frames included — a half-dead pipe.
   */
  function silentPipe(): Promise<{ url: string; firstMessage: Promise<void>; close(): Promise<void> }> {
    return new Promise((resolve, reject) => {
      const sockets = new Set<Socket>();
      let handshaken = false;
      let markMessage: (() => void) | undefined;
      const firstMessage = new Promise<void>((res) => {
        markMessage = res;
      });
      const srv: Server = createServer((socket) => {
        sockets.add(socket);
        socket.on('close', () => sockets.delete(socket));
        socket.on('error', () => undefined);
        socket.on('data', (chunk: Buffer) => {
          if (handshaken) {
            markMessage?.();
            return;
          }
          const key = /Sec-WebSocket-Key:\s*(\S+)/i.exec(chunk.toString('latin1'))?.[1] ?? '';
          const accept = createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
          socket.write(
            [
              'HTTP/1.1 101 Switching Protocols',
              'Upgrade: websocket',
              'Connection: Upgrade',
              `Sec-WebSocket-Accept: ${accept}`,
              'Sec-WebSocket-Protocol: Bearer',
              '',
              '',
            ].join('\r\n'),
          );
          handshaken = true;
        });
      });
      srv.on('error', reject);
      srv.listen(0, '127.0.0.1', () => {
        const { port } = srv.address() as AddressInfo;
        resolve({
          url: `ws://127.0.0.1:${port}/state`,
          firstMessage,
          close: () =>
            new Promise<void>((done) => {
              for (const socket of sockets) {
                socket.destroy();
              }
              srv.close(() => done());
            }),
        });
      });
    });
  }

  test('stop() tears down a socket that never acknowledges the close frame', async () => {
    const pipe = await silentPipe();
    try {
      const rt = realtime({
        // Long enough that only stop()'s forced terminate can end the session.
        ynison: { redirectUrl: server.redirectUrl, stateUrl: () => pipe.url, connectTimeoutMs: 10_000 },
      });
      const run = rt.start();
      await pipe.firstMessage;
      const started = Date.now();
      rt.stop();
      await Promise.race([run, new Promise((_, reject) => setTimeout(() => reject(new Error('stop() hung')), 6000))]);
      expect(Date.now() - started).toBeLessThan(6000);
      expect(rt.isRunning).toBe(false);
    } finally {
      await pipe.close();
    }
  });
});
