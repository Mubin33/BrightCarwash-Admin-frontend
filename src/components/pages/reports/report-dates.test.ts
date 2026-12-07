import { describe, it, expect, afterEach } from 'vitest';
import {
  BUSINESS_TIMEZONE,
  formatBusinessDate,
  getBusinessReportDateRange,
  getZonedDateParts,
} from '@/lib/date-utils';
import { PERIOD_OPTIONS } from './ReportsContent';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

function centralDate(ms: number): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Chicago',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(ms);
}

// Central midnight is always on a whole UTC hour (offset -05:00 or -06:00), so the first UTC hour
// of the day whose Central date is `ymd` is the Central start of that day.
function centralDayStart(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number);
  for (let h = 0; h < 24; h++) {
    const t = Date.UTC(y, m - 1, d, h);
    if (centralDate(t) === ymd) return t;
  }
  throw new Error(`no Central midnight found for ${ymd}`);
}

// The report endpoints read a date-only startDate as the Central start of that day and a date-only
// endDate as its last millisecond (backend DateHelper.parseStartDate / parseEndDate), and any
// other value as the instant it names. These helpers apply the same rule, so the tests check the
// instants a report really covers.
function serverStart(value: string): string {
  return new Date(DATE_ONLY.test(value) ? centralDayStart(value) : value).toISOString();
}

function serverEnd(value: string): string {
  if (!DATE_ONLY.test(value)) return new Date(value).toISOString();
  const [y, m, d] = value.split('-').map(Number);
  const nextDay = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
  return new Date(centralDayStart(nextDay) - 1).toISOString();
}

const PERIODS = ['last30days', 'thisMonth', 'last6months', 'thisYear'];

describe('AU8 (P1) / A-10: Business Time Zone Report Date Ranges & Lead Dates', () => {
  describe('Part 1: Report Date Ranges in Business Time Zone (America/Chicago)', () => {
    const originalTz = process.env.TZ;
    afterEach(() => {
      if (originalTz === undefined) delete process.env.TZ;
      else process.env.TZ = originalTz;
    });

    it('sends plain Central calendar dates, which the server reads as the Central start and end of day', () => {
      for (const period of PERIODS) {
        const range = getBusinessReportDateRange(period, new Date('2026-11-01T15:00:00Z'));
        expect(range.startDate).toMatch(DATE_ONLY);
        expect(range.endDate).toMatch(DATE_ONLY);
      }
    });

    it('A-29: starts a November 2026 report at Central midnight on 1 November, 05:00 UTC (daylight time ends at 2 AM)', () => {
      const range = getBusinessReportDateRange('thisMonth', new Date('2026-11-15T18:00:00Z'));
      expect(serverStart(range.startDate)).toBe('2026-11-01T05:00:00.000Z');
    });

    it('A-29: starts a report beginning 8 March 2026 at 06:00 UTC (daylight time starts at 2 AM)', () => {
      // 30 days before 7 April 2026 (noon Central) is 8 March 2026.
      const range = getBusinessReportDateRange('last30days', new Date('2026-04-07T17:00:00Z'));
      expect(serverStart(range.startDate)).toBe('2026-03-08T06:00:00.000Z');
      expect(range.startDate).toBe('2026-03-08');
    });

    it('A-29: ends a report on the last millisecond of the Central day, not one second early', () => {
      const range = getBusinessReportDateRange('thisMonth', new Date('2026-11-01T14:00:00Z'));
      // 1 November 2026 has 25 hours: it ends at 23:59:59.999 CST (-06:00).
      expect(serverEnd(range.endDate)).toBe('2026-11-02T05:59:59.999Z');
      expect(range.endDate).toBe('2026-11-01');
    });

    it('gives the same bounds to a viewer whose browser is in Dhaka as to one in Chicago', () => {
      // 8:00 PM Central on October 31, 2026 = 01:00 UTC on November 1 = 7:00 AM on November 1 in Dhaka.
      const instant = new Date('2026-11-01T01:00:00Z');
      const rangesIn = (viewerZone: string) => {
        process.env.TZ = viewerZone;
        return {
          offset: instant.getTimezoneOffset(),
          ranges: PERIODS.map((p) => getBusinessReportDateRange(p, instant)),
        };
      };

      const chicago = rangesIn('America/Chicago');
      const dhaka = rangesIn('Asia/Dhaka');

      // The viewer zone really changed (Dhaka is UTC+6, Chicago is UTC-5 on this date).
      expect(chicago.offset).toBe(300);
      expect(dhaka.offset).toBe(-360);
      expect(dhaka.ranges).toEqual(chicago.ranges);
      // Both use the Central business date, October 31, not Dhaka's November 1.
      expect(dhaka.ranges[0]).toEqual({ startDate: '2026-10-01', endDate: '2026-10-31' });
      expect(dhaka.ranges[1]).toEqual({ startDate: '2026-10-01', endDate: '2026-10-31' });
    });

    it('gives "thisMonth" the Central month on each side of midnight on 1 November 2026', () => {
      // 8:00 PM Central on October 31, 2026 (01:00 UTC on Nov 1)
      const octRange = getBusinessReportDateRange('thisMonth', new Date('2026-11-01T01:00:00Z'));
      expect(octRange).toEqual({ startDate: '2026-10-01', endDate: '2026-10-31' });
      expect(serverStart(octRange.startDate)).toBe('2026-10-01T05:00:00.000Z');
      expect(serverEnd(octRange.endDate)).toBe('2026-11-01T04:59:59.999Z');

      // 9:00 AM Central on November 1, 2026 (14:00 UTC)
      const novRange = getBusinessReportDateRange('thisMonth', new Date('2026-11-01T14:00:00Z'));
      expect(novRange).toEqual({ startDate: '2026-11-01', endDate: '2026-11-01' });
    });

    it('computes "last6months" and "thisYear" from the Central date', () => {
      const instant = new Date('2026-11-01T15:00:00Z'); // 10:00 AM Central on Nov 1
      const sixMonths = getBusinessReportDateRange('last6months', instant);
      expect(sixMonths).toEqual({ startDate: '2026-05-01', endDate: '2026-11-01' });
      expect(serverStart(sixMonths.startDate)).toBe('2026-05-01T05:00:00.000Z');

      const yearRange = getBusinessReportDateRange('thisYear', instant);
      expect(yearRange).toEqual({ startDate: '2026-01-01', endDate: '2026-11-01' });
      expect(serverStart(yearRange.startDate)).toBe('2026-01-01T06:00:00.000Z');
    });

    it('uses the time zone it is given for the business date', () => {
      expect(getBusinessReportDateRange('thisMonth', new Date('2026-11-01T01:00:00Z'), BUSINESS_TIMEZONE)).toEqual({
        startDate: '2026-10-01',
        endDate: '2026-10-31',
      });
      expect(getBusinessReportDateRange('thisMonth', new Date('2026-11-01T01:00:00Z'), 'Asia/Dhaka')).toEqual({
        startDate: '2026-11-01',
        endDate: '2026-11-01',
      });
    });

    it('exposes PERIOD_OPTIONS containing last30days, thisMonth, last6months, and thisYear', () => {
      const values = PERIOD_OPTIONS.map((opt) => opt.value);
      expect(values).toContain('last30days');
      expect(values).toContain('thisMonth');
      expect(values).toContain('last6months');
      expect(values).toContain('thisYear');
    });
  });

  describe('Part 2: Lead Dates in Business Time Zone (America/Chicago)', () => {
    it('shows an 8 PM Central lead on that day (2026-10-31) instead of tomorrow (2026-11-01)', () => {
      // 8:00 PM Central on October 31, 2026 = 01:00 UTC on November 1, 2026
      const leadCreatedAtUtc = '2026-11-01T01:00:00.000Z';

      // Old buggy behavior did split("T")[0], which yielded "2026-11-01" (tomorrow)
      const buggyDate = leadCreatedAtUtc.split('T')[0];
      expect(buggyDate).toBe('2026-11-01');

      // New timezone-aware behavior correctly places it on October 31 in Central Time
      const correctedDate = formatBusinessDate(leadCreatedAtUtc);
      expect(correctedDate).toBe('2026-10-31');
    });

    it('correctly preserves lead date at late night 11:45 PM Central', () => {
      // 11:45 PM Central on Oct 31, 2026 = 04:45 UTC on Nov 1, 2026
      const lateNightUtc = '2026-11-01T04:45:00.000Z';
      expect(formatBusinessDate(lateNightUtc)).toBe('2026-10-31');
    });

    it('correctly transitions to next day after midnight Central Time (12:15 AM Nov 1)', () => {
      // 12:15 AM Central on Nov 1, 2026 = 05:15 UTC on Nov 1, 2026
      const afterMidnightUtc = '2026-11-01T05:15:00.000Z';
      expect(formatBusinessDate(afterMidnightUtc)).toBe('2026-11-01');
    });

    it('handles already-formatted date-only strings without shift', () => {
      expect(formatBusinessDate('2026-10-31')).toBe('2026-10-31');
      expect(formatBusinessDate(null)).toBe('');
      expect(formatBusinessDate(undefined)).toBe('');
    });
  });

  describe('Part 3: Zoned Date Parts Helper', () => {
    it('correctly extracts zoned year, month, and day for Chicago', () => {
      const instant = new Date('2026-11-01T01:00:00Z');
      const parts = getZonedDateParts(instant, 'America/Chicago');
      expect(parts).toEqual({
        year: 2026,
        month: 10,
        day: 31,
      });
    });
  });
});
