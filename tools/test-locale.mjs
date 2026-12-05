import test from 'node:test';
import assert from 'node:assert/strict';
import { getLanguage, setLanguage, t } from '../v2-preview/locale.mjs';

test('coverage translates both dates and keeps planned status distinct', () => {
  assert.equal(t('Base timetable through Saturday, 2026-12-12. Selected Serbian routes have provisional times through 2027-02-28.', 'sr-Latn'),
    'Osnovni red vožnje važi do 12. 12. 2026. Za pojedine pravce u Srbiji postoje nepotvrđeni polasci do 28. 2. 2027.');
  assert.equal(t(' 2026-12-13, 2026-12-14', 'sr-Latn'), ' 13. 12. 2026., 14. 12. 2026.');
  assert.equal(t('2026-12-13 – 2027-02-28', 'sr-Latn'), '13. 12. 2026. – 28. 2. 2027.');
  assert.equal(t('Sunday, 2027-02-28 · Scheduled times only; no live updates.', 'sr-Latn'),
    'nedelja, 28. 2. 2027. · Prikazano je planirano vreme, bez podataka uživo.');
  assert.match(t('No matching timetable data for this route and date. That does not mean trains are cancelled.', 'sr-Latn'), /To ne znači da su vozovi otkazani/);
});

test('same-day and split overnight timeline fragments translate without changing clocks', () => {
  const sr = phrase => t(phrase, 'sr-Latn');
  assert.equal(sr('06:52 arrival → 07:03 departure · Train 2121'), '06:52 dolazak → 07:03 polazak · voz 2121');
  assert.equal(sr(' arrival → 05:13 '), ' dolazak → 05:13 ');
  assert.equal(sr(' departure · Train number not listed'), ' polazak · voz broj nije naveden');
  assert.equal(sr('+1 day'), '+1 dan');
  assert.equal(sr('Change at Beograd centar · 11 min wait'), 'Presedanje: Beograd centar · čekanje: 11 min');
});

test('switch locales without changing train identifiers and canonical station names', () => {
  assert.ok(setLanguage('sr-Latn'));
  assert.equal(getLanguage(), 'sr-Latn');
  assert.equal(t('Bačka Topola → Valjevo'), 'Bačka Topola → Valjevo');
  assert.equal(t('Petrovaradin · 1h 25m · 2 transfers'), 'Petrovaradin · 1 sat 25 min · 2 presedanja');
  assert.equal(t('Train 2121'), 'Voz 2121');
  assert.equal(setLanguage('invalid'), false);
  assert.ok(setLanguage('en'));
  assert.equal(t('06:52 arrival → 07:03 departure · Train 2121'), '06:52 arrival → 07:03 departure · Train 2121');
});
