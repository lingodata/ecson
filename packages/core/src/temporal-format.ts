export type TemporalKind =
  | 'Instant'
  | 'ZonedDateTime'
  | 'PlainDateTime'
  | 'PlainDate'
  | 'PlainTime'
  | 'PlainYearMonth'
  | 'PlainMonthDay'
  | 'Duration';

// Building blocks of the RFC 9557 subset that Temporal's toString() emits with
// default options (canonical forms only, so that native and opaque readers agree):
// 6-digit years only outside 0000-9999, fractions without trailing zeros, no
// `[u-ca=iso8601]`, offsets in whole minutes and never `-00:00`. PlainYearMonth
// and PlainMonthDay have no calendar annotation (TYPE_TEMPORAL_ISO_YEAR_MONTH_DAY).
const YEAR = '(?:[0-9]{4}|[+-][0-9]{6})';
const DATE = `(${YEAR})-([0-9]{2})-([0-9]{2})`;
const FRACTION = '(?:\\.[0-9]{0,8}[1-9])?';
const TIME = `([0-9]{2}):([0-9]{2}):([0-9]{2})${FRACTION}`;
const CALENDAR = '\\[u-ca=(?!iso8601\\])[a-z0-9]{3,8}(?:-[a-z0-9]{3,8})*\\]';
const OFFSET = '(?!-00:00)[+-][0-9]{2}:[0-9]{2}';
// IANA names are written with their canonical case, where every segment starts with an uppercase letter.
const TIME_ZONE = `\\[(?:[A-Z][A-Za-z0-9_+-]*(?:\\/[A-Z][A-Za-z0-9_+-]*)*|${OFFSET})\\]`;

const RE_DATE = new RegExp(`^${DATE}(?:${CALENDAR})?$`);
const RE_DATE_TIME = new RegExp(`^${DATE}T${TIME}(?:${CALENDAR})?$`);
const RE_INSTANT = new RegExp(`^${DATE}T${TIME}Z$`);
const RE_ZONED = new RegExp(`^${DATE}T${TIME}(${OFFSET})${TIME_ZONE}(?:${CALENDAR})?$`);
const RE_TIME = new RegExp(`^${TIME}$`);
const RE_YEAR_MONTH = new RegExp(`^(${YEAR})-([0-9]{2})$`);
const RE_MONTH_DAY = /^([0-9]{2})-([0-9]{2})$/;
// Components are non-zero integers without leading zeros; zero is written PT0S only.
const NZ = '[1-9][0-9]*';
const RE_DURATION = new RegExp(
  `^-?P(?:${NZ}Y)?(?:${NZ}M)?(?:${NZ}W)?(?:${NZ}D)?(?:T(?:${NZ}H)?(?:${NZ}M)?(?:(?:${NZ}|0(?=\\.))${FRACTION}S)?)?$`,
);

const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** Six-digit years only for years outside 0000-9999 (`-000000` is never valid). */
function validYear(year: string): boolean {
  if (year.length === 4) return true;
  const value = Number(year);
  return year !== '-000000' && (value < 0 || value > 9999);
}

/** Validates year, month and day. */
function validDate(year: string, month: string, day: string): boolean {
  if (!validYear(year)) return false;
  const m = Number(month);
  const d = Number(day);
  if (m < 1 || m > 12) return false;
  const max = m === 2 && isLeapYear(Number(year)) ? 29 : DAYS_IN_MONTH[m - 1]!;
  return d >= 1 && d <= max;
}

function validClock(h: string, min: string, s: string): boolean {
  return Number(h) <= 23 && Number(min) <= 59 && Number(s) <= 59;
}

/** Validates the numeric parts of a date match (groups 1-3) followed by a time (groups 4-6). */
function validDateTime(m: RegExpExecArray): boolean {
  return validDate(m[1]!, m[2]!, m[3]!) && validClock(m[4]!, m[5]!, m[6]!);
}

function validOffset(offset: string): boolean {
  return Number(offset.slice(1, 3)) <= 23 && Number(offset.slice(4, 6)) <= 59;
}

function validDuration(text: string): boolean {
  if (text === 'PT0S') return true;
  // At least one component: the string must not end right after the designators P or T.
  return RE_DURATION.test(text) && !text.endsWith('P') && !text.endsWith('T');
}

/** True when `text` has the syntax that Temporal.<kind>.prototype.toString() can produce with default options (RFC 9557 subset). */
export function isTemporalString(kind: TemporalKind, text: string): boolean {
  switch (kind) {
    case 'Instant': {
      const m = RE_INSTANT.exec(text);
      return m !== null && validDateTime(m);
    }
    case 'ZonedDateTime': {
      const m = RE_ZONED.exec(text);
      return m !== null && validDateTime(m) && validOffset(m[7]!);
    }
    case 'PlainDateTime': {
      const m = RE_DATE_TIME.exec(text);
      return m !== null && validDateTime(m);
    }
    case 'PlainDate': {
      const m = RE_DATE.exec(text);
      return m !== null && validDate(m[1]!, m[2]!, m[3]!);
    }
    case 'PlainTime': {
      const m = RE_TIME.exec(text);
      return m !== null && validClock(m[1]!, m[2]!, m[3]!);
    }
    case 'PlainYearMonth': {
      const ym = RE_YEAR_MONTH.exec(text);
      return ym !== null && validYear(ym[1]!) && Number(ym[2]) >= 1 && Number(ym[2]) <= 12;
    }
    case 'PlainMonthDay': {
      const md = RE_MONTH_DAY.exec(text);
      if (md === null) return false;
      const month = Number(md[1]);
      const day = Number(md[2]);
      // No year: February may have 29 days.
      return month >= 1 && month <= 12 && day >= 1 && day <= (month === 2 ? 29 : DAYS_IN_MONTH[month - 1]!);
    }
    case 'Duration':
      return validDuration(text);
  }
}
