// Calendar days ("2026-12-26") in the member's own time zone.
//
// new Date("2026-12-26") means midnight in London, which is still December 25
// in the United States. These helpers keep the day the member picked.

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** The start of that day (or its last second) where the member is. Null if it is not a day. */
export function dayToDate(day: string | null | undefined, end = false): Date | null {
  const m = DAY.exec((day ?? '').slice(0, 10));
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3], end ? 23 : 0, end ? 59 : 0, end ? 59 : 0);
  // Reject days that do not exist, such as February 30.
  return d.getMonth() === +m[2] - 1 ? d : null;
}

/** The calendar day of a moment, where the member is. */
export function dateToDay(d: Date): string {
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
