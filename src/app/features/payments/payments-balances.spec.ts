import en from '../../../../public/i18n/en.json';
import { answer, setupPage, texts } from '../../../testing/phase2';
import { Payments } from './payments';

/**
 * Item 9 of the clinic plan: the payments screen also answers "who still owes me", and the clinic admin can correct the
 * way a payment came in (InstaPay typed as cash, a wallet payment with its transfer number).
 */
describe('patient balances on the payments screen', () => {
  const owed = [
    { userId: 'p1', fullName: 'Ahmed', phone: '+201001234567', totalEgp: 300, paidEgp: 0, remainingEgp: 300 },
    { userId: 'p2', fullName: 'Mona', phone: '+201009876543', totalEgp: 500, paidEgp: 200, remainingEgp: 300 },
  ];

  const paid = {
    id: 'pay1',
    appointmentId: 'a1',
    amountEgp: 250,
    method: 'Cash',
    status: 'Paid',
    paidAt: '2026-11-14T08:00:00Z',
    createdAt: '2026-11-14T08:00:00Z',
    patient: { id: 'p1', fullName: 'Ahmed' },
    doctor: { id: 'd1', name: 'Dr. Sara' },
  };

  function openPayments(options: Parameters<typeof setupPage>[1] = {}) {
    const h = setupPage(Payments, { role: 'ClinicStaff', isClinicAdmin: true, ...options });
    h.fixture.detectChanges();
    h.backend.expectOne((r) => r.url.endsWith('/dashboard/doctors')).flush([]);
    h.backend.expectOne((r) => r.url.endsWith('/dashboard/payments')).flush([paid]);
    h.backend.expectOne((r) => r.url.endsWith('/dashboard/payments/plan')).flush([]);
    return h;
  }

  it('lists what each patient owes, opening on the ones who still owe', async () => {
    const h = openPayments();
    await h.settle();

    [...h.el.querySelectorAll<HTMLButtonElement>('.views button')]
      .find((b) => b.textContent!.includes(en.payments.view.owing))!
      .click();
    h.fixture.detectChanges();

    const request = h.backend.expectOne((r) => r.url.endsWith('/dashboard/patients/balances'));
    // The screen opens on the patients who still owe, which is the question being asked.
    expect(request.request.params.get('onlyOwing')).toBe('true');
    request.flush(owed);
    await h.settle();

    expect(texts(h.el, 'tbody tr')).toHaveLength(2);
    expect(h.el.textContent).toContain('Ahmed');
    expect(h.el.textContent).toContain('Mona');
    expect(texts(h.el, 'tbody tr')[0]).toContain('300');
  });

  it('offers the method correction to the clinic admin', async () => {
    const admin = openPayments();
    await admin.settle();
    expect(texts(admin.el, 'tbody button').join('|')).toContain(en.payments.correct);
  });

  it('keeps the method correction from a plain doctor', async () => {
    const doctor = openPayments({ role: 'Doctor', isClinicAdmin: false });
    await doctor.settle();
    expect(texts(doctor.el, 'tbody button').join('|')).not.toContain(en.payments.correct);
  });

  it('sends the corrected method and the transfer number', async () => {
    const h = openPayments({ dialogResults: [{ method: 'InstaPay', transactionRef: 'TRX-9', reason: 'x' }] });
    await h.settle();

    [...h.el.querySelectorAll<HTMLButtonElement>('tbody button')]
      .find((b) => b.textContent!.includes(en.payments.correct))!
      .click();
    h.fixture.detectChanges();

    const request = h.backend.expectOne((r) => r.url.endsWith('/dashboard/payments/pay1/method'));
    expect(request.request.body).toEqual({ method: 'InstaPay', transactionRef: 'TRX-9', reason: 'x' });
    request.flush(paid);
    answer(h.backend, 'GET', '/dashboard/payments', [paid]);
    answer(h.backend, 'GET', '/dashboard/payments/plan', []);
    await h.settle();
  });
});
