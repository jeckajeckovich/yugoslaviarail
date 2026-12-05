import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadTimetable, normalizeStationIdentity } from '../timetable-loader.mjs';

test('separates stations 65 km apart even across provisional and GTFS sources', () => {
  const train = (stop) => ({ from: 'fixture', origin: 'Vitkovac', destination: 'Niš', stops: [
    { station: 'Vitkovac', ...stop }, { station: 'Niš' }
  ], source_details: { url: 'example' } });
  const nis = normalizeStationIdentity(train({ gtfs_stop_id: '7200690' }));
  const kraljevo = normalizeStationIdentity(train({ longitude: 20.7905 }));
  assert.equal(nis.origin, 'Vitkovac (Niš)');
  assert.equal(kraljevo.origin, 'Vitkovac (Kraljevo)');
  assert.notEqual(nis.stops[0].station, kraljevo.stops[0].station);
  assert.deepEqual(nis.source_details, { url: 'example' });
});

test('loads all timetable requests with the module base and uses only surviving real data', async () => {
  const calls = [];
  const data = await loadTimetable(['data/manual/dated.json'], (url) => {
    calls.push(url.pathname);
    const ok = url.pathname.endsWith('/dated.json');
    return Promise.resolve({ ok, status: ok ? 200 : 503, json: () => ({ services: [{ stops: [] }] }) });
  });
  assert.ok(calls.every((path) => path.includes('/v2-preview/data/')));
  assert.equal(data.incomplete, true);
  assert.deepEqual(data.base, []);
  assert.deepEqual(data.calendar, []);
  assert.equal(data.manual[0].length, 1);
});
