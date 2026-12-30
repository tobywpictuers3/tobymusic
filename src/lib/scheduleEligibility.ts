import type { Student } from './types';
import { getSchoolYearBounds, getSchoolYearForDate } from './schoolYear';

const dateKey = (value: unknown): string => {
  const match = String(value ?? '').match(/^\d{4}-\d{2}-\d{2}/);
  return match ? match[0] : '';
};

/**
 * Whether a fixed-schedule (template) lesson applies to a student on a date.
 *
 * `startDate` is the ORIGINAL joining date, so it must not decide which school
 * year the student stops in: a continuing student who joined in an earlier year
 * is still scheduled. This applies to every payment track, including per-lesson.
 *
 * - Nothing before the joining date.
 * - An explicit endDate is always respected.
 * - A student who left is scheduled only until leftDate.
 * - Otherwise lessons run to the end of the current school year (or of the
 *   joining year, when she joins in a later one).
 */
export const isStudentScheduledOnDate = (
  student: Pick<Student, 'startDate' | 'endDate' | 'isActive' | 'leftDate'>,
  lessonDate: string,
  now: Date = new Date(),
): boolean => {
  const start = dateKey(student.startDate);
  if (start && lessonDate < start) return false;

  const explicitEnd = dateKey(student.endDate);
  if (explicitEnd && lessonDate > explicitEnd) return false;

  const currentYear = getSchoolYearForDate(now);
  const startYear = start ? getSchoolYearForDate(start) : currentYear;

  if (student.isActive === false) {
    const left = dateKey(student.leftDate);
    return lessonDate <= (left || getSchoolYearBounds(startYear).end);
  }

  if (explicitEnd) return true;
  return lessonDate <= getSchoolYearBounds(Math.max(startYear, currentYear)).end;
};
