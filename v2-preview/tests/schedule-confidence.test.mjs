import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { journeyConfidence, legConfidence } from '../schedule-confidence.mjs';

const south = { service: { train_number: 'Re 2903', service_calendar_id: 'example' },
  from: 'Beograd centar', to: 'Niš', departure: '07:30', arrival: '14:08', absoluteDepartureMinutes: 450 };

test('the Sunday screenshot journey has a checked southern leg only for the matching date and times', () => {
  assert.equal(legConfidence(south, '2026-12-06'), 'operator');
  assert.equal(legConfidence({ ...south, arrival: '14:09' }, '2026-12-06'), 'stored');
  assert.equal(legConfidence({ ...south, absoluteDepartureMinutes: 1890 }, '2026-12-06'), 'stored');
  assert.equal(legConfidence(south, '2026-12-07'), 'stored');
});

test('an infrastructure timetable connection is never shown as fully verified', () => {
  const planned = { ...south, service: { source: 'infrastructure_timetable',
    operating_from: '2026-12-13', operating_until: '2027-02-28' } };
  assert.equal(journeyConfidence([planned, south], '2027-02-28'), 'planned');
  assert.equal(legConfidence(planned, '2027-03-01'), 'unchecked');
});
