import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSameDayRides, sameDayFrom } from '../same-day-return.mjs';

const trip = (id, ...stops) => ({ service: { service_id: id }, stops: stops.map(([station, time, flags = {}]) => ({
  station, departureMinutes: time, arrivalMinutes: time, canBoard: true, canLeave: true, ...flags
})) });
const options = { maxTransfers: 1, maxMinutes: 240, transferBuffer: () => 10 };

test('uses earliest arrival and latest feasible return, not latest arrival at home or shortest outbound', () => {
  const rides = buildSameDayRides([
    trip('early', ['Origin',480], ['City',560]),
    trip('quick', ['Origin',540], ['City',580]),
    trip('slow return', ['City',1050], ['Origin',1190]),
    trip('latest', ['City',1100], ['Origin',1160]),
    trip('overnight', ['City',1390], ['Origin',1440])
  ]);
  const pair = sameDayFrom(rides, 'Origin', options).get('City');
  assert.equal(pair.outbound.segments[0].service.service_id, 'early');
  assert.equal(pair.returnTrip.segments[0].service.service_id, 'latest');
  assert.equal(pair.visitMinutes, 540);
});

test('rejects missed connections, wrong return station and too-short dwell; honors both leg caps', () => {
  const rides = buildSameDayRides([
    trip('out', ['Origin',500], ['City',600]),
    trip('wrong place', ['City',1140], ['Other origin',1200]),
    trip('too tight', ['City',1100], ['Transfer',1160]),
    trip('missed', ['Transfer',1168], ['Origin',1200]),
    trip('valid', ['City',1000], ['Transfer',1060]),
    trip('home', ['Transfer',1075], ['Origin',1140]),
    trip('limited', ['City',1200], ['Origin',1439]),
    trip('not boardable', ['City',1300,{canBoard:false}], ['Origin',1375])
  ]);
  const get = (more) => sameDayFrom(rides, 'Origin', {...options, maxMinutes: 180, ...more}).get('City');
  assert.deepEqual(get().returnTrip.segments.map(s => s.service.service_id), ['valid', 'home']);
  assert.equal(get({maxTransfers: 0}), undefined);
  assert.equal(get({minimumVisitMinutes: 401}), undefined);
});

test('continued passenger train does not require an interchange at an intermediate stopped station', () => {
  const rides = buildSameDayRides([
    trip('out', ['Origin',500], ['Private',520,{canLeave:false,canBoard:false}], ['City',540]),
    trip('back', ['City',600], ['Private',620,{canLeave:false,canBoard:false}], ['Origin',640])
  ]);
  const pairs = sameDayFrom(rides, 'Origin', {...options, maxTransfers: 0});
  assert.equal(pairs.get('City').outbound.transfers, 0);
  assert.equal(pairs.has('Private'), false);
});
