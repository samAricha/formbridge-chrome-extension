import { describe, expect, it } from 'vitest';
import {
  applyCanonicalTransforms,
  applyTargetFormat,
  countryNameToIso2,
  daysInMonth,
  formatIsoDate,
  isLeapYear,
  isValidCalendarDate,
  isValidIsoDate,
  isoToDmyDate,
  parseCalendarDate,
  passportNormalize,
  sexToCode,
  toIsoDate,
  trimWhitespace,
} from '../../src/core/transformers';

describe('transformers', () => {
  describe('trimWhitespace', () => {
    it('trims edges and collapses internal spaces, tabs, newlines, and NBSP', () => {
      expect(trimWhitespace('  Elena\u00A0\t  Vance \n ')).toBe('Elena Vance');
      expect(trimWhitespace('   ')).toBe('');
      expect(trimWhitespace('')).toBe('');
    });
  });

  describe('leap year and calendar helpers', () => {
    it('correctly detects leap years including century rules', () => {
      expect(isLeapYear(2024)).toBe(true);
      expect(isLeapYear(2000)).toBe(true);
      expect(isLeapYear(1900)).toBe(false);
      expect(isLeapYear(2025)).toBe(false);
    });

    it('computes days in month accurately', () => {
      expect(daysInMonth(2024, 2)).toBe(29);
      expect(daysInMonth(2025, 2)).toBe(28);
      expect(daysInMonth(2026, 4)).toBe(30);
      expect(daysInMonth(2026, 0)).toBe(0);
      expect(daysInMonth(2026, 13)).toBe(0);
    });

    it('validates real calendar dates and rejects out-of-range dates', () => {
      expect(isValidCalendarDate(2024, 2, 29)).toBe(true);
      expect(isValidCalendarDate(2025, 2, 29)).toBe(false);
      expect(isValidCalendarDate(2026, 4, 31)).toBe(false);
      expect(isValidCalendarDate(1899, 1, 1)).toBe(false);
    });
  });

  describe('parseCalendarDate and date converters', () => {
    it('parses ISO, DMY, and named month formats', () => {
      expect(parseCalendarDate('1990-02-28')).toEqual({ year: 1990, month: 2, day: 28 });
      expect(parseCalendarDate('29/02/2024')).toEqual({ year: 2024, month: 2, day: 29 });
      expect(parseCalendarDate('14 May 2026')).toEqual({ year: 2026, month: 5, day: 14 });
      expect(parseCalendarDate('May 14, 2026')).toEqual({ year: 2026, month: 5, day: 14 });
    });

    it('rejects invalid leap-year and malformed dates', () => {
      expect(parseCalendarDate('2025-02-29')).toBeNull();
      expect(parseCalendarDate('31/04/2026')).toBeNull();
      expect(parseCalendarDate('not-a-date')).toBeNull();
      expect(parseCalendarDate('')).toBeNull();
    });

    it('formats ISO and DMY dates while leaving unparseable inputs intact for diagnostics', () => {
      expect(formatIsoDate({ year: 1990, month: 2, day: 5 })).toBe('1990-02-05');
      expect(toIsoDate(' 14 May 2026 ')).toBe('2026-05-14');
      expect(toIsoDate('2025-02-29')).toBe('2025-02-29');
      expect(toIsoDate('   ')).toBe('');
      expect(isoToDmyDate('1990-02-28')).toBe('28/02/1990');
      expect(isoToDmyDate('bad')).toBe('bad');
      expect(isValidIsoDate('2024-02-29')).toBe(true);
      expect(isValidIsoDate('2024-2-29')).toBe(false);
    });
  });

  describe('sexToCode', () => {
    it('maps supported sex labels and codes', () => {
      expect(sexToCode(' Female ')).toBe('F');
      expect(sexToCode('MALE')).toBe('M');
      expect(sexToCode('Non-binary')).toBe('X');
      expect(sexToCode('o')).toBe('X');
    });

    it('returns empty for blank input and preserves unrecognized values', () => {
      expect(sexToCode('   ')).toBe('');
      expect(sexToCode('UnknownValue')).toBe('UnknownValue');
    });
  });

  describe('passportNormalize', () => {
    it('strips spaces and hyphens and uppercases characters', () => {
      expect(passportNormalize(' ab 12-3456 ')).toBe('AB123456');
      expect(passportNormalize('')).toBe('');
    });
  });

  describe('countryNameToIso2', () => {
    it('maps country names and valid ISO2 codes case-insensitively', () => {
      expect(countryNameToIso2(' United   Kingdom ')).toBe('GB');
      expect(countryNameToIso2('germany')).toBe('DE');
      expect(countryNameToIso2('gb')).toBe('GB');
      expect(countryNameToIso2('United States of America')).toBe('US');
    });

    it('preserves unknown countries so validators can report them cleanly', () => {
      expect(countryNameToIso2('Atlantis')).toBe('Atlantis');
      expect(countryNameToIso2('   ')).toBe('');
    });
  });

  describe('pipelines', () => {
    it('runs canonical transform pipeline and target formatter in order', () => {
      const canonical = applyCanonicalTransforms(' 29/02/2024 ', [
        'trimWhitespace',
        'toIsoDate',
      ]);
      expect(canonical).toBe('2024-02-29');
      expect(applyTargetFormat(canonical, 'isoToDmyDate')).toBe('29/02/2024');
      expect(applyTargetFormat(canonical, 'identity')).toBe('2024-02-29');
    });
  });
});

