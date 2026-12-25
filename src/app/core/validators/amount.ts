/**
 * The most the API takes in one amount: a payment, an expense, an advance, a payslip line and a salary. The cash counted
 * at the close of a day has its own, larger limit. The dashboard checks both before it sends, so an amount over the
 * limit is refused under the field it was typed in instead of coming back as the API's general sentence (D5).
 */
export const MAX_AMOUNT_EGP = 1_000_000;
export const MAX_COUNTED_CASH_EGP = 10_000_000;

/** The two limits as the sentence under a field writes them. */
export const MAX_AMOUNT_LABEL = '1,000,000';
export const MAX_COUNTED_CASH_LABEL = '10,000,000';

/** True when an amount the desk typed is over the limit. An empty field is over nothing. */
export function overLimit(amount: number | null | undefined, limit = MAX_AMOUNT_EGP): boolean {
  return amount !== null && amount !== undefined && amount > limit;
}
