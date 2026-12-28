import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { vi } from 'vitest';

import { internals, setupPage, texts } from '../../../testing/phase2';
import { LanguageService } from '../../core/i18n/language.service';
import { formatDateKey } from '../../core/time/clinic-time';
import {
  PaymentReceipt,
  ReceiptLabels,
  escapeHtml,
  forLines,
  formatReceiptDate,
  money,
  receiptHtml,
} from './payment-receipt';
import { PaymentReceiptSheet } from './payment-receipt-sheet';

const labels: ReceiptLabels = {
  title: 'Payment receipt',
  clinic: 'Clinic',
  patient: 'Patient',
  date: 'Date',
  amount: 'Amount',
  method: 'Method',
  methodName: 'InstaPay',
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
    expect(forLines(receipt, 'ar')).toEqual(['زيارة يوم \u20662026-12-20\u2069']);
    expect(forLines(receipt, 'en')).toEqual(['visit on \u20662026-12-20\u2069']);
    expect(receiptHtml(receipt, 'en', labels)).toContain('visit on \u20662026-12-20\u2069');
    expect(receiptHtml(receipt, 'ar', labels)).toContain('زيارة يوم \u20662026-12-20\u2069');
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
    const html = receiptHtml(plan, 'en', { ...labels, methodName: 'Cash' });
    expect(html).toContain('plan: خطة علاج, installment 1');
    expect(html).toContain('Cash');
  });
});

describe('the receipt on the screen', () => {
  it.each(['en', 'ar'] as const)(
    'formats the receipt date in %s on screen and on paper',
    (lang) => {
      const formatted = formatDateKey(receipt.paidOn, 'ccc d LLL yyyy', lang);
      expect(formatReceiptDate(receipt.paidOn, lang)).toBe(formatted);
      expect(formatted).not.toBe(receipt.paidOn);
      expect(receiptHtml(receipt, lang, labels)).toContain(`<dd>${formatted}</dd>`);

      const h = setupPage(PaymentReceiptSheet, {
        lang,
        providers: [
          { provide: MAT_DIALOG_DATA, useValue: receipt },
          { provide: MatDialogRef, useValue: { close: vi.fn() } },
        ],
      });
      TestBed.inject(LanguageService).language.set(lang);
      h.fixture.detectChanges();
      expect(texts(h.el, '.meta dd')).toContain(formatted);
    },
  );

  it.each([
    ['ar', 'Cash', 'نقدًا'],
    ['ar', 'InstaPay', 'إنستاباي'],
    ['ar', 'Wallet', 'محفظة'],
    ['ar', 'Online', 'إلكتروني'],
    ['en', 'Cash', 'Cash'],
    ['en', 'InstaPay', 'InstaPay'],
    ['en', 'Wallet', 'Wallet'],
    ['en', 'Online', 'Online'],
  ] as const)('names the method in %s, on the sheet and on paper: %s', (lang, method, name) => {
    const write = vi.fn();
    const paper = { document: { open: vi.fn(), write, close: vi.fn() }, focus: vi.fn(), print: vi.fn() };
    const opened = vi.spyOn(window, 'open').mockReturnValue(paper as unknown as Window);
    const h = setupPage(PaymentReceiptSheet, {
      lang,
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: { ...receipt, method } },
        { provide: MatDialogRef, useValue: { close: vi.fn() } },
      ],
    });
    TestBed.inject(LanguageService).language.set(lang);
    h.fixture.detectChanges();

    expect(texts(h.el, '.meta dd')).toContain(name);
    internals(h.fixture)['print']();
    expect(write.mock.calls[0][0]).toContain(`<dd>${name}</dd>`);
    opened.mockRestore();
  });
});
