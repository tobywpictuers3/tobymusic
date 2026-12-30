// Imported by storage.ts, so keep this module free of runtime imports.
import type { ScheduleTemplate, WeeklyScheduleData } from './types';

const dateKey = (value: unknown): string => {
  const match = String(value ?? '').match(/^\d{4}-\d{2}-\d{2}/);
  return match ? match[0] : '';
};

const localToday = (now: Date): string =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jerusalem' }).format(now);

/** Assignments saved before `since` existed count from the week it was introduced. */
const HISTORY_START = '2026-12-27';

/**
 * A timetable change must not rewrite the past: on a past date, a fixed slot is
 * shown only if it was already assigned then. Saved lessons are not affected,
 * and today and future dates always follow the active timetable.
 */
export const isFixedSlotShownOnDate = (
  template: Pick<ScheduleTemplate, 'activatedAt'>,
  slot: { since?: string },
  date: string,
  now: Date = new Date(),
): boolean => {
  if (date >= localToday(now)) return true;
  return date >= (dateKey(slot.since) || HISTORY_START) && date >= dateKey(template.activatedAt);
};

/** Dates new or reassigned slots; an unchanged assignment keeps its own date. */
export const stampScheduleChanges = (
  previous: WeeklyScheduleData | undefined,
  next: WeeklyScheduleData,
  now: Date = new Date(),
): WeeklyScheduleData => {
  const today = localToday(now);
  return Object.fromEntries(Object.entries(next || {}).map(([day, slots]) => [
    day,
    Object.fromEntries(Object.entries(slots || {}).map(([time, slot]) => {
      const { since: _ignored, ...rest } = slot;
      const old = previous?.[day]?.[time];
      const since = old && old.studentId === slot.studentId ? old.since : today;
      return [time, since ? { ...rest, since } : rest];
    })),
  ]));
};
