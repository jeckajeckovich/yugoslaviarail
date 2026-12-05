import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeRouteLink, parseRouteLink } from '../route-link.mjs';

const base = 'https://jugorail.jeckovich.uk/';
test('round trips canonical station names, day and international scope', () => {
  const route = { from: 'Bačka Topola', to: 'Niš', date: '2027-02-28', international: true };
  const url = makeRouteLink(base + 'v2-preview/?v=old#map', route);
  assert.equal(new URL(url).pathname, '/');
  assert.equal(new URL(url).hash, '');
  assert.equal(new URL(url).searchParams.get('v'), null);
  assert.deepEqual(parseRouteLink(url), route);
});

test('invalid calendar days, duplicates and malformed scope are ignored', () => {
  for (const suffix of [
    '?from=A&to=B&date=2027-02-29', '?from=A&to=B&date=2027-03-04&intl=true',
    '?from=A&from=B&to=C&date=2027-03-04', '?from=A&to=A&date=2027-03-04',
    '?from=A&to=B', '?from=%09A&to=B&date=2027-03-04'
  ]) assert.equal(parseRouteLink(base + suffix), null);
  assert.equal(makeRouteLink(base, { from: 'A', to: 'B', date: '2027-02-29' }), null);
});
