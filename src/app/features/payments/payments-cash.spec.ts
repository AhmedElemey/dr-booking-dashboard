import en from '../../../../public/i18n/en.json';
import { answer, setupPage, texts } from '../../../testing/phase2';
import { routes } from '../../app.routes';
import { DashboardAppointment } from '../../core/api/models';
import { AppointmentDrawer } from '../appointments/appointment-drawer';
import { Payments } from './payments';

/**
 * D-11: a clinic that takes cash had no payments screen and no way to record a cash payment, because
 * both sat behind `onlinePayments`. The screen, the list, "mark paid" and the refund are cash
 * features; only the genuinely online parts (checkout, the deposit) stay behind the switch.
 */
describe('cash payments with online payments off', () => {
  const appointment = (over: Partial<DashboardAppointment> = {}): DashboardAppointment => ({
    id: 'a1',
    status: 'Confirmed',
    slotId: 's1',
    startsAt: '2026-11-14T06:00:00Z',
    endsAt: '2026-11-14T06:30:00Z',
    timezone: 'Africa/Cairo',
    doctor: { id: 'd1', name: 'Dr. Sara' },
    patient: { id: 'p1', fullName: 'Ahmed', phone: '+201001234567' },
    service: null,
    priceEgp: 300,
    totalEgp: 300,
    paymentStatus: 'Unpaid',
    ...over,
  });

  // #80: the refund button follows the membership's admin flag, so a doctor who owns the clinic gets it and a plain
  // doctor does not - the same rule the API applies.
  it('offers the refund to a doctor who owns the clinic', () => {
    const h = setupPage(Payments, { role: 'Doctor', isClinicAdmin: true });
    expect((h.fixture.componentInstance as unknown as { canRefund: () => boolean }).canRefund()).toBe(
      true,
    );
  });

  it('keeps the refund away from a plain doctor', () => {
    const h = setupPage(Payments, { role: 'Doctor', isClinicAdmin: false });
    expect((h.fixture.componentInstance as unknown as { canRefund: () => boolean }).canRefund()).toBe(
      false,
    );
  });

  it('is a staff route with the clinic matrix on top, not a feature-gated one', () => {
    const payments = (routes[2].children ?? []).find((r) => r.path === 'payments');
    expect(payments).toBeTruthy();
    // roleGuard and the matrix (payments.view): the screen still does not ask the feature switch.
    expect(payments!.canActivate).toHaveLength(2);
  });

  it('records a cash payment from the appointment dialog', async () => {
    const h = setupPage(AppointmentDrawer, {
      role: 'ClinicStaff',
      isClinicAdmin: true,
      dialogResults: [{ method: 'Cash' }],
    });
    h.fixture.componentRef.setInput('appointmentId', 'a1');
    h.fixture.detectChanges();
    // Cash is taken at the desk, so the visit is checked in by the time the drawer opens.
    answer(h.backend, 'GET', '/dashboard/appointments/a1', appointment({ status: 'CheckedIn' }));
    await h.settle();

    const row = h.el.querySelector('.payment-row');
    expect(row?.textContent).toContain(en.drawer.markPaid);
    expect(h.el.textContent).toContain(en.drawer.total);

    [...h.el.querySelectorAll<HTMLButtonElement>('.payment-row button')]
      .find((b) => b.textContent!.includes(en.drawer.markPaid))!
      .click();
    h.fixture.detectChanges();
    answer(
      h.backend,
      'POST',
      '/dashboard/appointments/a1/mark-paid',
      appointment({ paymentStatus: 'Paid' }),
    );
    await h.settle();

    expect(h.el.querySelector('.payment-row')?.textContent).toContain(en.drawer.paymentStatus.Paid);
    // Paid by cash: the refund stays, because a cash refund is a ledger entry.
    expect(h.el.querySelector('.payment-row')?.textContent).toContain(en.payments.refund);
  });

  it('keeps the online deposit rows off while the switch is off', async () => {
    const h = setupPage(AppointmentDrawer, { role: 'ClinicStaff', isClinicAdmin: true });
    h.fixture.componentRef.setInput('appointmentId', 'a1');
    h.fixture.detectChanges();
    answer(
      h.backend,
      'GET',
      '/dashboard/appointments/a1',
      appointment({ status: 'CheckedIn', paymentStatus: 'DepositPaid', depositPaidEgp: 100, totalEgp: 300 }),
    );
    await h.settle();

    expect(h.el.querySelector('.deposit')).toBeNull();
    expect(h.el.querySelector('.deposit-balance')).toBeNull();
    expect(h.el.querySelector('.payment-row')?.textContent).toContain(en.drawer.markPaid);
  });

  it('shows the deposit rows again when online payments are on', async () => {
    const h = setupPage(AppointmentDrawer, { role: 'ClinicStaff', isClinicAdmin: true, features: ['onlinePayments'] });
    h.fixture.componentRef.setInput('appointmentId', 'a1');
    h.fixture.detectChanges();
    answer(
      h.backend,
      'GET',
      '/dashboard/appointments/a1',
      appointment({ paymentStatus: 'DepositPaid', depositPaidEgp: 100, totalEgp: 300 }),
    );
    await h.settle();

    expect(h.el.querySelector('.deposit-balance')?.textContent).toContain('200');
  });

  it('opens the payments screen and lists what the clinic collected', async () => {
    const h = setupPage(Payments, { role: 'ClinicStaff', isClinicAdmin: true });
    h.fixture.detectChanges();
    h.backend.expectOne((r) => r.url.endsWith('/dashboard/doctors')).flush([]);
    h.backend
      .expectOne((r) => r.url.endsWith('/dashboard/payments'))
      .flush([
        {
          id: 'pay1',
          appointmentId: 'a1',
          amountEgp: 250,
          method: 'Cash',
          status: 'Paid',
          paidAt: '2026-11-14T08:00:00Z',
          createdAt: '2026-11-14T08:00:00Z',
          patient: { id: 'p1', fullName: 'Ahmed', phone: '+201001234567' },
          doctor: { id: 'd1', name: 'Dr. Sara' },
        },
      ]);
    h.backend.expectOne((r) => r.url.endsWith('/dashboard/payments/plan')).flush([]);
    await h.settle();

    expect(h.el.textContent).toContain(en.payments.title);
    expect(texts(h.el, 'tbody tr')).toHaveLength(1);
    expect(h.el.textContent).toContain('250');
    // The refund is offered on a paid row for clinic staff (the icon ligature sits in the label too).
    expect(texts(h.el, 'tbody button').join('|')).toContain(en.payments.refund);
  });
});

/**
 * The payments list labelled a fully refunded row «مسترد جزئيًا 250 من 250» under a status chip that already said
 * Refunded: it reads as if part of the money were still owed. The partial line belongs to a refund that left part
 * of the payment behind, and nothing else.
 */
describe('the refund line under a payment', () => {
  const payment = (over: Partial<Record<string, unknown>> = {}) => ({
    id: 'pay1',
    appointmentId: 'a1',
    amountEgp: 250,
    method: 'Cash',
    status: 'Paid',
    paidAt: '2026-11-14T08:00:00Z',
    createdAt: '2026-11-14T08:00:00Z',
    patient: { id: 'p1', fullName: 'Ahmed', phone: '+201001234567' },
    doctor: { id: 'd1', name: 'Dr. Sara' },
    ...over,
  });

  const open = async (lang: 'ar' | 'en', row: ReturnType<typeof payment>) => {
    const h = setupPage(Payments, { role: 'ClinicStaff', isClinicAdmin: true, lang });
    h.fixture.detectChanges();
    h.backend.expectOne((r) => r.url.endsWith('/dashboard/doctors')).flush([]);
    h.backend.expectOne((r) => r.url.endsWith('/dashboard/payments')).flush([row]);
    h.backend.expectOne((r) => r.url.endsWith('/dashboard/payments/plan')).flush([]);
    await h.settle();
    return h;
  };

  it('drops the partial line when the whole payment went back', async () => {
    const h = await open('ar', payment({ status: 'Refunded', refundedEgp: 250, remainingEgp: 0 }));
    expect(h.el.querySelector('.partial')).toBeNull();
    expect(h.el.textContent).not.toContain('مسترد جزئيًا');
    // The status alone says it: «مسترد», not a full-refund line dressed up as a partial one.
    expect(texts(h.el, 'tbody tr')).toEqual([expect.stringContaining('مسترد')]);
  });

  it('drops the partial line in English too', async () => {
    const h = await open('en', payment({ status: 'Refunded', refundedEgp: 250, remainingEgp: 0 }));
    expect(h.el.querySelector('.partial')).toBeNull();
    expect(h.el.textContent).not.toContain(en.payments.partiallyRefunded.split('{{')[0].trim());
  });

  it('keeps the partial line for a refund that left part of the payment', async () => {
    const h = await open('ar', payment({ status: 'Paid', refundedEgp: 100, remainingEgp: 150 }));
    expect(h.el.querySelector('.partial')?.textContent).toContain('مسترد جزئيًا');
    expect(h.el.querySelector('.partial')?.textContent).toContain('100');
    expect(h.el.querySelector('.partial')?.textContent).toContain('250');
  });
});
