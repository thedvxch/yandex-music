import { createHmac } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { clientWith } from './helpers/http.js';
import type { RecordedCall } from './helpers/http.js';
import {
  Album,
  AlbumEntitiesIds,
  AlbumIds,
  AlbumSimilarEntities,
  Artist,
  Block,
  ChartInfo,
  ChartInfoMenu,
  ContinueListenBlock,
  Dashboard,
  DEFAULT_SIGN_KEY,
  EntityChart,
  EntityChartPosition,
  Genre,
  IdMissingError,
  Landing,
  LandingList,
  Lumen,
  Lyrics,
  LyricsMajor,
  Metatag,
  MetatagAlbums,
  MetatagArtistEntry,
  MetatagArtists,
  MetatagPlaylists,
  MetatagSortByValue,
  MetatagTitle,
  Metatags,
  MetatagTree,
  MixEntity,
  Mixes,
  MusicHistory,
  MusicHistoryItem,
  MusicHistoryItems,
  MusicHistoryTab,
  Playlist,
  PlaylistEntitiesIds,
  PlaylistId,
  RecapSlides,
  RecentlyPlayed,
  RecentlyPlayedItem,
  SearchInstant,
  SearchInstantItem,
  Shot,
  ShotEvent,
  Station,
  StationResult,
  Status,
  Suggestions,
  Supplement,
  TagResult,
  Track,
  TrackFullInfo,
  TrackLyrics,
  TrackTrailer,
  UniversalScreenEntitiesPage,
  WaveInfo,
} from '../src/index.js';
import type { Client } from '../src/index.js';

const ok = (body: unknown = 'ok') => ({ result: body });
const json = (call: RecordedCall | undefined) => JSON.parse(call?.body ?? 'null');
const base = 'https://api.music.yandex.net';
const eitherUserId = '10254713668400548221';

type Query = Array<[string, string]>;

function expectGet(call: RecordedCall | undefined, path: string, query: Query = []): void {
  expect(call, 'request was recorded').toBeDefined();
  expect(call!.method).toBe('GET');
  const url = new URL(call!.url);
  expect(`${url.origin}${url.pathname}`).toBe(`${base}${path}`);
  const search = new URLSearchParams();
  for (const [key, value] of query) search.append(key, value);
  expect(url.search).toBe(search.size ? `?${search.toString()}` : '');
}

/** Minimal nested entities shared by the fixtures. */
const track = (id: number, title: string) => ({ id, title, artists: [{ id: 10, name: 'Artist Ten' }] });
const album = (id: number, title: string) => ({ id, title, trackCount: 2, artists: [{ id: 10, name: 'Artist Ten' }] });
const playlist = (uid: number, kind: number, title: string) => ({ uid, kind, title, trackCount: 1 });
const stationResult = {
  station: { id: { type: 'genre', tag: 'pop' }, name: 'Pop', idForFrom: 'mobile-radio-genre-pop' },
  settings: { language: 'any', mood: 0, energy: 0 },
  settings2: { language: 'any', moodEnergy: 'all', diversity: 'default' },
  explanation: 'Popular music',
  prerolls: ['preroll-1'],
};

interface GetCase<T> {
  /** Method name (documentation for inline cases). */
  name?: string;
  call: (client: Client) => Promise<T | null>;
  path: string;
  query?: Query;
  /** Unwrapped `result` payload returned by the mock. */
  body: unknown;
  model: new (client?: Client) => T;
  check: (model: T) => void;
}

/** GET → model endpoint: one request, exact method/path/query, right model with deserialized fields. */
async function checkGet<T>(c: GetCase<T>): Promise<void> {
  const { client, calls } = clientWith([{ match: c.path, body: ok(c.body) }]);
  const res = await c.call(client);
  expect(calls).toHaveLength(1);
  expectGet(calls[0], c.path, c.query);
  expect(res).toBeInstanceOf(c.model);
  c.check(res as T);
}

describe('src/methods/landing.ts', () => {
  describe('landing (/landing3)', () => {
    const landingBody = {
      pumpkin: false,
      contentId: 'main',
      blocks: [
        { id: 'chart', type: 'chart', title: 'Chart', entities: [{ type: 'album', data: album(1, 'Album One') }] },
      ],
    };

    test('a single block name is sent as `blocks` with the fixed eitherUserId', async () => {
      const { client, calls } = clientWith([{ match: '/landing3', body: ok(landingBody) }]);
      const res = await client.landing('chart');
      expect(calls).toHaveLength(1);
      expectGet(calls[0], '/landing3', [
        ['blocks', 'chart'],
        ['eitherUserId', eitherUserId],
      ]);
      expect(res).toBeInstanceOf(Landing);
      expect(res!.contentId).toBe('main');
      expect(res!.pumpkin).toBe(false);
      expect(res!.blocks).toHaveLength(1);
      expect(res!.blocks![0]).toBeInstanceOf(Block);
      expect(res!.blocks![0]!.entities![0]!.data).toBeInstanceOf(Album);
      expect((res!.blocks![0]!.entities![0]!.data as Album).title).toBe('Album One');
    });

    test('a block list is repeated per key, in order', async () => {
      const { client, calls } = clientWith([{ match: '/landing3', body: ok(landingBody) }]);
      await client.landing(['chart', 'new-releases', 'personalplaylists']);
      expectGet(calls[0], '/landing3', [
        ['blocks', 'chart'],
        ['blocks', 'new-releases'],
        ['blocks', 'personalplaylists'],
        ['eitherUserId', eitherUserId],
      ]);
    });
  });

  test('chart() without an option hits the default chart', async () => {
    const body = {
      id: 'chart',
      type: 'chart',
      typeForFrom: 'mobile-chart-russia',
      title: 'Russia',
      chartDescription: 'Top tracks',
      menu: { items: [{ title: 'Russia', url: '/landing/chart/russia', selected: true }] },
      chart: playlist(1, 2, 'Chart'),
    };
    const { client, calls } = clientWith([{ match: '/landing3/chart', body: ok(body) }]);
    const res = await client.chart();
    expect(calls).toHaveLength(1);
    expectGet(calls[0], '/landing3/chart');
    expect(res).toBeInstanceOf(ChartInfo);
    expect(res!.id).toBe('chart');
    expect(res!.title).toBe('Russia');
    expect(res!.chart).toBeInstanceOf(Playlist);
    expect(res!.chart!.title).toBe('Chart');
    expect(res!.menu).toBeInstanceOf(ChartInfoMenu);
    expect(res!.menu!.items![0]!.url).toBe('/landing/chart/russia');
  });

  test('chart(option) appends the encoded option segment', async () => {
    const { client, calls } = clientWith([{ match: '/landing3/chart/', body: ok({ id: 'kz', type: 'chart' }) }]);
    const res = await client.chart('kz');
    expectGet(calls[0], '/landing3/chart/kz');
    expect(res).toBeInstanceOf(ChartInfo);
    expect(res!.id).toBe('kz');
  });

  describe.each<[string, GetCase<LandingList>]>([
    [
      'newReleases',
      {
        call: (c) => c.newReleases(),
        path: '/landing3/new-releases',
        body: { type: 'new-releases', typeForFrom: 'mobile-new-releases', title: 'New releases', newReleases: [101, 102] },
        model: LandingList,
        check: (m) => {
          expect(m.type).toBe('new-releases');
          expect(m.title).toBe('New releases');
          expect(m.newReleases).toEqual([101, 102]);
        },
      },
    ],
    [
      'newPlaylists',
      {
        call: (c) => c.newPlaylists(),
        path: '/landing3/new-playlists',
        body: { type: 'new-playlists', title: 'New playlists', newPlaylists: [{ uid: 1, kind: 2 }] },
        model: LandingList,
        check: (m) => {
          expect(m.title).toBe('New playlists');
          expect(m.newPlaylists![0]).toBeInstanceOf(PlaylistId);
          expect(m.newPlaylists![0]!.playlistId).toBe('1:2');
        },
      },
    ],
    [
      'podcasts',
      {
        call: (c) => c.podcasts(),
        path: '/landing3/podcasts',
        body: { type: 'podcasts', title: 'Podcasts', podcasts: [301] },
        model: LandingList,
        check: (m) => {
          expect(m.podcasts).toEqual([301]);
        },
      },
    ],
  ])('%s', (_name, c) => {
    test('GETs the list and deserializes it', async () => {
      await checkGet(c);
    });
  });

  test('genres() returns the nested genre tree', async () => {
    const body = [
      {
        id: 'pop',
        title: 'Pop',
        fullTitle: 'Pop music',
        titles: { ru: { title: 'Поп', fullTitle: 'Поп-музыка' } },
        subGenres: [{ id: 'indie-pop', title: 'Indie Pop', subGenres: [] }],
      },
    ];
    const { client, calls } = clientWith([{ match: '/genres', body: ok(body) }]);
    const res = await client.genres();
    expect(calls).toHaveLength(1);
    expectGet(calls[0], '/genres');
    expect(res).toHaveLength(1);
    expect(res[0]).toBeInstanceOf(Genre);
    expect(res[0]!.id).toBe('pop');
    expect(res[0]!.titles!['ru']!.title).toBe('Поп');
    expect(res[0]!.titles!['ru']!.fullTitle).toBe('Поп-музыка');
    expect(res[0]!.subGenres![0]).toBeInstanceOf(Genre);
    expect(res[0]!.subGenres![0]!.id).toBe('indie-pop');
  });

  test('feedWizardIsPassed() reads isWizardPassed from the payload', async () => {
    const passed = clientWith([{ match: '/feed/wizard/is-passed', body: ok({ isWizardPassed: true }) }]);
    expect(await passed.client.feedWizardIsPassed()).toBe(true);
    expectGet(passed.calls[0], '/feed/wizard/is-passed');

    const notPassed = clientWith([{ match: '/feed/wizard/is-passed', body: ok({ isWizardPassed: false }) }]);
    expect(await notPassed.client.feedWizardIsPassed()).toBe(false);
    expectGet(notPassed.calls[0], '/feed/wizard/is-passed');

    const noFlag = clientWith([{ match: '/feed/wizard/is-passed', body: ok('ok') }]);
    expect(await noFlag.client.feedWizardIsPassed()).toBe(false);
  });

  test('feedPlaylistsSeen() sends the playlist id and reports the `ok` result', async () => {
    const seen = clientWith([{ match: '/feed/playlists/seen', body: ok() }]);
    expect(await seen.client.feedPlaylistsSeen('1:2')).toBe(true);
    expectGet(seen.calls[0], '/feed/playlists/seen', [['playlistId', '1:2']]);

    const failed = clientWith([{ match: '/feed/playlists/seen', body: ok('fail') }]);
    expect(await failed.client.feedPlaylistsSeen('1:2')).toBe(false);
  });

  describe.each<[string, Pick<GetCase<EntityChart>, 'call' | 'path'>]>([
    ['chartAlbums', { call: (c) => c.chartAlbums(), path: '/chart/albums' }],
    ['chartPodcasts', { call: (c) => c.chartPodcasts(), path: '/chart/podcasts' }],
  ])('%s', (_name, c) => {
    test('GETs the entity chart and deserializes positions', async () => {
      await checkGet({
        ...c,
        body: {
          chartType: 'albums',
          typeForFrom: 'mobile-chart-albums',
          title: 'Albums',
          description: 'Top albums',
          chartPositions: [{ album: album(1, 'Album One'), chartPosition: { position: 1, progress: 'same', shift: 0 } }],
        },
        model: EntityChart,
        check: (m) => {
          expect(m.chartType).toBe('albums');
          expect(m.title).toBe('Albums');
          expect(m.chartPositions![0]).toBeInstanceOf(EntityChartPosition);
          expect(m.chartPositions![0]!.album).toBeInstanceOf(Album);
          expect(m.chartPositions![0]!.album!.title).toBe('Album One');
          expect(m.chartPositions![0]!.chartPosition!.position).toBe(1);
        },
      });
    });
  });

  describe.each<[string, Pick<GetCase<Landing>, 'call' | 'path'>]>([
    ['nonMusicBookshelf', { call: (c) => c.nonMusicBookshelf(), path: '/non-music/bookshelf' }],
    ['nonMusicCatalogue', { call: (c) => c.nonMusicCatalogue(), path: '/non-music/catalogue' }],
    ['nonMusicNewEpisodes', { call: (c) => c.nonMusicNewEpisodes(), path: '/non-music/new-episodes' }],
  ])('%s', (_name, c) => {
    test('GETs the non-music landing and deserializes its blocks', async () => {
      await checkGet({
        ...c,
        body: {
          contentId: 'non-music',
          title: 'Books and podcasts',
          blocks: [
            {
              id: 'recently-played',
              type: 'recently-played',
              title: 'Recently played',
              entities: [{ type: 'album', album: album(5, 'Book Five') }],
            },
          ],
        },
        model: Landing,
        check: (m) => {
          expect(m.title).toBe('Books and podcasts');
          expect(m.contentId).toBe('non-music');
          expect(m.blocks![0]).toBeInstanceOf(Block);
          expect(m.blocks![0]!.entities![0]!.album).toBeInstanceOf(Album);
          expect(m.blocks![0]!.entities![0]!.album!.title).toBe('Book Five');
        },
      });
    });
  });

  test('landingRecentlyPlayed() deserializes the raw items', async () => {
    await checkGet({
      name: 'landingRecentlyPlayed',
      call: (c) => c.landingRecentlyPlayed(),
      path: '/landing-blocks/recently-played',
      body: { items: [{ type: 'album_item', data: { albumId: 5 } }] },
      model: RecentlyPlayed,
      check: (m) => {
        expect(m.items![0]).toBeInstanceOf(RecentlyPlayedItem);
        expect(m.items![0]!.type).toBe('album_item');
        expect(m.items![0]!.data).toEqual({ albumId: 5 });
      },
    });
  });

  test('landingMixes() asks for the full list', async () => {
    await checkGet({
      name: 'landingMixes',
      call: (c) => c.landingMixes(),
      path: '/landing/block/mixes',
      query: [['fullList', 'true']],
      body: { items: [{ type: 'mix', data: { id: 'mix-1', title: 'Mix One', covers: ['c1'], action: { type: 'open' }, style: { color: '#fff' } } }] },
      model: Mixes,
      check: (m) => {
        expect(m.items![0]).toBeInstanceOf(MixEntity);
        expect(m.items![0]!.type).toBe('mix');
        expect(m.items![0]!.data!.title).toBe('Mix One');
        expect(m.items![0]!.data!.covers).toEqual(['c1']);
      },
    });
  });

  test('landingBlockEntities() defaults to page 0 of 20', async () => {
    await checkGet({
      name: 'landingBlockEntities',
      call: (c) => c.landingBlockEntities('some/block'),
      path: '/landing/block/some%2Fblock/entities',
      query: [
        ['page', '0'],
        ['page-size', '20'],
      ],
      body: { title: 'Block', items: [{ type: 'album_item' }, { type: 'playlist_item' }] },
      model: UniversalScreenEntitiesPage,
      check: (m) => {
        expect(m.title).toBe('Block');
        expect(m.items!.map((i) => i.type)).toEqual(['album_item', 'playlist_item']);
      },
    });
  });

  test('landingBlockEntities() forwards the paging arguments', async () => {
    const { client, calls } = clientWith([{ match: '/entities', body: ok({ title: 'Block', items: [] }) }]);
    const res = await client.landingBlockEntities('chart', 3, 7);
    expectGet(calls[0], '/landing/block/chart/entities', [
      ['page', '3'],
      ['page-size', '7'],
    ]);
    expect(res).toBeInstanceOf(UniversalScreenEntitiesPage);
    expect(res!.items).toEqual([]);
  });

  test('landingBlocksEntitiesTag() builds the tag path and the same paging query', async () => {
    const { client, calls } = clientWith([
      { match: '/entities/tag/', body: ok({ title: 'Tagged', items: [{ type: 'album_item' }] }) },
    ]);
    const res = await client.landingBlocksEntitiesTag('pop', 'album', 2, 5);
    expect(calls).toHaveLength(1);
    expectGet(calls[0], '/landing-blocks/entities/tag/pop/block/album', [
      ['page', '2'],
      ['page-size', '5'],
    ]);
    expect(res).toBeInstanceOf(UniversalScreenEntitiesPage);
    expect(res!.title).toBe('Tagged');
    expect(res!.items![0]!.type).toBe('album_item');
  });

  test('landingBlocksNonMusicContinueListen() asks for the ALL type', async () => {
    await checkGet({
      name: 'landingBlocksNonMusicContinueListen',
      call: (c) => c.landingBlocksNonMusicContinueListen(),
      path: '/landing-blocks/non-music/continue-listen',
      query: [['type', 'ALL']],
      body: {
        bookshelf: { title: 'Bookshelf', items: [{ type: 'book' }] },
        newEpisodes: { title: 'New episodes', items: [] },
        lastPlayed: { title: 'Last played', items: [] },
      },
      model: ContinueListenBlock,
      check: (m) => {
        expect(m.bookshelf).toEqual({ title: 'Bookshelf', items: [{ type: 'book' }] });
        expect(m.newEpisodes).toEqual({ title: 'New episodes', items: [] });
        expect(m.lastPlayed).toEqual({ title: 'Last played', items: [] });
      },
    });
  });

  test('lumen() deserializes the ambient theme state', async () => {
    await checkGet({
      name: 'lumen',
      call: (c) => c.lumen(),
      path: '/lumen',
      body: { status: 'ok', themes: { default: { color: '#123456' } } },
      model: Lumen,
      check: (m) => {
        expect(m.status).toBe('ok');
        expect(m.themes).toEqual({ default: { color: '#123456' } });
      },
    });
  });

  describe('podcasts/books and kids catalogues', () => {
    const albumIds: GetCase<AlbumIds> = {
      name: 'nonMusicCategoryAlbums',
      call: (c) => c.nonMusicCategoryAlbums('fantasy'),
      path: '/non-music/category/fantasy/albums',
      body: { title: 'Fantasy', albums: ['1001', '1002'] },
      model: AlbumIds,
      check: (m) => {
        expect(m.title).toBe('Fantasy');
        expect(m.albums).toEqual(['1001', '1002']);
      },
    };
    const albumEntitiesIds: GetCase<AlbumEntitiesIds> = {
      name: 'nonMusicCompilation',
      call: (c) => c.nonMusicCompilation('best-of'),
      path: '/non-music/compilations/best-of',
      body: { title: 'Best of', entities: ['2001'] },
      model: AlbumEntitiesIds,
      check: (m) => {
        expect(m.title).toBe('Best of');
        expect(m.albums).toEqual(['2001']);
      },
    };
    const playlistEntitiesIds: GetCase<PlaylistEntitiesIds> = {
      name: 'nonMusicEditorialPlaylist',
      call: (c) => c.nonMusicEditorialPlaylist('editors-choice'),
      path: '/non-music/editorial/playlist/editors-choice',
      body: { title: "Editor's choice", entities: [{ uid: 1, kind: 2 }, { uid: 3, kind: 4 }] },
      model: PlaylistEntitiesIds,
      check: (m) => {
        expect(m.title).toBe("Editor's choice");
        expect(m.playlists).toHaveLength(2);
        expect(m.playlists![0]).toBeInstanceOf(PlaylistId);
        expect(m.playlists![1]!.playlistId).toBe('3:4');
      },
    };

    test.each<[string, GetCase<AlbumIds>]>([
      ['nonMusicCategoryAlbums', albumIds],
      [
        'childrenLandingCategoryAlbums',
        {
          ...albumIds,
          call: (c) => c.childrenLandingCategoryAlbums('fantasy'),
          path: '/children-landing/category/fantasy/albums',
        },
      ],
    ])('%s', async (_name, c) => {
      await checkGet(c);
    });

    test.each<[string, GetCase<AlbumEntitiesIds>]>([
      [
        'nonMusicEditorialAlbum',
        { ...albumEntitiesIds, call: (c) => c.nonMusicEditorialAlbum('featured'), path: '/non-music/editorial/album/featured' },
      ],
      ['nonMusicCompilation', albumEntitiesIds],
      [
        'childrenLandingCompilation',
        { ...albumEntitiesIds, call: (c) => c.childrenLandingCompilation('best-of'), path: '/children-landing/compilations/best-of' },
      ],
      [
        'childrenLandingEditorialAlbum',
        {
          ...albumEntitiesIds,
          call: (c) => c.childrenLandingEditorialAlbum('featured'),
          path: '/children-landing/editorial/album/featured',
        },
      ],
    ])('%s', async (_name, c) => {
      await checkGet(c);
    });

    test.each<[string, GetCase<PlaylistEntitiesIds>]>([
      ['nonMusicEditorialPlaylist', playlistEntitiesIds],
      [
        'childrenLandingEditorialPlaylist',
        {
          ...playlistEntitiesIds,
          call: (c) => c.childrenLandingEditorialPlaylist('editors-choice'),
          path: '/children-landing/editorial/playlist/editors-choice',
        },
      ],
    ])('%s', async (_name, c) => {
      await checkGet(c);
    });
  });

  test('path parameters are encoded as a single segment', async () => {
    const { client, calls } = clientWith([{ match: '/non-music/category/', body: ok({ title: 'T', albums: [] }) }]);
    await client.nonMusicCategoryAlbums('science fiction/2024');
    expect(calls).toHaveLength(1);
    expectGet(calls[0], '/non-music/category/science%20fiction%2F2024/albums');
  });

  describe.each<[string, Pick<GetCase<RecapSlides>, 'call' | 'path'>]>([
    ['recapSlidesUser', { call: (c) => c.recapSlidesUser(), path: '/recap-slides/user' }],
    ['recapSlidesKids', { call: (c) => c.recapSlidesKids(), path: '/recap-slides/kids' }],
    ['recapSlidesArtist', { call: (c) => c.recapSlidesArtist(12345), path: '/recap-slides/artist/12345' }],
  ])('%s', (_name, c) => {
    test('GETs the slideshow and deserializes it', async () => {
      await checkGet({
        ...c,
        body: { logo: 'avatars-yandex-net/1234', isStories: true, slides: [{ id: 'slide-1', background: 'bg' }], logos: { card: 'c' } },
        model: RecapSlides,
        check: (m) => {
          expect(m.logo).toBe('avatars-yandex-net/1234');
          expect(m.isStories).toBe(true);
          expect(m.slides).toEqual([{ id: 'slide-1', background: 'bg' }]);
          expect(m.logos).toEqual({ card: 'c' });
        },
      });
    });
  });

  test('recapSlidesArtist() accepts a numeric id', async () => {
    const { client, calls } = clientWith([{ match: '/recap-slides/artist/', body: ok({ logo: 'l', isStories: false }) }]);
    const res = await client.recapSlidesArtist(42);
    expectGet(calls[0], '/recap-slides/artist/42');
    expect(res).toBeInstanceOf(RecapSlides);
    expect(res!.isStories).toBe(false);
  });

  test('tags() deserializes the tag and its playlist ids', async () => {
    await checkGet({
      name: 'tags',
      call: (c) => c.tags('tag/1'),
      path: '/tags/tag%2F1/playlist-ids',
      body: { tag: { id: 'tag/1', value: 'rock', name: 'Rock' }, ids: ['1:2', '3:4'] },
      model: TagResult,
      check: (m) => {
        expect(m.tag!.id).toBe('tag/1');
        expect(m.tag!.value).toBe('rock');
        expect(m.tag!.name).toBe('Rock');
        expect(m.ids).toEqual(['1:2', '3:4']);
      },
    });
  });
});

describe('src/methods/metatags.ts', () => {
  const pager = { total: 60, page: 0, perPage: 25 };
  const sortByValues = [
    { value: 'popular', title: 'Popular', active: true },
    { value: 'new', title: 'New', active: false },
  ];
  const sortChecks = (values: MetatagSortByValue[] | undefined) => {
    expect(values![0]).toBeInstanceOf(MetatagSortByValue);
    expect(values!.map((v) => v.value)).toEqual(['popular', 'new']);
    expect(values![0]!.title).toBe('Popular');
    expect(values![0]!.active).toBe(true);
  };

  test('metatags() deserializes the navigation trees', async () => {
    await checkGet({
      name: 'metatags',
      call: (c) => c.metatags(),
      path: '/landing3/metatags',
      body: {
        trees: [{ title: 'Moods', navigationId: 'moods', leaves: [{ tag: 'mood-happy', title: 'Happy', leaves: [{ tag: 'mood-joy', title: 'Joy' }] }] }],
      },
      model: Metatags,
      check: (m) => {
        expect(m.trees![0]).toBeInstanceOf(MetatagTree);
        expect(m.trees![0]!.navigationId).toBe('moods');
        expect(m.trees![0]!.leaves![0]!.tag).toBe('mood-happy');
        expect(m.trees![0]!.leaves![0]!.leaves![0]!.title).toBe('Joy');
      },
    });
  });

  test('metatag() without options sends no query', async () => {
    const { client, calls } = clientWith([{ match: '/metatags/rock', body: ok({ id: 'rock' }) }]);
    const res = await client.metatag('rock');
    expectGet(calls[0], '/metatags/rock');
    expect(res).toBeInstanceOf(Metatag);
    expect(res!.id).toBe('rock');
  });

  test('metatag() spreads the options as query parameters and deserializes aggregates', async () => {
    await checkGet({
      name: 'metatag',
      call: (c) =>
        c.metatag('rock', {
          tracksCount: 1,
          artistsCount: 2,
          albumsCount: 3,
          playlistsCount: 4,
          tracksSortBy: 'popular',
          albumsSortBy: 'new',
          withLikesCount: true,
        }),
      path: '/metatags/rock',
      query: [
        ['tracksCount', '1'],
        ['artistsCount', '2'],
        ['albumsCount', '3'],
        ['playlistsCount', '4'],
        ['tracksSortBy', 'popular'],
        ['albumsSortBy', 'new'],
        ['withLikesCount', 'true'],
      ],
      body: {
        id: 'rock',
        color: '#ff0000',
        liked: true,
        stationId: 'genre:rock',
        title: { title: 'Rock', fullTitle: 'Rock music' },
        artists: [{ id: 1, name: 'Rock Artist' }],
        albums: [album(1, 'Rock Album')],
        playlists: [playlist(1, 2, 'Rock Playlist')],
        tracks: [track(1, 'Rock Track')],
        tracksSortByValues: sortByValues,
      },
      model: Metatag,
      check: (m) => {
        expect(m.id).toBe('rock');
        expect(m.color).toBe('#ff0000');
        expect(m.liked).toBe(true);
        expect(m.stationId).toBe('genre:rock');
        expect(m.title).toBeInstanceOf(MetatagTitle);
        expect(m.title!.fullTitle).toBe('Rock music');
        expect(m.artists![0]).toBeInstanceOf(Artist);
        expect(m.artists![0]!.name).toBe('Rock Artist');
        expect(m.albums![0]).toBeInstanceOf(Album);
        expect(m.playlists![0]).toBeInstanceOf(Playlist);
        expect(m.tracks![0]).toBeInstanceOf(Track);
        expect(m.tracks![0]!.title).toBe('Rock Track');
        sortChecks(m.tracksSortByValues);
      },
    });
  });

  test('metatagAlbums() defaults to offset 0, limit 25', async () => {
    await checkGet({
      name: 'metatagAlbums',
      call: (c) => c.metatagAlbums('rock'),
      path: '/metatags/rock/albums',
      query: [
        ['offset', '0'],
        ['limit', '25'],
      ],
      body: { id: 'rock', pager, albums: [album(1, 'Rock Album')], sortByValues },
      model: MetatagAlbums,
      check: (m) => {
        expect(m.id).toBe('rock');
        expect(m.pager!.total).toBe(60);
        expect(m.pager!.perPage).toBe(25);
        expect(m.albums![0]).toBeInstanceOf(Album);
        expect(m.albums![0]!.title).toBe('Rock Album');
        sortChecks(m.sortByValues);
      },
    });
  });

  test('metatagAlbums() forwards period, sortBy and paging', async () => {
    const { client, calls } = clientWith([{ match: '/metatags/rock/albums', body: ok({ id: 'rock', albums: [] }) }]);
    await client.metatagAlbums('rock', { period: 'month', sortBy: 'new', offset: 25, limit: 10 });
    expectGet(calls[0], '/metatags/rock/albums', [
      ['offset', '25'],
      ['limit', '10'],
      ['period', 'month'],
      ['sortBy', 'new'],
    ]);
  });

  test('metatagArtists() defaults to period week, offset 0, limit 25', async () => {
    await checkGet({
      name: 'metatagArtists',
      call: (c) => c.metatagArtists('rock'),
      path: '/metatags/rock/artists',
      query: [
        ['period', 'week'],
        ['offset', '0'],
        ['limit', '25'],
      ],
      body: { id: 'rock', pager, artists: [{ artist: { id: 1, name: 'Rock Artist' }, popularTracks: [track(1, 'Hit')] }], sortByValues },
      model: MetatagArtists,
      check: (m) => {
        expect(m.id).toBe('rock');
        expect(m.pager!.page).toBe(0);
        expect(m.artists![0]).toBeInstanceOf(MetatagArtistEntry);
        expect(m.artists![0]!.artist).toBeInstanceOf(Artist);
        expect(m.artists![0]!.artist!.name).toBe('Rock Artist');
        expect(m.artists![0]!.popularTracks![0]).toBeInstanceOf(Track);
        expect(m.artists![0]!.popularTracks![0]!.title).toBe('Hit');
        sortChecks(m.sortByValues);
      },
    });
  });

  test('metatagArtists() forwards period, sortBy, paging and tracksPerArtist', async () => {
    const { client, calls } = clientWith([{ match: '/metatags/rock/artists', body: ok({ id: 'rock', artists: [] }) }]);
    await client.metatagArtists('rock', { period: 'all', sortBy: 'popular', offset: 25, limit: 5, tracksPerArtist: 2 });
    expectGet(calls[0], '/metatags/rock/artists', [
      ['period', 'all'],
      ['offset', '25'],
      ['limit', '5'],
      ['sortBy', 'popular'],
      ['tracksPerArtist', '2'],
    ]);
  });

  test('metatagPlaylists() defaults to offset 0, limit 25', async () => {
    await checkGet({
      name: 'metatagPlaylists',
      call: (c) => c.metatagPlaylists('rock'),
      path: '/metatags/rock/playlists',
      query: [
        ['offset', '0'],
        ['limit', '25'],
      ],
      body: { id: 'rock', pager, playlists: [playlist(1, 2, 'Rock Playlist')], sortByValues },
      model: MetatagPlaylists,
      check: (m) => {
        expect(m.id).toBe('rock');
        expect(m.playlists![0]).toBeInstanceOf(Playlist);
        expect(m.playlists![0]!.title).toBe('Rock Playlist');
        expect(m.playlists![0]!.uid).toBe(1);
        sortChecks(m.sortByValues);
      },
    });
  });

  test.each<[boolean, string]>([
    [true, 'true'],
    [false, 'false'],
  ])('metatagPlaylists() sends withLikesCount=%s as %s and honours sortBy/paging', async (flag, sent) => {
    const { client, calls } = clientWith([{ match: '/metatags/rock/playlists', body: ok({ id: 'rock', playlists: [] }) }]);
    await client.metatagPlaylists('rock', { sortBy: 'new', offset: 50, limit: 5, withLikesCount: flag });
    expectGet(calls[0], '/metatags/rock/playlists', [
      ['offset', '50'],
      ['limit', '5'],
      ['sortBy', 'new'],
      ['withLikesCount', sent],
    ]);
  });
});

describe('src/methods/musicHistory.ts', () => {
  test('musicHistory() defaults fullModelsCount to 0 and deserializes tabs', async () => {
    await checkGet({
      name: 'musicHistory',
      call: (c) => c.musicHistory(),
      path: '/music-history',
      query: [['fullModelsCount', '0']],
      body: {
        historyTabs: [
          {
            date: '2024-01-01',
            items: [
              {
                context: { type: 'playlist', data: { itemId: { uid: 1, kind: 2 } } },
                tracks: [{ type: 'track', data: { itemId: { trackId: '100', albumId: '200' }, fullModel: track(100, 'Played') } }],
              },
            ],
          },
        ],
      },
      model: MusicHistory,
      check: (m) => {
        expect(m.historyTabs![0]).toBeInstanceOf(MusicHistoryTab);
        expect(m.historyTabs![0]!.date).toBe('2024-01-01');
        const group = m.historyTabs![0]!.items![0]!;
        expect(group.context).toBeInstanceOf(MusicHistoryItem);
        expect(group.context!.type).toBe('playlist');
        expect(group.context!.data!.itemId!.kind).toBe(2);
        expect(group.tracks![0]!.type).toBe('track');
        expect(group.tracks![0]!.data!.itemId!.trackId).toBe('100');
        expect(group.tracks![0]!.data!.fullModel).toBeInstanceOf(Track);
        expect((group.tracks![0]!.data!.fullModel as Track).title).toBe('Played');
      },
    });
  });

  test('musicHistory(count) sends the requested full-models count', async () => {
    const { client, calls } = clientWith([{ match: '/music-history', body: ok({ historyTabs: [] }) }]);
    const res = await client.musicHistory(5);
    expectGet(calls[0], '/music-history', [['fullModelsCount', '5']]);
    expect(res).toBeInstanceOf(MusicHistory);
    expect(res!.historyTabs).toEqual([]);
  });

  test('musicHistoryItems() POSTs the typed items as JSON and deserializes the result', async () => {
    const body = { items: [{ type: 'track', data: { itemId: { trackId: '100', albumId: '200' } } }] };
    const { client, calls } = clientWith([{ match: '/music-history/items', method: 'POST', body: ok(body) }]);
    const res = await client.musicHistoryItems({
      trackIds: [[100, '200'], ['301', 303]],
      albumIds: [3],
      artistIds: ['4'],
      playlistIds: [['5', 6], [7, '8']],
      waveSeeds: [['user:onyourwave'], ['genre:rock', 'artist:9']],
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.method).toBe('POST');
    expect(calls[0]!.url).toBe(`${base}/music-history/items`);
    expect(calls[0]!.headers['Content-Type']).toBe('application/json');
    expect(json(calls[0])).toEqual({
      items: [
        { type: 'track', data: { itemId: { trackId: '100', albumId: '200' } } },
        { type: 'track', data: { itemId: { trackId: '301', albumId: '303' } } },
        { type: 'album', data: { itemId: { id: '3' } } },
        { type: 'artist', data: { itemId: { id: '4' } } },
        { type: 'playlist', data: { itemId: { uid: 5, kind: 6 } } },
        { type: 'playlist', data: { itemId: { uid: 7, kind: 8 } } },
        { type: 'wave', data: { itemId: { seeds: ['user:onyourwave'] } } },
        { type: 'wave', data: { itemId: { seeds: ['genre:rock', 'artist:9'] } } },
      ],
    });
    expect(res).toBeInstanceOf(MusicHistoryItems);
    expect(res!.items![0]).toBeInstanceOf(MusicHistoryItem);
    expect(res!.items![0]!.type).toBe('track');
    expect(res!.items![0]!.data!.itemId!.trackId).toBe('100');
  });

  test('musicHistoryItems() with an empty query sends an empty items array', async () => {
    const { client, calls } = clientWith([{ match: '/music-history/items', method: 'POST', body: ok({ items: [] }) }]);
    const res = await client.musicHistoryItems({});
    expect(calls[0]!.method).toBe('POST');
    expect(calls[0]!.headers['Content-Type']).toBe('application/json');
    expect(json(calls[0])).toEqual({ items: [] });
    expect(res).toBeInstanceOf(MusicHistoryItems);
    expect(res!.items).toEqual([]);
  });
});

describe('src/methods/radio.ts', () => {
  test('rotorAccountStatus() deserializes the account status', async () => {
    await checkGet({
      name: 'rotorAccountStatus',
      call: (c) => c.rotorAccountStatus(),
      path: '/rotor/account/status',
      body: { account: { uid: 42, login: 'listener', serviceAvailable: true }, subeditor: false, skipsPerHour: 6 },
      model: Status,
      check: (m) => {
        expect(m.account!.uid).toBe(42);
        expect(m.account!.login).toBe('listener');
        expect(m.account!.serviceAvailable).toBe(true);
        expect(m.skipsPerHour).toBe(6);
      },
    });
  });

  test('rotorStationsDashboard() deserializes the station list', async () => {
    await checkGet({
      name: 'rotorStationsDashboard',
      call: (c) => c.rotorStationsDashboard(),
      path: '/rotor/stations/dashboard',
      body: { dashboardId: 'dashboard-1', pumpkin: false, stations: [stationResult] },
      model: Dashboard,
      check: (m) => {
        expect(m.dashboardId).toBe('dashboard-1');
        expect(m.pumpkin).toBe(false);
        expect(m.stations![0]).toBeInstanceOf(StationResult);
        expect(m.stations![0]!.station).toBeInstanceOf(Station);
        expect(m.stations![0]!.station!.id!.tag).toBe('pop');
        expect(m.stations![0]!.station!.name).toBe('Pop');
        expect(m.stations![0]!.settings2!.diversity).toBe('default');
        expect(m.stations![0]!.prerolls).toEqual(['preroll-1']);
      },
    });
  });

  test('rotorStationsList() defaults the language to the client language', async () => {
    const { client, calls } = clientWith([{ match: '/rotor/stations/list', body: ok([stationResult]) }]);
    const res = await client.rotorStationsList();
    expectGet(calls[0], '/rotor/stations/list', [['language', 'ru']]);
    expect(res).toHaveLength(1);
    expect(res[0]).toBeInstanceOf(StationResult);
    expect(res[0]!.station!.id!.type).toBe('genre');
  });

  test('rotorStationsList(language) sends the given language', async () => {
    const { client, calls } = clientWith([{ match: '/rotor/stations/list', body: ok([stationResult]) }]);
    const res = await client.rotorStationsList('en');
    expectGet(calls[0], '/rotor/stations/list', [['language', 'en']]);
    expect(res[0]).toBeInstanceOf(StationResult);
  });

  test('rotorStationsList() falls back to a non-default client language', async () => {
    const { client, calls } = clientWith([{ match: '/rotor/stations/list', body: ok([]) }], { language: 'kk' });
    await client.rotorStationsList();
    expectGet(calls[0], '/rotor/stations/list', [['language', 'kk']]);
  });

  test('rotorStationInfo() keeps the type:tag station id literal', async () => {
    const { client, calls } = clientWith([{ match: '/rotor/station/genre:pop/info', body: ok([stationResult]) }]);
    const res = await client.rotorStationInfo('genre:pop');
    expect(calls).toHaveLength(1);
    expectGet(calls[0], '/rotor/station/genre:pop/info');
    expect(res).toHaveLength(1);
    expect(res[0]).toBeInstanceOf(StationResult);
    expect(res[0]!.station).toBeInstanceOf(Station);
    expect(res[0]!.station!.id!.type).toBe('genre');
    expect(res[0]!.station!.id!.tag).toBe('pop');
    expect(res[0]!.settings!.language).toBe('any');
  });

  test('rotorWaveLast() deserializes the last wave', async () => {
    await checkGet({
      name: 'rotorWaveLast',
      call: (c) => c.rotorWaveLast(),
      path: '/rotor/wave/last',
      body: {
        name: 'My Wave',
        stationId: 'user:onyourwave',
        seeds: ['user:1'],
        idForFrom: 'mobile-radio-user-onyourwave',
        description: 'Waves for you',
        type: 'DEFAULT',
      },
      model: WaveInfo,
      check: (m) => {
        expect(m.name).toBe('My Wave');
        expect(m.stationId).toBe('user:onyourwave');
        expect(m.seeds).toEqual(['user:1']);
        expect(m.idForFrom).toBe('mobile-radio-user-onyourwave');
        expect(m.description).toBe('Waves for you');
        expect(m.type).toBe('DEFAULT');
      },
    });
  });
});

describe('src/methods/search.ts', () => {
  test('searchSuggest() sends the partial query and deserializes suggestions', async () => {
    await checkGet({
      name: 'searchSuggest',
      call: (c) => c.searchSuggest('imagine'),
      path: '/search/suggest',
      query: [['part', 'imagine']],
      body: {
        suggestions: ['imagine dragons', 'imagine dragons believer'],
        best: { type: 'artist', text: 'imagine', result: { id: 1, name: 'Imagine Dragons' } },
      },
      model: Suggestions,
      check: (m) => {
        expect(m.suggestions).toEqual(['imagine dragons', 'imagine dragons believer']);
        expect(m.best!.type).toBe('artist');
        expect(m.best!.result).toBeInstanceOf(Artist);
        expect((m.best!.result as Artist).name).toBe('Imagine Dragons');
      },
    });
  });

  test('searchSuggest() URL-encodes the partial query', async () => {
    const { client, calls } = clientWith([{ match: '/search/suggest', body: ok({ suggestions: [] }) }]);
    const res = await client.searchSuggest('pink floyd');
    expectGet(calls[0], '/search/suggest', [['part', 'pink floyd']]);
    expect(res).toBeInstanceOf(Suggestions);
    expect(res!.suggestions).toEqual([]);
  });

  test('searchInstant() sends the defaults', async () => {
    await checkGet({
      name: 'searchInstant',
      call: (c) => c.searchInstant('dr'),
      path: '/search/instant/mixed',
      query: [
        ['text', 'dr'],
        ['nocorrect', 'false'],
        ['inputType', 'init'],
        ['page', '0'],
        ['pageSize', '20'],
        ['type', 'all'],
      ],
      body: {
        text: 'dr',
        searchRequestId: 'req-1',
        lastPage: true,
        misspellCorrected: false,
        results: [{ type: 'artist', artist: { id: 1, name: 'Dr. Artist' } }],
        filters: [{ id: 'all', displayName: 'All' }],
      },
      model: SearchInstant,
      check: (m) => {
        expect(m.text).toBe('dr');
        expect(m.searchRequestId).toBe('req-1');
        expect(m.lastPage).toBe(true);
        expect(m.results![0]).toBeInstanceOf(SearchInstantItem);
        expect(m.results![0]!.type).toBe('artist');
        expect(m.results![0]!.entity).toBeInstanceOf(Artist);
        expect((m.results![0]!.entity as Artist).name).toBe('Dr. Artist');
        expect(m.filters![0]!.displayName).toBe('All');
      },
    });
  });

  test('searchInstant() sends nocorrect and every optional filter', async () => {
    const { client, calls } = clientWith([{ match: '/search/instant/mixed', body: ok({ text: 'x', results: [] }) }]);
    const res = await client.searchInstant('x', true, {
      contentType: 'track',
      inputType: 'type',
      page: 2,
      pageSize: 5,
      type: 'artist',
      artistId: '7',
      filterId: 'filter-1',
      withBestResults: true,
      withBestResultReleases: false,
      locations: '225',
    });
    expectGet(calls[0], '/search/instant/mixed', [
      ['text', 'x'],
      ['nocorrect', 'true'],
      ['inputType', 'type'],
      ['page', '2'],
      ['pageSize', '5'],
      ['type', 'artist'],
      ['contentType', 'track'],
      ['artistId', '7'],
      ['filter', 'filter-1'],
      ['withBestResults', 'true'],
      ['withBestResultReleases', 'false'],
      ['locations', '225'],
    ]);
    expect(res).toBeInstanceOf(SearchInstant);
    expect(res!.misspellCorrected).toBeUndefined();
    expect(res!.results).toEqual([]);
  });

  describe('usersSearchHistoryClear()', () => {
    const statusRoute = { match: '/account/status', body: ok({ account: { uid: 42 } }) };

    test('resolves the uid from init() when no userId is given', async () => {
      const { client, calls } = clientWith([statusRoute, { match: '/search-history/clear', body: ok() }]);
      await client.init();
      expect(client.accountUid).toBe(42);
      expect(await client.usersSearchHistoryClear()).toBe(true);
      expect(calls).toHaveLength(2);
      expectGet(calls[0], '/account/status');
      expectGet(calls[1], '/users/42/search-history/clear');
    });

    test('an explicit userId wins over init() and needs no status call', async () => {
      const { client, calls } = clientWith([statusRoute, { match: '/search-history/clear', body: ok() }]);
      await client.init();
      expect(await client.usersSearchHistoryClear(7)).toBe(true);
      expect(calls).toHaveLength(2);
      expectGet(calls[1], '/users/7/search-history/clear');
    });

    test('works without init() when a userId is given', async () => {
      const { client, calls } = clientWith([{ match: '/search-history/clear', body: ok() }]);
      expect(await client.usersSearchHistoryClear('123456')).toBe(true);
      expect(calls).toHaveLength(1);
      expectGet(calls[0], '/users/123456/search-history/clear');
    });

    test('rejects with IdMissingError before any request when no uid is known', async () => {
      const { client, calls } = clientWith([{ match: '/search-history/clear', body: ok() }]);
      await expect(client.usersSearchHistoryClear()).rejects.toBeInstanceOf(IdMissingError);
      expect(calls).toHaveLength(0);
    });

    test('returns false when the API does not answer `ok`', async () => {
      const { client, calls } = clientWith([{ match: '/search-history/clear', body: ok({ cleared: false }) }]);
      expect(await client.usersSearchHistoryClear(1)).toBe(false);
      expectGet(calls[0], '/users/1/search-history/clear');
    });
  });
});

describe('src/methods/tracks.ts', () => {
  /** The lyrics signature, recomputed independently from the sent timestamp. */
  function expectedSign(trackId: string, timeStamp: string): string {
    const numericId = Number.parseInt(trackId.split(':')![0]!, 10);
    return createHmac('sha256', DEFAULT_SIGN_KEY).update(`${numericId}${timeStamp}`, 'utf8').digest('base64');
  }

  test('tracksLyrics() signs the request and deserializes the lyrics', async () => {
    const body = {
      downloadUrl: 'https://lyrics.example/1.txt',
      lyricId: 1,
      externalLyricId: 'ext-1',
      writers: ['Writer One', 'Writer Two'],
      major: { id: 5, name: 'label', prettyName: 'Label' },
    };
    const { client, calls } = clientWith([{ match: '/tracks/123456/lyrics', body: ok(body) }]);
    const res = await client.tracksLyrics('123456');
    expect(calls).toHaveLength(1);
    const url = new URL(calls[0]!.url);
    expect(calls[0]!.method).toBe('GET');
    expect(`${url.origin}${url.pathname}`).toBe(`${base}/tracks/123456/lyrics`);
    expect(url.searchParams.get('format')).toBe('TEXT');
    const timeStamp = url.searchParams.get('timeStamp')!;
    expect(timeStamp).toMatch(/^\d{10}$/);
    expect(Math.abs(Number(timeStamp) - Date.now() / 1000)).toBeLessThan(60);
    expect(url.searchParams.get('sign')).toBe(expectedSign('123456', timeStamp));
    expect([...url.searchParams.keys()]).toEqual(['format', 'timeStamp', 'sign']);
    expect(res).toBeInstanceOf(TrackLyrics);
    expect(res!.downloadUrl).toBe('https://lyrics.example/1.txt');
    expect(res!.lyricId).toBe(1);
    expect(res!.externalLyricId).toBe('ext-1');
    expect(res!.writers).toEqual(['Writer One', 'Writer Two']);
    expect(res!.major).toBeInstanceOf(LyricsMajor);
    expect(res!.major!.prettyName).toBe('Label');
  });

  test('tracksLyrics(format) honours LRC and signs over the numeric part of a composite id', async () => {
    const { client, calls } = clientWith([{ match: '/tracks/1:2/lyrics', body: ok({ downloadUrl: 'u', lyricId: 2 }) }]);
    const res = await client.tracksLyrics('1:2', 'LRC');
    const url = new URL(calls[0]!.url);
    expect(`${url.origin}${url.pathname}`).toBe(`${base}/tracks/1:2/lyrics`);
    expect(url.searchParams.get('format')).toBe('LRC');
    const timeStamp = url.searchParams.get('timeStamp')!;
    expect(url.searchParams.get('sign')).toBe(expectedSign('1:2', timeStamp));
    expect(res).toBeInstanceOf(TrackLyrics);
    expect(res!.lyricId).toBe(2);
  });

  test('tracksSimilarEntities() deserializes the similar-entity items', async () => {
    await checkGet({
      name: 'tracksSimilarEntities',
      call: (c) => c.tracksSimilarEntities(99),
      path: '/tracks/99/similar-entities',
      body: {
        items: [
          { type: 'artist_item', data: { artist: { id: 1, name: 'Similar Artist' }, artists: [{ id: 2, name: 'Other' }] } },
          { type: 'album_item', data: { album: album(3, 'Similar Album') } },
        ],
      },
      model: AlbumSimilarEntities,
      check: (m) => {
        expect(m.items).toHaveLength(2);
        expect(m.items![0]!.type).toBe('artist_item');
        expect(m.items![0]!.data!.artist).toBeInstanceOf(Artist);
        expect(m.items![0]!.data!.artist!.name).toBe('Similar Artist');
        expect(m.items![0]!.data!.artists![0]!.name).toBe('Other');
        expect(m.items![1]!.type).toBe('album_item');
        expect(m.items![1]!.data!.album).toBeInstanceOf(Album);
        expect(m.items![1]!.data!.album!.title).toBe('Similar Album');
      },
    });
  });

  test('tracksFullInfo() deserializes the track and its related content', async () => {
    await checkGet({
      name: 'tracksFullInfo',
      call: (c) => c.tracksFullInfo(1),
      path: '/tracks/1/full-info',
      body: {
        track: track(1, 'Main Track'),
        similarTracks: [track(2, 'Similar')],
        alsoInAlbums: [track(1, 'Main Track')],
        aliases: ['Main Track (Radio Edit)'],
        artists: [{ id: 10, name: 'Artist Ten' }],
        otherVersions: { live: [track(3, 'Main Track (Live)')] },
      },
      model: TrackFullInfo,
      check: (m) => {
        expect(m.track).toBeInstanceOf(Track);
        expect(m.track!.title).toBe('Main Track');
        expect(m.similarTracks![0]).toBeInstanceOf(Track);
        expect(m.similarTracks![0]!.title).toBe('Similar');
        expect(m.alsoInAlbums![0]!.id).toBe(1);
        expect(m.aliases).toEqual(['Main Track (Radio Edit)']);
        expect(m.artists![0]).toBeInstanceOf(Artist);
        expect(m.otherVersions!.live![0]).toBeInstanceOf(Track);
        expect(m.otherVersions!.live![0]!.title).toBe('Main Track (Live)');
      },
    });
  });

  test('tracksTrailer() deserializes the trailer track', async () => {
    await checkGet({
      name: 'tracksTrailer',
      call: (c) => c.tracksTrailer(1),
      path: '/tracks/1/trailer',
      body: { title: 'Trailer', track: track(1, 'Main Track') },
      model: TrackTrailer,
      check: (m) => {
        expect(m.title).toBe('Trailer');
        expect(m.track).toBeInstanceOf(Track);
        expect(m.track!.id).toBe(1);
        expect(m.track!.title).toBe('Main Track');
      },
    });
  });

  test('trackSupplement() deserializes lyrics, videos and flags', async () => {
    await checkGet({
      name: 'trackSupplement',
      call: (c) => c.trackSupplement(1),
      path: '/tracks/1/supplement',
      body: {
        id: 5,
        radioIsAvailable: true,
        description: 'Supplement',
        lyrics: { id: 9, lyrics: 'la la', fullLyrics: 'la la la', hasRights: true, textLanguage: 'en' },
        videos: [{ provider: 'youtube', title: 'Video', providerVideoId: 'v1', cover: 'c' }],
      },
      model: Supplement,
      check: (m) => {
        expect(m.id).toBe(5);
        expect(m.radioIsAvailable).toBe(true);
        expect(m.description).toBe('Supplement');
        expect(m.lyrics).toBeInstanceOf(Lyrics);
        expect(m.lyrics!.fullLyrics).toBe('la la la');
        expect(m.lyrics!.id).toBe(9);
        expect(m.videos![0]!.provider).toBe('youtube');
        expect(m.videos![0]!.providerVideoId).toBe('v1');
      },
    });
  });

  test('afterTrack() sends the default context and reads shotEvent', async () => {
    const shot = {
      shotId: 'shot-1',
      order: 0,
      played: false,
      status: 'NEW',
      shotData: { shotText: 'Hello', coverUri: 'cover', mdsUrl: 'https://mds.example/a.mp3', shotType: { id: 't', title: 'T' } },
    };
    const { client, calls } = clientWith([{ match: '/after-track', body: ok({ shotEvent: { eventId: 'event-1', shots: [shot] } }) }]);
    const res = await client.afterTrack(2, '1:3', 1);
    expect(calls).toHaveLength(1);
    expectGet(calls[0], '/after-track', [
      ['from', 'mobile-landing-origin-default'],
      ['prevTrackId', '1'],
      ['nextTrackId', '2'],
      ['context', 'playlist'],
      ['contextItem', '1:3'],
      ['types', 'shot'],
    ]);
    expect(res).toBeInstanceOf(ShotEvent);
    expect(res!.eventId).toBe('event-1');
    expect(res!.shots![0]).toBeInstanceOf(Shot);
    expect(res!.shots![0]!.shotId).toBe('shot-1');
    expect(res!.shots![0]!.order).toBe(0);
    expect(res!.shots![0]!.shotData!.shotText).toBe('Hello');
  });

  test('afterTrack() omits prevTrackId and forwards custom context/types/from', async () => {
    const { client, calls } = clientWith([{ match: '/after-track', body: ok({ ad: { id: 'ad-1' } }) }]);
    const res = await client.afterTrack(2, 'owner:playlist', undefined, 'album', 'ad,shot', 'mobile-album-origin');
    expect(calls).toHaveLength(1);
    const url = new URL(calls[0]!.url);
    expect(`${url.origin}${url.pathname}`).toBe(`${base}/after-track`);
    expect([...url.searchParams.keys()]).toEqual(['from', 'nextTrackId', 'context', 'contextItem', 'types']);
    expect(url.search).toBe(
      `?${new URLSearchParams([
        ['from', 'mobile-album-origin'],
        ['nextTrackId', '2'],
        ['context', 'album'],
        ['contextItem', 'owner:playlist'],
        ['types', 'ad,shot'],
      ]).toString()}`,
    );
    expect(res).toBeNull();
  });
});
