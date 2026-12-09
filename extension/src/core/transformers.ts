import type { CanonicalTransformId, TargetFormatId } from './types';

export interface CalendarDateParts {
  year: number;
  month: number;
  day: number;
}

const MONTH_NAME_MAP: Readonly<Record<string, number>> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

const SEX_ALIASES: Readonly<Record<string, 'F' | 'M' | 'X'>> = {
  f: 'F',
  female: 'F',
  woman: 'F',
  m: 'M',
  male: 'M',
  man: 'M',
  x: 'X',
  o: 'X',
  other: 'X',
  nb: 'X',
  'non-binary': 'X',
  nonbinary: 'X',
  unspecified: 'X',
};

export const COUNTRY_NAME_TO_ISO2: Readonly<Record<string, string>> = {
  australia: 'AU',
  austria: 'AT',
  belgium: 'BE',
  brazil: 'BR',
  canada: 'CA',
  china: 'CN',
  denmark: 'DK',
  finland: 'FI',
  france: 'FR',
  germany: 'DE',
  india: 'IN',
  ireland: 'IE',
  italy: 'IT',
  japan: 'JP',
  mexico: 'MX',
  netherlands: 'NL',
  'the netherlands': 'NL',
  'new zealand': 'NZ',
  norway: 'NO',
  poland: 'PL',
  portugal: 'PT',
  singapore: 'SG',
  'south africa': 'ZA',
  'south korea': 'KR',
  'republic of korea': 'KR',
  spain: 'ES',
  sweden: 'SE',
  switzerland: 'CH',
  'united kingdom': 'GB',
  uk: 'GB',
  'great britain': 'GB',
  'united states': 'US',
  'united states of america': 'US',
  usa: 'US',
};

export const KNOWN_ISO2_CODES: ReadonlySet<string> = new Set(
  Object.values(COUNTRY_NAME_TO_ISO2),
);

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    return 0;
  }
  const lengths = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return lengths[month - 1] ?? 0;
}

export function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || year < 1900 || year > 2100) {
    return false;
  }
  const maxDay = daysInMonth(year, month);
  return maxDay > 0 && Number.isInteger(day) && day >= 1 && day <= maxDay;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatIsoDate(parts: CalendarDateParts): string {
  return `${String(parts.year).padStart(4, '0')}-${pad2(parts.month)}-${pad2(parts.day)}`;
}

export function parseCalendarDate(raw: string): CalendarDateParts | null {
  const value = trimWhitespace(raw);
  if (!value) {
    return null;
  }

  // ISO: YYYY-MM-DD
  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    return isValidCalendarDate(year, month, day) ? { year, month, day } : null;
  }

  // DMY numeric: DD/MM/YYYY, DD-MM-YYYY, or DD.MM.YYYY
  const dmyMatch = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(value);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    return isValidCalendarDate(year, month, day) ? { year, month, day } : null;
  }

  // Named month: "14 May 2026" or "14-May-2026"
  const dmyNamedMatch = /^(\d{1,2})[\s-]+([A-Za-z]+)[\s-]+(\d{4})$/.exec(value);
  if (dmyNamedMatch) {
    const day = Number(dmyNamedMatch[1]);
    const monthName = (dmyNamedMatch[2] ?? '').toLowerCase();
    const year = Number(dmyNamedMatch[3]);
    const month = MONTH_NAME_MAP[monthName];
    if (!month) {
      return null;
    }
    return isValidCalendarDate(year, month, day) ? { year, month, day } : null;
  }

  // Named month US style: "May 14, 2026" or "May 14 2026"
  const mdyNamedMatch = /^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})$/.exec(value);
  if (mdyNamedMatch) {
    const monthName = (mdyNamedMatch[1] ?? '').toLowerCase();
    const day = Number(mdyNamedMatch[2]);
    const year = Number(mdyNamedMatch[3]);
    const month = MONTH_NAME_MAP[monthName];
    if (!month) {
      return null;
    }
    return isValidCalendarDate(year, month, day) ? { year, month, day } : null;
  }

  return null;
}

export function isValidIsoDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return false;
  }
  return isValidCalendarDate(Number(match[1]), Number(match[2]), Number(match[3]));
}

export function trimWhitespace(value: string): string {
  return value.replace(/[\s\u00A0]+/g, ' ').trim();
}

export function toIsoDate(value: string): string {
  const trimmed = trimWhitespace(value);
  if (!trimmed) {
    return '';
  }
  const parsed = parseCalendarDate(trimmed);
  return parsed ? formatIsoDate(parsed) : trimmed;
}

export function isoToDmyDate(value: string): string {
  const trimmed = trimWhitespace(value);
  const parsed = parseCalendarDate(trimmed);
  if (!parsed) {
    return trimmed;
  }
  return `${pad2(parsed.day)}/${pad2(parsed.month)}/${String(parsed.year).padStart(4, '0')}`;
}

export function sexToCode(value: string): string {
  const normalized = trimWhitespace(value).toLowerCase();
  if (!normalized) {
    return '';
  }
  return SEX_ALIASES[normalized] ?? trimWhitespace(value);
}

export function passportNormalize(value: string): string {
  return trimWhitespace(value).replace(/[\s-]+/g, '').toUpperCase();
}

export function countryNameToIso2(value: string): string {
  const trimmed = trimWhitespace(value);
  if (!trimmed) {
    return '';
  }
  const upper = trimmed.toUpperCase();
  if (KNOWN_ISO2_CODES.has(upper)) {
    return upper;
  }
  const byName = COUNTRY_NAME_TO_ISO2[trimmed.toLowerCase()];
  return byName ?? trimmed;
}

const CANONICAL_TRANSFORMS: Readonly<Record<CanonicalTransformId, (value: string) => string>> = {
  trimWhitespace,
  toIsoDate,
  sexToCode,
  passportNormalize,
  countryNameToIso2,
};

const TARGET_FORMATS: Readonly<Record<TargetFormatId, (value: string) => string>> = {
  identity: (value: string) => value,
  isoToDmyDate,
};

export function applyCanonicalTransforms(
  raw: string,
  transforms: readonly CanonicalTransformId[],
): string {
  return transforms.reduce((acc, transformId) => {
    const fn = CANONICAL_TRANSFORMS[transformId];
    return fn(acc);
  }, raw);
}

export function applyTargetFormat(canonical: string, format: TargetFormatId): string {
  return TARGET_FORMATS[format](canonical);
}

