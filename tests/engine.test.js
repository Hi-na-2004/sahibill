const test = require('node:test');
const assert = require('node:assert/strict');
const { energy, compute, audit, FPPAS } = require('../engine.js');

const base = { area: 'urban', load: 2, from: '2026-11-01', to: '2026-12-01', prev: 1000, curr: 1250,
  units: 250, fppas: 0, status: 'ok', arrears: 0, surcharge: 0 };
// Fill the printed lines with correct amounts, then override some of them.
function bill(over = {}, printed = {}) {
  const b = { ...base, ...over };
  const months = Math.max(1, Math.round((Date.parse(b.to) - Date.parse(b.from)) / 86400000 / 30));
  const c = compute({ ...b, months });
  const p = { energy: c.energy, fixed: c.fixed, fuel: c.fuel, duty: c.duty, ...printed };
  if (p.total === undefined) p.total = p.energy + p.fixed + p.fuel + p.duty + b.arrears + b.surcharge;
  return { ...b, ...p };
}
const codes = r => r.issues.map(i => i.code);

test('urban 250 units: 150 x 5.50 + 100 x 6.00', () => assert.equal(energy(250, 'urban', 1).total, 1425));
test('urban 400 units reaches the top slab', () => assert.equal(energy(400, 'urban', 1).total, 825 + 900 + 650));
test('rural 350 units crosses all four slabs', () => assert.equal(energy(350, 'rural', 1).total, 335 + 192.5 + 750 + 275));
test('slab limits double for two months', () => assert.equal(energy(300, 'urban', 2).total, 1650));
test('250 units, 2 kW, no fuel adjustment: 1645 + 5% duty', () =>
  assert.equal(compute({ area: 'urban', load: 2, units: 250, months: 1, fppas: 0 }).current, 1727.25));
test('December fuel credit is applied to energy plus fixed', () =>
  assert.equal(compute({ area: 'urban', load: 2, units: 250, months: 1, fppas: FPPAS['2026-12'] }).fuel, -54.61));
test('lifeline: 1 kW and 100 units qualifies, 101 does not', () => {
  assert.equal(compute({ area: 'urban', load: 1, units: 100, months: 1, fppas: 0 }).plan, 'lifeline');
  assert.equal(compute({ area: 'urban', load: 1, units: 101, months: 1, fppas: 0 }).plan, 'urban');
});
test('a correct bill has no issues', () => {
  const r = audit(bill());
  assert.equal(r.verdict, 'ok'); assert.deepEqual(codes(r), []); assert.equal(r.difference, 0);
});
test('billed units above the meter difference', () => {
  const r = audit(bill({ units: 520 }));
  assert.deepEqual(codes(r), ['UNITS']); assert.equal(r.verdict, 'over'); assert.ok(r.difference > 0);
});
test('two months billed with one month of slabs', () => {
  const wrong = energy(400, 'rural', 1).total;
  const r = audit(bill({ area: 'rural', from: '2026-10-01', to: '2026-12-01', curr: 1400, units: 400 }, { energy: wrong }));
  assert.ok(codes(r).includes('SLAB_ONE_MONTH')); assert.equal(r.months, 2);
});
test('rural home billed at urban rate', () => {
  const r = audit(bill({ area: 'rural' }, { energy: energy(250, 'urban', 1).total }));
  assert.ok(codes(r).includes('WRONG_AREA'));
});
test('lifeline home billed at the normal rate', () => {
  const r = audit(bill({ load: 1, curr: 1080, units: 80 }, { energy: energy(80, 'urban', 1).total }));
  assert.ok(codes(r).includes('LIFELINE_MISSED'));
});
test('fixed charge for a higher load', () => {
  const r = audit(bill({}, { fixed: 440 }));
  const i = r.issues.find(x => x.code === 'FIXED'); assert.equal(i.impliedLoad, 4);
});
test('wrong duty, wrong fuel line and wrong total', () => {
  assert.ok(codes(audit(bill({}, { duty: 164.5 }))).includes('DUTY'));
  assert.ok(codes(audit(bill({ fppas: -3.32 }, { fuel: 54.61 }))).includes('FUEL'));
  assert.ok(codes(audit(bill({}, { total: 2500 }))).includes('SUM'));
});
test('estimated reading and arrears are warnings, not errors', () => {
  const r = audit(bill({ status: 'unread', arrears: 500 }));
  assert.equal(r.verdict, 'check'); assert.deepEqual(codes(r), ['ESTIMATED', 'ARREARS']);
});
test('current reading below previous reading', () =>
  assert.ok(codes(audit(bill({ curr: 900 }))).includes('READING_BACKWARD')));
test('usage spike against the six-month average', () =>
  assert.ok(codes(audit(bill({ avgUnits: 100 }))).includes('SPIKE')));
test('protest amount is the lesser of claim and average', () => {
  assert.equal(audit(bill({ avgAmount: 900 })).protest, 900);
  assert.equal(audit(bill({ avgAmount: 9000 })).protest, 1727.25);
});
