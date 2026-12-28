import en from '../../../../public/i18n/en.json';
import { answer, pendingGet, setupPage, texts } from '../../../testing/phase2';
import { DashboardPayment, DashboardPlanPayment } from '../../core/api/phase2.models';
import { Payments } from './payments';

describe('treatment-plan payments in the Payments list', () => {
  const visit = (over: Partial<DashboardPayment> = {}): DashboardPayment => ({
    id: 'visit-pay-1',
    appointmentId: 'visit-1',
    amountEgp: 300,
    status: 'Paid',
    method: 'Cash',
    createdAt: '2026-11-14T09:00:00Z',
    paidAt: '2026-11-14T09:00:00Z',
    patient: { id: 'patient-1', fullName: 'Visit patient' },
    doctor: { id: 'doctor-1', name: 'Dr. Sara' },
    ...over,
  });

  const planPayment = (over: Partial<DashboardPlanPayment> = {}): DashboardPlanPayment => ({
    id: 'plan-pay-1',
    planId: 'plan-1',
    planTitle: 'Root canal',
    installmentId: 'installment-1',
    installmentNumber: 2,
    patientId: 'patient-2',
    familyMemberId: null,
    patientName: 'Plan patient',
    doctor: { id: 'doctor-1', name: 'Dr. Sara' },
    amountEgp: 450,
    method: 'InstaPay',
    referenceNumber: 'TRX-123',
    paidOn: '2026-11-15',
    status: 'Recorded',
    ...over,
  });

  function start(features: string[] = []) {
    const h = setupPage(Payments, { role: 'ClinicStaff', isClinicAdmin: true, features });
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/doctors', []);
    return h;
  }

  function initialLists(
    h: ReturnType<typeof start>,
    visits: DashboardPayment[],
    plans: DashboardPlanPayment[],
  ) {
    const visitRequest = pendingGet(h.backend, '/dashboard/payments');
    const planRequest = pendingGet(h.backend, '/dashboard/payments/plan');
    visitRequest.flush(visits);
    planRequest.flush(plans);
  }

  it('fetches both date/doctor lists together, merges by displayed day, and counts recorded plan money', async () => {
    const h = start();
    const visitRequest = pendingGet(h.backend, '/dashboard/payments');
    const planRequest = pendingGet(h.backend, '/dashboard/payments/plan');
    expect(planRequest.request.params.get('from')).toBeTruthy();
    expect(planRequest.request.params.get('to')).toBeTruthy();
    expect(planRequest.request.params.has('status')).toBe(false);

    visitRequest.flush([
      visit({
        id: 'visit-paid-late-utc',
        paidAt: '2026-11-14T23:30:00Z',
        createdAt: '2026-11-14T23:30:00Z',
      }),
      visit(),
    ]);
    planRequest.flush([
      planPayment(),
      planPayment({ id: 'cancelled', status: 'Cancelled', amountEgp: 900, paidOn: '2026-11-13' }),
    ]);
    await h.settle();

    expect(texts(h.el, 'tbody tr')).toHaveLength(4);
    expect(texts(h.el, 'tbody tr')[0]).toContain('Visit patient');
    expect(texts(h.el, 'tbody tr')[0]).toContain('15');
    expect(texts(h.el, 'tbody tr')[1]).toContain('Plan patient');
    expect(texts(h.el, 'tbody tr')[1]).toContain('Root canal');
    expect(h.el.querySelectorAll('tbody tr')[0].querySelector('td')?.textContent).toContain(
      '15 Nov',
    );
    expect(h.el.querySelectorAll('tbody tr')[1].querySelector('td')?.textContent).toContain(
      '15 Nov',
    );
    expect(
      h.el.querySelectorAll('tbody tr')[1].querySelector('td:first-child .ltr-text'),
    ).toBeNull();
    expect(texts(h.el, 'tbody tr')[2]).toContain('Visit patient');
    const total = h.el.querySelector('.total strong')!.textContent!.replace(/\s+/g, ' ').trim();
    expect(total).toContain('1,050');
  });

  it('offers a receipt only for recorded plan rows when the receipt switch is on', async () => {
    const h = start(['paymentReceipts']);
    initialLists(h, [], [planPayment(), planPayment({ id: 'cancelled', status: 'Cancelled' })]);
    await h.settle();

    const buttons = [...h.el.querySelectorAll<HTMLButtonElement>('tbody button')];
    expect(buttons).toHaveLength(1);
    expect(buttons[0].textContent).toContain(en.receipt.action);
  });

  it('shows only recorded plan rows when Paid is selected and no plan rows for other statuses', async () => {
    const h = start();
    initialLists(h, [], [planPayment(), planPayment({ id: 'cancelled', status: 'Cancelled' })]);
    await h.settle();

    const state = h.fixture.componentInstance as unknown as {
      status: { set(value: string): void };
    };
    state.status.set('Paid');
    await h.settle();
    const paidVisits = pendingGet(h.backend, '/dashboard/payments');
    const paidPlans = pendingGet(h.backend, '/dashboard/payments/plan');
    expect(paidVisits.request.params.get('status')).toBe('Paid');
    paidVisits.flush([]);
    paidPlans.flush([planPayment(), planPayment({ id: 'cancelled', status: 'Cancelled' })]);
    await h.settle();
    expect(texts(h.el, 'tbody tr')).toHaveLength(1);
    expect(texts(h.el, 'tbody tr')[0]).toContain('Plan patient');

    state.status.set('Refunded');
    await h.settle();
    pendingGet(h.backend, '/dashboard/payments').flush([]);
    pendingGet(h.backend, '/dashboard/payments/plan').flush([planPayment()]);
    await h.settle();
    expect(texts(h.el, 'tbody tr')).toHaveLength(0);
  });

  it('does not call either payments API while either date bound is blank', async () => {
    const h = start();
    initialLists(h, [], []);
    await h.settle();

    const state = h.fixture.componentInstance as unknown as {
      from: { set(value: string): void };
      to: { set(value: string): void };
    };
    state.from.set('');
    await h.settle();
    h.backend.expectNone((request) => request.url.includes('/dashboard/payments'));

    state.from.set('2026-11-01');
    await h.settle();
    const visits = pendingGet(h.backend, '/dashboard/payments');
    const plans = pendingGet(h.backend, '/dashboard/payments/plan');
    visits.flush([]);
    plans.flush([]);
    await h.settle();

    state.to.set('');
    await h.settle();
    h.backend.expectNone((request) => request.url.includes('/dashboard/payments'));
  });

  it('shows the source marker and uses the shared payment status labels and tones', async () => {
    const h = start();
    initialLists(h, [], [planPayment(), planPayment({ id: 'cancelled', status: 'Cancelled' })]);
    await h.settle();

    const rows = h.el.querySelectorAll('tbody tr');
    expect(rows[0].textContent).toContain(en.payments.planInstallmentLabel);
    expect(rows[0].textContent).toContain('Root canal');
    expect(rows[0].textContent).toContain('#2');
    expect(rows[0].querySelector('.pill')?.textContent).toContain(en.payments.status.Paid);
    expect(rows[0].querySelector('.pill')?.className).toContain('pill ok');
    expect(rows[1].querySelector('.pill')?.textContent).toContain(en.payments.status.Cancelled);
    expect(rows[1].querySelector('.pill')?.className).toBe('pill');
  });

  it('does not let an older filter response replace the newer list', async () => {
    const h = start();
    initialLists(h, [], []);
    await h.settle();

    const state = h.fixture.componentInstance as unknown as { from: { set(value: string): void } };
    state.from.set('2026-11-10');
    await h.settle();
    const staleVisits = pendingGet(h.backend, '/dashboard/payments');
    const stalePlans = pendingGet(h.backend, '/dashboard/payments/plan');

    state.from.set('2026-11-12');
    await h.settle();
    expect(staleVisits.cancelled).toBe(true);
    expect(stalePlans.cancelled).toBe(true);
    const currentVisits = pendingGet(h.backend, '/dashboard/payments');
    const currentPlans = pendingGet(h.backend, '/dashboard/payments/plan');
    currentVisits.flush([]);
    currentPlans.flush([planPayment()]);
    await h.settle();
    expect(texts(h.el, 'tbody tr')).toHaveLength(1);
    expect(texts(h.el, 'tbody tr')[0]).toContain('Root canal');
  });

  it('clears both lists and the total if either request fails', async () => {
    const h = start();
    const visitRequest = pendingGet(h.backend, '/dashboard/payments');
    const planRequest = pendingGet(h.backend, '/dashboard/payments/plan');
    visitRequest.flush([visit()]);
    planRequest.flush({ message: 'failure' }, { status: 500, statusText: 'Server Error' });
    await h.settle();

    expect(texts(h.el, 'tbody tr')).toHaveLength(0);
    expect(h.el.textContent).toContain(en.payments.loadFailed);
    expect(h.el.querySelector('.total strong')).toBeNull();
  });
});
