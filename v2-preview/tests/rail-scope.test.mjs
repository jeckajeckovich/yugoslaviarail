import test from 'node:test';
import assert from 'node:assert/strict';
import { includedInRailScope } from '../rail-scope.mjs';
const regional = { includeInternational: true, countries: new Set(['Serbia', 'Hungary', 'Montenegro', 'Bosnia and Herzegovina', 'Croatia', 'Slovenia']) };
const domestic = { includeInternational: false, countries: new Set(['Serbia']) };
const fits = (origin, destination, codes, scope = regional) => includedInRailScope({ origin, destination }, new Set(codes), scope);
test('Hungary stops at Szeged in both directions without losing Serbian connections', () => {
  assert.ok(fits('Subotica','Szeged',['Serbia','Hungary']));
  assert.ok(fits('Szeged','Subotica',['Hungary','Serbia']));
  assert.ok(!fits('Szeged','Subotica',['Hungary','Serbia'],domestic));
  assert.ok(!fits('Szeged','Budapest-Nyugati',['Hungary']));
  assert.ok(fits('Beograd centar','Subotica',['Serbia'],domestic));
});
test('Bosnia scope does not confuse the domestic Zvornik with Zvornik Novi', () => {
  assert.ok(fits('Beograd centar','Zvornik',['Serbia'],domestic));
  assert.ok(fits('Beograd centar','Zvornik Novi',['Serbia','Bosnia and Herzegovina']));
  assert.ok(!fits('Mostar','Sarajevo',['Bosnia and Herzegovina']));
  assert.ok(!fits('Sarajevo','Ploče',['Bosnia and Herzegovina','Croatia']));
});
test('Other previously supported routes remain in scope', () => {
  assert.ok(fits('Beograd centar','Bar',['Serbia','Montenegro']));
  assert.ok(fits('Bar','Podgorica',['Montenegro']));
  assert.ok(fits('Zagreb GK','Ljubljana',['Croatia','Slovenia']));
});
