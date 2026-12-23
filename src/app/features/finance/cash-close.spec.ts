import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';

import type { SetupOptions } from '../../../testing/phase2';
import { answer, setupPage, texts } from '../../../testing/phase2';
import { CashClose } from './cash-close';

// F7.2: the day's cash box on the dashboard. The figures below are the backend's own shape (F7.1): cash in from the
// desk and from plan installments less cash refunds, InstaPay and wallet as expected-only lines, and the day's money
// out beside them, never subtracted.

const figures = {
  businessDate: '2026-11-14',
  cashPaymentsEgp: 1000,
  planCashEgp: 200,
  cashRefundsEgp: 50,
  expectedCashEgp: 1150,
  instaPayEgp: 300,
  walletEgp: 120,
  moneyOutEgp: 400,
};

const openDay = { businessDate: '2026-11-14', figures, close: null, history: [] };

const closed = {
  id: 'cc1',
  businessDate: '2026-11-14',
  expectedCashEgp: 1150,
  countedCashEgp: 1100,
  differenceEgp: -50,
  cashPaymentsEgp: 1000,
  planCashEgp: 200,
  cashRefundsEgp: 50,
  instaPayEgp: 300,
  walletEgp: 120,
  moneyOutEgp: 400,
  note: null,
  closedByUserId: 'u1',
  closedByName: 'Mona',
  closedAt: '2026-11-14T18:00:00Z',
  superseded: false,
  supersededAt: null,
  reopenReason: null,
  changedAfterCloseEgp: 0,
};

const closedDay = { businessDate: '2026-11-14', figures, close: closed, history: [closed] };

function open(options: SetupOptions = {}) {
  const h = setupPage(CashClose, { features: ['cashClose'], role: 'ClinicStaff', ...options });
  h.fixture.detectChanges();
  return h;
}

/** The day and the month of closes behind it, which the screen always asks for together. */
function answerDay(h: ReturnType<typeof open>, day: object, history: object[] = []) {
  answer(h.backend, 'GET', '/dashboard/finance/cash-close', day);
  return answer(h.backend, 'GET', '/dashboard/finance/cash-close/history', history);
}

/** Types the counted figure the way the desk does: into the field, then an input event. */
function count(h: ReturnType<typeof open>, value: string): void {
  const input = h.el.querySelector('input[type="number"]') as HTMLInputElement;
  input.value = value;
  input.dispatchEvent(new Event('input'));
  h.fixture.detectChanges();
}

function closeButton(h: ReturnType<typeof open>): HTMLButtonElement {
  return [...h.el.querySelectorAll('button')].find(
    (button) => button.textContent?.trim() === 'Close the day',
  ) as HTMLButtonElement;
}

describe('the cash-close screen', () => {
  it('shows what the system expected and keeps the money out beside it, not subtracted', async () => {
    const h = open();
    answerDay(h, openDay);
    await h.settle();

    expect(h.el.textContent).toContain('1,150');
    expect(h.el.textContent).toContain('400');
    expect(h.el.textContent).toContain('never subtracted');
  });

  it('closes the day with the counted figure and shows the difference', async () => {
    const h = open();
    answerDay(h, openDay);
    await h.settle();

    count(h, '1100');
    closeButton(h).click();
    h.fixture.detectChanges();

    const posted = h.backend.expectOne(
      (r) => r.method === 'POST' && r.url.endsWith('/dashboard/finance/cash-close'),
    );
    expect(posted.request.body).toMatchObject({ countedCashEgp: 1100 });
    posted.flush(closed);
    await h.settle();
    answerDay(h, closedDay, [closed]);
    await h.settle();

    expect(h.el.textContent).toContain('1,100');
    expect(h.el.textContent).toContain('-50');
    expect(h.el.textContent).toContain('less than expected');
  });

  it('says the day is already closed instead of a generic failure when a second close is refused', async () => {
    const h = open();
    answerDay(h, openDay);
    await h.settle();

    count(h, '1150');
    closeButton(h).click();
    h.fixture.detectChanges();

    h.backend
      .expectOne((r) => r.method === 'POST' && r.url.endsWith('/dashboard/finance/cash-close'))
      .flush({ code: 'INVALID_TRANSITION' }, { status: 409, statusText: 'Conflict' });
    await h.settle();
    answerDay(h, closedDay, [closed]);
    await h.settle();

    expect(h.el.textContent).toContain('already closed');
    expect(h.snackOpen).not.toHaveBeenCalled();
  });

  it('offers the reopen to the clinic admin and sends the reason it asks for', async () => {
    const h = open({ isClinicAdmin: true, dialogResults: ['the drawer was counted twice'] });
    answerDay(h, closedDay, [closed]);
    await h.settle();

    const reopen = [...h.el.querySelectorAll('button')].find((b) =>
      b.textContent!.includes('Reopen'),
    )!;
    reopen.click();
    expect(h.dialogOpen.mock.calls[0]).toMatchObject([
      expect.anything(),
      { data: { messageParams: { difference: '\u2066-50\u2069' } } },
    ]);

    const posted = h.backend.expectOne(
      (r) => r.method === 'POST' && r.url.endsWith('/dashboard/finance/cash-close/cc1/reopen'),
    );
    expect(posted.request.body).toEqual({ reason: 'the drawer was counted twice' });
    posted.flush({ ...closed, superseded: true });
    await h.settle();
    answerDay(h, openDay);
    await h.settle();
  });

  it('hides the reopen from a member who is not the clinic admin', async () => {
    const h = open({ isClinicAdmin: false });
    answerDay(h, closedDay, [closed]);
    await h.settle();

    expect(h.el.textContent).not.toContain('Reopen');
  });

  it('lists the closes of the month up to the picked day, and marks the one a reopen superseded', async () => {
    const h = open();
    const asked = answerDay(h, openDay, [
      { ...closed, superseded: true, reopenReason: 'counted twice' },
      { ...closed, id: 'cc0', businessDate: '2026-11-12', closedByName: 'Hoda' },
    ]);
    await h.settle();

    expect(asked.request.params.get('from')).toBe('2026-10-16');
    expect(asked.request.params.get('to')).toBe('2026-11-14');
    const rows = texts(h.el, 'tbody tr');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain('Mona');
    expect(rows[0]).toContain('superseded');
    expect(rows[0]).toContain('counted twice');
    // The day and the hour in Cairo: one day can be closed twice.
    expect(rows[0]).toContain('20:00');
    expect(rows[1]).toContain('Thu 12 Nov');
    expect(rows[1]).toContain('Hoda');
  });

  it('shows no minus on a day with no refunds', async () => {
    const h = open();
    answerDay(h, { ...openDay, figures: { ...figures, cashRefundsEgp: 0 } });
    await h.settle();

    expect(texts(h.el, 'dd')).not.toContain('-0');
  });

  it.each(['ar', 'en'] as const)('names the difference in the reopen question (%s)', (lang) => {
    setupPage(CashClose, { lang });
    const message = TestBed.inject(TranslateService).instant('cashClose.reopenMessage', {
      difference: '-50',
    });
    expect(message).toContain('-50');
    expect(message).not.toContain('{');
  });
});
