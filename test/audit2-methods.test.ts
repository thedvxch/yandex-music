/**
 * Second audit (methods layer and transport helpers): the `"ok"` result shape,
 * a query already present on the URL, empty batch inputs, a missing setting
 * value and aborting an in-flight device-auth poll.
 */
import { describe, expect, test } from 'vitest';
import { Client, YandexMusicError } from '../src/index.js';
import { AbortedError } from '../src/exceptions.js';
import { Request, type FetchLike } from '../src/request.js';
import { SkeletonSource } from '../src/models/skeleton.js';
import { clientWith, mockFetch } from './helpers/http.js';

const ok = (result: unknown): Record<string, unknown> => ({ result });

describe('feedback results', () => {
  test('rotorSessionFeedback treats a bare "ok" string as success', async () => {
    const event = { type: 'radioStarted' } as const;
    const replying = (result: unknown) => clientWith([{ match: '/feedback', body: ok(result) }]).client;
    await expect(replying('ok').rotorSessionFeedback('r1', event)).resolves.toBe(true);
    await expect(replying({}).rotorSessionFeedback('r1', event)).resolves.toBe(true);
    await expect(replying('not-ok').rotorSessionFeedback('r1', event)).resolves.toBe(false);
    await expect(replying(null).rotorSessionFeedback('r1', event)).resolves.toBe(false);
  });

  test('rotorSessionFeedbacks treats a bare "ok" string as success', async () => {
    const { client } = clientWith([{ match: '/feedbacks', body: ok('ok') }]);
    await expect(client.rotorSessionFeedbacks('r1', [{ event: { type: 'radioStarted' } }])).resolves.toBe(true);
  });
});

describe('query strings', () => {
  test('params are appended to a URL that already carries a query', async () => {
    const { fetch, calls } = mockFetch([{ match: '/x', body: ok({}) }]);
    const r = new Request({ fetch });
    await r.get('http://h/x?foo=1', { count: 3 });
    const url = new URL(calls[0]!.url);
    expect(url.searchParams.get('foo')).toBe('1');
    expect(url.searchParams.get('count')).toBe('3');
  });

  test('landingBlockSource keeps the query of the block uri and adds count', async () => {
    const { client, calls } = clientWith([{ match: '/landing/block/x', body: ok({ items: [] }) }]);
    const source = SkeletonSource.deJson({ uri: '/landing/block/x?foo=1', countWeb: 12 })!;
    await client.landingBlockSource(source, { extra: 'e' });
    const url = new URL(calls[0]!.url);
    expect(url.pathname).toBe('/landing/block/x');
    expect(url.search).toBe('?foo=1&count=12&extra=e');
  });
});

describe('empty batch inputs', () => {
  test('getList makes no request for an empty id list', async () => {
    const { client, calls } = clientWith([]);
    await expect(client.tracks([])).resolves.toEqual([]);
    await expect(client.albums([])).resolves.toEqual([]);
    await expect(client.artists([])).resolves.toEqual([]);
    await expect(client.playlistsList([])).resolves.toEqual([]);
    expect(calls).toHaveLength(0);
  });

  test('a non-empty batch still goes out', async () => {
    const { client, calls } = clientWith([{ match: '/tracks', body: ok([]) }]);
    await client.tracks([1]);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.body).toContain('track-ids=1');
  });

  test('usersPlaylists([]) makes no request', async () => {
    const { client, calls } = clientWith([{ match: '/account/status', body: ok({ uid: 5, account: { uid: 5 } }) }]);
    await client.init();
    await expect(client.usersPlaylists([])).resolves.toEqual([]);
    expect(calls).toHaveLength(1);
  });
});

describe('accountSettingsSet', () => {
  test('refuses a setting name without a value instead of posting "undefined"', async () => {
    const { client, calls } = clientWith([{ match: '/account/settings', body: ok({}) }]);
    await expect(client.accountSettingsSet('showWifiOnly')).rejects.toBeInstanceOf(YandexMusicError);
    expect(calls).toHaveLength(0);
    await client.accountSettingsSet('showWifiOnly', false);
    expect(calls[0]!.body).toBe('showWifiOnly=false');
  });
});

describe('deviceAuth cancellation', () => {
  const code = { device_code: 'dc', user_code: 'U', verification_url: 'v', interval: 5, expires_in: 300 };

  test('a signal that is already aborted does not sleep a polling interval first', async () => {
    const { client } = clientWith([
      { match: '/device/code', body: code },
      { match: '/token', status: 400, body: { error: 'authorization_pending' } },
    ]);
    const ctrl = new AbortController();
    const started = Date.now();
    // the poll is in flight when the abort lands
    const p = client.deviceAuth(() => undefined, { signal: ctrl.signal });
    ctrl.abort();
    await expect(p).rejects.toBeInstanceOf(AbortedError);
    expect(Date.now() - started).toBeLessThan(2000);
  });

  test('an abort cancels a poll request that is in flight', async () => {
    let sawSignal = false;
    let pollStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      pollStarted = resolve;
    });
    const fetchImpl: FetchLike = async (url, init) => {
      if (url.endsWith('/token')) {
        sawSignal = init.signal instanceof AbortSignal;
        pollStarted();
        // never settles on its own: only the abort ends it
        return new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () =>
            reject(Object.assign(new Error('aborted'), { name: 'AbortError' })),
          );
        });
      }
      const payload = url.endsWith('/device/code') ? code : {};
      return {
        status: 200,
        arrayBuffer: async () => new TextEncoder().encode(JSON.stringify(payload)).buffer as ArrayBuffer,
      };
    };
    const client = new Client({ fetch: fetchImpl });
    const ctrl = new AbortController();
    const p = client.deviceAuth(() => undefined, { signal: ctrl.signal });
    await started;
    ctrl.abort();
    await expect(p).rejects.toBeInstanceOf(AbortedError);
    expect(sawSignal).toBe(true);
  });
});
