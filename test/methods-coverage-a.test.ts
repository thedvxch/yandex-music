import { describe, expect, test } from 'vitest';
import { Client } from '../src/client.js';
import {
  About,
  Album,
  AlbumDonations,
  AlbumRelatedContent,
  AlbumSimilarEntities,
  AlbumTrailer,
  Artist,
  ArtistAbout,
  ArtistAlbums,
  ArtistClips,
  ArtistDonations,
  ArtistFamiliarWave,
  ArtistInfo,
  ArtistLinks,
  ArtistSimilar,
  ArtistTracks,
  ArtistTrailer,
  BriefInfo,
  Clip,
  ClipsWillLike,
  ConcertFeed,
  DisclaimerEntry,
  Experiments,
  ExperimentsDetails,
  GeneratedPlaylist,
  Like,
  OAuthToken,
  PermissionAlerts,
  Pin,
  Playlist,
  PlaylistRecommendations,
  PlaylistSimilarEntities,
  PlaylistTrailer,
  PlaylistsList,
  PinsList,
  PromoCodeStatus,
  Queue,
  Settings,
  Status,
  TopArtistsMonth,
  Track,
  UserSettings,
} from '../src/index.js';
import { DeviceAuthError, IdMissingError } from '../src/exceptions.js';
import { clientWith } from './helpers/http.js';

const FORM = 'application/x-www-form-urlencoded';
const JSON_TYPE = 'application/json';

const ok = (result: unknown = {}): { body: unknown } => ({ body: { result } });

/** Matches the API origin + exact `pathname`, optionally followed by a query string. */
const at = (pathname: string): RegExp => new RegExp(`\\.net${pathname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\?|$)`);

const pathname = (call: { url: string }): string => new URL(call.url).pathname;
const query = (call: { url: string }): Record<string, string> => Object.fromEntries(new URL(call.url).searchParams);
const form = (call: { body?: string }): Record<string, string> => Object.fromEntries(new URLSearchParams(call.body ?? ''));

type ModelCtor = abstract new (...args: never[]) => unknown;

interface Row<T> {
  name: string;
  path: string;
  /** Exact expected query string (default: none). */
  query?: Record<string, string>;
  result: unknown;
  model: ModelCtor;
  /** The `result` is an array of `model` instances. */
  list?: boolean;
  run: (client: Client) => Promise<T>;
  pick: (value: T) => unknown;
  want: unknown;
}

/** Widen a row so heterogeneous rows share one list; `pick` keeps its narrow type. */
function row<T>(r: Row<T>): Row<unknown> {
  return { ...r, pick: (value) => r.pick(value as T) };
}

function expectModels(value: unknown, model: ModelCtor, list = false): void {
  const items = list ? value : [value];
  expect(Array.isArray(items)).toBe(true);
  for (const item of items as unknown[]) {
    expect(item).toBeInstanceOf(model);
  }
}

/** One test per row: GET + exact path/query + model instance + deserialized fields. */
function getTests(rows: Row<unknown>[]): void {
  for (const r of rows) {
    test(`${r.name}: GET ${r.path}`, async () => {
      const { client, calls } = clientWith([{ match: at(r.path), ...ok(r.result) }]);
      const value = await r.run(client);
      expect(calls).toHaveLength(1);
      expect(calls[0]!.method).toBe('GET');
      expect(pathname(calls[0]!)).toBe(r.path);
      expect(query(calls[0]!)).toEqual(r.query ?? {});
      expectModels(value, r.model, r.list);
      expect(r.pick(value)).toEqual(r.want);
    });
  }
}

// ── shared minimal fixtures (only keys the models actually map) ────────────────

const ARTIST = { id: 1, name: 'Artist One' };
const ALBUM = { id: 9, title: 'Album Nine', trackCount: 2, year: 2026, coverUri: 'c/%%' };
const TRACK = { id: 100, title: 'Track', available: true, artists: [ARTIST] };
const CLIP = { clipId: 5, title: 'Clip', duration: 180, trackIds: [100], artists: [ARTIST] };
const PLAYLIST = { uid: 42, kind: 3, title: 'Playlist', trackCount: 2, revision: 1, visibility: 'public' };
const PAGER = { total: 3, page: 0, perPage: 20 };

const ACCOUNT_STATUS: Array<{ match: string | RegExp; body: unknown }> = [
  { match: at('/account/status'), ...ok({ account: { uid: 42 } }) },
];

/** A client whose `init()` resolved `accountUid` to 42; `calls` is emptied so index 0 is the method under test. */
async function initialized(routes: Array<{ match: string | RegExp; body?: unknown; method?: string }>) {
  const { client, calls } = clientWith([...ACCOUNT_STATUS, ...routes]);
  await client.init();
  expect(client.accountUid).toBe(42);
  calls.length = 0;
  return { client, calls };
}

// ── account.ts ────────────────────────────────────────────────────────────────

describe('account methods', () => {
  getTests([
    row({
      name: 'accountStatus',
      path: '/account/status',
      result: { account: { uid: 42, login: 'me' }, cacheLimit: 100, skipsPerHour: 20 },
      model: Status,
      run: (c) => c.accountStatus(),
      pick: (m) => [m?.account?.uid, m?.account?.login, m?.cacheLimit, m?.skipsPerHour],
      want: [42, 'me', 100, 20],
    }),
    row({
      name: 'accountAbout',
      path: '/account/about',
      result: { hasPlus: true, uid: 42, geoRegionIso: 'RU' },
      model: About,
      run: (c) => c.accountAbout(),
      pick: (m) => [m?.hasPlus, m?.uid, m?.geoRegionIso],
      want: [true, 42, 'RU'],
    }),
    row({
      name: 'accountSettings',
      path: '/account/settings',
      result: { uid: 42, shuffleEnabled: true, volumePercents: 80 },
      model: UserSettings,
      run: (c) => c.accountSettings(),
      pick: (m) => [m?.uid, m?.shuffleEnabled, m?.volumePercents],
      want: [42, true, 80],
    }),
    row({
      name: 'settings',
      path: '/settings',
      result: { promoCodesEnabled: true, webPaymentUrl: 'https://pay.test', offersBatchId: 'b1' },
      model: Settings,
      run: (c) => c.settings(),
      pick: (m) => [m?.promoCodesEnabled, m?.webPaymentUrl, m?.offersBatchId],
      want: [true, 'https://pay.test', 'b1'],
    }),
    row({
      name: 'permissionAlerts',
      path: '/permission-alerts',
      result: { alerts: ['first', 'second'] },
      model: PermissionAlerts,
      run: (c) => c.permissionAlerts(),
      pick: (m) => m?.alerts,
      want: ['first', 'second'],
    }),
    row({
      name: 'accountExperiments',
      path: '/account/experiments',
      result: { flag: 'on', bucket: 2 },
      model: Experiments,
      run: (c) => c.accountExperiments(),
      pick: (m) => m?.values,
      want: { flag: 'on', bucket: 2 },
    }),
    row({
      name: 'accountExperimentsDetails',
      path: '/account/experiments/details',
      result: { exp: { group: 'b', value: { title: 'b', color: 'red' } } },
      model: ExperimentsDetails,
      run: (c) => c.accountExperimentsDetails(),
      pick: (m) => [m?.experiments?.['exp']?.group, m?.experiments?.['exp']?.value?.title, m?.experiments?.['exp']?.value?.extra],
      want: ['b', 'b', { color: 'red' }],
    }),
    row({
      name: 'personalTopArtistsMonth',
      path: '/personal/top/artists/month',
      result: { artists: [{ artist: ARTIST, listenTimeSeconds: 120, top: { position: 1, progress: 'same' } }] },
      model: TopArtistsMonth,
      run: (c) => c.personalTopArtistsMonth(),
      pick: (m) => [m?.artists?.length, m?.artists?.[0]?.artist?.name, m?.artists?.[0]?.listenTimeSeconds, m?.artists?.[0]?.top?.position],
      want: [1, 'Artist One', 120, 1],
    }),
  ]);

  test('accountSettingsSet POSTs a form: a single value is stringified, a map is passed through', async () => {
    const { client, calls } = clientWith([{ match: at('/account/settings'), ...ok({ uid: 42, shuffleEnabled: false, theme: 'dark' }) }]);
    const updated = await client.accountSettingsSet('shuffleEnabled', false);
    await client.accountSettingsSet({ theme: 'dark', volumePercents: 70, autoPlayRadio: true });
    expect(calls.map((c) => c.method)).toEqual(['POST', 'POST']);
    expect(calls.map(pathname)).toEqual(['/account/settings', '/account/settings']);
    expect(calls.map((c) => c.headers['Content-Type'])).toEqual([FORM, FORM]);
    expect(form(calls[0]!)).toEqual({ shuffleEnabled: 'false' });
    expect(form(calls[1]!)).toEqual({ theme: 'dark', volumePercents: '70', autoPlayRadio: 'true' });
    expect(updated).toBeInstanceOf(UserSettings);
    expect(updated?.shuffleEnabled).toBe(false);
  });

  test('consumePromoCode POSTs code + language (client language by default) as a form', async () => {
    const { client, calls } = clientWith([
      { match: at('/account/consume-promo-code'), ...ok({ status: 'ok', statusDesc: 'Activated', accountStatus: { account: { uid: 42 } } }) },
    ]);
    const first = await client.consumePromoCode('PROMO');
    const second = await client.consumePromoCode('PROMO', 'en');
    expect(calls.map((c) => c.method)).toEqual(['POST', 'POST']);
    expect(calls.map(pathname)).toEqual(['/account/consume-promo-code', '/account/consume-promo-code']);
    expect(calls.map((c) => c.headers['Content-Type'])).toEqual([FORM, FORM]);
    expect(form(calls[0]!)).toEqual({ code: 'PROMO', language: 'ru' });
    expect(form(calls[1]!)).toEqual({ code: 'PROMO', language: 'en' });
    for (const result of [first, second]) {
      expect(result).toBeInstanceOf(PromoCodeStatus);
      expect(result).toMatchObject({ status: 'ok', statusDesc: 'Activated', accountStatus: { account: { uid: 42 } } });
    }
  });
});

// ── albums.ts ─────────────────────────────────────────────────────────────────

describe('albums methods', () => {
  test('albums POSTs repeated album-ids as a form to /albums and returns Album[]', async () => {
    const { client, calls } = clientWith([{ match: at('/albums'), ...ok([ALBUM, { ...ALBUM, id: 10, title: 'Ten' }]) }]);
    const albums = await client.albums([9, '10']);
    await client.albums(9);
    expect(calls.map((c) => c.method)).toEqual(['POST', 'POST']);
    expect(calls.map((c) => new URL(c.url).pathname + new URL(c.url).search)).toEqual(['/albums', '/albums']);
    expect(calls.map((c) => c.headers['Content-Type'])).toEqual([FORM, FORM]);
    expect(new URLSearchParams(calls[0]!.body!).getAll('album-ids')).toEqual(['9', '10']);
    expect(new URLSearchParams(calls[1]!.body!).getAll('album-ids')).toEqual(['9']);
    expect(albums.map((a) => a.title)).toEqual(['Album Nine', 'Ten']);
    expect(albums[0]).toBeInstanceOf(Album);
    expect(albums[0]!.year).toBe(2026);
  });

  getTests([
    row({
      name: 'albumsWithTracks',
      path: '/albums/9/with-tracks',
      result: { ...ALBUM, volumes: [[TRACK, { ...TRACK, id: 101 }], [{ ...TRACK, id: 102 }]] },
      model: Album,
      run: (c) => c.albumsWithTracks(9),
      pick: (m) => [m?.title, m?.volumes?.map((v) => v.length), m?.volumes?.[0]?.[0], m?.volumes?.[1]?.[0]?.id],
      want: ['Album Nine', [2, 1], expect.any(Track), 102],
    }),
    row({
      name: 'albumsSimilarEntities',
      path: '/albums/9/similar-entities',
      result: { items: [{ type: 'artist_item', data: { artist: ARTIST } }] },
      model: AlbumSimilarEntities,
      run: (c) => c.albumsSimilarEntities('9'),
      pick: (m) => [m?.items?.length, m?.items?.[0]?.type, m?.items?.[0]?.data?.artist?.name],
      want: [1, 'artist_item', 'Artist One'],
    }),
    row({
      name: 'albumsTrailer',
      path: '/albums/9/trailer',
      result: { album: ALBUM, trailer: { title: 'Trailer', tracks: [TRACK] }, bests: [1], trackIdsByVolume: [[100]] },
      model: AlbumTrailer,
      run: (c) => c.albumsTrailer(9),
      pick: (m) => [m?.album?.title, m?.trailer?.title, m?.trailer?.tracks?.length, m?.bests, m?.trackIdsByVolume],
      want: ['Album Nine', 'Trailer', 1, [1], [[100]]],
    }),
    row({
      name: 'albumsDonations',
      path: '/donation/albums/9',
      result: { donations: [{ amount: 100, currency: 'RUB' }] },
      model: AlbumDonations,
      run: (c) => c.albumsDonations(9),
      pick: (m) => m?.donations,
      want: [{ amount: 100, currency: 'RUB' }],
    }),
    row({
      name: 'albumsRelatedContent',
      path: '/albums/9/related-content',
      result: { blocks: [{ id: 'b1', type: 'similar' }, { id: 'b2', type: 'videos' }] },
      model: AlbumRelatedContent,
      run: (c) => c.albumsRelatedContent(9),
      pick: (m) => [m?.blocks?.length, m?.blocks?.[0]?.id, m?.blocks?.[1]?.type],
      want: [2, 'b1', 'videos'],
    }),
  ]);
});

// ── artists.ts ────────────────────────────────────────────────────────────────

describe('artists methods', () => {
  test('artists POSTs repeated artist-ids as a form to /artists and returns Artist[]', async () => {
    const { client, calls } = clientWith([{ match: at('/artists'), ...ok([ARTIST, { id: 2, name: 'Two' }]) }]);
    const artists = await client.artists([1, 2]);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.method).toBe('POST');
    expect(calls[0]!.url).toBe('https://api.music.yandex.net/artists');
    expect(calls[0]!.headers['Content-Type']).toBe(FORM);
    expect(new URLSearchParams(calls[0]!.body!).getAll('artist-ids')).toEqual(['1', '2']);
    expect(artists.map((a) => a.name)).toEqual(['Artist One', 'Two']);
    expect(artists[0]).toBeInstanceOf(Artist);
  });

  type AlbumPageArgs = Parameters<Client['artistsDirectAlbums']>;
  const ALBUM_PAGE: Array<[string, string, (c: Client, ...args: AlbumPageArgs) => Promise<ArtistAlbums | null>]> = [
    ['artistsDirectAlbums', 'direct-albums', (c, ...args) => c.artistsDirectAlbums(...args)],
    ['artistsAlsoAlbums', 'also-albums', (c, ...args) => c.artistsAlsoAlbums(...args)],
    ['artistsDiscographyAlbums', 'discography-albums', (c, ...args) => c.artistsDiscographyAlbums(...args)],
  ];
  for (const [name, segment, fetchPage] of ALBUM_PAGE) {
    test(`${name} sends sort-by/page/page-size with defaults and overrides, returns ArtistAlbums`, async () => {
      const path = `/artists/1/${segment}`;
      const { client, calls } = clientWith([{ match: at(path), ...ok({ albums: [ALBUM], pager: PAGER }) }]);
      const page = await fetchPage(client, 1);
      await fetchPage(client, 1, 3, 7, 'rating');
      expect(calls.map((c) => c.method)).toEqual(['GET', 'GET']);
      expect(calls.map(pathname)).toEqual([path, path]);
      expect(query(calls[0]!)).toEqual({ 'sort-by': 'year', page: '0', 'page-size': '20' });
      expect(query(calls[1]!)).toEqual({ 'sort-by': 'rating', page: '3', 'page-size': '7' });
      expect(page).toBeInstanceOf(ArtistAlbums);
      expect(page?.albums?.[0]).toBeInstanceOf(Album);
      expect(page?.albums?.[0]?.title).toBe('Album Nine');
      expect(page?.pager?.perPage).toBe(20);
    });
  }

  test('artistsSafeDirectAlbums sends sort-by/sort-order/limit with defaults and overrides', async () => {
    const { client, calls } = clientWith([{ match: at('/artists/1/safe-direct-albums'), ...ok({ albums: [ALBUM], pager: PAGER }) }]);
    const page = await client.artistsSafeDirectAlbums(1);
    await client.artistsSafeDirectAlbums(1, 'rating', 'asc', 5);
    expect(calls.map((c) => c.method)).toEqual(['GET', 'GET']);
    expect(calls.map(pathname)).toEqual(['/artists/1/safe-direct-albums', '/artists/1/safe-direct-albums']);
    expect(query(calls[0]!)).toEqual({ 'sort-by': 'year', 'sort-order': 'desc', limit: '20' });
    expect(query(calls[1]!)).toEqual({ 'sort-by': 'rating', 'sort-order': 'asc', limit: '5' });
    expect(page).toBeInstanceOf(ArtistAlbums);
    expect(page?.albums?.[0]?.id).toBe(9);
  });

  test('artistsTracks overrides page/page-size', async () => {
    const { client, calls } = clientWith([{ match: at('/artists/1/tracks'), ...ok({ tracks: [TRACK], pager: PAGER }) }]);
    await client.artistsTracks(1, 2, 10);
    expect(query(calls[0]!)).toEqual({ page: '2', 'page-size': '10' });
  });

  test('artistsTrackIds returns the numeric/string ids and [] for a non-array result', async () => {
    const { client, calls } = clientWith([{ match: at('/artists/1/track-ids'), ...ok([100, '101', null, { id: 1 }]) }]);
    expect(await client.artistsTrackIds(1, 2, 10)).toEqual([100, '101']);
    expect(calls[0]!.method).toBe('GET');
    expect(pathname(calls[0]!)).toBe('/artists/1/track-ids');
    expect(query(calls[0]!)).toEqual({ page: '2', 'page-size': '10' });
    const empty = clientWith([{ match: '/track-ids', ...ok(null) }]);
    expect(await empty.client.artistsTrackIds(1)).toEqual([]);
  });

  getTests([
    row({
      name: 'artistsBriefInfo',
      path: '/artists/1/brief-info',
      result: { artist: ARTIST, albums: [ALBUM], popularTracks: [TRACK], similarArtists: [{ id: 2, name: 'Two' }], hasPromotions: true },
      model: BriefInfo,
      run: (c) => c.artistsBriefInfo(1),
      pick: (m) => [m?.artist?.name, m?.albums?.length, m?.popularTracks?.[0], m?.similarArtists?.[0]?.name, m?.hasPromotions],
      want: ['Artist One', 1, expect.any(Track), 'Two', true],
    }),
    row({
      name: 'artistsTracks',
      path: '/artists/1/tracks',
      query: { page: '0', 'page-size': '20' },
      result: { tracks: [TRACK], pager: PAGER },
      model: ArtistTracks,
      run: (c) => c.artistsTracks(1),
      pick: (m) => [m?.tracks?.[0]?.title, m?.pager?.perPage],
      want: ['Track', 20],
    }),
    row({
      name: 'artistsSimilar',
      path: '/artists/1/similar',
      result: { artist: ARTIST, similarArtists: [{ id: 2, name: 'Two' }] },
      model: ArtistSimilar,
      run: (c) => c.artistsSimilar(1),
      pick: (m) => [m?.artist?.id, m?.similarArtists?.length, m?.similarArtists?.[0]?.name],
      want: [1, 1, 'Two'],
    }),
    row({
      name: 'artistsLinks',
      path: '/artists/1/artist-links',
      result: { links: [{ title: 'Site', url: 'https://a.test', imgUrl: 'https://a.test/i.png' }] },
      model: ArtistLinks,
      run: (c) => c.artistsLinks(1),
      pick: (m) => [m?.links?.length, m?.links?.[0]?.title, m?.links?.[0]?.url],
      want: [1, 'Site', 'https://a.test'],
    }),
    row({
      name: 'artistsTrailer',
      path: '/artists/1/trailer',
      result: { artist: ARTIST, trailer: { title: 'Trailer', tracks: [TRACK] } },
      model: ArtistTrailer,
      run: (c) => c.artistsTrailer(1),
      pick: (m) => [m?.artist?.name, m?.trailer?.title, m?.trailer?.tracks?.length],
      want: ['Artist One', 'Trailer', 1],
    }),
    row({
      name: 'artistsInfo',
      path: '/artists/1/info',
      result: { artist: ARTIST, likesCount: 5, stats: { lastMonthListeners: 10 }, description: 'd', artistType: 'artist' },
      model: ArtistInfo,
      run: (c) => c.artistsInfo(1),
      pick: (m) => [m?.artist?.name, m?.likesCount, m?.stats?.lastMonthListeners, m?.description, m?.artistType],
      want: ['Artist One', 5, 10, 'd', 'artist'],
    }),
    row({
      name: 'artistsAbout',
      path: '/artists/1/about-artist',
      result: { artist: ARTIST, description: 'about', artistType: 'artist', links: [{ title: 'Site', url: 'https://a.test' }] },
      model: ArtistAbout,
      run: (c) => c.artistsAbout(1),
      pick: (m) => [m?.artist?.id, m?.description, m?.artistType, m?.links?.[0]?.url],
      want: [1, 'about', 'artist', 'https://a.test'],
    }),
    row({
      name: 'artistsClips',
      path: '/artists/1/blocks/artist-clips',
      result: { items: [{ type: 'clip_item', data: { clip: CLIP, artists: [ARTIST] } }], pager: PAGER },
      model: ArtistClips,
      run: (c) => c.artistsClips(1),
      pick: (m) => [m?.items?.length, m?.items?.[0]?.type, m?.items?.[0]?.data?.clip?.clipId, m?.items?.[0]?.data?.artists?.[0]?.name, m?.pager?.total],
      want: [1, 'clip_item', 5, 'Artist One', 3],
    }),
    row({
      name: 'artistsDonation',
      path: '/artists/1/blocks/artist-donation',
      result: { donations: [{ type: 'artist_donation', data: { tipUrl: 'https://tips.test/1' } }] },
      model: ArtistDonations,
      run: (c) => c.artistsDonation(1),
      pick: (m) => [m?.donations?.length, m?.donations?.[0]?.type, m?.donations?.[0]?.data?.tipUrl],
      want: [1, 'artist_donation', 'https://tips.test/1'],
    }),
    row({
      name: 'artistsFamiliarYou',
      path: '/artists/1/familiar-you',
      result: { wave: { tracks: [TRACK, { ...TRACK, id: 101 }] } },
      model: ArtistFamiliarWave,
      run: (c) => c.artistsFamiliarYou(1),
      pick: (m) => [m?.tracks?.length, m?.tracks?.map((t) => t.id)],
      want: [2, [100, 101]],
    }),
  ]);
});

// ── clips.ts ──────────────────────────────────────────────────────────────────

describe('clips methods', () => {
  test('clips joins ids with a comma into the clipIds query and returns Clip[]', async () => {
    const { client, calls } = clientWith([{ match: at('/clips'), ...ok([CLIP, { ...CLIP, clipId: 6, title: 'Second' }]) }]);
    const clips = await client.clips([5, 6]);
    await client.clips('7');
    expect(calls.map((c) => c.method)).toEqual(['GET', 'GET']);
    expect(calls.map(pathname)).toEqual(['/clips', '/clips']);
    expect(query(calls[0]!)).toEqual({ clipIds: '5,6' });
    expect(query(calls[1]!)).toEqual({ clipIds: '7' });
    expect(clips.map((c) => c.title)).toEqual(['Clip', 'Second']);
    expect(clips[0]).toBeInstanceOf(Clip);
    expect(clips[0]?.artists?.[0]?.name).toBe('Artist One');
    expect(clips[0]?.duration).toBe(180);
  });

  test('clipsWillLike overrides page/pageSize', async () => {
    const { client, calls } = clientWith([{ match: at('/clips/will/like'), ...ok({ clips: [CLIP], pager: PAGER }) }]);
    await client.clipsWillLike(1, 10);
    expect(query(calls[0]!)).toEqual({ page: '1', pageSize: '10' });
  });

  getTests([
    row({
      name: 'clipsWillLike',
      path: '/clips/will/like',
      query: { page: '0', pageSize: '50' },
      result: { clips: [CLIP], pager: PAGER },
      model: ClipsWillLike,
      run: (c) => c.clipsWillLike(),
      pick: (m) => [m?.clips?.length, m?.clips?.[0]?.clipId, m?.pager?.total],
      want: [1, 5, 3],
    }),
  ]);
});

// ── concerts.ts ───────────────────────────────────────────────────────────────

describe('concerts methods', () => {
  const FEED = {
    items: [
      {
        type: 'concert_item',
        data: {
          concert: { id: 'c1', concertTitle: 'Live', city: 'Москва', datetime: '2027-03-17T20:00:00+03:00' },
          minPrice: { value: 100, currency: 'RUB' },
        },
      },
    ],
  };
  const FEED_PICK = (m: ConcertFeed | null): unknown => [
    m?.items?.length,
    m?.items?.[0]?.type,
    m?.items?.[0]?.data?.concert?.concertTitle,
    m?.items?.[0]?.data?.concert?.city,
    m?.items?.[0]?.data?.minPrice?.value,
  ];
  const FEED_WANT = [1, 'concert_item', 'Live', 'Москва', 100];

  getTests([row({ name: 'concertsFeed', path: '/concerts/feed', result: FEED, model: ConcertFeed, run: (c) => c.concertsFeed(), pick: FEED_PICK, want: FEED_WANT })]);

  test('concertsFeed sends joined locations and omits the query for an empty list', async () => {
    const { client, calls } = clientWith([{ match: at('/concerts/feed'), ...ok(FEED) }]);
    const withLocations = await client.concertsFeed([1, '2']);
    await client.concertsFeed([]);
    expect(query(calls[0]!)).toEqual({ locations: '1,2' });
    expect(query(calls[1]!)).toEqual({});
    expect(FEED_PICK(withLocations)).toEqual(FEED_WANT);
  });
});

// ── deviceAuth.ts ─────────────────────────────────────────────────────────────

describe('deviceAuth methods', () => {
  test('pollDeviceTokenOnce POSTs the device_code grant as a form to oauth.yandex.ru and returns OAuthToken', async () => {
    const { client, calls } = clientWith([{ match: '/token', body: { access_token: 'AT', refresh_token: 'RT', token_type: 'bearer', expires_in: 100 } }]);
    const outcome = await client.pollDeviceTokenOnce('dc', 'cid', 'secret');
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe('https://oauth.yandex.ru/token');
    expect(calls[0]!.method).toBe('POST');
    expect(calls[0]!.headers['Content-Type']).toBe(FORM);
    const names = Object.keys(calls[0]!.headers).map((h) => h.toLowerCase());
    expect(names).not.toContain('authorization');
    expect(names).not.toContain('x-yandex-music-client');
    expect(form(calls[0]!)).toEqual({ grant_type: 'device_code', code: 'dc', client_id: 'cid', client_secret: 'secret' });
    expect(outcome).toBeInstanceOf(OAuthToken);
    expect(outcome).toMatchObject({ accessToken: 'AT', refreshToken: 'RT', tokenType: 'bearer', expiresIn: 100 });
    expect(typeof (outcome as OAuthToken).expiresAt).toBe('number');
  });

  test('pollDeviceTokenOnce falls back to the built-in OAuth app credentials', async () => {
    const { client, calls } = clientWith([{ match: '/token', body: { access_token: 'AT' } }]);
    await client.pollDeviceTokenOnce('dc');
    const body = form(calls[0]!);
    expect(body['grant_type']).toBe('device_code');
    expect(body['code']).toBe('dc');
    expect(body['client_id']).toMatch(/^[0-9a-f]{32}$/);
    expect(body['client_secret']).toMatch(/^[0-9a-f]{32}$/);
  });

  test("pollDeviceTokenOnce reports 'pending' / 'slow_down' and maps other OAuth errors to DeviceAuthError", async () => {
    const pending = clientWith([{ match: '/token', status: 400, body: { error: 'authorization_pending' } }]);
    expect(await pending.client.pollDeviceTokenOnce('dc')).toBe('pending');
    const slow = clientWith([{ match: '/token', status: 400, body: { error: 'slow_down' } }]);
    expect(await slow.client.pollDeviceTokenOnce('dc')).toBe('slow_down');
    const denied = clientWith([{ match: '/token', status: 400, body: { error: 'access_denied' } }]);
    await expect(denied.client.pollDeviceTokenOnce('dc')).rejects.toBeInstanceOf(DeviceAuthError);
  });
});

// ── disclaimers.ts ────────────────────────────────────────────────────────────

describe('disclaimers methods', () => {
  getTests([
    row({
      name: 'disclaimers',
      path: '/disclaimers',
      result: [{ id: 'd1', type: 'foreign_agent', reason: 'policy', title: 'Title', description: 'Description' }],
      model: DisclaimerEntry,
      list: true,
      run: (c) => c.disclaimers(),
      pick: (list) => [list.length, list[0]?.id, list[0]?.reason, list[0]?.title],
      want: [1, 'd1', 'policy', 'Title'],
    }),
  ]);
});

// ── likes.ts ──────────────────────────────────────────────────────────────────

describe('likes methods', () => {
  getTests([
    row({
      name: 'usersLikesPlaylists',
      path: '/users/777/likes/playlists',
      result: [
        { type: 'playlist', timestamp: '2026-12-01T00:00:00Z', playlist: PLAYLIST },
        { type: 'playlist', timestamp: '2026-12-02T00:00:00Z', playlist: { ...PLAYLIST, kind: 4, title: 'Other' } },
      ],
      model: Like,
      list: true,
      run: (c) => c.usersLikesPlaylists(777),
      pick: (list) => [list.length, list[0]?.type, list[0]?.timestamp, list[0]?.playlist?.title, list[1]?.playlist?.kind],
      want: [2, 'playlist', '2026-12-01T00:00:00Z', 'Playlist', 4],
    }),
    row({
      name: 'usersDislikesArtists',
      path: '/users/777/dislikes/artists',
      result: [ARTIST, { id: 2, name: 'Two' }],
      model: Artist,
      list: true,
      run: (c) => c.usersDislikesArtists(777),
      pick: (list) => list.map((a) => a.name),
      want: ['Artist One', 'Two'],
    }),
    row({
      name: 'usersLikesClips',
      path: '/users/777/likes/clips',
      query: { page: '0', pageSize: '20' },
      result: { clips: [CLIP], pager: PAGER },
      model: ClipsWillLike,
      run: (c) => c.usersLikesClips(777),
      pick: (m) => [m?.clips?.length, m?.clips?.[0]?.clipId, m?.pager?.perPage],
      want: [1, 5, 20],
    }),
  ]);

  test('usersLikesClips overrides page/pageSize', async () => {
    const { client, calls } = clientWith([{ match: '/likes/clips', ...ok({ clips: [] }) }]);
    await client.usersLikesClips(777, 3, 7);
    expect(query(calls[0]!)).toEqual({ page: '3', pageSize: '7' });
  });

  test('usersLikesClipsRemove POSTs an empty form to /users/{uid}/likes/clips/{id}/remove', async () => {
    const { client, calls } = clientWith([{ match: at('/users/777/likes/clips/5/remove'), ...ok('ok') }]);
    expect(await client.usersLikesClipsRemove(5, 777)).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.method).toBe('POST');
    expect(pathname(calls[0]!)).toBe('/users/777/likes/clips/5/remove');
    expect(calls[0]!.headers['Content-Type']).toBe(FORM);
    expect(calls[0]!.body).toBe('');
  });
});

// ── pins.ts ───────────────────────────────────────────────────────────────────

describe('pins methods', () => {
  getTests([
    row({
      name: 'pins',
      path: '/pins',
      result: {
        pins: [
          { type: 'album_item', data: { id: 9, title: 'Album Nine' } },
          { type: 'playlist_item', data: { uid: 42, kind: 3, title: 'Playlist' } },
        ],
      },
      model: PinsList,
      run: (c) => c.pins(),
      pick: (m) => [m?.pins?.length, m?.pins?.[0]?.type, m?.pins?.[0]?.data?.id, m?.pins?.[1]?.type, m?.pins?.[1]?.data?.kind],
      want: [2, 'album_item', 9, 'playlist_item', 3],
    }),
  ]);

  const PINS: Array<{
    path: string;
    body: Record<string, unknown>;
    reply: { type: string; data: Record<string, unknown> };
    pin: (client: Client) => Promise<Pin | null>;
    unpin: (client: Client) => Promise<boolean>;
  }> = [
    {
      path: '/pin/album',
      body: { id: 9 },
      reply: { type: 'album_item', data: { id: 9, title: 'Album Nine' } },
      pin: (c) => c.pinAlbum(9),
      unpin: (c) => c.unpinAlbum(9),
    },
    {
      path: '/pin/artist',
      body: { id: 1 },
      reply: { type: 'artist_item', data: { id: 1, name: 'Artist One' } },
      pin: (c) => c.pinArtist(1),
      unpin: (c) => c.unpinArtist(1),
    },
    {
      path: '/pin/playlist',
      body: { uid: 42, kind: 3 },
      reply: { type: 'playlist_item', data: { uid: 42, kind: 3, title: 'Playlist' } },
      pin: (c) => c.pinPlaylist(42, 3),
      unpin: (c) => c.unpinPlaylist(42, 3),
    },
    {
      path: '/pin/wave',
      body: { seeds: 'artist:1' },
      reply: { type: 'wave_item', data: { stationId: 'artist:1', seeds: ['artist:1'] } },
      pin: (c) => c.pinWave('artist:1'),
      unpin: (c) => c.unpinWave('artist:1'),
    },
  ];
  for (const p of PINS) {
    test(`${p.path}: pin PUTs a JSON body, unpin DELETEs the same body`, async () => {
      const { client, calls } = clientWith([
        { method: 'PUT', match: at(p.path), ...ok(p.reply) },
        { method: 'DELETE', match: at(p.path), ...ok('ok') },
      ]);
      const pin = await p.pin(client);
      expect(pin).toBeInstanceOf(Pin);
      expect(pin?.type).toBe(p.reply.type);
      expect(pin?.data).toMatchObject(p.reply.data);
      expect(await p.unpin(client)).toBe(true);
      expect(calls.map((c) => c.method)).toEqual(['PUT', 'DELETE']);
      for (const call of calls) {
        expect(pathname(call)).toBe(p.path);
        expect(query(call)).toEqual({});
        expect(call.headers['Content-Type']).toBe(JSON_TYPE);
        expect(JSON.parse(call.body!)).toEqual(p.body);
      }
    });
  }
});

// ── playlists.ts ──────────────────────────────────────────────────────────────

describe('playlists methods', () => {
  getTests([
    row({
      name: 'usersSettings',
      path: '/users/777/settings',
      result: { userSettings: { uid: 777, theme: 'dark', syncQueueEnabled: true } },
      model: UserSettings,
      run: (c) => c.usersSettings(777),
      pick: (m) => [m?.uid, m?.theme, m?.syncQueueEnabled],
      want: [777, 'dark', true],
    }),
    row({
      name: 'usersPlaylistsRecommendations',
      path: '/users/777/playlists/3/recommendations',
      result: { batchId: 'b1', tracks: [TRACK] },
      model: PlaylistRecommendations,
      run: (c) => c.usersPlaylistsRecommendations(3, 777),
      pick: (m) => [m?.batchId, m?.tracks?.length, m?.tracks?.[0]],
      want: ['b1', 1, expect.any(Track)],
    }),
    row({
      name: 'usersPlaylistsList',
      path: '/users/777/playlists/list',
      result: [PLAYLIST, { ...PLAYLIST, kind: 4, title: 'Other' }],
      model: Playlist,
      list: true,
      run: (c) => c.usersPlaylistsList(777),
      pick: (list) => [list.length, list[0]?.kind, list[0]?.title, list[1]?.kind],
      want: [2, 3, 'Playlist', 4],
    }),
    row({
      name: 'playlist',
      path: '/playlist/ol6x3h4c',
      result: { ...PLAYLIST, playlistUuid: 'ol6x3h4c', description: 'desc' },
      model: Playlist,
      run: (c) => c.playlist('ol6x3h4c'),
      pick: (m) => [m?.playlistUuid, m?.kind, m?.title, m?.description, m?.revision],
      want: ['ol6x3h4c', 3, 'Playlist', 'desc', 1],
    }),
    row({
      name: 'playlistSimilarEntities',
      path: '/playlist/ol6x3h4c/similar-entities',
      result: { items: [{ type: 'artist_item', data: { artist: ARTIST } }] },
      model: PlaylistSimilarEntities,
      run: (c) => c.playlistSimilarEntities('ol6x3h4c'),
      pick: (m) => [m?.items?.length, m?.items?.[0]?.type, m?.items?.[0]?.data?.artist?.name],
      want: [1, 'artist_item', 'Artist One'],
    }),
    row({
      name: 'playlists',
      path: '/playlists',
      query: { playlistIds: '42:3,42:4' },
      result: { playlists: [PLAYLIST] },
      model: PlaylistsList,
      run: (c) => c.playlists(['42:3', '42:4']),
      pick: (m) => [m?.playlists?.length, m?.playlists?.[0]?.kind, m?.playlists?.[0]?.title],
      want: [1, 3, 'Playlist'],
    }),
    row({
      name: 'playlistsPersonal',
      path: '/playlists/personal/daily',
      result: { type: 'playlistOfTheDay', ready: true, notify: false, data: PLAYLIST, previewDescription: 'pd' },
      model: GeneratedPlaylist,
      run: (c) => c.playlistsPersonal('daily'),
      pick: (m) => [m?.type, m?.ready, m?.notify, m?.data?.title, m?.previewDescription],
      want: ['playlistOfTheDay', true, false, 'Playlist', 'pd'],
    }),
    row({
      name: 'usersPlaylistsTrailer',
      path: '/users/777/playlists/3/trailer',
      result: { playlist: PLAYLIST, trailer: { title: 'Trailer', tracks: [TRACK] }, shareable: true },
      model: PlaylistTrailer,
      run: (c) => c.usersPlaylistsTrailer(3, 777),
      pick: (m) => [m?.playlist?.kind, m?.trailer?.title, m?.trailer?.tracks?.length, m?.shareable],
      want: [3, 'Trailer', 1, true],
    }),
  ]);

  test('playlists accepts a single "uid:kind" id', async () => {
    const { client, calls } = clientWith([{ match: at('/playlists'), ...ok({ playlists: [PLAYLIST] }) }]);
    await client.playlists('42:3');
    expect(query(calls[0]!)).toEqual({ playlistIds: '42:3' });
  });

  test('playlistsList POSTs repeated playlist-ids as a form to /playlists/list', async () => {
    const { client, calls } = clientWith([{ match: at('/playlists/list'), ...ok([PLAYLIST]) }]);
    const playlists = await client.playlistsList(['42:3', 42, '4']);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.method).toBe('POST');
    expect(calls[0]!.url).toBe('https://api.music.yandex.net/playlists/list');
    expect(calls[0]!.headers['Content-Type']).toBe(FORM);
    expect(new URLSearchParams(calls[0]!.body!).getAll('playlist-ids')).toEqual(['42:3', '42', '4']);
    expect(playlists).toHaveLength(1);
    expect(playlists[0]).toBeInstanceOf(Playlist);
    expect(playlists[0]?.title).toBe('Playlist');
  });

  test('usersPlaylistsKinds returns the numeric kinds and drops non-numbers', async () => {
    const { client, calls } = clientWith([{ match: at('/users/777/playlists/list/kinds'), ...ok([3, 4, 'x', null]) }]);
    expect(await client.usersPlaylistsKinds(777)).toEqual([3, 4]);
    expect(calls[0]!.method).toBe('GET');
    expect(pathname(calls[0]!)).toBe('/users/777/playlists/list/kinds');
    expect(query(calls[0]!)).toEqual({});
  });

  test('usersPlaylistsCreate POSTs title + visibility (default public) as a form', async () => {
    const created = { ...PLAYLIST, title: 'New', visibility: 'private', description: 'desc' };
    const { client, calls } = await initialized([{ match: '/playlists/create', ...ok(created) }]);
    const playlist = await client.usersPlaylistsCreate('New', 'private', 777);
    const viaAccount = await client.usersPlaylistsCreate('Other');
    expect(calls.map((c) => c.method)).toEqual(['POST', 'POST']);
    expect(calls.map(pathname)).toEqual(['/users/777/playlists/create', '/users/42/playlists/create']);
    expect(calls.map((c) => c.headers['Content-Type'])).toEqual([FORM, FORM]);
    expect(form(calls[0]!)).toEqual({ title: 'New', visibility: 'private' });
    expect(form(calls[1]!)).toEqual({ title: 'Other', visibility: 'public' });
    expect(playlist).toBeInstanceOf(Playlist);
    expect(playlist?.title).toBe('New');
    expect(playlist?.visibility).toBe('private');
    expect(viaAccount?.title).toBe('New');
  });

  // [method, url segment, model field the API echoes the new value back in, value, call]
  const VALUE_EDITS: Array<{
    method: string;
    segment: string;
    field: string;
    value: string;
    call: (c: Client, uid: string | number) => Promise<Playlist | null>;
  }> = [
    // `/name` is the endpoint segment; the playlist model carries the name as `title`.
    { method: 'usersPlaylistsName', segment: 'name', field: 'title', value: 'Renamed', call: (c, uid) => c.usersPlaylistsName(3, 'Renamed', uid) },
    { method: 'usersPlaylistsVisibility', segment: 'visibility', field: 'visibility', value: 'private', call: (c, uid) => c.usersPlaylistsVisibility(3, 'private', uid) },
    { method: 'usersPlaylistsDescription', segment: 'description', field: 'description', value: 'A description', call: (c, uid) => c.usersPlaylistsDescription(3, 'A description', uid) },
  ];
  for (const { method, segment, field, value, call } of VALUE_EDITS) {
    test(`${method} POSTs { value } to .../${segment} and returns the updated playlist`, async () => {
      const path = `/users/777/playlists/3/${segment}`;
      const { client, calls } = clientWith([{ match: at(path), ...ok({ ...PLAYLIST, [field]: value }) }]);
      const playlist = await call(client, 777);
      expect(calls).toHaveLength(1);
      expect(calls[0]!.method).toBe('POST');
      expect(pathname(calls[0]!)).toBe(path);
      expect(query(calls[0]!)).toEqual({});
      expect(calls[0]!.headers['Content-Type']).toBe(FORM);
      expect(form(calls[0]!)).toEqual({ value });
      expect(playlist).toBeInstanceOf(Playlist);
      expect(playlist).toMatchObject({ kind: 3, [field]: value });
    });
  }

  test('usersPlaylistsDelete POSTs an empty form to .../delete and returns true on "ok"', async () => {
    const { client, calls } = clientWith([{ match: at('/users/777/playlists/3/delete'), ...ok('ok') }]);
    expect(await client.usersPlaylistsDelete(3, 777)).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.method).toBe('POST');
    expect(pathname(calls[0]!)).toBe('/users/777/playlists/3/delete');
    expect(calls[0]!.headers['Content-Type']).toBe(FORM);
    expect(calls[0]!.body).toBe('');
  });

  test('playlistsCollectiveJoin puts uid + token in the query of an empty-body POST', async () => {
    const token = 'tok en+1/=';
    const { client, calls } = clientWith([{ match: '/playlists/collective/join', ...ok('ok') }]);
    expect(await client.playlistsCollectiveJoin(777, token)).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.method).toBe('POST');
    expect(calls[0]!.url).toBe(`https://api.music.yandex.net/playlists/collective/join?${new URLSearchParams({ uid: '777', token })}`);
    expect(query(calls[0]!)).toEqual({ uid: '777', token });
    expect(calls[0]!.headers['Content-Type']).toBe(FORM);
    expect(calls[0]!.body).toBe('');
  });
});

// ── queue.ts ──────────────────────────────────────────────────────────────────

describe('queue methods', () => {
  getTests([
    row({
      name: 'queue',
      path: '/queues/q-1',
      result: {
        id: 'q-1',
        context: { type: 'playlist', id: '42:3', description: 'Playlist' },
        tracks: [{ id: 100, trackId: 100, albumId: 9 }, { id: 101, trackId: 101, albumId: 9 }],
        currentIndex: 1,
        modified: '2026-12-01T00:00:00Z',
        from: 'library_playlist',
      },
      model: Queue,
      run: (c) => c.queue('q-1'),
      pick: (q) => [q?.id, q?.context?.type, q?.context?.id, q?.tracks?.length, q?.tracks?.[0]?.albumId, q?.currentIndex, q?.from],
      want: ['q-1', 'playlist', '42:3', 2, 9, 1, 'library_playlist'],
    }),
  ]);
});

// ── uid resolution (explicit userId vs. the account loaded by init()) ─────────

describe('optional userId: explicit uid vs. init() account', () => {
  const UID_ROWS: Array<{ name: string; segment: string; call: (client: Client, uid?: string | number) => Promise<unknown> }> = [
    { name: 'usersSettings', segment: '/settings', call: (c, uid) => c.usersSettings(uid) },
    { name: 'usersPlaylistsRecommendations', segment: '/playlists/3/recommendations', call: (c, uid) => c.usersPlaylistsRecommendations(3, uid) },
    { name: 'usersPlaylistsCreate', segment: '/playlists/create', call: (c, uid) => c.usersPlaylistsCreate('Title', 'public', uid) },
    { name: 'usersPlaylistsDelete', segment: '/playlists/3/delete', call: (c, uid) => c.usersPlaylistsDelete(3, uid) },
    { name: 'usersPlaylistsName', segment: '/playlists/3/name', call: (c, uid) => c.usersPlaylistsName(3, 'Name', uid) },
    { name: 'usersPlaylistsVisibility', segment: '/playlists/3/visibility', call: (c, uid) => c.usersPlaylistsVisibility(3, 'private', uid) },
    { name: 'usersPlaylistsDescription', segment: '/playlists/3/description', call: (c, uid) => c.usersPlaylistsDescription(3, 'Desc', uid) },
    { name: 'usersPlaylistsList', segment: '/playlists/list', call: (c, uid) => c.usersPlaylistsList(uid) },
    { name: 'usersPlaylistsTrailer', segment: '/playlists/3/trailer', call: (c, uid) => c.usersPlaylistsTrailer(3, uid) },
    { name: 'usersPlaylistsKinds', segment: '/playlists/list/kinds', call: (c, uid) => c.usersPlaylistsKinds(uid) },
    { name: 'usersLikesPlaylists', segment: '/likes/playlists', call: (c, uid) => c.usersLikesPlaylists(uid) },
    { name: 'usersDislikesArtists', segment: '/dislikes/artists', call: (c, uid) => c.usersDislikesArtists(uid) },
    { name: 'usersLikesClips', segment: '/likes/clips', call: (c, uid) => c.usersLikesClips(uid) },
    { name: 'usersLikesClipsRemove', segment: '/likes/clips/5/remove', call: (c, uid) => c.usersLikesClipsRemove(5, uid) },
  ];
  for (const r of UID_ROWS) {
    test(`${r.name}: /users/{explicit uid}/… and /users/{account uid}/…; IdMissingError without either`, async () => {
      const { client, calls } = await initialized([{ match: /.*/, ...ok(null) }]);
      await r.call(client, '777');
      await r.call(client);
      expect(calls.map(pathname)).toEqual([`/users/777${r.segment}`, `/users/42${r.segment}`]);
      const bare = clientWith([{ match: /.*/, ...ok(null) }]);
      await expect(r.call(bare.client)).rejects.toBeInstanceOf(IdMissingError);
      expect(bare.calls).toHaveLength(0);
    });
  }
});
