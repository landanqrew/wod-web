/** The calendar day a moment falls on here, as `YYYY-MM-DD`. */
export function localDateOf(iso?: string): string {
  const date = iso ? new Date(iso) : new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Move a moment to another local day at the same time, but never later than now. */
export function onLocalDate(iso: string, localDate: string, now = new Date()): string {
  if (localDateOf(iso) === localDate) return iso;
  const [year, month, day] = localDate.split("-").map(Number);
  const moved = new Date(iso);
  moved.setFullYear(year, month - 1, day);
  return new Date(Math.min(moved.getTime(), now.getTime())).toISOString();
}
