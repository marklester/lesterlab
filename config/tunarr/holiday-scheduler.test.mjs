import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const manifest = readFileSync(new URL('../../kubernetes/argocd/main-cluster/manifests/tunarr/tunarr-holidays.configmap.yaml', import.meta.url), 'utf8');
const moduleText = manifest.split('  daytime.mjs: |\n')[1].split('\n  kids.json: |')[0]
  .split('\n').map(line => line.startsWith('    ') ? line.slice(4) : line).join('\n');
const { buildDaytimeLineup, auditDaytime, auditWinterMix, localHour, addDays } = await import(
  `data:text/javascript;base64,${Buffer.from(moduleText).toString('base64')}`);
const minute = 60000;
const pool = [
  ...Array.from({ length: 15 }, (_, i) => ({ uuid: `episode-${i}`, type: 'episode', title: `Episode ${i}`,
    state: 'ok', duration: 20 * minute, show: { title: `Show ${i % 5}` }, seasonNumber: 1, episodeNumber: i + 1 })),
  ...Array.from({ length: 8 }, (_, i) => ({ uuid: `movie-${i}`, type: 'movie', title: `Movie ${i}`,
    state: 'ok', year: 2020, duration: 100 * minute })),
];

test('a small kids pool fills a week without repeating daytime movies or episodes', () => {
  const plan = buildDaytimeLineup(pool, '2026-12-23', 'Kids Holidays');
  assert.deepEqual(plan.audit.duplicates, []);
  assert(plan.duration >= 7 * 24 * 60 * minute);
  assert(plan.lineup.every(e => e.type === 'content' && e.duration > 0));
  assert.equal(new Set(plan.lineup.map(e => e.id).filter(id => id.startsWith('movie-'))).size, 8);
  assert.deepEqual(plan, buildDaytimeLineup(pool, '2026-12-23', 'Kids Holidays'));
});

test('daytime protection follows Eastern wall time over both DST changes', () => {
  for (const date of ['2026-03-07', '2026-10-31']) {
    const plan = buildDaytimeLineup(pool, date, 'Kids Holidays');
    assert.deepEqual(plan.audit.duplicates, []);
    assert(plan.duration >= localHour(addDays(date, 7), 0) - localHour(date, 0));
  }
  assert.equal(new Date(localHour('2026-03-08', 7)).toISOString(), '2026-03-08T11:00:00.000Z');
  assert.equal(new Date(localHour('2026-11-01', 7)).toISOString(), '2026-11-01T12:00:00.000Z');
});

test('a movie beginning before 7 a.m. counts if it overlaps the viewing window', () => {
  const programs = new Map([['a', { uuid: 'a', type: 'movie', title: 'A', year: 2020 }]]);
  const audit = auditDaytime([
    { type: 'content', id: 'a', duration: 60 * minute },
    { type: 'content', id: 'a', duration: 60 * minute },
  ], programs, localHour('2026-12-23', 7) - 30 * minute, 1);
  assert.deepEqual(audit.duplicates, [{ date: '2026-12-23', title: 'A' }]);
});

test('unavailable content is excluded and sparse seasons report unavoidable repeats', () => {
  const plan = buildDaytimeLineup([pool[0], { ...pool[1], state: 'missing' }], '2026-11-23', 'Kids Holidays', 1);
  assert(plan.audit.duplicates.length > 0);
  assert(plan.lineup.every(p => p.id === pool[0].uuid));
});

const winterPool = pool.map(p => ({ ...p, uuid: `winter-${p.uuid}`, title: `Winter ${p.title}` }));

test('Winter stays at one in five selections for movies and episodes separately', () => {
  const plan = buildDaytimeLineup(pool, '2026-12-23', 'Kids Holidays', 7, 3, winterPool);
  assert.deepEqual(plan.audit.duplicates, []);
  const programs = new Map(plan.programs.map(p => [p.uuid, p]));
  const counters = { episode: { total: 0, winter: 0 }, movie: { total: 0, winter: 0 } };
  for (const entry of plan.lineup) {
    const p = programs.get(entry.id);
    const count = counters[p.type];
    count.total++;
    if (p.uuid.startsWith('winter-')) count.winter++;
    assert.equal(count.winter, Math.floor(count.total / 5));
  }
  assert.deepEqual(auditWinterMix(plan.lineup, programs, plan.winterProgramIds), plan.winterMix);
});

test('Christmas titles shared with Winter do not count as Winter additions', () => {
  const plan = buildDaytimeLineup(pool, '2026-12-23', 'Kids Holidays', 7, 3, [...pool, ...winterPool]);
  assert(plan.winterProgramIds.every(id => id.startsWith('winter-')));
  assert(plan.winterMix.episode.winter > 0);
  assert(plan.winterMix.movie.winter > 0);
  assert.deepEqual(plan.audit.duplicates, []);
});

test('missing or sparse Winter content cannot increase its share or force daytime repeats', () => {
  for (const winter of [[], [winterPool[0]], [{ ...winterPool[0], state: 'missing' }]]) {
    const plan = buildDaytimeLineup(pool, '2026-12-23', 'Kids Holidays', 7, 3, winter);
    assert.deepEqual(plan.audit.duplicates, []);
    for (const count of Object.values(plan.winterMix)) {
      assert(count.winter <= Math.floor(count.total / 5));
    }
  }
});
