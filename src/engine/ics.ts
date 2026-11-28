/**
 * Export of a list's daily top picks as an iCalendar (.ics) file.
 */
import { addDays } from './calendar';
import { collectMonthSummaries } from './pick';
import { DEFAULT_HOME_REGION, type HomeRegion } from './region';
import type { TitleRecord } from './types';

function escapeIcsText(s: string): string {
  return s
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

export function generateIcsCalendar(
  titles: TitleRecord[],
  year: number,
  month?: number | null,
  listName = 'watchlist',
  region: HomeRegion = DEFAULT_HOME_REGION
): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Film for the Day//FFTD//EN',
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:Film for the Day (${listName})`,
  ];

  const months = month ? [month] : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

  for (const m of months) {
    const summaries = collectMonthSummaries(titles, year, m, region);
    for (const daySummary of summaries) {
      const top = daySummary.topPick;
      if (!top || !top.has_exact) continue;
      const startStr = `${daySummary.date.year}${String(daySummary.date.month).padStart(2, '0')}${String(daySummary.date.day).padStart(2, '0')}`;
      const nextDay = addDays(daySummary.date, 1);
      const endStr = `${nextDay.year}${String(nextDay.month).padStart(2, '0')}${String(nextDay.day).padStart(2, '0')}`;
      const exactReasons = top.reasons
        .filter((r) => r.delta === 0)
        .slice(0, 4)
        .map((r) => `• ${r.text}`)
        .join('\n');
      const yearSuffix = top.year ? ` (${top.year})` : '';
      const summary = `🎬 ${top.title}${yearSuffix}`;
      const desc = `${exactReasons}\nIMDb: https://www.imdb.com/title/${top.id}/`;

      lines.push('BEGIN:VEVENT');
      lines.push(`UID:fftd-${listName}-${startStr}-${top.id}@film-for-the-day`);
      lines.push(`DTSTAMP:${stamp}`);
      lines.push(`DTSTART;VALUE=DATE:${startStr}`);
      lines.push(`DTEND;VALUE=DATE:${endStr}`);
      lines.push(`SUMMARY:${escapeIcsText(summary)}`);
      lines.push(`DESCRIPTION:${escapeIcsText(desc)}`);
      lines.push(`URL:https://www.imdb.com/title/${top.id}/`);
      lines.push('END:VEVENT');
    }
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}
