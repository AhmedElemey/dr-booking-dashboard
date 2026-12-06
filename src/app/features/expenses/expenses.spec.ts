import { setupPage } from '../../../testing/phase2';
import { Expenses } from './expenses';

const rent = {
  id: 'e1',
  categoryId: 'c1',
  categoryName: 'Rent',
  amountEgp: 1200,
  spentOn: '2026-11-02',
  note: 'November rent',
  isAutomatic: false,
  payslipId: null,
  status: 'Recorded',
  voidedAt: null,
  voidedReason: null,
  createdByUserId: 'u1',
  createdAt: '2026-11-02T09:00:00Z',
  hasReceipt: false,
  receiptFileName: null,
  receiptBytes: null,
  receiptUploadedAt: null,
};

const moneyOut = {
  from: '2026-11-01',
  to: '2026-11-14',
  advancesEgp: 500,
  advanceCount: 1,
  payslipsEgp: 0,
  payslipCount: 0,
  expensesEgp: 1200,
  expenseCount: 1,
  totalEgp: 1700,
  expensesByCategory: [{ categoryId: 'c1', name: 'Rent', totalEgp: 1200, count: 1 }],
  months: [
    {
      month: '2026-11',
      advancesEgp: 500,
      advanceCount: 1,
      payslipsEgp: 0,
      payslipCount: 0,
      expensesEgp: 1200,
      expenseCount: 1,
      totalEgp: 1700,
    },
  ],
};

describe('Expenses', () => {
  it('lists the expenses of the range and the money that left the clinic', async () => {
    const h = setupPage(Expenses);
    h.fixture.detectChanges();

    h.backend
      .expectOne((r) => r.url.endsWith('/dashboard/expenses/categories'))
      .flush([
        { id: 'c1', name: 'Rent', isSystem: false },
        { id: 'c2', name: 'Salaries', isSystem: true },
      ]);
    h.backend
      .expectOne((r) => r.url.endsWith('/dashboard/expenses'))
      .flush([rent], { headers: { 'X-Total-Count': '1' } });
    h.backend
      .expectOne((r) => r.url.endsWith('/dashboard/expenses/money-out'))
      .flush(moneyOut);
    await h.settle();

    expect(h.el.textContent).toContain('November rent');
    expect(h.el.textContent).toContain('1,200');
    expect(h.el.textContent).toContain('1,700');
  });

  it('keeps the record button disabled until an amount and a category are chosen', async () => {
    const h = setupPage(Expenses);
    h.fixture.detectChanges();

    h.backend
      .expectOne((r) => r.url.endsWith('/dashboard/expenses/categories'))
      .flush([{ id: 'c1', name: 'Rent', isSystem: false }]);
    h.backend.expectOne((r) => r.url.endsWith('/dashboard/expenses')).flush([]);
    h.backend
      .expectOne((r) => r.url.endsWith('/dashboard/expenses/money-out'))
      .flush({ ...moneyOut, expensesEgp: 0, expenseCount: 0, totalEgp: 500 });
    await h.settle();

    const buttons = [...h.el.querySelectorAll('button')];
    const save = buttons.find((button) => button.textContent?.trim() === 'Save') as HTMLButtonElement;
    expect(save.disabled).toBe(true);
  });
});
