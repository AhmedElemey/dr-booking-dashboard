import { internals, setupPage } from '../../../testing/phase2';
import { Advances } from './advances';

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
  {
    id: 's2',
    fullName: 'Omar Hassan',
    jobTitle: 'Assistant',
    phone: null,
    monthlySalaryEgp: 5000,
    hiredOn: '2025-06-01',
    endedOn: '2026-09-30',
    status: 'Left',
    membershipId: null,
    notes: null,
    createdAt: '2025-06-01T09:00:00Z',
    updatedAt: '2026-09-30T09:00:00Z',
  },
];

const advance = {
  id: 'a1',
  staffMemberId: 's1',
  staffName: 'Sara Adel',
  amountEgp: 2000,
  givenOn: '2026-11-03',
  reason: 'School fees',
  status: 'Open',
  repaidEgp: 0,
  outstandingEgp: 2000,
  cancelledAt: null,
  cancelledReason: null,
  createdByUserId: 'u1',
  createdAt: '2026-11-03T09:00:00Z',
};

/** Opens the screen and answers the three requests it makes on startup. */
function open() {
  const h = setupPage(Advances);
  h.fixture.detectChanges();

  h.backend
    .expectOne((r) => r.url.endsWith('/dashboard/staff'))
    .flush(staff, { headers: { 'X-Total-Count': '2' } });
  h.backend
    .expectOne((r) => r.url.endsWith('/dashboard/advances/balances'))
    .flush([
      { staffMemberId: 's1', staffName: 'Sara Adel', staffStatus: 'Active', outstandingEgp: 2000 },
    ]);
  h.backend
    .expectOne((r) => r.url.endsWith('/dashboard/advances'))
    .flush([advance], { headers: { 'X-Total-Count': '1' } });

  return h;
}

/** The reload the screen makes after a change. */
function flushReload(h: ReturnType<typeof open>): void {
  h.backend
    .match((r) => r.url.endsWith('/dashboard/advances/balances'))
    .forEach((req) => req.flush([]));
  h.backend
    .match((r) => r.method === 'GET' && r.url.endsWith('/dashboard/advances'))
    .forEach((req) => req.flush([advance], { headers: { 'X-Total-Count': '1' } }));
}

describe('Advances', () => {
  it('lists the advances and what is still owed, on a clinic day', async () => {
    const h = open();
    await h.settle();

    expect(h.el.textContent).toContain('Sara Adel');
    expect(h.el.textContent).toContain('2,000');
    expect(h.el.textContent).toContain('School fees');
    // The day reads as dd/MM/yyyy, the way every other screen shows a clinic day.
    expect(h.el.textContent).toContain('03/11/2026');
    expect(h.el.textContent).toContain('Still owed to the clinic');
  });

  it('keeps the save button disabled until a person and an amount are chosen', async () => {
    const h = open();
    await h.settle();

    const buttons = [...h.el.querySelectorAll('button')];
    const save = buttons.find(
      (button) => button.textContent?.trim() === 'Save',
    ) as HTMLButtonElement;
    expect(save.disabled).toBe(true);

    // Only someone still on the team can be handed an advance: the backend refuses anyone who has left.
    const component = h.fixture.componentInstance as unknown as {
      activeStaff(): { fullName: string }[];
    };
    expect(component.activeStaff().map((member) => member.fullName)).toEqual(['Sara Adel']);
  });

  it('records an advance for a person, the amount and the day it was handed over', async () => {
    const h = open();
    await h.settle();

    internals(h.fixture)['patch']({
      staffMemberId: 's1',
      amount: 1500,
      givenOn: '2026-11-14',
      reason: ' Travel ',
    });
    h.fixture.detectChanges();

    const save = [...h.el.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Save',
    ) as HTMLButtonElement;
    expect(save.disabled).toBe(false);
    save.click();

    const post = h.backend.expectOne(
      (r) => r.method === 'POST' && r.url.endsWith('/dashboard/advances'),
    );
    expect(post.request.body).toEqual({
      staffMemberId: 's1',
      amountEgp: 1500,
      givenOn: '2026-11-14',
      reason: 'Travel',
    });
    post.flush(
      { ...advance, id: 'a2', amountEgp: 1500, outstandingEgp: 1500 },
      { status: 201, statusText: 'Created' },
    );
    flushReload(h);
  });

  it('cancels an advance with a reason, which the backend writes to the clinic audit', async () => {
    const h = open();
    await h.settle();

    const cancel = [...h.el.querySelectorAll('tbody button')].find(
      (button) => button.textContent?.trim() === 'Cancel',
    ) as HTMLButtonElement;
    cancel.click();
    h.fixture.detectChanges();

    const panel = [...h.el.querySelectorAll('section.panel')].find((section) =>
      section.textContent?.includes('Cancel this advance'),
    ) as HTMLElement;
    const reason = panel.querySelector('input') as HTMLInputElement;
    reason.value = 'Money came back';
    reason.dispatchEvent(new Event('input'));
    h.fixture.detectChanges();

    const save = [...panel.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Save',
    ) as HTMLButtonElement;
    save.click();

    const post = h.backend.expectOne((r) => r.method === 'POST');
    expect(post.request.url).toContain('/dashboard/advances/a1/cancel');
    expect(post.request.body).toEqual({ reason: 'Money came back' });
    post.flush({ ...advance, status: 'Cancelled', cancelledReason: 'Money came back' });
    flushReload(h);
  });

  it('offers no cancel once a payslip has taken an instalment off the advance', async () => {
    const h = setupPage(Advances);
    h.fixture.detectChanges();

    h.backend.expectOne((r) => r.url.endsWith('/dashboard/staff')).flush([]);
    h.backend.expectOne((r) => r.url.endsWith('/dashboard/advances/balances')).flush([]);
    h.backend
      .expectOne((r) => r.url.endsWith('/dashboard/advances'))
      .flush([{ ...advance, repaidEgp: 500, outstandingEgp: 1500 }], {
        headers: { 'X-Total-Count': '1' },
      });
    await h.settle();

    const labels = [...h.el.querySelectorAll('tbody button')].map((button) =>
      button.textContent?.trim(),
    );
    expect(labels).not.toContain('Cancel');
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
  it('shows nothing still owed on a cancelled advance', async () => {
    const h = setupPage(Advances);
    h.fixture.detectChanges();
    h.backend.match((r) => r.url.endsWith('/dashboard/staff')).forEach((req) => req.flush(staff));
    h.backend
      .match((r) => r.url.endsWith('/dashboard/advances/balances'))
      .forEach((req) => req.flush([]));
    h.backend
      .match((r) => r.method === 'GET' && r.url.endsWith('/dashboard/advances'))
      .forEach((req) =>
        req.flush([
          {
            ...advance,
            status: 'Cancelled',
            outstandingEgp: 2000,
            cancelledAt: '2026-11-10T09:00:00Z',
            cancelledReason: 'Paid in cash instead',
          },
        ], { headers: { 'X-Total-Count': '1' } }),
      );
    await h.settle();

    const cells = [...h.el.querySelectorAll('tbody tr td')].map((td) => td.textContent!.trim());
    // The columns are given, person, amount, repaid, still owed, status, reason.
    expect(cells[2]).toContain('2,000');
    expect(cells[4]).toBe('0');
    expect(h.el.textContent).toContain('Paid in cash instead');
  });
});
