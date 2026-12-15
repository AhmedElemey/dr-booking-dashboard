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
    // The day reads as dd/MM/yyyy, the way every other screen shows a clinic day.
    expect(h.el.textContent).toContain('02/11/2026');
  });

  it('keeps the record button disabled until an amount and a category are chosen', async () => {
    const h = setupPage(Expenses);
    h.fixture.detectChanges();

    h.backend
      .expectOne((r) => r.url.endsWith('/dashboard/expenses/categories'))
      .flush([
        { id: 'c1', name: 'Rent', isSystem: false },
        // Payroll writes this row itself, so the record form must not offer it, whatever it is called.
        { id: 'c9', name: 'مرتبات', isSystem: true },
      ]);
    h.backend.expectOne((r) => r.url.endsWith('/dashboard/expenses')).flush([]);
    h.backend
      .expectOne((r) => r.url.endsWith('/dashboard/expenses/money-out'))
      .flush({ ...moneyOut, expensesEgp: 0, expenseCount: 0, totalEgp: 500 });
    await h.settle();

    const buttons = [...h.el.querySelectorAll('button')];
    const save = buttons.find((button) => button.textContent?.trim() === 'Save') as HTMLButtonElement;
    expect(save.disabled).toBe(true);

    const component = h.fixture.componentInstance as unknown as {
      spendableCategories(): { name: string }[];
    };
    expect(component.spendableCategories().map((c) => c.name)).toEqual(['Rent']);
  });

  it('voids an expense with a reason and reloads the range', async () => {
    const h = setupPage(Expenses);
    h.fixture.detectChanges();

    h.backend
      .expectOne((r) => r.url.endsWith('/dashboard/expenses/categories'))
      .flush([{ id: 'c1', name: 'Rent', isSystem: false }]);
    h.backend
      .expectOne((r) => r.url.endsWith('/dashboard/expenses'))
      .flush([rent], { headers: { 'X-Total-Count': '1' } });
    h.backend
      .expectOne((r) => r.url.endsWith('/dashboard/expenses/money-out'))
      .flush(moneyOut);
    await h.settle();

    const voidButton = [...h.el.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Void',
    ) as HTMLButtonElement;
    voidButton.click();
    h.fixture.detectChanges();

    const voidPanel = [...h.el.querySelectorAll('section.panel')].find((panel) =>
      panel.textContent?.includes('Void this expense'),
    ) as HTMLElement;
    const reason = voidPanel.querySelector('input') as HTMLInputElement;
    reason.value = 'Recorded twice';
    reason.dispatchEvent(new Event('input'));
    h.fixture.detectChanges();

    const save = [...voidPanel.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Save',
    ) as HTMLButtonElement;
    save.click();

    const post = h.backend.expectOne((r) => r.method === 'POST');
    expect(post.request.url).toContain('/dashboard/expenses/e1/void');
    expect(post.request.body).toEqual({ reason: 'Recorded twice' });
    post.flush({ ...rent, status: 'Voided', voidedReason: 'Recorded twice' });
  });

  it('offers no receipt on the automatic payroll row, which the backend refuses', async () => {
    const automatic = {
      ...rent,
      id: 'e9',
      categoryName: 'مرتبات',
      note: null,
      isAutomatic: true,
      payslipId: 'p1',
    };
    const h = setupPage(Expenses);
    h.fixture.detectChanges();

    h.backend
      .expectOne((r) => r.url.endsWith('/dashboard/expenses/categories'))
      .flush([{ id: 'c9', name: 'مرتبات', isSystem: true }]);
    h.backend
      .expectOne((r) => r.url.endsWith('/dashboard/expenses'))
      .flush([automatic], { headers: { 'X-Total-Count': '1' } });
    h.backend
      .expectOne((r) => r.url.endsWith('/dashboard/expenses/money-out'))
      .flush(moneyOut);
    await h.settle();

    const labels = [...h.el.querySelectorAll('tbody button')].map((button) => button.textContent?.trim());
    expect(labels).not.toContain('Attach a receipt');
    expect(labels).not.toContain('Void');
  });

  // A phone turns these tables into cards, and the header row is not there: without a label on each cell the
  // numbers say nothing. Every other list in the dashboard already labels its cells this way.
  const unlabelled = (el: HTMLElement) =>
    [...el.querySelectorAll('tbody td')]
      .filter((c) => !c.classList.contains('row-actions') && c.getAttribute('colspan') === null)
      .filter((c) => (c.getAttribute('data-label') ?? '').trim().length === 0)
      .map((c) => (c.textContent ?? '').trim().slice(0, 24));

  it('labels every value, so the phone layout still says what each number is', async () => {
    const h = setupPage(Expenses);
    h.fixture.detectChanges();
    h.backend
      .expectOne((r) => r.url.endsWith('/dashboard/expenses/categories'))
      .flush([{ id: 'c1', name: 'Rent', isSystem: false }]);
    h.backend
      .expectOne((r) => r.url.endsWith('/dashboard/expenses'))
      .flush([rent], { headers: { 'X-Total-Count': '1' } });
    h.backend.expectOne((r) => r.url.endsWith('/dashboard/expenses/money-out')).flush(moneyOut);
    await h.settle();

    expect(h.el.querySelectorAll('tbody td').length).toBeGreaterThan(0);
    expect(unlabelled(h.el)).toEqual([]);
  });
});
