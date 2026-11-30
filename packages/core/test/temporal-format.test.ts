import { assert, harness } from '../../../test-support/harness.ts';

const { describe, test } = harness(import.meta.url);
import { isTemporalString, type TemporalKind } from '../src/temporal-format.ts';

function check(kind: TemporalKind, valid: string[], invalid: string[]): void {
  for (const v of valid) assert.equal(isTemporalString(kind, v), true, `${kind} should accept ${v}`);
  for (const v of invalid) assert.equal(isTemporalString(kind, v), false, `${kind} should reject ${v}`);
}

describe('isTemporalString', () => {
  test('Instant', () => {
    check(
      'Instant',
      [
        '2024-01-15T00:00:00Z',
        '2024-01-15T00:00:00.1Z',
        '2024-01-15T00:00:00.123456789Z',
        '+275760-09-13T00:00:00Z',
        '-000001-01-01T00:00:00Z',
        '2024-02-29T23:59:59Z',
      ],
      [
        '',
        '2024-01-15T00:00:00z',
        '2024-01-15t00:00:00Z',
        '2024-01-15T00:00:00',
        '2024-01-15T00:00:00+00:00',
        '2024-01-15T00:00Z',
        '2024-01-15T00:00:00.Z',
        '2024-01-15T00:00:00.1234567890Z',
        '2024-01-15T00:00:00Z[u-ca=iso8601]',
        '2023-02-29T00:00:00Z',
        '2024-13-01T00:00:00Z',
        '2024-01-15T24:00:00Z',
        '2024-01-15T00:60:00Z',
        '2024-01-15T00:00:60Z',
        '-000000-01-01T00:00:00Z',
        '+2024-01-15T00:00:00Z',
        '24-01-15T00:00:00Z',
        '2024-01-15 00:00:00Z',
        '2024-01-15T00:00:00Z\n',
      ],
    );
  });

  test('ZonedDateTime', () => {
    check(
      'ZonedDateTime',
      [
        '2024-01-15T12:30:00-03:00[America/Sao_Paulo]',
        '2024-01-15T12:30:00+00:00[UTC]',
        '2024-01-15T12:30:00.5+01:00[Europe/Paris]',
        '2024-01-15T12:30:00+01:00[+01:00]',
        '2024-01-15T12:30:00-08:00[America/Argentina/Buenos_Aires]',
        '2024-01-15T12:30:00+05:45[Asia/Kathmandu][u-ca=hebrew]',
      ],
      [
        '2024-01-15T12:30:00-03:00',
        '2024-01-15T12:30:00[America/Sao_Paulo]',
        '2024-01-15T12:30:00Z[UTC]',
        '2024-01-15T12:30:00-03:00[]',
        '2024-01-15T12:30:00-03:00[America/Sao_Paulo',
        '2024-01-15T12:30:00-03:00[!America/Sao_Paulo]',
        '2024-01-15T12:30:00-03:00[America//Sao_Paulo]',
        '2024-01-15T12:30:00-03:00[America/Sao_Paulo][u-ca=iso8601][u-ca=hebrew]',
        '2024-01-15T12:30:00-03:00[u-ca=hebrew]',
        '2024-01-15T12:30:00-24:00[UTC]',
        '2024-01-15T12:30:00-03:60[UTC]',
        '2024-01-15T12:30:00-0300[UTC]',
        '2024-01-15T12:30:00-03:00[UTC][foo]',
        '2024-01-15T12:30:00-03:00[1UTC]',
        '2024-01-15T12:30:00+00:00:30[Etc/GMT+1]',
        '1900-01-01T00:00:00-03:06:28[America/Sao_Paulo]',
        '2024-01-15T12:30:00+00:00[utc]',
        '2024-01-15T12:30:00-00:00[UTC]',
        '2024-01-15T12:30:00.500+00:00[UTC]',
        '2024-02-30T12:30:00-03:00[UTC]',
        '2024-01-15T12:30:00-03:00[UTC] ',
        '2024-01-15T12:30-03:00[UTC]',
      ],
    );
  });

  test('PlainDateTime', () => {
    check(
      'PlainDateTime',
      [
        '2024-01-15T12:30:00',
        '2024-01-15T12:30:00.123456789',
        '2024-01-15T12:30:00[u-ca=hebrew]',
        '+012345-01-15T00:00:00',
        '2024-02-29T00:00:00',
        '0000-02-29T00:00:00',
      ],
      [
        '2024-01-15',
        '2024-01-15T12:30',
        '2024-01-15T12:30:00Z',
        '2024-01-15T12:30:00+01:00',
        '2024-01-15t12:30:00',
        '2024-01-15T12:30:00.',
        '2024-01-15T12:30:00.1234567890',
        '2023-02-29T00:00:00',
        '2024-01-15T12:30:00[America/Sao_Paulo]',
        '2024-01-15T12:30:00[u-ca=HEBREW]',
        '2024-01-15T12:30:00[u-ca=ab]',
        '2024-01-15T12:30:00[u-ca=abcdefghi]',
        '2024-01-15T12:30:00[u-ca=hebrew][u-ca=hebrew]',
        '2024-01-15T12:30:00[u-ca=]',
        '2024-01-15T12:30:00[u-ca=he--brew]',
        '2024-01-15T12:30:00[u-ca=hebrew-]',
        '2024-01-15T24:30:00',
        '-000000-01-15T00:00:00',
      ],
    );
  });

  test('PlainDate', () => {
    check(
      'PlainDate',
      ['2024-01-15', '2024-02-29', '2024-01-15[u-ca=hebrew]', '2024-01-15[u-ca=islamic-umalqura]', '-000001-12-31', '+275760-09-13'],
      [
        '2024-1-15',
        '24-01-15',
        '2024-01-15T00:00:00',
        '2024-00-15',
        '2024-01-00',
        '2024-04-31',
        '2023-02-29',
        '1900-02-29',
        '2024-01-15Z',
        '2024-01-15[u-ca=hebrew',
        '2024-01-15[Europe/Paris]',
        '2024-01',
        '20240115',
        '+2024-01-15',
        '-000000-01-15',
        '2024-01-15 ',
        '',
      ],
    );
  });

  test('PlainTime', () => {
    check(
      'PlainTime',
      ['12:30:00', '00:00:00', '23:59:59', '12:30:00.5', '12:30:00.123456789'],
      [
        '12:30',
        '24:00:00',
        '12:60:00',
        '12:30:60',
        '12:30:00.',
        '12:30:00.1234567890',
        '12:30:00Z',
        '12:30:00[u-ca=iso8601]',
        'T12:30:00',
        '2024-01-15T12:30:00',
        '1:30:00',
        '12:30:00,5',
        '',
      ],
    );
  });

  test('PlainYearMonth', () => {
    check(
      'PlainYearMonth',
      ['2024-01', '2024-12', '+012345-06', '-000001-01'],
      [
        // TYPE_TEMPORAL_ISO_YEAR_MONTH_DAY: ISO calendar only.
        '2024-01-15[u-ca=hebrew]',
        '5784-03-01[u-ca=hebrew]',
        '2024-01-01[u-ca=iso8601]',
        '2024-13',
        '2024-00',
        '2024-1',
        '24-01',
        '2024-01-15',
        '2024-01[u-ca=hebrew]',
        '2024-02-30[u-ca=hebrew]',
        '2024-01-15[u-ca=hebrew][u-ca=hebrew]',
        '-000000-01',
        '2024-01T00:00:00',
        '2024-01-15T00:00:00[u-ca=hebrew]',
        '',
      ],
    );
  });

  test('PlainMonthDay', () => {
    check(
      'PlainMonthDay',
      ['01-15', '12-31', '02-29'],
      [
        // TYPE_TEMPORAL_ISO_YEAR_MONTH_DAY: ISO calendar only.
        '2024-02-29[u-ca=hebrew]',
        '1972-01-15[u-ca=chinese]',
        '1972-01-15[u-ca=iso8601]',
        '02-30',
        '13-01',
        '00-10',
        '01-00',
        '04-31',
        '1-15',
        '--01-15',
        '2024-01-15',
        '01-15[u-ca=hebrew]',
        '2023-02-29[u-ca=hebrew]',
        '01-15T00:00:00',
        '2024-01',
        '',
      ],
    );
  });

  test('Duration', () => {
    check(
      'Duration',
      [
        'P1Y2M3DT4H5M6S',
        'P1Y',
        'P1M',
        'P1W',
        'P1D',
        'PT1H',
        'PT1M',
        'PT1S',
        'PT0S',
        '-P1D',
        'P1W2D',
        'PT1.5S',
        'PT0.000000001S',
        'PT123456789012345678901234567890S',
        'P99999999999999999999Y',
        'P1Y2DT3M',
        '-P1Y2M3DT4H5M6.123456789S',
      ],
      [
        '',
        'P',
        'PT',
        '-P',
        'P1DT',
        'P1',
        '1D',
        'p1d',
        'P1d',
        'P0D',
        '-PT0S',
        'P1Y0M',
        'P01D',
        'PT1.50S',
        'PT00.5S',
        'PT1h',
        'P1Y1',
        '+P1D',
        'P+1D',
        'P-1D',
        'P1D2Y',
        'P1M1Y',
        'P1H',
        'PT1D',
        'PT1Y',
        'P1.5D',
        'P1.5Y',
        'PT1.5H',
        'PT1.5M',
        'PT1.S',
        'PT1.1234567890S',
        'PT.5S',
        'P1D1D',
        'PT1S1M',
        'P1Y T1H',
        'P1DT1H ',
        ' P1D',
        'P1,5D',
        'PT1,5S',
        'P1DTT1H',
      ],
    );
  });

  test('kinds do not accept each other', () => {
    assert.equal(isTemporalString('PlainDate', '2024-01-15T00:00:00'), false);
    assert.equal(isTemporalString('PlainTime', '2024-01-15'), false);
    assert.equal(isTemporalString('Duration', '2024-01-15'), false);
    assert.equal(isTemporalString('Instant', '2024-01-15T12:30:00-03:00[America/Sao_Paulo]'), false);
  });

  test('agrees with Temporal toString when available', () => {
    const T = (globalThis as { Temporal?: Record<string, any> }).Temporal;
    if (!T) return;
    const samples: [TemporalKind, string][] = [
      ['Instant', T.Instant.from('2024-01-15T00:00:00.123Z').toString()],
      ['ZonedDateTime', T.ZonedDateTime.from('2024-01-15T12:30:00-03:00[America/Sao_Paulo]').toString()],
      ['ZonedDateTime', T.ZonedDateTime.from('2024-01-15T12:30:00+01:00[+01:00][u-ca=hebrew]').toString()],
      ['PlainDateTime', T.PlainDateTime.from('2024-01-15T12:30').toString()],
      ['PlainDateTime', T.PlainDateTime.from('2024-01-15T12:30:00.000000001[u-ca=hebrew]').toString()],
      ['PlainDate', T.PlainDate.from('2024-01-15').toString()],
      ['PlainDate', T.PlainDate.from('2024-01-15[u-ca=japanese]').toString()],
      ['PlainTime', T.PlainTime.from('12:30').toString()],
      ['PlainYearMonth', T.PlainYearMonth.from('2024-01').toString()],
      ['PlainMonthDay', T.PlainMonthDay.from('01-15').toString()],
      ['Duration', T.Duration.from({ years: 1, weeks: 2, hours: 3, milliseconds: 4 }).toString()],
      ['Duration', T.Duration.from({ days: -5 }).toString()],
      ['Duration', T.Duration.from({ days: 0 }).toString()],
    ];
    for (const [kind, text] of samples) assert.equal(isTemporalString(kind, text), true, `${kind} ${text}`);
    // TYPE_TEMPORAL_ISO_YEAR_MONTH_DAY: the non-ISO forms are rejected.
    assert.equal(isTemporalString('PlainYearMonth', T.PlainYearMonth.from('2024-01-15[u-ca=hebrew]').toString()), false);
    assert.equal(isTemporalString('PlainMonthDay', T.PlainMonthDay.from('2024-01-15[u-ca=hebrew]').toString()), false);
  });
});
