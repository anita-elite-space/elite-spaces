import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { bookingAmounts, isSlotAligned, occupiedSlots, priceForDuration, slotStarts } from '../src/utils/slots';
import { hhmmToMinutes, isValidDate, istToUtc, utcToIst, weekdayOf } from '../src/utils/time';

describe('time helpers (Asia/Kolkata <-> UTC)', () => {
  test('local 07:00 IST is 01:30 UTC the same day', () => {
    assert.equal(istToUtc('2027-01-15', 7 * 60).toISOString(), '2027-01-15T01:30:00.000Z');
  });

  test('local 02:00 IST belongs to the previous UTC day', () => {
    assert.equal(istToUtc('2027-01-15', 2 * 60).toISOString(), '2027-01-14T20:30:00.000Z');
    assert.deepEqual(utcToIst(new Date('2027-01-14T20:30:00Z')), { date: '2027-01-15', weekday: 5, minutes: 120 });
  });

  test('weekday of a local date (2027-01-17 is a Sunday)', () => {
    assert.equal(weekdayOf('2027-01-17'), 0);
    assert.equal(weekdayOf('2027-01-15'), 5);
  });

  test('date validation rejects impossible dates', () => {
    assert.equal(isValidDate('2027-02-28'), true);
    assert.equal(isValidDate('2027-02-30'), false);
    assert.equal(isValidDate('27-2-1'), false);
  });

  test('HH:MM parsing', () => {
    assert.equal(hhmmToMinutes('07:30'), 450);
    assert.equal(hhmmToMinutes('24:00'), 1440);
  });
});

describe('slot math', () => {
  test('alignment to 30-minute boundaries', () => {
    assert.equal(isSlotAligned(new Date('2027-01-15T04:30:00Z')), true);
    assert.equal(isSlotAligned(new Date('2027-01-15T04:15:00Z')), false);
    assert.equal(isSlotAligned(new Date('2027-01-15T04:30:01Z')), false);
  });

  test('a 90-minute booking owns 3 slots', () => {
    const slots = slotStarts(new Date('2027-01-15T04:30:00Z'), 90).map((d) => d.toISOString());
    assert.deepEqual(slots, ['2027-01-15T04:30:00.000Z', '2027-01-15T05:00:00.000Z', '2027-01-15T05:30:00.000Z']);
  });

  test('buffer is added after the booking and rounded up to whole slots', () => {
    assert.equal(occupiedSlots(new Date('2027-01-15T04:30:00Z'), 60, 0).length, 2);
    assert.equal(occupiedSlots(new Date('2027-01-15T04:30:00Z'), 60, 15).length, 3);
    assert.equal(occupiedSlots(new Date('2027-01-15T04:30:00Z'), 60, 30).length, 3);
  });
});

describe('money (integer paise)', () => {
  test('600 rupees an hour for 90 minutes is 900 rupees', () => {
    assert.equal(priceForDuration(60_000, 90), 90_000);
  });

  test('odd hourly prices round to the nearest paisa and stay integers', () => {
    const p = priceForDuration(59_999, 30);
    assert.equal(p, 30_000); // 29999.5 rounds up
    assert.ok(Number.isInteger(p));
  });

  test('15% commission of a 900 rupee booking is 135 rupees', () => {
    assert.deepEqual(bookingAmounts(60_000, 90, 15), { amountPaise: 90_000, commissionPaise: 13_500 });
  });

  test('rejects non-integer inputs', () => {
    assert.throws(() => priceForDuration(600.5, 60));
  });
});
