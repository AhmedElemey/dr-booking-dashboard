import { HttpErrorResponse } from '@angular/common/http';

import { ProblemDetails } from '../api/models';

/** Error codes the UI has a localized message for (keys under `errors.*`). */
export const KNOWN_ERROR_CODES = [
  'VALIDATION_FAILED',
  'OTP_INVALID',
  'OTP_EXPIRED',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'NOT_FOUND',
  'SLOT_TAKEN',
  // A past slot and a slot of another doctor are refusals the desk can act on, so they get their own words
  // instead of the generic UNKNOWN one.
  'SLOT_IN_PAST',
  'SLOT_OTHER_DOCTOR',
  'SLOT_UNAVAILABLE',
  'SLOT_RESERVED',
  // A slot with a visit on it is never deleted (#279); the desk is told why, not just that it failed.
  'SLOT_HAS_VISIT',
  'SLOT_OVERLAP',
  'INVALID_TRANSITION',
  'CANCEL_WINDOW_PASSED',
  'PHONE_IN_USE',
  'BOOKING_LIMIT',
  'RATE_LIMITED',
  'FEATURE_DISABLED',
  'DEMO_UPLOADS_DISABLED',
  'CLINIC_CLOSED',
  'DOCTOR_ON_LEAVE',
  // A patient block can refuse a desk booking too; the receptionist needs a specific reason, not a generic error.
  'PATIENT_BLOCKED_AT_CLINIC',
  'COUPON_INVALID',
  // A coupon that only works on a patient's first booking (Ahmed, Dec 22, 2026): a refusal the patient can act on,
  // so it says why instead of the generic message.
  'COUPON_FIRST_BOOKING_ONLY',
  'ALREADY_REVIEWED',
  'NOT_REVIEWABLE',
  'PAYMENT_NOT_ALLOWED',
  // One payment holds at most 1,000,000 EGP (backend #330): a slip of the finger, so the desk is told the limit.
  'PAYMENT_AMOUNT_TOO_LARGE',
  // A plan or an installment with money on it is kept (#280): the message says cancel, because a recorded
  // payment is cancelled and never deleted.
  // D8: a draft plan takes no payment, so the API's refusal says to start the plan first.
  'PLAN_NOT_STARTED',
  'PLAN_HAS_PAYMENTS',
  'INSTALLMENT_HAS_PAYMENTS',
  // A desk payment allocated to a plan or an installment keeps it too: the allocation would go with the plan's
  // installments, so the desk is told the amount is recorded, not just that the delete failed.
  'PLAN_HAS_ALLOCATIONS',
  'INSTALLMENT_HAS_ALLOCATIONS',
  // A plan discount (F8): too big for what is unpaid, a plan that takes none, and lines that are locked while one is on.
  'DISCOUNT_EXCEEDS_REMAINING',
  'PLAN_NOT_DISCOUNTABLE',
  'PLAN_HAS_DISCOUNT',
  'VIDEO_NOT_OPEN',
  'VISIT_NOT_OPEN',
  'ALREADY_WAITING',
  'PROVIDER_ERROR',
  'RECORD_LOCKED',
  'INTERNAL_ERROR',
  // The database ran out of time (#276): load, not a bug, so it gets its own words instead of the internal one.
  'SERVICE_BUSY',
  'MEMBER_HAS_APPOINTMENTS',
  // Item 14: the dashboard adds doctors now, and the same number twice is a message the admin can act on.
  'MEMBERSHIP_EXISTS',
  'LAST_ADMIN',
  'DOCTOR_NOT_ON_CLINIC',
  // An import file nobody can read, and a template name the doctor already uses: each says what to do next.
  'PATIENT_IMPORT_FILE_UNREADABLE',
  // A file with a header and nothing under it, or only blank lines, is refused by the API (D6): the desk is told the
  // file has no patients, not that something went wrong.
  'PATIENT_IMPORT_FILE_EMPTY',
  'PATIENT_ALREADY_BLOCKED',
  'PRESCRIPTION_TEMPLATE_NAME_TAKEN',
] as const;

export function problemOf(error: unknown): ProblemDetails | null {
  if (error instanceof HttpErrorResponse && error.error && typeof error.error === 'object') {
    return error.error as ProblemDetails;
  }
  return null;
}

/** Stable machine code for an HTTP failure: the API's `code`, or one derived from the status. */
export function errorCode(error: unknown): string {
  const problem = problemOf(error);
  if (problem?.code) return problem.code;
  if (error instanceof HttpErrorResponse) {
    if (error.status === 0) return 'NETWORK';
    if (error.status === 401) return 'UNAUTHORIZED';
    if (error.status === 403) return 'FORBIDDEN';
    if (error.status === 404) return 'NOT_FOUND';
    if (error.status === 429) return 'RATE_LIMITED';
    if (error.status >= 500) return 'INTERNAL_ERROR';
  }
  if (error && typeof error === 'object' && 'code' in error) {
    return String((error as { code: unknown }).code);
  }
  return 'UNKNOWN';
}

/** Whether the API refused the call for this member rather than failing at it. */
export function isForbidden(error: unknown): boolean {
  return errorCode(error) === 'FORBIDDEN';
}

/** Field messages of a VALIDATION_FAILED problem (`errors{field: [message]}`), flattened. */
export function validationMessages(error: unknown, limit = 3): string[] {
  const errors = problemOf(error)?.errors;
  if (!errors || typeof errors !== 'object') return [];
  return Object.values(errors)
    .flatMap((list) => (Array.isArray(list) ? list : [list]))
    .filter((m): m is string => typeof m === 'string' && m.trim() !== '')
    .slice(0, limit);
}

/** Translation key for an error code, falling back to a generic message. */
export function errorMessageKey(code: string): string {
  const known = (KNOWN_ERROR_CODES as readonly string[]).includes(code);
  return known || code === 'NETWORK' || code === 'ROLE_NOT_ALLOWED'
    ? `errors.${code}`
    : 'errors.UNKNOWN';
}

/** Reasons the backend gives with COUPON_INVALID (keys under `couponReason.*`). */
export const COUPON_REASONS = [
  'NotFound',
  'Expired',
  'NotStarted',
  'Exhausted',
  'PerPatientLimit',
  'NotApplicable',
  'NoPrice',
] as const;

/** Translation key for the more specific COUPON_INVALID reason, if the problem names one. */
export function couponReasonKey(error: unknown): string | null {
  const reason = problemOf(error)?.reason;
  return reason && (COUPON_REASONS as readonly string[]).includes(reason)
    ? `couponReason.${reason}`
    : null;
}

/** Known English `detail` texts of INVALID_TRANSITION, mapped to localized keys (`transitionDetail.*`). */
export const TRANSITION_DETAILS: Record<string, string> = {
  'The visit has not started yet.': 'notStarted',
  'Check-in opens on the day of the visit.': 'checkInDay',
  'The visit has already started; mark it completed or no-show instead.': 'alreadyStarted',
  'Another patient is with the doctor now.': 'anotherInRoom',
  'Only a completed or no-show visit can be corrected.': 'correctOnly',
  'Status corrections are allowed within 24 hours of closing the visit.': 'correctWindow',
  'The appointment was changed by someone else. Reload and try again.': 'changedByOther',
  'The appointment has no insurance claim.': 'noInsuranceClaim',
};

/** The localized key (and params) for a known INVALID_TRANSITION detail, or null to show the raw detail. */
export function transitionDetailKey(detail: string): { key: string; status?: string } | null {
  const text = detail.trim();
  const known = TRANSITION_DETAILS[text];
  if (known) return { key: `transitionDetail.${known}` };
  const already = /^The appointment is already (\w+)\.$/.exec(text);
  if (already) {
    return { key: 'transitionDetail.alreadyStatus', status: already[1] };
  }
  return null;
}
