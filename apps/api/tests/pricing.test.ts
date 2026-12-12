// Customer pricing by time of day (shared by the API and the website). Money in paise.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { fromPricePerHour, quoteBooking, slotAt } from '@elite/shared';

const MON = 1;
const SAT = 6;
const SUN = 0;
const h = (hours: number) => hours * 60;
const BASE = 60_000; // Rs 600

describe('time-of-day pricing', () => {
  test('slots: morning before 12, afternoon 12-17, evening from 17; weekend all day', () => {
    assert.equal(slotAt(MON, h(11) + 30), 'morning');
    assert.equal(slotAt(MON, h(12)), 'afternoon');
    assert.equal(slotAt(MON, h(16) + 30), 'afternoon');
    assert.equal(slotAt(MON, h(17)), 'evening');
    assert.equal(slotAt(SAT, h(9)), 'weekend');
    assert.equal(slotAt(SUN, h(20)), 'weekend');
  });

  test('a weekday booking across slots is charged per half hour at each slot rate', () => {
    const prices = { morning: 50_000, afternoon: 60_000, evening: 80_000 };
    const q = quoteBooking(prices, BASE, MON, h(11), h(2)); // 11:00-13:00
    assert.equal(q.amountPaise, 50_000 + 60_000);
    assert.deepEqual(q.lines.map((l) => l.label), ['1 hr morning', '1 hr afternoon']);
    const late = quoteBooking(prices, BASE, MON, h(16) + 30, 90); // 16:30-18:00
    assert.equal(late.amountPaise, 30_000 + 80_000);
  });

  test('weekend rate all day; missing slot prices fall back to the base price', () => {
    assert.equal(quoteBooking({ weekend: 90_000 }, BASE, SAT, h(10), h(1)).amountPaise, 90_000);
    assert.equal(quoteBooking({}, BASE, SUN, h(10), h(1)).amountPaise, BASE, 'no weekend price: base');
    assert.equal(quoteBooking({ morning: 50_000 }, BASE, MON, h(18), h(2)).amountPaise, 2 * BASE, 'no evening price: base');
  });

  test('packages: the customer pays the cheapest of hourly, half day and full day', () => {
    const prices = { morning: 60_000, afternoon: 60_000, evening: 60_000, half_day: 200_000, full_day: 380_000 };
    const four = quoteBooking(prices, BASE, MON, h(9), h(4));
    assert.equal(four.plan, 'half_day');
    assert.equal(four.amountPaise, 200_000);
    const six = quoteBooking(prices, BASE, MON, h(9), h(6));
    assert.equal(six.plan, 'half_day');
    assert.equal(six.amountPaise, 200_000 + 2 * 60_000);
    assert.deepEqual(six.lines.map((l) => l.label), ['Half day (4 hr)', '2 hr afternoon extra']);
    const eight = quoteBooking(prices, BASE, MON, h(9), h(8));
    assert.equal(eight.plan, 'full_day');
    assert.equal(eight.amountPaise, 380_000);
    // A package that costs more than paying by the hour is never used.
    const pricey = quoteBooking({ half_day: 999_000 }, BASE, MON, h(9), h(4));
    assert.equal(pricey.plan, 'hourly');
    assert.equal(pricey.amountPaise, 4 * BASE);
    // Under 4 hours no package applies.
    assert.equal(quoteBooking(prices, BASE, MON, h(9), h(3)).plan, 'hourly');
  });

  test('results are whole paise; "from" price is the lowest hourly rate', () => {
    const q = quoteBooking({ morning: 33_333 }, BASE, MON, h(9), 90);
    assert.ok(Number.isInteger(q.amountPaise));
    assert.equal(q.amountPaise, 50_000);
    assert.equal(fromPricePerHour({ evening: 45_000, weekend: 90_000 }, BASE), 45_000);
    assert.equal(fromPricePerHour({}, BASE), BASE);
  });
});
