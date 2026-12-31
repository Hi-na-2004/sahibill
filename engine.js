/* SahiBill calculation engine. No network, no dependencies.
   Rates: UPPCL public notice of the approved LMV-1 schedule, FY 2026-27
   (UPERC order dated 2 July 2026), "tariff payable" column. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SahiBill = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const TARIFF = {
    urban:    { fixed: 110, slabs: [[150, 5.5], [300, 6], [Infinity, 6.5]] },
    rural:    { fixed: 90,  slabs: [[100, 3.35], [150, 3.85], [300, 5], [Infinity, 5.5]] },
    lifeline: { fixed: 50,  slabs: [[Infinity, 3]] }
  };
  const DUTY = 0.05;
  // Monthly fuel adjustment in percent, as reported for each billing month.
  const FPPAS = { '2026-08': -2.92, '2026-09': -7.93, '2026-10': -5.24, '2026-11': -9.17, '2026-12': -3.32 };

  const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100;
  const has = v => typeof v === 'number' && Number.isFinite(v);
  // Printed bills round differently, so ignore gaps under Rs 2 or 1%.
  const same = (a, b) => Math.abs(a - b) <= Math.max(2, Math.abs(b) * 0.01);

  function days(from, to) {
    return Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
  }
  // Assumption: slabs and fixed charge are spread over whole months.
  function monthsBetween(from, to) {
    return Math.max(1, Math.round(days(from, to) / 30));
  }

  function energy(units, plan, months) {
    let used = 0, total = 0;
    const lines = [];
    for (const [top, rate] of TARIFF[plan].slabs) {
      const limit = top * months;
      const n = Math.max(0, Math.min(units, limit) - used);
      if (n > 0) { lines.push({ units: n, rate, amount: r2(n * rate) }); total += n * rate; used += n; }
    }
    return { total: r2(total), lines };
  }

  function planFor(area, load, units, months) {
    return load <= 1 && units <= 100 * months ? 'lifeline' : area;
  }

  function compute({ area, load, units, months, fppas }) {
    const plan = planFor(area, load, units, months);
    const e = energy(units, plan, months);
    const fixed = r2(TARIFF[plan].fixed * load * months);
    const fuel = r2((e.total + fixed) * fppas / 100);
    const duty = r2((e.total + fixed + fuel) * DUTY);
    return { plan, energy: e.total, lines: e.lines, fixed, fuel, duty,
             current: r2(e.total + fixed + fuel + duty) };
  }

  /* bill: area, load, from, to, prev, curr, units, fppas, status ('ok'|'unread'|'faulty'),
     energy, fixed, fuel, duty, arrears, surcharge, total, avgUnits, avgAmount */
  function audit(bill) {
    const months = monthsBetween(bill.from, bill.to);
    const meterUnits = has(bill.prev) && has(bill.curr) ? r2(bill.curr - bill.prev) : null;
    const trustMeter = bill.status === 'ok' && meterUnits !== null && meterUnits >= 0;
    const units = trustMeter ? meterUnits : bill.units;
    const should = compute({ ...bill, units, months });
    const issues = [];
    const add = (code, data = {}, level = 'error') => issues.push({ code, level, ...data });

    if (bill.status === 'ok' && meterUnits !== null && meterUnits < 0) add('READING_BACKWARD', { prev: bill.prev, curr: bill.curr });
    else if (trustMeter && Math.abs(meterUnits - bill.units) > 0.5) add('UNITS', { meter: meterUnits, billed: bill.units });

    // Judge the rate on the units that were billed, so one mistake is not reported twice.
    const atBilled = compute({ ...bill, units: bill.units, months });
    if (has(bill.energy) && !same(bill.energy, atBilled.energy)) {
      const other = bill.area === 'rural' ? 'urban' : 'rural';
      const test = (plan, m) => same(bill.energy, energy(bill.units, plan, m).total);
      const cause =
        months > 1 && test(atBilled.plan, 1) ? 'SLAB_ONE_MONTH' :
        months > 1 && test(bill.area, 1) ? 'SLAB_ONE_MONTH' :
        atBilled.plan === 'lifeline' && test(bill.area, months) ? 'LIFELINE_MISSED' :
        test(other, months) ? 'WRONG_AREA' : 'ENERGY';
      add(cause, { billed: bill.energy, expected: atBilled.energy, months });
    }
    if (has(bill.fixed) && !same(bill.fixed, atBilled.fixed)) {
      const kw = r2(bill.fixed / (TARIFF[atBilled.plan].fixed * months));
      add('FIXED', { billed: bill.fixed, expected: atBilled.fixed, impliedLoad: kw, load: bill.load });
    }
    // Fuel and duty are checked on the printed base, again to avoid double counting.
    const e = has(bill.energy) ? bill.energy : atBilled.energy;
    const f = has(bill.fixed) ? bill.fixed : atBilled.fixed;
    const fuelOnBase = r2((e + f) * bill.fppas / 100);
    if (has(bill.fuel) && !same(bill.fuel, fuelOnBase)) add('FUEL', { billed: bill.fuel, expected: fuelOnBase });
    const g = has(bill.fuel) ? bill.fuel : fuelOnBase;
    const dutyOnBase = r2((e + f + g) * DUTY);
    if (has(bill.duty) && !same(bill.duty, dutyOnBase)) add('DUTY', { billed: bill.duty, expected: dutyOnBase });

    const extras = (bill.arrears || 0) + (bill.surcharge || 0);
    const d = has(bill.duty) ? bill.duty : dutyOnBase;
    const printedSum = r2(e + f + g + d + extras);
    if (has(bill.total) && !same(bill.total, printedSum)) add('SUM', { billed: bill.total, expected: printedSum });

    if (bill.status !== 'ok') add('ESTIMATED', { status: bill.status }, 'warn');
    if (has(bill.avgUnits) && bill.avgUnits > 0 && units / months > bill.avgUnits * 2)
      add('SPIKE', { perMonth: r2(units / months), average: bill.avgUnits }, 'warn');
    if (bill.arrears > 0) add('ARREARS', { amount: bill.arrears }, 'warn');

    const expectedTotal = r2(should.current + extras);
    const difference = has(bill.total) ? r2(bill.total - expectedTotal) : 0;
    const errors = issues.filter(i => i.level === 'error').length;
    return {
      months, days: days(bill.from, bill.to), units, meterUnits, should, expectedTotal, difference, issues,
      verdict: errors ? (difference > 0 ? 'over' : 'mismatch') : issues.length ? 'check' : 'ok',
      // Supply Code 6.5(b): lesser of the claim and the six-month monthly average (for each month billed).
      protest: has(bill.avgAmount) && bill.avgAmount > 0 && has(bill.total) ? Math.min(bill.total, r2(bill.avgAmount * months)) : null
    };
  }

  return { TARIFF, FPPAS, DUTY, compute, energy, audit, monthsBetween, r2 };
});
