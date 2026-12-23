import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
const text = readFileSync(new URL('../../kubernetes/argocd/main-cluster/manifests/plex/plex-collections.configmap.yaml', import.meta.url), 'utf8');
const code = text.split('  reconcile.mjs: |\n')[1].split('\n  collections.json: |')[0]
  .split('\n').map(l => l.startsWith('    ') ? l.slice(4) : l).join('\n');
const { planUpdates } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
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
