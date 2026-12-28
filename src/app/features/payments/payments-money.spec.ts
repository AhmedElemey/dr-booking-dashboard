import { answer, setupPage } from '../../../testing/phase2';
import { DashboardPayment } from '../../core/api/phase2.models';
import { Payments } from './payments';

/**
 * Item 3 of Ahmed's Dec 22 round: «المحصّل في هذه القائمة» is the money the list actually brought in,
 * so a part refund comes off it, and a payment that names no doctor says so instead of showing a dash.
 */
describe('the payments list total', () => {
  const payment = (over: Partial<DashboardPayment> = {}): DashboardPayment => ({
    id: 'pay-1',
    appointmentId: 'a1',
    amountEgp: 300,
    status: 'Paid',
    method: 'Cash',
    createdAt: '2026-11-14T09:00:00Z',
    paidAt: '2026-11-14T09:00:00Z',
    patient: { id: 'p1', fullName: 'Ahmed' },
    doctor: { id: 'd1', name: 'Dr. Sara' },
    ...over,
  });

  function open(payments: DashboardPayment[], lang: 'ar' | 'en' = 'en') {
    const h = setupPage(Payments, { role: 'ClinicStaff', isClinicAdmin: true, lang });
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/doctors', []);
    answer(h.backend, 'GET', '/dashboard/payments', payments);
    answer(h.backend, 'GET', '/dashboard/payments/plan', []);
    return h;
  }

  it('takes what was given back off the collected figure', async () => {
    const h = open([
      payment({ id: 'p1', amountEgp: 500 }),
      payment({ id: 'p2', amountEgp: 300, refundedEgp: 100, remainingEgp: 200 }),
      payment({ id: 'p3', amountEgp: 200, status: 'Refunded', refundedEgp: 200 }),
    ]);
    await h.settle();

    const total = h.el.querySelector('.total strong')!.textContent!.replace(/\s+/g, ' ').trim();
    // 500 + (300 - 100); the fully refunded payment is not money in at all.
    expect(total).toContain('700');
  });

  it('leaves a payment with no doctor named as such', async () => {
    const h = open([payment({ doctor: null })], 'ar');
    await h.settle();
    expect(h.el.textContent).toContain('بدون طبيب');
    expect(h.el.querySelector('tbody tr td:nth-child(3)')!.textContent).not.toContain('-');
  });
});
