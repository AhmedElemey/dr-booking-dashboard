import { PaymentReceipt, ReceiptLabels, escapeHtml, forLines, money, receiptHtml } from './payment-receipt';

const labels: ReceiptLabels = {
  title: 'Payment receipt',
  clinic: 'Clinic',
  patient: 'Patient',
  date: 'Date',
  amount: 'Amount',
  method: 'Method',
  whatFor: 'For',
  refunded: 'Refunded',
  netPaid: 'Net paid',
  remaining: 'Remaining balance',
  receiptId: 'Receipt no.',
  print: 'Print',
  close: 'Close',
  blocked: 'Blocked',
};

const receipt: PaymentReceipt = {
  paymentId: 'p1',
  receiptId: 'A1B2C3D4',
  kind: 'desk',
  status: 'Paid',
  clinicNameAr: 'عيادة <نور>',
  clinicNameEn: 'Noor <Clinic>',
  clinicAddressAr: 'القاهرة',
  clinicAddressEn: 'Cairo',
  clinicPhone: '+20221111111',
  patientName: 'Hala <Samir>',
  paidOn: '2026-12-20',
  amountEgp: 300,
  method: 'InstaPay',
  for: [{ ar: 'زيارة يوم 2026-12-20', en: 'visit on 2026-12-20' }],
  refundedEgp: null,
  netPaidEgp: null,
  remainingEgp: 700.5,
  disclaimerAr: 'هذا إيصال استلام نقدية وليس فاتورة ضريبية.',
  disclaimerEn: 'This is a payment receipt, not a tax invoice.',
};

describe('payment receipt print', () => {
  it('escapes html and keeps two decimals', () => {
    expect(escapeHtml(`<a href="x">&'`)).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&#39;');
    expect(money(300)).toBe('300.00');
    expect(money(1183.335)).toBe('1183.34');
  });

  it('prints the amount, the method, the remaining and both disclaimers', () => {
    const html = receiptHtml(receipt, 'en', labels);
    expect(html).toContain('dir="ltr"');
    expect(html).toContain('300.00');
    expect(html).toContain('InstaPay');
    expect(html).toContain('700.50');
    expect(html).toContain('A1B2C3D4');
    expect(html).toContain(receipt.disclaimerAr);
    expect(html).toContain(receipt.disclaimerEn);
  });

  it('escapes the clinic and the patient and never prints a raw tag', () => {
    const html = receiptHtml(receipt, 'ar', labels);
    expect(html).toContain('dir="rtl"');
    expect(html).toContain('عيادة &lt;نور&gt;');
    expect(html).toContain('Hala &lt;Samir&gt;');
    expect(html).not.toContain('<نور>');
    expect(html).not.toContain('<Samir>');
  });

  it('prints the for-line in the language being printed', () => {
    expect(forLines(receipt, 'ar')).toEqual(['زيارة يوم 2026-12-20']);
    expect(forLines(receipt, 'en')).toEqual(['visit on 2026-12-20']);
    expect(receiptHtml(receipt, 'en', labels)).toContain('visit on 2026-12-20');
    expect(receiptHtml(receipt, 'ar', labels)).toContain('زيارة يوم 2026-12-20');
  });

  it('prints the refunded figure and the net paid only when part of it went back', () => {
    const plain = receiptHtml(receipt, 'en', labels);
    expect(plain).not.toContain('Refunded');
    expect(plain).not.toContain('Net paid');

    const refunded = receiptHtml({ ...receipt, refundedEgp: 100, netPaidEgp: 200 }, 'en', labels);
    expect(refunded).toContain('Refunded');
    expect(refunded).toContain('100.00');
    expect(refunded).toContain('Net paid');
    expect(refunded).toContain('200.00');
  });

  it('leaves the remaining line out when the answer carries no balance', () => {
    const hidden = receiptHtml({ ...receipt, remainingEgp: null }, 'en', labels);
    expect(hidden).not.toContain('Remaining balance');
    expect(receiptHtml(receipt, 'en', labels)).toContain('Remaining balance');
  });

  it('prints a plan installment as the plan and its number', () => {
    const plan: PaymentReceipt = {
      ...receipt,
      kind: 'plan',
      method: 'Cash',
      for: [{ ar: 'خطة: خطة علاج، القسط 1', en: 'plan: خطة علاج, installment 1' }],
    };
    const html = receiptHtml(plan, 'en', labels);
    expect(html).toContain('plan: خطة علاج, installment 1');
    expect(html).toContain('Cash');
  });
});
