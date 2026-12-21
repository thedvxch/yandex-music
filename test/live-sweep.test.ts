/**
 * Findings of the 0.4.x live sweep (every read-only endpoint against the real API).
 *
 * Two endpoints answered `415` to a body-less form POST, and a handful of models
 * had unmapped API fields (seen through `onUnknownField`). The fixtures below
 * mirror the live shapes.
 */
import { describe, expect, it } from 'vitest';
import { clientWith } from './helpers/http.js';
import {
  About,
  Album,
  AlbumTrailer,
  ArtistInfo,
  Block,
  BlockEntity,
  ChartPosition,
  Clip,
  EntityChart,
  Images,
  PinData,
  Playlist,
  RecapSlides,
  SimilarEntityItem,
  StreamProgress,
  Track,
  TrackShort,
  UserSettings,
} from '../src/index.js';
import type { Client, UnknownFieldsReport } from '../src/index.js';

const ok = (result: unknown = {}) => ({ body: { result } });

describe('JSON-only POST endpoints (live: 415 for a form-encoded body)', () => {
  it('collectionSync sends a JSON body', async () => {
    const { client, calls } = clientWith([{ match: '/collection/sync', ...ok({ values: { likedTracks: 3 } }) }]);
    const sync = await client.collectionSync();
    expect(calls[0]!.method).toBe('POST');
    expect(calls[0]!.headers['Content-Type']).toBe('application/json');
    expect(calls[0]!.body).toBe('{}');
    expect(sync?.values).toEqual({ likedTracks: 3 });
  });

  it('rotorGetOfflineRecommender sends a JSON body', async () => {
    const { client, calls } = clientWith([
      { match: '/rotor/get-offline-recommender', ...ok({ offlineRecommenderSource: [] }) },
    ]);
    const sources = await client.rotorGetOfflineRecommender();
    expect(calls[0]!.method).toBe('POST');
    expect(calls[0]!.headers['Content-Type']).toBe('application/json');
    expect(calls[0]!.body).toBe('{}');
    expect(sources?.offlineRecommenderSource).toEqual([]);
  });
});

describe('newly mapped fields deserialize (0.4.x live sweep)', () => {
  it('Clip keeps the `id` sent by artist clips next to `clipId`', () => {
    const clip = Clip.deJson({ id: 57714, title: 'Official Video', duration: 180 })!;
    expect(clip.id).toBe(57714);
    expect(clip.clipId).toBeUndefined();
    expect(Clip.deJson({ clipId: 57714 })!.clipId).toBe(57714);
  });

  it('About carries the account identity fields', () => {
    const about = About.deJson({
      hasPlus: true,
      uid: 1,
      login: 'login',
      email: 'mail@example.com',
      avatarId: '47747/abc',
      publicId: 'vanity',
      publicName: 'Name',
    })!;
    expect(about.uid).toBe(1);
    expect(about.login).toBe('login');
    expect(about.email).toBe('mail@example.com');
    expect(about.avatarId).toBe('47747/abc');
    expect(about.publicId).toBe('vanity');
    expect(about.publicName).toBe('Name');
  });

  it('UserSettings, Images, PinData, RecapSlides and TrackShort map the new keys', () => {
    expect(UserSettings.deJson({ uid: 1, aiContentReductionEnabled: true })!.aiContentReductionEnabled).toBe(true);
    expect(Images.deJson({ '20x20': 'a', '208x208': 'b' })!['20x20']).toBe('a');
    const pin = PinData.deJson({ id: 5, childContent: false, releaseDate: '2025-05-23T00:00:00+03:00' })!;
    expect(pin.childContent).toBe(false);
    expect(pin.releaseDate).toBe('2025-05-23T00:00:00+03:00');
    const recap = RecapSlides.deJson({ isStories: true, logos: { card: 'https://x/%%' } })!;
    expect(recap.isStories).toBe(true);
    expect(recap.logos).toEqual({ card: 'https://x/%%' });
    expect(
      TrackShort.deJson({ id: 1, contentRestrictions: { available: false } })!.contentRestrictions?.available,
    ).toBe(false);
  });

  it('AlbumTrailer maps bests and trackIdsByVolume', () => {
    const trailer = AlbumTrailer.deJson({
      album: { id: 40391638 },
      bests: [2, 6, 9],
      trackIdsByVolume: [[43, 24, 61], [57, 27, 17]],
    })!;
    expect(trailer.bests).toEqual([2, 6, 9]);
    expect(trailer.trackIdsByVolume).toEqual([[43, 24, 61], [57, 27, 17]]);
  });

  it('ArtistInfo types the branded button', () => {
    const info = ArtistInfo.deJson({
      artist: { id: 9 },
      brandedButton: { title: 'Listen', action: { weblink: 'https://x', deeplink: 'yandexmusic://x' } },
    })!;
    expect(info.brandedButton?.title).toBe('Listen');
    expect(info.brandedButton?.action?.deeplink).toBe('yandexmusic://x');
  });

  it('EntityChart maps the position change and the page background', () => {
    const chart = EntityChart.deJson({
      chartType: 'albums',
      title: 'Chart',
      backgroundImageUrl: 'https://x/%%',
      backgroundVideoUrl: 'https://x/v.mp4',
      backgroundVideoId: 'vplv',
      chartPositions: [{ album: { id: 43236805 }, chartPosition: { position: 1, progress: 'same', shift: 0 } }],
    })!;
    expect(chart.backgroundVideoId).toBe('vplv');
    const position = chart.chartPositions![0]!;
    expect(position.album?.id).toBe(43236805);
    expect(position.chartPosition).toBeInstanceOf(ChartPosition);
    expect(position.chartPosition).toMatchObject({ position: 1, progress: 'same', shift: 0 });
  });

  it('SimilarEntityData maps album_item entries', () => {
    const item = SimilarEntityItem.deJson({
      type: 'album_item',
      data: { album: { id: 22556828 }, artists: [{ id: 139126 }] },
    })!;
    expect(item.data?.album).toBeInstanceOf(Album);
    expect(item.data?.artists?.[0]).toBeInstanceOf(Object);
    expect(item.data?.artists?.[0]?.id).toBe(139126);
    expect(item.data?.wave).toBeUndefined();
    expect(SimilarEntityItem.deJson({ type: 'artist_item', data: { artist: { id: 20616 } } })!.data?.artist?.id).toBe(
      20616,
    );
  });

  it('non-music progress fields map on album and track', () => {
    expect(Album.deJson({ id: 43236805, durationLeft: 12980 })!.durationLeft).toBe(12980);
    const progress = Track.deJson({ id: '154048968', streamProgress: { endPositionSec: 8.447, everFinished: false } })!
      .streamProgress;
    expect(progress).toBeInstanceOf(StreamProgress);
    expect(progress).toMatchObject({ endPositionSec: 8.447, everFinished: false });
  });

  it('non-music landing blocks map view-all links and inlined album/track', () => {
    const block = Block.deJson({
      id: 'recently-played',
      type: 'recently-played',
      title: 'Recent',
      viewAllUrl: '/non-music/bookshelf/recently-played',
      viewAllUrlScheme: 'yandexmusic://non-music/bookshelf/recently-played',
      entities: [
        {
          type: 'album',
          album: { id: 43236805, blockEntityDataId: '43236805', durationLeft: 12980 },
          track: { id: '154048968', title: 'Part 2', streamProgress: { endPositionSec: 8.447, everFinished: false } },
          listeningDate: '2026-11-12T20:46:02Z',
        },
      ],
    })!;
    expect(block.viewAllUrl).toBe('/non-music/bookshelf/recently-played');
    expect(block.viewAllUrlScheme).toBe('yandexmusic://non-music/bookshelf/recently-played');
    const entity = block.entities![0]!;
    expect(entity).toBeInstanceOf(BlockEntity);
    expect(entity.album).toBeInstanceOf(Album);
    expect(entity.album?.blockEntityDataId).toBe('43236805');
    expect(entity.track?.title).toBe('Part 2');
    expect(entity.listeningDate).toBe('2026-11-12T20:46:02Z');
    expect(Playlist.deJson({ kind: 3, blockEntityDataId: '3' })!.blockEntityDataId).toBe('3');
  });
});

describe('the live shapes report no unknown fields', () => {
  const reports: UnknownFieldsReport[] = [];
  const client = { onUnknownField: (r: UnknownFieldsReport) => void reports.push(r) } as unknown as Client;

  it('maps every key of the captured live payloads', () => {
    Clip.deJson({ id: 57714, title: 't', cover: { uri: 'u' }, duration: 1, explicit: false, contentRestrictions: {} }, client);
    About.deJson(
      {
        avatarId: 'a',
        geoRegionIso: 'RU',
        hasPlus: true,
        hasMusicSubscription: true,
        isChild: false,
        login: 'l',
        publicId: 'p',
        publicName: 'n',
        email: 'e',
        options: [],
        uid: 1,
        userSessionRegionIso: 'RU',
        serviceAvailable: true,
      },
      client,
    );
    UserSettings.deJson({ uid: 1, aiContentReductionEnabled: true, modified: 'now' }, client);
    AlbumTrailer.deJson({ album: { id: 1 }, bests: [1], trackIdsByVolume: [[1]] }, client);
    ArtistInfo.deJson({ artist: { id: 9 }, brandedButton: { title: 't', action: { weblink: 'w', deeplink: 'd' } } }, client);
    EntityChart.deJson(
      {
        chartType: 'albums',
        title: 'c',
        backgroundImageUrl: 'i',
        backgroundVideoUrl: 'v',
        backgroundVideoId: 'b',
        chartPositions: [{ album: { id: 1 }, chartPosition: { position: 1, progress: 'same', shift: 0 } }],
      },
      client,
    );
    Images.deJson({ '20x20': 'a', '208x208': 'b', '300x300': 'c' }, client);
    PinData.deJson({ id: 5, childContent: false, releaseDate: 'd' }, client);
    RecapSlides.deJson({ logo: 'l', isStories: true, logos: { card: 'c' }, slides: [] }, client);
    SimilarEntityItem.deJson({ type: 'album_item', data: { album: { id: 2 }, artists: [{ id: 3 }] } }, client);
    SimilarEntityItem.deJson({ type: 'artist_item', data: { artist: { id: 4 } } }, client);
    Block.deJson(
      {
        id: 'x',
        type: 'recently-played',
        title: 't',
        viewAllUrl: '/u',
        viewAllUrlScheme: 's://u',
        entities: [{ type: 'album', album: { id: 1, blockEntityDataId: '1' }, track: { id: '2' }, listeningDate: 'd' }],
      },
      client,
    );
    Playlist.deJson({ kind: 2, uid: 1, blockEntityDataId: '2' }, client);

    expect(reports).toEqual([]);
  });
});
