import { assert, harness } from '../../../test-support/harness.ts';

const { describe, test } = harness(import.meta.url);
import { MAX_EPOCH_MS, parseRfc3339 } from '../src/rfc3339.ts';

describe('parseRfc3339', () => {
  test('valid UTC instants match Date.parse', () => {
    const cases = [
      '2024-01-15T00:00:00.000Z',
      '2024-01-15T12:30:45.123Z',
      '1970-01-01T00:00:00Z',
      '1969-12-31T23:59:59.999Z',
      '2000-02-29T00:00:00Z',
      '1900-03-01T00:00:00Z',
      '9999-12-31T23:59:59.999Z',
      '0001-01-01T00:00:00Z',
    ];
    for (const c of cases) assert.equal(parseRfc3339(c), Date.parse(c), c);
  });

  test('known values', () => {
    assert.equal(parseRfc3339('2024-01-15T00:00:00.000Z'), 1705276800000);
    assert.equal(parseRfc3339('1970-01-01T00:00:00Z'), 0);
  });

  test('year 0000 and years 0 to 99 are not remapped', () => {
    assert.equal(parseRfc3339('0000-01-01T00:00:00Z'), -62167219200000);
    assert.equal(parseRfc3339('0000-02-29T00:00:00Z'), -62167219200000 + 59 * 86400000);
    assert.equal(parseRfc3339('0050-06-15T00:00:00Z'), new Date('0050-06-15T00:00:00Z').getTime());
    assert.equal(parseRfc3339('0099-12-31T23:59:59Z'), new Date('0099-12-31T23:59:59Z').getTime());
  });

  test('offsets', () => {
    assert.equal(parseRfc3339('2024-01-15T12:30:00-03:00'), Date.parse('2024-01-15T15:30:00Z'));
    assert.equal(parseRfc3339('2024-01-15T12:30:00+05:30'), Date.parse('2024-01-15T07:00:00Z'));
    assert.equal(parseRfc3339('2024-01-15T00:00:00-00:00'), Date.parse('2024-01-15T00:00:00Z'));
    assert.equal(parseRfc3339('2024-01-15T00:00:00+23:59'), Date.parse('2024-01-14T00:01:00Z'));
    assert.equal(parseRfc3339('2024-01-01T00:00:00+01:00'), Date.parse('2023-12-31T23:00:00Z'));
  });

  test('lowercase t and z accepted', () => {
    assert.equal(parseRfc3339('2024-01-15t00:00:00z'), 1705276800000);
  });

  test('fraction is truncated to milliseconds', () => {
    assert.equal(parseRfc3339('1970-01-01T00:00:00.9999Z'), 999);
    assert.equal(parseRfc3339('1970-01-01T00:00:00.5Z'), 500);
    assert.equal(parseRfc3339('1970-01-01T00:00:00.05Z'), 50);
    assert.equal(parseRfc3339('1970-01-01T00:00:00.123456789012345Z'), 123);
    assert.equal(parseRfc3339('1970-01-01T00:00:00.0009Z'), 0);
  });

  test('range limits', () => {
    assert.equal(MAX_EPOCH_MS, 8.64e15);
    assert.equal(parseRfc3339('9999-12-31T23:59:59.999Z'), 253402300799999);
    // 9999-12-31T23:59:59-23:59 is the latest instant: still within range.
    assert.equal(parseRfc3339('9999-12-31T23:59:59-23:59'), 253402300799000 + (23 * 60 + 59) * 60000);
  });

  test('invalid calendar fields', () => {
    const bad = [
      '2023-02-29T00:00:00Z',
      '1900-02-29T00:00:00Z',
      '2024-02-30T00:00:00Z',
      '2024-04-31T00:00:00Z',
      '2024-00-10T00:00:00Z',
      '2024-13-10T00:00:00Z',
      '2024-01-00T00:00:00Z',
      '2024-01-32T00:00:00Z',
      '2024-01-15T24:00:00Z',
      '2024-01-15T00:60:00Z',
      '2024-01-15T00:00:60Z',
      '2024-01-15T00:00:00+24:00',
      '2024-01-15T00:00:00+00:60',
    ];
    for (const b of bad) assert.equal(parseRfc3339(b), undefined, b);
  });

  test('invalid syntax', () => {
    const bad = [
      '',
      '2024-01-15',
      '2024-01-15T00:00:00',
      '2024-01-15 00:00:00Z',
      '2024-01-15T00:00Z',
      '2024-01-15T00:00:00.Z',
      '2024-01-15T00:00:00.Z',
      '2024-01-15T00:00:00+0100',
      '2024-01-15T00:00:00+01',
      '2024-01-15T00:00:00 Z',
      ' 2024-01-15T00:00:00Z',
      '2024-01-15T00:00:00Z ',
      '2024-01-15T00:00:00Z\n',
      '24-01-15T00:00:00Z',
      '+002024-01-15T00:00:00Z',
      '2024-1-15T00:00:00Z',
      '2024-01-15T0:00:00Z',
      '2024-01-15T00:00:00ZZ',
      '2024-01-15T00:00:00+01:00Z',
      '２０２４-01-15T00:00:00Z',
      '2024-01-15T00:00:00,5Z',
    ];
    for (const b of bad) assert.equal(parseRfc3339(b), undefined, JSON.stringify(b));
  });
});
