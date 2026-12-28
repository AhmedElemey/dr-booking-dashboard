import { answer, setupPage } from '../../../testing/phase2';
import { DashboardPayment } from '../../core/api/phase2.models';
import { Payments } from './payments';

/**
 * F5.2: the receipt button follows the clinic's own switch and the payment's state, the same two rules the API applies.
 * `paymentReceipts` off means no button at all; a payment that took no money (Pending, Failed, Cancelled) has no receipt
 * to print, so it offers none either.
 */
describe('the receipt button', () => {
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

  async function open(payments: DashboardPayment[], receiptSwitchOn: boolean) {
    const h = setupPage(Payments, {
      role: 'ClinicStaff',
      isClinicAdmin: true,
      features: receiptSwitchOn ? ['paymentReceipts'] : [],
    });
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/doctors', []);
    answer(h.backend, 'GET', '/dashboard/payments', payments);
    answer(h.backend, 'GET', '/dashboard/payments/plan', []);
    await h.settle();
    return h;
  }

  const receiptButtons = (el: HTMLElement): HTMLButtonElement[] =>
    Array.from(el.querySelectorAll('tbody button')).filter((b) =>
      (b.textContent ?? '').toLowerCase().includes('receipt'),
    ) as HTMLButtonElement[];

  it('is there for a paid payment when the clinic has the switch on', async () => {
    const h = await open([payment({ status: 'Paid' })], true);
    expect(receiptButtons(h.el)).toHaveLength(1);
  });

  it('is not there at all when the clinic has the switch off', async () => {
    const h = await open([payment({ status: 'Paid' })], false);
    expect(receiptButtons(h.el)).toHaveLength(0);
  });

  it('is not offered for a payment that took no money', async () => {
    const h = await open(
      [
        payment({ id: 'pending', status: 'Pending' }),
        payment({ id: 'failed', status: 'Failed' }),
        payment({ id: 'cancelled', status: 'Cancelled' }),
      ],
      true,
    );
    expect(receiptButtons(h.el)).toHaveLength(0);
  });

  it('is offered for a refunded payment, which took money and gave it back', async () => {
    const h = await open(
      [payment({ id: 'refunded', status: 'Refunded', refundedEgp: 300 })],
      true,
    );
    expect(receiptButtons(h.el)).toHaveLength(1);
  });
});
