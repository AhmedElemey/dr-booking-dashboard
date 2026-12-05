/**
 * Money as the UI shows it: whole pounds, or two decimals when there are piastres, with thousands grouped
 * (5,200). The currency label itself comes from the template ('common.egp'), as it does on every other screen.
 */
export function egp(value: number | null | undefined): string {
  if (value === null || value === undefined) return '-';
  const whole = Number.isInteger(value);
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  }).format(value);
}

/** Empty string (form input) or NaN to null, otherwise the number. */
export function numOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isNaN(n) ? null : n;
}
