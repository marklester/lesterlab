import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
const text = readFileSync(new URL('../../kubernetes/argocd/main-cluster/manifests/plex/plex-collections.configmap.yaml', import.meta.url), 'utf8');
const code = text.split('  reconcile.mjs: |\n')[1].split('\n  collections.json: |')[0]
  .split('\n').map(l => l.startsWith('    ') ? l.slice(4) : l).join('\n');
const { planUpdates, main: reconcile } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
const desired = [{ title: 'Klaus', guids: ['tmdb://508965'], collections: ['Christmas', 'Winter'] }];
const movie = { type: 'movie', ratingKey: '123', title: 'Klaus', Guid: [{ id: 'tmdb://508965' }],
  Media: [{ Part: [{}] }], Collection: [{ tag: 'Kids Movies' }] };

test('imports get both requested tags without losing existing collections', () => {
  assert.deepEqual(planUpdates([movie], desired), { updates: [{ id: '123', title: 'Klaus',
    tags: ['Kids Movies', 'Christmas', 'Winter'] }], pending: [] });
});
test('repeat runs are idempotent and deleted or downloading files stay pending', () => {
  assert.equal(planUpdates([{ ...movie, Collection: ['Kids Movies', 'Christmas', 'Winter'].map(tag => ({ tag })) }], desired).updates.length, 0);
  for (const movies of [[], [{ ...movie, Media: [{ deletedAt: 1, Part: [{}] }] }], [{ ...movie, Media: [] }]]) {
    assert.deepEqual(planUpdates(movies, desired), { updates: [], pending: ['Klaus'] });
  }
});
test('a similarly named movie with different identifiers is not modified', () => {
  assert.equal(planUpdates([{ ...movie, Guid: [{ id: 'tmdb://other' }] }], desired).updates.length, 0);
});
test('the deployed collection list matches the repository membership records', () => {
  const deployed = JSON.parse(text.split('  collections.json: |\n')[1].split('\n')
    .map(l => l.startsWith('    ') ? l.slice(4) : l).join('\n'));
  const expected = new Map();
  for (const name of ['christmas.json', 'winter-movies.json']) {
    const list = JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'));
    for (const m of list.members) {
      const key = m.guids.find(g => g.startsWith('tmdb://'));
      if (!expected.has(key)) expected.set(key, { ...m, collections: [] });
      expected.get(key).collections.push(list.collection);
    }
  }
  assert.deepEqual(deployed, [...expected.values()]);
});

test('the entry point runs through a projected ConfigMap symlink', async () => {
  const { mkdtempSync, writeFileSync, symlinkSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { spawnSync } = await import('node:child_process');
  const directory = mkdtempSync(join(tmpdir(), 'plex-collections-'));
  try {
    const actual = join(directory, 'actual.mjs'), projected = join(directory, 'reconcile.mjs');
    writeFileSync(actual, code);
    symlinkSync(actual, projected);
    for (const flags of [[], ['--preserve-symlinks-main']]) {
      const result = spawnSync(process.execPath, [...flags, projected, '--plan'], { encoding: 'utf8',
        env: { ...process.env, COLLECTIONS_FILE: join(directory, 'not-present.json') } });
      assert.equal(result.status, 1);
      assert.match(result.stderr, /not-present\.json/);
    }
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('reconciliation requests full collection tags and syncs metadata without duplicate writes', async () => {
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const directory = mkdtempSync(join(tmpdir(), 'plex-collections-api-'));
  const names = ['COLLECTIONS_FILE', 'PLEX_PREFERENCES', 'PLEX_URL', 'TUNARR_URL'];
  const previous = Object.fromEntries(names.map(k => [k, process.env[k]]));
  const originalFetch = globalThis.fetch;
  const requests = [];
  try {
    process.env.COLLECTIONS_FILE = join(directory, 'collections.json');
    process.env.PLEX_PREFERENCES = join(directory, 'Preferences.xml');
    process.env.PLEX_URL = 'http://plex.test';
    process.env.TUNARR_URL = 'http://tunarr.test';
    writeFileSync(process.env.COLLECTIONS_FILE, JSON.stringify(desired));
    writeFileSync(process.env.PLEX_PREFERENCES, '<Preferences PlexOnlineToken="test-credential"/>');
    globalThis.fetch = async (url, options) => {
      requests.push([url, options.method]);
      if (url.startsWith('http://plex.test')) {
        assert.equal(options.method, 'GET');
        if (new URL(url).pathname === '/library/sections/1/all') {
          return new Response(JSON.stringify({ MediaContainer: { Metadata: [movie] } }));
        }
        assert.equal(new URL(url).pathname, '/library/metadata/123');
        assert.equal(new URL(url).searchParams.get('tagLimit'), '100');
        return new Response(JSON.stringify({ MediaContainer: { Metadata: [{ ...movie,
          Collection: ['Kids Movies', 'Christmas', 'Winter'].map(tag => ({ tag })) }] } }));
      }
      if (url === 'http://tunarr.test/api/media-sources') {
        assert.equal(options.method, 'GET');
        return new Response(JSON.stringify([{ id: 'source', name: 'Plex In Cluster',
          libraries: [{ id: 'movies', name: 'Movies', enabled: true }] }]));
      }
      if (url.endsWith('/libraries/movies/scan')) {
        assert.equal(options.method, 'POST');
        return new Response('', { status: 202 });
      }
      if (url.endsWith('/source/movies/status')) {
        assert.equal(options.method, 'GET');
        return new Response(JSON.stringify({ state: 'not_scanning' }));
      }
      assert.equal(url, 'http://tunarr.test/api/tasks/SyncCollectionsTask/run?background=false');
      assert.equal(options.method, 'POST');
      return new Response('');
    };
    const plan = await reconcile();
    assert.equal(plan.updates.length, 0);
    assert.equal(requests.length, 6);
  } finally {
    globalThis.fetch = originalFetch;
    for (const name of names) {
      if (previous[name] === undefined) delete process.env[name]; else process.env[name] = previous[name];
    }
    rmSync(directory, { recursive: true, force: true });
  }
});
