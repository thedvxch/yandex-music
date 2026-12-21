/**
 * Second audit (models and downloads): an encrypted transport without a key,
 * a malformed `urls` value, a hand-mapped raw key reported as unknown, and
 * constructor headers given in another case.
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import {
  BASE_HEADERS,
  Client,
  InvalidResponseError,
  LosslessDownloadInfo,
  Request,
  type FetchLike,
  type UnknownFieldsReport,
} from '../src/index.js';
import { AlbumEntitiesIds, PlaylistEntitiesIds } from '../src/models/catalogBrowsing.js';

const ciphertext = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);

function clientServing(): Client {
  const fetch: FetchLike = async () => ({
    status: 200,
    arrayBuffer: async () => new Uint8Array(ciphertext).buffer as ArrayBuffer,
  });
  return new Client({ token: 't', fetch });
}

describe('LosslessDownloadInfo', () => {
  test('an encrypted transport without a key is an error, not a "successful" ciphertext download', async () => {
    const client = clientServing();
    const info = LosslessDownloadInfo.deJson({ codec: 'flac', transport: 'encraw', urls: ['https://cdn/x'] }, client)!;
    expect(info.isEncrypted).toBe(false);
    await expect(info.downloadBytes()).rejects.toBeInstanceOf(InvalidResponseError);
  });

  test('download() to a file refuses an encrypted transport without a key', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ym-audit2-'));
    try {
      const client = clientServing();
      const info = LosslessDownloadInfo.deJson({ codec: 'flac', transport: 'encraw', urls: ['https://cdn/x'] }, client)!;
      const target = join(dir, 'a.flac');
      await expect(info.download(target)).rejects.toBeInstanceOf(InvalidResponseError);
      expect(() => readFileSync(target)).toThrow();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('a non-array urls value is ignored instead of becoming one link per character', () => {
    const info = LosslessDownloadInfo.deJson(
      // the API shape is not validated: a stray string must not explode into links
      { codec: 'flac', urls: 'abcd', url: 'https://cdn/real' },
      clientServing(),
    )!;
    expect(info.links()).toEqual(['https://cdn/real']);
  });
});

describe('entities id lists', () => {
  function reporting(): { client: Client; reports: UnknownFieldsReport[] } {
    const reports: UnknownFieldsReport[] = [];
    return {
      client: { onUnknownField: (r: UnknownFieldsReport) => void reports.push(r) } as unknown as Client,
      reports,
    };
  }

  test('the raw `entities` key is not reported as unmapped', () => {
    const albums = reporting();
    expect(AlbumEntitiesIds.deJson({ title: 't', entities: ['1', '2'] }, albums.client)?.albums).toEqual(['1', '2']);
    expect(albums.reports).toEqual([]);

    const playlists = reporting();
    expect(PlaylistEntitiesIds.deJson({ title: 't', entities: [] }, playlists.client)?.playlists).toEqual([]);
    expect(playlists.reports).toEqual([]);
  });
});

describe('Request constructor headers', () => {
  test('a header in another case replaces the default instead of duplicating it', () => {
    const r = new Request({ headers: { 'x-yandex-music-client': 'custom/1' } });
    const names = Object.keys(r.headers).filter((n) => n.toLowerCase() === 'x-yandex-music-client');
    expect(names).toHaveLength(1);
    expect(r.headers[names[0]!]).toBe('custom/1');
    expect(Object.keys(r.headers)).toHaveLength(Object.keys(BASE_HEADERS).length);
  });
});
