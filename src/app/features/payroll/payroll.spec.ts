import { internals, setupPage } from '../../../testing/phase2';
import { Payroll } from './payroll';

const staff = [
  {
    id: 's1',
    fullName: 'Sara Adel',
    jobTitle: 'Reception',
    phone: null,
    monthlySalaryEgp: 8000,
    hiredOn: '2026-01-04',
    endedOn: null,
    status: 'Active',
    membershipId: null,
    notes: null,
    createdAt: '2026-01-04T09:00:00Z',
    updatedAt: '2026-01-04T09:00:00Z',
  },
];

const draft = {
  id: 'p1',
  staffMemberId: 's1',
  staffName: 'Sara Adel',
  jobTitle: 'Reception',
  periodYear: 2026,
  periodMonth: 11,
  baseSalaryEgp: 8000,
  bonusEgp: 500,
  deductionEgp: 0,
  advanceInstalmentEgp: 0,
  netEgp: 0,
  status: 'Draft',
  notes: null,
  finalizedAt: null,
  paidOn: null,
  paymentMethod: null,
  paidAt: null,
  reopenedAt: null,
  reopenedReason: null,
  lines: [
    {
      id: 'l1',
      kind: 'Bonus',
      amountEgp: 500,
      reason: 'Eid bonus',
      createdByUserId: 'u1',
      createdAt: '2026-11-10T09:00:00Z',
      cancelledAt: null,
      cancelledReason: null,
    },
  ],
  instalments: [],
  createdByUserId: 'u1',
  createdAt: '2026-11-02T09:00:00Z',
};

const suggestion = {
  staffMemberId: 's1',
  staffName: 'Sara Adel',
  periodYear: 2026,
  periodMonth: 11,
  baseSalaryEgp: 8000,
  scheduledDays: 24,
  absentDays: 2,
  lateMinutes: 35,
  minutesWorked: 9200,
  suggestedDeductionEgp: 666.67,
  outstandingAdvanceEgp: 2000,
  noteCode: null,
  note: 'Two days absent, both without an excuse.',
};

/** Opens the screen and answers the two requests it makes on startup. */
function open(rows: unknown[] = [draft]) {
  const h = setupPage(Payroll);
  h.fixture.detectChanges();

  h.backend
    .expectOne((r) => r.url.endsWith('/dashboard/staff'))
    .flush(staff, { headers: { 'X-Total-Count': '1' } });
  const list = h.backend.expectOne(
    (r) => r.method === 'GET' && r.url.endsWith('/dashboard/payslips'),
  );
  // The month comes from the clock, so the screen opens on this month without being told.
  expect(list.request.params.get('year')).toBe('2026');
  expect(list.request.params.get('month')).toBe('11');
  list.flush(rows, { headers: { 'X-Total-Count': String(rows.length) } });

  return h;
}

/** Reads one payslip: the record, then the attendance suggestion behind its deduction. */
async function openPayslip(h: ReturnType<typeof open>, slip = draft) {
  await h.settle();
  const button = [...h.el.querySelectorAll('tbody button')].find(
    (b) => b.textContent?.trim() === 'Open',
  ) as HTMLButtonElement;
  button.click();

  h.backend.expectOne((r) => r.url.endsWith(`/dashboard/payslips/${slip.id}`)).flush(slip);
  h.backend.expectOne((r) => r.url.endsWith('/dashboard/payslips/suggestion')).flush(suggestion);
  await h.settle();
}

/** The reload the screen makes after a change. */
function flushReload(h: ReturnType<typeof open>, rows: unknown[] = [draft]): void {
  h.backend
    .match((r) => r.method === 'GET' && r.url.endsWith('/dashboard/payslips'))
    .forEach((req) => req.flush(rows, { headers: { 'X-Total-Count': String(rows.length) } }));
}

describe('Payroll', () => {
  it('lists the month’s payslips with the salary, the lines and the net', async () => {
    const h = open();
    await h.settle();

    expect(h.el.textContent).toContain('Sara Adel');
    expect(h.el.textContent).toContain('November 2026');
    expect(h.el.textContent).toContain('8,000');
    expect(h.el.textContent).toContain('Draft');
  });

  it('opens a payslip with its lines, its advance instalment and the attendance hint', async () => {
    const h = open();
    await openPayslip(h);

    expect(h.el.textContent).toContain('Eid bonus');
    expect(h.el.textContent).toContain('Advance instalment');
    // The hint is a suggestion: the days, the absence and what is still owed on the advance.
    expect(h.el.textContent).toContain('24 days expected');
    expect(h.el.textContent).toContain('2,000');
  });

  it('closes the month with the instalment the admin typed', async () => {
    const h = open();
    await openPayslip(h);

    internals(h.fixture)['instalment'].set(500);
    h.fixture.detectChanges();

    const close = [...h.el.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Close the month',
    ) as HTMLButtonElement;
    close.click();

    const post = h.backend.expectOne((r) => r.method === 'POST');
    expect(post.request.url).toContain('/dashboard/payslips/p1/finalize');
    expect(post.request.body).toEqual({ advanceInstalmentEgp: 500 });
    post.flush({
      ...draft,
      status: 'Finalized',
      advanceInstalmentEgp: 500,
      netEgp: 8000,
      finalizedAt: '2026-11-14T10:00:00Z',
    });
    flushReload(h);
  });

  it('records the day and the way the money left', async () => {
    const finalized = { ...draft, status: 'Finalized', netEgp: 8000 };
    const h = open([finalized]);
    await openPayslip(h, finalized);

    internals(h.fixture)['method'].set('Transfer');
    h.fixture.detectChanges();

    const paid = [...h.el.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Mark as paid',
    ) as HTMLButtonElement;
    paid.click();

    const post = h.backend.expectOne((r) => r.method === 'POST');
    expect(post.request.url).toContain('/dashboard/payslips/p1/mark-paid');
    expect(post.request.body).toEqual({ paidOn: '2026-11-14', method: 'Transfer' });
    post.flush({ ...finalized, status: 'Paid', paidOn: '2026-11-14', paymentMethod: 'Transfer' });
    flushReload(h);
  });

  it('opens a month for a person, and the salary comes from their record', async () => {
    const h = open([]);
    await h.settle();

    internals(h.fixture)['patchOpening']({ staffMemberId: 's1' });
    h.fixture.detectChanges();

    const openMonth = [...h.el.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Open the month',
    ) as HTMLButtonElement;
    expect(openMonth.disabled).toBe(false);
    openMonth.click();

    const post = h.backend.expectOne((r) => r.method === 'POST');
    expect(post.request.url).toContain('/dashboard/payslips');
    expect(post.request.body).toEqual({
      staffMemberId: 's1',
      year: 2026,
      month: 11,
      notes: null,
    });
    post.flush(draft, { status: 201, statusText: 'Created' });
    h.backend.expectOne((r) => r.url.endsWith('/dashboard/payslips/suggestion')).flush(suggestion);
    flushReload(h);
  });

  it('tells the admin, on the close screen, that the instalment comes off the oldest advance first', async () => {
    const h = open();
    await openPayslip(h);

    // Closing a month can take money off an advance the admin was not thinking of, so the rule is on the screen.
    expect(h.el.textContent).toContain('The instalment comes off the oldest advance first');
  });

  it('reads the hint again once the month is closed, so the outstanding figure is not stale', async () => {
    const h = open();
    await openPayslip(h);
    expect(h.el.textContent).toContain('2,000 EGP is still owed');

    internals(h.fixture)['instalment'].set(500);
    h.fixture.detectChanges();

    const close = [...h.el.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Close the month',
    ) as HTMLButtonElement;
    close.click();

    h.backend
      .expectOne((r) => r.method === 'POST')
      .flush({
        ...draft,
        status: 'Finalized',
        advanceInstalmentEgp: 500,
        netEgp: 8000,
      });
    // The instalment came off the advance, so the API's own answer is a smaller figure now. The screen must ask again
    // instead of keeping the one it read when the payslip was opened.
    h.backend
      .expectOne((r) => r.url.endsWith('/dashboard/payslips/suggestion'))
      .flush({ ...suggestion, outstandingAdvanceEgp: 0 });
    flushReload(h);
    await h.settle();

    expect(h.el.textContent).toContain('0 EGP is still owed');
    expect(h.el.textContent).not.toContain('2,000 EGP is still owed');
  });

  it('words the hint sentence itself when the backend sends a code', async () => {
    const h = open();
    await h.settle();

    const openButton = [...h.el.querySelectorAll('tbody button')].find(
      (button) => button.textContent?.trim() === 'Open',
    ) as HTMLButtonElement;
    openButton.click();

    h.backend.expectOne((r) => r.url.endsWith('/dashboard/payslips/p1')).flush(draft);
    h.backend
      .expectOne((r) => r.url.endsWith('/dashboard/payslips/suggestion'))
      .flush({
        ...suggestion,
        noteCode: 'noSchedule',
        // An Arabic screen showed this English sentence as it came, so a code replaces it.
        note: 'Raw backend sentence that the screen must not print.',
      });
    await h.settle();

    expect(h.el.textContent).toContain('No work schedule is set for this month');
    expect(h.el.textContent).not.toContain('Raw backend sentence');
  });

  it('prints the payslip through the API, with the bearer token, into a new tab', async () => {
    const create = vi.fn(() => 'blob:print');
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() });
    const opened = vi.spyOn(window, 'open').mockReturnValue(null);
    const h = open();
    await h.settle();

    const print = [...h.el.querySelectorAll('tbody button')].find(
      (button) => button.textContent?.trim() === 'Print the payslip',
    ) as HTMLButtonElement;
    print.click();

    const req = h.backend.expectOne((r) => r.url.endsWith('/dashboard/payslips/p1/print'));
    req.flush(new Blob(['<html></html>'], { type: 'text/html' }));

    expect(create).toHaveBeenCalledWith(expect.any(Blob));
    expect(opened).toHaveBeenCalledWith('blob:print', '_blank');
    opened.mockRestore();
  });

  // A phone turns these tables into cards, and the header row is not there: without a label on each cell the
  // numbers say nothing. Every other list in the dashboard already labels its cells this way.
  const unlabelled = (el: HTMLElement) =>
    [...el.querySelectorAll('tbody td')]
      .filter((c) => !c.classList.contains('row-actions') && c.getAttribute('colspan') === null)
      .filter((c) => (c.getAttribute('data-label') ?? '').trim().length === 0)
      .map((c) => (c.textContent ?? '').trim().slice(0, 24));

  it('labels every value, so the phone layout still says what each number is', async () => {
    const h = open();
    await h.settle();
    expect(h.el.querySelectorAll('tbody td').length).toBeGreaterThan(0);
    expect(unlabelled(h.el)).toEqual([]);
  });
});
