import en from '../../../../public/i18n/en.json';
import { API_ROOT } from '../../core/config/api-url';
import { pendingGet, setupPage } from '../../../testing/phase2';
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
  mode: 'InPerson',
  priceEgp: 400,
  discountEgp: 0,
  totalEgp: 400,
  paymentStatus: 'Unpaid',
  familyMember: null,
  insurance: null,
  review: null,
  noShowReason: null,
  noShowNote: null,
  ...extra,
});

/** The block the clinic's own no-show rule put on the account, as the patient-blocks endpoint answers it. */
const autoBlock = {
  blocked: true,
  reason: 'تلقائي: ٣ غيابات في ٦ شهور',
  source: 'AutoNoShow',
  blockedByUserId: null,
  blockedByName: null,
  blockedAt: '2026-11-14T09:00:00Z',
};

async function open(extra: object = {}, features: string[] = ['patientBlock']) {
  const h = setupPage(AppointmentDrawer, { features, role: 'ClinicStaff', isClinicAdmin: true });
  h.fixture.componentRef.setInput('appointmentId', 'a1');
  h.fixture.detectChanges();
  pendingGet(h.backend, '/dashboard/appointments/a1').flush(appointment(extra));
  await h.settle();
  return h;
}

describe('AppointmentDrawer automatic no-show block', () => {
  it('says the account was blocked automatically on a no-show', async () => {
    const h = await open({ status: 'NoShow', noShowReason: 'Forgot' });
    pendingGet(h.backend, '/dashboard/patient-blocks/p1').flush(autoBlock);
    await h.settle();

    expect(h.el.textContent).toContain(en.drawer.autoBlocked);
    expect(h.el.textContent).toContain(en.drawer.autoBlockedWhy);
  });

  it('says nothing when the patient is not blocked', async () => {
    const h = await open({ status: 'NoShow', noShowReason: 'Forgot' });
    pendingGet(h.backend, '/dashboard/patient-blocks/p1').flush({
      blocked: false,
      reason: null,
      source: null,
      blockedByUserId: null,
      blockedByName: null,
      blockedAt: null,
    });
    await h.settle();

    expect(h.el.textContent).not.toContain(en.drawer.autoBlocked);
  });

  it('says nothing when the clinic blocked the patient itself', async () => {
    const h = await open({ status: 'NoShow', noShowReason: 'Forgot' });
    pendingGet(h.backend, '/dashboard/patient-blocks/p1').flush({
      ...autoBlock,
      source: 'Manual',
      blockedByUserId: 'u-admin',
      blockedByName: 'Reception',
    });
    await h.settle();

    expect(h.el.textContent).not.toContain(en.drawer.autoBlocked);
  });

  it('keeps the line off when the block cannot be read', async () => {
    const h = await open({ status: 'NoShow', noShowReason: 'Forgot' });
    pendingGet(h.backend, '/dashboard/patient-blocks/p1').flush(
      { title: 'FEATURE_DISABLED' },
      { status: 403, statusText: 'Forbidden' },
    );
    await h.settle();

    expect(h.el.textContent).not.toContain(en.drawer.autoBlocked);
  });

  it('asks nothing for a visit that is not a no-show', async () => {
    const h = await open();

    h.backend.expectNone(`${API_ROOT}/dashboard/patient-blocks/p1`);
    expect(h.el.textContent).not.toContain(en.drawer.autoBlocked);
  });

  it('asks nothing when the clinic has patient blocking switched off', async () => {
    const h = await open({ status: 'NoShow', noShowReason: 'Forgot' }, []);

    h.backend.expectNone(`${API_ROOT}/dashboard/patient-blocks/p1`);
    expect(h.el.textContent).not.toContain(en.drawer.autoBlocked);
  });
});
