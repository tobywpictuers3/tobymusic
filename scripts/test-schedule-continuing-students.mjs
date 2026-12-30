import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const { outputFiles } = await build({
  stdin: { contents: "export * from './src/lib/scheduleEligibility'; export * from './src/lib/scheduleHistory';", resolveDir: process.cwd() },
  bundle: true, write: false, format: 'esm', platform: 'node',
  alias: { '@': './src' }, logLevel: 'silent',
  // Only the pure date rules are under test; skip the browser storage layer.
  plugins: [{ name: 'stub-storage', setup(b) {
    b.onResolve({ filter: /.*/ }, ({ importer }) => (/schoolYear\.ts$/.test(importer) ? { path: 'stub', namespace: 'stub' } : undefined));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'module.exports = {};', loader: 'js' }));
  } }],
  define: { 'import.meta.env': '{"DEV":false}' },
});
const { isStudentScheduledOnDate: on, isFixedSlotShownOnDate: shown, stampScheduleChanges: stamp } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`
);
const now = new Date('2026-12-30T12:00:00Z');

test('continuing per-lesson student stays on the fixed schedule', () => {
  const s = { startDate: '2025-09-01', paymentType: 'per_lesson' };
  assert.equal(on(s, '2027-01-05', now), true);
  assert.equal(on(s, '2027-08-31', now), true);
  assert.equal(on(s, '2027-09-01', now), false);
  assert.equal(on(s, '2025-08-31', now), false);
});
test('current-year and future joiners are unchanged', () => {
  assert.equal(on({ startDate: '2026-09-01' }, '2027-01-05', now), true);
  assert.equal(on({ startDate: '2027-01-04' }, '2027-01-03', now), false);
  assert.equal(on({ startDate: '2027-01-04' }, '2027-01-04', now), true);
});
test('end date and departure are respected', () => {
  assert.equal(on({ startDate: '2025-09-01', endDate: '2026-12-31' }, '2027-01-05', now), false);
  const left = { startDate: '2025-09-01', isActive: false, leftDate: '2026-11-01' };
  assert.equal(on(left, '2026-11-01', now), true);
  assert.equal(on(left, '2026-11-02', now), false);
  assert.equal(on({ startDate: '2025-09-01', isActive: false }, '2027-01-05', now), false);
});
test('a timetable change does not rewrite past weeks', () => {
  const t = { activatedAt: '2026-08-25T10:00:00Z' };
  assert.equal(shown(t, {}, '2026-12-22', now), false);
  assert.equal(shown(t, {}, '2026-12-28', now), true);
  assert.equal(shown(t, { since: '2026-12-29' }, '2026-12-28', now), false);
  assert.equal(shown(t, { since: '2026-12-29' }, '2026-12-29', now), true);
  assert.equal(shown({ activatedAt: '2026-12-29T10:00:00Z' }, {}, '2026-12-28', now), false);
  assert.equal(shown({}, { since: '2027-05-01' }, '2027-01-05', now), true);
});
test('only new or reassigned slots get a new date', () => {
  const old = { 2: { '08:45': { studentId: 'a', duration: 30 }, '09:15': { studentId: 'b', duration: 30, since: '2026-12-28' } } };
  const next = { 2: { '08:45': { studentId: 'a', duration: 30 }, '09:15': { studentId: 'b', duration: 30 }, '10:00': { studentId: 'a', duration: 30 } } };
  const out = stamp(old, next, now);
  assert.equal('since' in out[2]['08:45'], false);
  assert.equal(out[2]['09:15'].since, '2026-12-28');
  assert.equal(out[2]['10:00'].since, '2026-12-30');
  assert.equal(stamp(old, { 2: { '08:45': { studentId: 'b', duration: 30 } } }, now)[2]['08:45'].since, '2026-12-30');
});
