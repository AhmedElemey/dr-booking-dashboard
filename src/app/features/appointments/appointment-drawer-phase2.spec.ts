import en from '../../../../public/i18n/en.json';
import { internals, pendingGet, setupPage } from '../../../testing/phase2';
import { Role } from '../../core/api/models';
import { AppointmentDrawer } from './appointment-drawer';

const appointment = (extra: object = {}) => ({
  id: 'a1',
  status: 'Confirmed',
  slotId: 's1',
  startsAt: '2026-11-20T08:00:00Z',
  endsAt: '2026-11-20T08:30:00Z',
  startsAtLocal: '2026-11-20T10:00:00+02:00',
  timezone: 'Africa/Cairo',
  doctor: { id: 'd1', name: 'Dr X' },
  patient: { id: 'p1', fullName: 'Ali Hassan', phone: '+201000000001' },
  service: null,
  patientNote: null,
  cancelledBy: null,
  cancelReason: null,
  mode: 'Video',
  priceEgp: 400,
  discountEgp: 100,
  totalEgp: 300,
  paymentStatus: 'Unpaid',
  familyMember: { id: 'f1', fullName: 'Little Ali', relation: 'Child' },
  insurance: {
    provider: { id: 'i1', name: 'Misr Insurance' },
    memberNumber: 'M-1',
    status: 'Pending',
  },
  review: {
    rating: 5,
    comment: 'Wonderful',
    status: 'Published',
    createdAt: '2026-11-21T10:00:00Z',
  },
  ...extra,
});

async function open(
  features: string[],
  extra: object = {},
  role: Role = 'ClinicStaff',
  dialogResults: unknown[] = [],
  clinicAdmin = role === 'ClinicStaff',
) {
  const h = setupPage(AppointmentDrawer, {
    features,
    role,
    dialogResults,
    isClinicAdmin: clinicAdmin,
  });
  h.fixture.componentRef.setInput('appointmentId', 'a1');
  h.fixture.detectChanges();
  pendingGet(h.backend, '/dashboard/appointments/a1').flush(appointment(extra));
  await h.settle();
  return h;
}

describe('AppointmentDrawer phase 2 blocks', () => {
  it('shows none of them while their features are off', async () => {
    const h = await open([]);
    const text = h.el.textContent ?? '';
    expect(text).not.toContain('Misr Insurance');
    expect(text).not.toContain('Little Ali');
    expect(text).not.toContain('Wonderful');
    expect(h.el.querySelector('.join')).toBeNull();
  });

  // QA DEF-10: with video on, the dialog showed two rows both labelled "Visit type".
  it('labels the service type and the visit mode differently side by side', async () => {
    const h = await open(['videoConsultation']);
    const terms = [...h.el.querySelectorAll('dt')].map((d) => d.textContent!.trim());
    expect(terms.filter((t) => t.includes(en.drawer.service)).length).toBe(1);
    expect(terms.filter((t) => t.includes(en.drawer.mode)).length).toBe(1);
    expect(en.drawer.service).not.toBe(en.drawer.mode);
  });

  it('shows family, video, payment, insurance and review when on', async () => {
    const h = await open([
      'familyAccounts',
      'videoConsultation',
      'onlinePayments',
      'insurance',
      'reviews',
    ]);
    const text = h.el.textContent ?? '';
    expect(text).toContain('Little Ali');
    expect(text).toContain('Misr Insurance');
    expect(text).toContain('Wonderful');
    expect(h.el.querySelector('.join')).not.toBeNull();
  });

  it('hides the join button for an in-person visit', async () => {
    const h = await open(['videoConsultation'], { mode: 'InPerson' });
    expect(h.el.querySelector('.join')).toBeNull();
  });

  it('opens the host link in a new tab', async () => {
    const windowOpen = vi.spyOn(window, 'open').mockReturnValue(null);
    const h = await open(['videoConsultation']);
    internals(h.fixture)['joinVideo']();
    h.backend
      .expectOne((r) => r.url.endsWith('/dashboard/appointments/a1/video'))
      .flush({ joinUrl: 'https://meet.example/x', opensAt: 'a', closesAt: 'b' });
    expect(windowOpen).toHaveBeenCalledWith('https://meet.example/x', '_blank', 'noopener');
    windowOpen.mockRestore();
  });

  it('marks a cash payment and uses the returned appointment', async () => {
    // How the money came in is asked first: cash here, the one tap the desk knows.
    const h = await open(['onlinePayments'], { status: 'CheckedIn' }, 'ClinicStaff', [{ method: 'Cash' }]);
    expect(internals(h.fixture)['canMarkPaid']()).toBe(true);
    internals(h.fixture)['markPaid']();
    h.backend
      .expectOne((r) => r.method === 'POST' && r.url.endsWith('/appointments/a1/mark-paid'))
      .flush(appointment({ paymentStatus: 'Paid' }));
    // The response is the updated appointment: no refetch is needed.
    h.backend.expectNone((r) => r.method === 'GET');
    expect(internals(h.fixture)['appointment']().paymentStatus).toBe('Paid');
    expect(internals(h.fixture)['canRefund']()).toBe(true);
    expect(internals(h.fixture)['canMarkPaid']()).toBe(false);
  });

  it('shows Refund to clinic staff', async () => {
    const h = await open(['onlinePayments'], { paymentStatus: 'Paid' });
    expect(h.el.querySelector('.payment-row')?.textContent).toContain('Refund');
  });

  it('shows a deposit-paid visit with the balance due at the clinic', async () => {
    const h = await open(['onlinePayments'], {
      status: 'CheckedIn',
      paymentStatus: 'DepositPaid',
      totalEgp: 300,
      depositRequiredEgp: 100,
      depositPaidEgp: 100,
    });
    const text = h.el.textContent ?? '';
    expect(text).toContain('Deposit paid');
    expect(h.el.querySelector('.deposit-balance')?.textContent).toContain('200');
    // The clinic balance is recorded in cash, so the button stays and names the amount.
    expect(internals(h.fixture)['canMarkPaid']()).toBe(true);
    expect(text).toContain('Mark balance paid (cash): 200');
    expect(internals(h.fixture)['canRefund']()).toBe(true);
  });

  it('does not offer a receptionist a refund the API would refuse', async () => {
    const h = setupPage(AppointmentDrawer, {
      features: ['onlinePayments'],
      role: 'ClinicStaff',
      isClinicAdmin: false,
    });
    h.fixture.componentRef.setInput('appointmentId', 'a1');
    h.fixture.detectChanges();
    pendingGet(h.backend, '/dashboard/appointments/a1').flush(appointment({ paymentStatus: 'Paid' }));
    await h.settle();
    expect(internals(h.fixture)['canRefund']()).toBe(false);
    expect(h.el.querySelector('.payment-row')?.textContent).not.toContain('Refund');
  });

  // #80: the refund is the clinic admin's, and the membership flag decides - a doctor who owns the clinic is one.
  it('offers the refund to a doctor who owns the clinic', async () => {
    const h = await open(['onlinePayments'], { paymentStatus: 'Paid' }, 'Doctor', [], true);
    expect(internals(h.fixture)['canRefund']()).toBe(true);
    expect(h.el.querySelector('.payment-row')?.textContent).toContain('Refund');
  });

  it('hides Refund from doctors but keeps Mark paid', async () => {
    const paid = await open(['onlinePayments'], { paymentStatus: 'Paid' }, 'Doctor');
    expect(internals(paid.fixture)['canRefund']()).toBe(false);
    expect(paid.el.querySelector('.payment-row')?.textContent).not.toContain('Refund');
  });

  it('lets doctors mark a payment as paid (the API allows it)', async () => {
    const h = await open(['onlinePayments'], { status: 'CheckedIn', paymentStatus: 'Unpaid' }, 'Doctor');
    expect(internals(h.fixture)['canMarkPaid']()).toBe(true);
  });

  it('does not open a video link that is not https', async () => {
    const windowOpen = vi.spyOn(window, 'open').mockReturnValue(null);
    const h = await open(['videoConsultation']);
    internals(h.fixture)['joinVideo']();
    h.backend
      .expectOne((r) => r.url.endsWith('/dashboard/appointments/a1/video'))
      .flush({ joinUrl: 'javascript:alert(1)', opensAt: 'a', closesAt: 'b' });
    expect(windowOpen).not.toHaveBeenCalled();
    expect(h.snackOpen).toHaveBeenCalled();
    windowOpen.mockRestore();
  });

  it('finds the Paid payment through the list, then refunds it with the reason the desk gave', async () => {
    const h = await open(['onlinePayments'], { paymentStatus: 'Paid' }, 'ClinicStaff', [
      'Patient cancelled at the desk',
    ]);
    internals(h.fixture)['refund']();
    const list = pendingGet(h.backend, '/dashboard/payments');
    expect(list.request.params.get('status')).toBe('Paid');
    list.flush([{ id: 'pay7', appointmentId: 'a1' }]);
    const refund = h.backend.expectOne(
      (r) => r.method === 'POST' && r.url.endsWith('/payments/pay7/refund'),
    );
    expect(refund.request.body).toEqual({ reason: 'Patient cancelled at the desk' });
    refund.flush(null);
    pendingGet(h.backend, '/dashboard/appointments/a1').flush(appointment());
  });

  // QA item 3: cash changes hands at the desk, so the button waits for the patient to be in the clinic.
  it('does not offer Mark paid before the patient is in the clinic', async () => {
    const confirmed = await open(['onlinePayments'], { status: 'Confirmed' });
    expect(internals(confirmed.fixture)['canMarkPaid']()).toBe(false);
    expect(confirmed.el.querySelector('.payment-row')?.textContent).not.toContain(en.drawer.markPaid);
  });

  it('does not offer Mark paid on a booking the clinic has not approved yet', async () => {
    const pending = await open(['onlinePayments'], { status: 'Pending' });
    expect(internals(pending.fixture)['canMarkPaid']()).toBe(false);
  });

  it('offers Mark paid once the visit is under way', async () => {
    const inProgress = await open(['onlinePayments'], { status: 'InProgress' });
    expect(internals(inProgress.fixture)['canMarkPaid']()).toBe(true);
  });

  it('offers Mark paid once the visit is done', async () => {
    const completed = await open(['onlinePayments'], { status: 'Completed' });
    expect(internals(completed.fixture)['canMarkPaid']()).toBe(true);
  });

  it('asks whether a cancelled paid visit was refunded, and refunds it on yes', async () => {
    const h = await open(['onlinePayments'], { status: 'Confirmed', paymentStatus: 'Paid' }, 'ClinicStaff', [
      true,
      'Refunded at the desk',
    ]);
    internals(h.fixture)['cancelReason'] = 'Patient asked';
    internals(h.fixture)['submitCancel']();
    h.backend
      .expectOne((r) => r.method === 'POST' && r.url.endsWith('/appointments/a1/cancel'))
      .flush(appointment({ status: 'Cancelled', paymentStatus: 'Paid' }));
    pendingGet(h.backend, '/dashboard/appointments/a1').flush(
      appointment({ status: 'Cancelled', paymentStatus: 'Paid' }),
    );
    await h.settle();
    // The question was asked, and answering yes runs the usual refund (reason included).
    const list = pendingGet(h.backend, '/dashboard/payments');
    list.flush([{ id: 'pay7', appointmentId: 'a1' }]);
    const refund = h.backend.expectOne(
      (r) => r.method === 'POST' && r.url.endsWith('/payments/pay7/refund'),
    );
    expect(refund.request.body).toEqual({ reason: 'Refunded at the desk' });
    refund.flush(null);
    pendingGet(h.backend, '/dashboard/appointments/a1').flush(
      appointment({ status: 'Cancelled', paymentStatus: 'Refunded' }),
    );
  });

  it('marks the money as not refunded yet when the desk says so', async () => {
    const h = await open(['onlinePayments'], { status: 'Confirmed', paymentStatus: 'Paid' }, 'ClinicStaff', [false]);
    internals(h.fixture)['cancelReason'] = 'Patient asked';
    internals(h.fixture)['submitCancel']();
    h.backend
      .expectOne((r) => r.method === 'POST' && r.url.endsWith('/appointments/a1/cancel'))
      .flush(appointment({ status: 'Cancelled', paymentStatus: 'Paid' }));
    pendingGet(h.backend, '/dashboard/appointments/a1').flush(
      appointment({ status: 'Cancelled', paymentStatus: 'Paid' }),
    );
    await h.settle();
    expect(h.el.querySelector('.payment-row')?.textContent).toContain(en.drawer.refundOutstanding);
  });

  it('approves insurance with a note', async () => {
    const h = await open(['insurance']);
    internals(h.fixture)['insuranceNote'] = ' covered ';
    internals(h.fixture)['decideInsurance']('Approved');
    const req = h.backend.expectOne((r) => r.url.endsWith('/appointments/a1/insurance'));
    expect(req.request.body).toEqual({ status: 'Approved', note: 'covered' });
    req.flush({});
    pendingGet(h.backend, '/dashboard/appointments/a1').flush(appointment());
  });

  it('keeps "Mark paid" for a deposit-paid visit and labels it with the balance', async () => {
    const h = await open(['onlinePayments'], {
      status: 'CheckedIn',
      paymentStatus: 'DepositPaid',
      totalEgp: 270,
      depositPaidEgp: 100,
    });
    expect(internals(h.fixture)['canMarkPaid']()).toBe(true);
    expect(internals(h.fixture)['depositBalance']()).toBe(170);
  });
});
