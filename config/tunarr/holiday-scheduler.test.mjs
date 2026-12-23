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

test('Winter movies and episodes share a 10% airtime budget for each day', () => {
  const plan = buildDaytimeLineup(pool, '2026-12-23', 'Kids Holidays', 7, 3, winterPool);
  assert.deepEqual(plan.audit.duplicates, []);
  const programs = new Map(plan.programs.map(p => [p.uuid, p]));
  assert.deepEqual(auditWinterMix(plan.lineup, programs, plan.winterProgramIds, plan.startTime), plan.winterMix);
  for (const count of Object.values(plan.winterMix)) {
    assert.equal(count.coveredMs, count.dayMs);
    assert(count.winterMs > 0);
    assert(count.winterMs <= count.dayMs / 10);
  }
});

test('Christmas titles shared with Winter do not count as Winter additions', () => {
  const plan = buildDaytimeLineup(pool, '2026-12-23', 'Kids Holidays', 7, 3, [...pool, ...winterPool]);
  assert(plan.winterProgramIds.every(id => id.startsWith('winter-')));
  assert(Object.values(plan.winterMix).every(day => day.winterMs > 0));
  assert.deepEqual(plan.audit.duplicates, []);
});

test('missing or sparse Winter content cannot increase its share or force daytime repeats', () => {
  for (const winter of [[], [winterPool[0]], [{ ...winterPool[0], state: 'missing' }]]) {
    const plan = buildDaytimeLineup(pool, '2026-12-23', 'Kids Holidays', 7, 3, winter);
    assert.deepEqual(plan.audit.duplicates, []);
    for (const count of Object.values(plan.winterMix)) {
      assert(count.winterMs <= count.dayMs / 10);
    }
  }
});

test('the daily budget uses actual 23/25-hour days across DST', () => {
  for (const [date, hours] of [['2026-03-08', 23], ['2026-11-01', 25]]) {
    const plan = buildDaytimeLineup(pool, date, 'Kids Holidays', 2, 3, winterPool);
    assert.equal(plan.winterMix[date].dayMs, hours * 60 * minute);
    assert.deepEqual(plan.audit.duplicates, []);
    for (const count of Object.values(plan.winterMix)) assert(count.winterMs <= count.dayMs / 10);
  }
});

test('a Winter movie crossing midnight is charged to both days', () => {
  const programs = new Map([['winter', { uuid: 'winter', type: 'movie' }], ['christmas', { uuid: 'christmas', type: 'movie' }]]);
  const start = localHour('2026-12-23', 0);
  const mix = auditWinterMix([
    { id: 'christmas', duration: 23 * 60 * minute },
    { id: 'winter', duration: 120 * minute },
    { id: 'christmas', duration: 23 * 60 * minute },
  ], programs, ['winter'], start, 2);
  assert.equal(mix['2026-12-23'].winterMs, 60 * minute);
  assert.equal(mix['2026-12-24'].winterMs, 60 * minute);
  assert.equal(mix['2026-12-23'].coveredMs, 24 * 60 * minute);
  assert.equal(mix['2026-12-24'].coveredMs, 24 * 60 * minute);
  assert.throws(() => auditWinterMix([{ id: 'winter', duration: 145 * minute }], programs,
    ['winter'], start, 1), /10% of daily airtime/);
});

test('the movie-only channel has no daytime repeats and keeps the shared Winter airtime cap', () => {
  const movies = Array.from({ length: 19 }, (_, i) => ({ uuid: `movie-${i}`, type: 'movie',
    title: `Movie ${i}`, year: 2020, state: 'ok', duration: (85 + i * 3) * minute }));
  const winter = movies.slice(0, 3).map(p => ({ ...p, uuid: `winter-${p.uuid}`, title: `Winter ${p.title}` }));
  const plan = buildDaytimeLineup(movies, '2026-12-23', 'Holiday Movies', 7, 0, winter);
  assert(plan.programs.every(p => p.type === 'movie'));
  assert.deepEqual(plan.audit.duplicates, []);
  for (const day of Object.values(plan.winterMix)) assert(day.winterMs <= day.dayMs / 10);
});
