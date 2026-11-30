// Property check against a native Temporal (runs where it exists, e.g. Deno):
// every string the validator accepts must be exactly what toString() produces,
// so that native and opaque readers agree (docs/spec-issues.md item 12).
import { assert, harness } from '../../../test-support/harness.ts';
import { isTemporalString, type TemporalKind } from '../src/temporal-format.ts';

const { describe, test } = harness(import.meta.url);

type Ctor = { from(text: string): { toString(): string; calendarId?: string } };
const T = (globalThis as { Temporal?: Record<TemporalKind, Ctor> }).Temporal;

const KINDS: TemporalKind[] = ['Instant', 'ZonedDateTime', 'PlainDateTime', 'PlainDate', 'PlainTime', 'PlainYearMonth', 'PlainMonthDay', 'Duration'];

// TYPE_TEMPORAL_ISO_YEAR_MONTH_DAY: PlainYearMonth and PlainMonthDay only in the ISO calendar.
const ISO_ONLY = new Set<TemporalKind>(['PlainYearMonth', 'PlainMonthDay']);

const SAMPLES: Record<TemporalKind, string[]> = {
  Instant: ['2024-01-15T00:00:00Z', '2024-01-15T00:00:00.5Z', '2024-01-15T00:00:00.500Z', '+002024-01-15T00:00:00Z', '-000001-01-01T00:00:00Z', '+010000-01-01T00:00:00Z', '2024-01-15T00:00:00.123456789Z', '2024-01-15T00:00:00.000000001Z'],
  ZonedDateTime: ['2024-01-15T12:30:00-03:00[America/Sao_Paulo]', '2024-01-15T12:30:00+00:00[UTC]', '2024-01-15T12:30:00+00:00[utc]', '2024-01-15T12:30:00-00:00[UTC]', '2024-01-15T12:30:00+01:00[+01:00]', '2024-01-15T12:30:00+05:45[Asia/Kathmandu]', '2024-01-15T12:30:00+00:00[UTC][u-ca=hebrew]', '2024-01-15T12:30:00+00:00[UTC][u-ca=iso8601]', '2024-01-15T12:30:00.10+00:00[UTC]'],
  PlainDateTime: ['2024-01-15T12:30:00', '2024-01-15T12:30:00.5', '2024-01-15T12:30:00.50', '2024-01-15T12:30:00[u-ca=hebrew]', '2024-01-15T12:30:00[u-ca=iso8601]', '+002024-01-15T12:30:00'],
  PlainDate: ['2024-01-15', '2024-01-15[u-ca=hebrew]', '2024-01-15[u-ca=iso8601]', '2024-01-15[u-ca=japanese]', '+002024-01-15', '-000001-01-01', '+275760-09-13', '0000-01-01'],
  PlainTime: ['12:30:00', '12:30:00.5', '12:30:00.500', '00:00:00.000000001', '23:59:59.999999999'],
  PlainYearMonth: ['2024-01', '+002024-01', '-000001-12', '2024-01-11[u-ca=hebrew]', '2024-01-15[u-ca=hebrew]', '2024-01-01[u-ca=iso8601]'],
  PlainMonthDay: ['01-15', '02-29', '1972-01-21[u-ca=hebrew]', '2024-01-15[u-ca=hebrew]', '1972-01-15[u-ca=iso8601]'],
  Duration: ['PT0S', 'P0D', '-PT0S', 'P1Y0M', 'P1Y', 'PT1.5S', 'PT1.50S', 'PT0.5S', 'PT90M', 'P1W', '-P1Y2M3DT4H5M6.123456789S', 'P01D', 'PT1H0.5S'],
};

describe('Temporal strings against native Temporal', () => {
  test('accepted strings are exactly the toString() output', () => {
    if (T === undefined) return; // no native Temporal in this runtime
    for (const kind of KINDS) {
      for (const text of SAMPLES[kind]) {
        if (!isTemporalString(kind, text)) continue;
        let canonical: string | undefined;
        try {
          canonical = T[kind].from(text).toString();
        } catch {
          canonical = undefined;
        }
        assert.equal(canonical, text, `${kind} ${text} accepted, but native gives ${canonical}`);
      }
    }
  });

  test('toString() output of the samples is accepted', () => {
    if (T === undefined) return;
    for (const kind of KINDS) {
      for (const text of SAMPLES[kind]) {
        let value: { toString(): string; calendarId?: string };
        try {
          value = T[kind].from(text);
        } catch {
          continue;
        }
        const canonical = value.toString();
        const expected = !ISO_ONLY.has(kind) || value.calendarId === 'iso8601';
        assert.equal(isTemporalString(kind, canonical), expected, `${kind} ${canonical} (toString of ${text})`);
      }
    }
  });
});
