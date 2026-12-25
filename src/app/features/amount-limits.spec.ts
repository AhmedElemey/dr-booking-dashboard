import { answer, internals, setupPage, texts } from '../../testing/phase2';
import { overLimit, MAX_AMOUNT_EGP, MAX_COUNTED_CASH_EGP } from '../core/validators/amount';
import { Advances } from './advances/advances';
import { CashClose } from './finance/cash-close';
import { Expenses } from './expenses/expenses';

/**
 * D5: an amount over the API's limit came back as the general sentence only. The dashboard now says it under the field
 * before it sends anything, and keeps the form closed: a million pounds for a payment, an expense, an advance, a payslip
 * line and a salary; ten million for the cash counted at the close of a day.
 */
const TOO_MUCH = 2_000_000;
const TOO_MUCH_CASH = 11_000_000;

const saveButton = (h: { el: HTMLElement }) =>
  [...h.el.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Save') as
    | HTMLButtonElement
    | undefined;

describe('D5 the amount limits', () => {
  it('reads an amount over the limit as over it, and an empty field as not over anything', () => {
    expect(overLimit(MAX_AMOUNT_EGP)).toBe(false);
    expect(overLimit(MAX_AMOUNT_EGP + 1)).toBe(true);
    expect(overLimit(null)).toBe(false);
    expect(overLimit(MAX_COUNTED_CASH_EGP, MAX_COUNTED_CASH_EGP)).toBe(false);
    expect(overLimit(TOO_MUCH_CASH, MAX_COUNTED_CASH_EGP)).toBe(true);
  });

  it('refuses an expense over a million under the field, and closes the form', async () => {
    const h = setupPage(Expenses);
    h.fixture.detectChanges();
    h.backend.expectOne((r) => r.url.endsWith('/dashboard/expenses/categories')).flush([]);
    h.backend.expectOne((r) => r.url.endsWith('/dashboard/expenses')).flush([]);
    h.backend.expectOne((r) => r.url.endsWith('/dashboard/expenses/money-out')).flush({
      from: '2026-11-01',
      to: '2026-11-14',
      advancesEgp: 0,
      advanceCount: 0,
      payslipsEgp: 0,
      payslipCount: 0,
      expensesEgp: 0,
      expenseCount: 0,
      totalEgp: 0,
      expensesByCategory: [],
      months: [],
    });
    await h.settle();

    internals(h.fixture)['patch']({ amount: TOO_MUCH });
    h.fixture.detectChanges();

    expect(texts(h.el, '.amount-limit').join(' ')).toContain('At most 1,000,000 EGP.');
    expect(saveButton(h)?.disabled).toBe(true);
  });

  it('refuses an advance over a million under the field, and closes the form', async () => {
    const h = setupPage(Advances);
    h.fixture.detectChanges();
    h.backend.expectOne((r) => r.url.endsWith('/dashboard/staff')).flush([]);
    h.backend.expectOne((r) => r.url.endsWith('/dashboard/advances/balances')).flush([]);
    h.backend.expectOne((r) => r.url.endsWith('/dashboard/advances')).flush([]);
    await h.settle();

    internals(h.fixture)['patch']({ amount: TOO_MUCH });
    h.fixture.detectChanges();

    expect(texts(h.el, '.amount-limit').join(' ')).toContain('At most 1,000,000 EGP.');
    expect(saveButton(h)?.disabled).toBe(true);
  });

  it('refuses counted cash over ten million under the field, and closes the day button', async () => {
    const h = setupPage(CashClose, { features: ['cashClose'], role: 'ClinicStaff' });
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/finance/cash-close', {
      businessDate: '2026-11-14',
      figures: {
        businessDate: '2026-11-14',
        cashPaymentsEgp: 1000,
        planCashEgp: 0,
        cashRefundsEgp: 0,
        expectedCashEgp: 1000,
        instaPayEgp: 0,
        walletEgp: 0,
        moneyOutEgp: 0,
      },
      close: null,
      history: [],
    });
    answer(h.backend, 'GET', '/dashboard/finance/cash-close/history', []);
    await h.settle();

    const input = h.el.querySelector('input[type="number"]') as HTMLInputElement;
    input.value = String(TOO_MUCH_CASH);
    input.dispatchEvent(new Event('input'));
    h.fixture.detectChanges();

    expect(texts(h.el, '.amount-limit').join(' ')).toContain('At most 10,000,000 EGP.');
    const close = [...h.el.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Close the day',
    ) as HTMLButtonElement;
    expect(close.disabled).toBe(true);
  });
});
