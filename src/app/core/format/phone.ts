import { normalizeEgyptPhone } from '../validators/phone';

/**
 * A phone number as the dashboard shows it.
 *
 * The API stores an Egyptian mobile in the E.164 form (+201012345678), but the dashboard also renders numbers
 * that came from a form, a receipt or an import, so the display normalises to the +20 form itself rather than
 * trusting the value it was handed. Anything that is not an Egyptian mobile - a landline, a foreign number -
 * is left exactly as it came: guessing its country would be worse than showing what we were given.
 */
export function displayPhone(phone: string | null | undefined): string {
  const value = (phone ?? '').trim();
  return value ? (normalizeEgyptPhone(value) ?? value) : '';
}

/**
 * Whether a line of text is a phone number rather than a name. The print sheet uses it to give the number its own
 * direction: a name takes the page's direction, a bare number would take the page's too and drag its `+` to the wrong end.
 */
export function isPhoneText(value: string | null | undefined): boolean {
  return /^\+?\d[\d\s-]{6,}$/.test((value ?? '').trim());
}
