import { formatDateKey } from '../../core/time/clinic-time';

/**
 * The receipt a patient takes away (F5.2, Dec 22, 2026). The backend answers everything it shows in one call, in both
 * languages, so the sheet on the screen and the printed page are drawn from the same numbers: the clinic, the patient,
 * the day, the amount and the way it came in, what it was for, what went back and what is left, and the line that says
 * this is a receipt for cash and not a tax invoice.
 */
export interface PaymentReceipt {
  paymentId: string;
  /** The payment's own short id: no running number, so a receipt never starts to look like a tax document. */
  receiptId: string;
  /** `desk` for a payment the desk recorded, `plan` for money taken against a treatment-plan installment. */
  kind: string;
  status: string;
  clinicNameAr: string;
  clinicNameEn: string;
  clinicAddressAr: string;
  clinicAddressEn: string;
  clinicPhone: string;
  patientName: string;
  paidOn: string;
  amountEgp: number;
  method: string;
  /** What it was for, in both languages: a visit on a day, or a plan and its installment. */
  for: { ar: string; en: string }[];
  refundedEgp: number | null;
  netPaidEgp: number | null;
  /** The patient's balance as the payments screen shows it to this caller, or null when it shows them nothing. */
  remainingEgp: number | null;
  disclaimerAr: string;
  disclaimerEn: string;
}

/** The words the sheet and the printed page put around the figures, in the language the dashboard is running in. */
export interface ReceiptLabels {
  title: string;
  clinic: string;
  patient: string;
  date: string;
  amount: string;
  method: string;
  /** The receipt's own method, already in the receipt's language. */
  methodName: string;
  whatFor: string;
  refunded: string;
  netPaid: string;
  remaining: string;
  receiptId: string;
  print: string;
  close: string;
  blocked: string;
}

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

/** The translation key of the way the money came in. The API sends its own name for it: `Cash`, `InstaPay`, `Wallet`... */
export function methodKey(method: string): string {
  return `payments.method.${method}`;
}

/** Two decimals, the way every other money figure on the dashboard is printed. */
export function money(value: number): string {
  return (Math.round((value + Number.EPSILON) * 100) / 100).toFixed(2);
}

/** A date-only payment date, localized like the dashboard's other date keys. */
export function formatReceiptDate(paidOn: string, lang: string): string {
  return formatDateKey(paidOn, 'ccc d LLL yyyy', lang === 'ar' ? 'ar' : 'en');
}

/**
 * What it was for, in the language being printed: the backend answers both, the page shows one. A date after Arabic
 * words reads backwards (23-12-2026) unless it is isolated as left-to-right.
 */
export function forLines(receipt: PaymentReceipt, lang: string): string[] {
  const ar = lang === 'ar';
  return (receipt.for ?? []).map((line) => (ar ? line.ar : line.en))
    .filter((line) => !!line)
    .map((line) => line.replace(/\d{4}-\d{2}-\d{2}/g, '\u2066$&\u2069'));
}

/** A self-contained printable receipt (A4, RTL-aware), carrying the disclaimer in both languages. */
export function receiptHtml(receipt: PaymentReceipt, lang: string, labels: ReceiptLabels): string {
  const ar = lang === 'ar';
  const dir = ar ? 'rtl' : 'ltr';
  const clinicName = ar ? receipt.clinicNameAr : receipt.clinicNameEn;
  const clinicAddress = ar ? receipt.clinicAddressAr : receipt.clinicAddressEn;
  const lines = forLines(receipt, lang)
    .map((line) => `<li>${escapeHtml(line)}</li>`)
    .join('');
  const row = (label: string, value: string, extra = '') =>
    `<dt>${escapeHtml(label)}</dt><dd${extra}>${escapeHtml(value)}</dd>`;
  const refunded =
    receipt.refundedEgp === null
      ? ''
      : row(labels.refunded, `${money(receipt.refundedEgp)} ${ar ? 'جنيه' : 'EGP'}`) +
        row(labels.netPaid, `${money(receipt.netPaidEgp ?? 0)} ${ar ? 'جنيه' : 'EGP'}`);
  const remaining =
    receipt.remainingEgp === null
      ? ''
      : row(labels.remaining, `${money(receipt.remainingEgp)} ${ar ? 'جنيه' : 'EGP'}`);
  return `<!doctype html>
<html lang="${escapeHtml(lang)}" dir="${dir}">
<head>
<meta charset="utf-8">
<title>${escapeHtml(labels.title)} - ${escapeHtml(receipt.patientName)}</title>
<style>
  @page { size: A4; margin: 18mm; }
  body { font-family: system-ui, "Segoe UI", Tahoma, Arial, sans-serif; color: #111; line-height: 1.5; }
  .clinic { font-size: 20px; font-weight: 700; margin: 0 0 2px; }
  .address { color: #555; font-size: 13px; margin: 0 0 2px; }
  h1 { font-size: 22px; margin: 18px 0 4px; }
  .id { color: #555; font-size: 13px; margin: 0 0 12px; }
  .meta { display: grid; grid-template-columns: auto 1fr; gap: 4px 12px; margin: 14px 0; font-size: 14px; }
  .meta dt { color: #555; }
  .meta dd { margin: 0; font-weight: 600; }
  .amount { font-size: 26px; font-weight: 700; margin: 12px 0 2px; }
  ul.for { margin: 4px 0 16px; padding-inline-start: 18px; font-size: 15px; }
  .disclaimer { margin-block-start: 28px; border-block-start: 1px solid #111; padding-block-start: 10px; font-size: 13px; color: #333; }
  .disclaimer p { margin: 0 0 4px; }
</style>
</head>
<body>
<div class="clinic">${escapeHtml(clinicName)}</div>
<div class="address">${escapeHtml(clinicAddress)}</div>
<div class="address" dir="ltr">${escapeHtml(receipt.clinicPhone)}</div>
<h1>${escapeHtml(labels.title)}</h1>
<p class="id">${escapeHtml(labels.receiptId)}: <span dir="ltr">${escapeHtml(receipt.receiptId)}</span></p>
<dl class="meta">
  ${row(labels.patient, receipt.patientName)}
  ${row(labels.date, formatReceiptDate(receipt.paidOn, lang))}
  ${row(labels.method, labels.methodName)}
</dl>
<p class="amount" dir="ltr">${money(receipt.amountEgp)} ${ar ? 'جنيه' : 'EGP'}</p>
<p class="id">${escapeHtml(labels.whatFor)}</p>
<ul class="for">${lines}</ul>
<dl class="meta">
  ${refunded}
  ${remaining}
</dl>
<div class="disclaimer">
  <p dir="rtl">${escapeHtml(receipt.disclaimerAr)}</p>
  <p dir="ltr">${escapeHtml(receipt.disclaimerEn)}</p>
</div>
</body>
</html>`;
}

/** Opens the receipt in a new window and starts the print dialog. False when the browser blocked the window. */
export function printReceipt(html: string): boolean {
  const win = window.open('', '_blank');
  if (!win) return false;
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  win.print();
  return true;
}
