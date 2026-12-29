import { answer, setupPage } from '../../../testing/phase2';
import { PatientRecord } from './patient-record';

const patient = {
  patient: { id: 'p1', fullName: 'Test Patient', phone: '+201000000088' },
  noShowCount: 0,
  familyMembers: [],
  medicalInfo: null,
  appointments: [],
  records: [],
};

function open(isClinicAdmin = true, dialogResults: unknown[] = [], features = ['patientBlock']) {
  const h = setupPage(PatientRecord, {
    role: 'ClinicStaff',
    isClinicAdmin,
    lang: 'en',
    features,
    dialogResults,
  });
  h.fixture.componentRef.setInput('id', 'p1');
  h.fixture.detectChanges();
  answer(h.backend, 'GET', '/dashboard/patients/p1', patient);
  return h;
}

const buttons = (h: ReturnType<typeof open>) => [...h.el.querySelectorAll('button')] as HTMLButtonElement[];
const button = (h: ReturnType<typeof open>, label: string) => buttons(h).find((b) => b.textContent?.includes(label));
const blockState = (h: ReturnType<typeof open>, result: object) => answer(h.backend, 'GET', '/dashboard/patient-blocks/p1', result);
const adminList = (h: ReturnType<typeof open>, result: object[] = []) => answer(h.backend, 'GET', '/dashboard/patient-blocks', result);

describe('patient record: patient block panel', () => {
  it('shows admin controls when the switch is on and lets the admin block with a required reason', () => {
    const h = open(true, ['Repeated missed visits', false]);
    blockState(h, { blocked: false, reason: null, source: null, blockedByUserId: null, blockedByName: null, blockedAt: null });
    adminList(h);
    h.fixture.detectChanges();
    expect(h.el.textContent).toContain('This patient is not blocked right now.');
    expect(button(h, 'Block')).toBeDefined();
    button(h, 'Block')!.click();
    const config = h.dialogOpen.mock.calls[0][1];
    expect(config.data.reason).toEqual({ labelKey: 'blocks.blockReason', required: true, maxLength: 500 });
    const request = h.backend.expectOne((r) => r.method === 'POST' && r.url.endsWith('/patient-blocks/p1'));
    expect(request.request.body).toEqual({ reason: 'Repeated missed visits' });
    request.flush({
      patientUserId: 'p1', fullName: 'Test Patient', phone: '+201000000088', reason: 'Repeated missed visits',
      source: 'Manual', blockedByUserId: 'u1', blockedByName: 'Admin', blockedAt: '2026-11-14T08:00:00Z', upcomingCount: 2,
    });
    h.fixture.detectChanges();
    expect(h.dialogOpen).toHaveBeenCalledTimes(2);
    expect(h.dialogOpen.mock.calls[1][1].data.focusCancel).toBe(true);
    expect(h.dialogOpen.mock.calls[1][1].data.cancelKey).toBe('blocks.keepBookings');
    h.backend.expectNone((r) => r.method === 'POST' && r.url.endsWith('/cancel-upcoming'));
  });

  it('shows only the blocked badge to reception, never the reason or actions', () => {
    const h = open(false);
    blockState(h, {
      blocked: true, reason: null, source: 'Manual', blockedByUserId: 'u1', blockedByName: 'Admin', blockedAt: '2026-11-14T08:00:00Z',
    });
    h.fixture.detectChanges();
    expect(h.el.textContent).toContain('Blocked');
    expect(h.el.textContent).not.toContain('Repeated missed visits');
    expect(button(h, 'Lift the block')).toBeUndefined();
    expect(button(h, 'Cancel upcoming bookings')).toBeUndefined();
    expect(button(h, 'Block')).toBeUndefined();
    h.backend.expectNone((r) => r.method === 'GET' && r.url.endsWith('/dashboard/patient-blocks'));
  });

  it('does not show an empty block panel to reception for an unblocked patient', () => {
    const h = open(false);
    blockState(h, { blocked: false, reason: null, source: null, blockedByUserId: null, blockedByName: null, blockedAt: null });
    h.fixture.detectChanges();
    expect(h.el.querySelector('#patient-block-h')).toBeNull();
    h.backend.expectNone((r) => r.method === 'GET' && r.url.endsWith('/dashboard/patient-blocks'));
  });

  it('shows an error instead of an unblocked state and retries the current patient status', () => {
    const h = open();
    h.backend.expectOne((r) => r.method === 'GET' && r.url.endsWith('/dashboard/patient-blocks/p1')).flush(
      { code: 'UNAVAILABLE' },
      { status: 503, statusText: 'Service unavailable' },
    );
    adminList(h);
    h.fixture.detectChanges();
    expect(h.el.textContent).toContain("Could not load this patient's block status.");
    expect(h.el.textContent).not.toContain('This patient is not blocked right now.');
    expect(button(h, 'Block')).toBeUndefined();
    button(h, 'Try again')!.click();
    h.fixture.detectChanges();
    blockState(h, { blocked: false, reason: null, source: null, blockedByUserId: null, blockedByName: null, blockedAt: null });
    adminList(h);
    h.fixture.detectChanges();
    expect(h.el.textContent).toContain('This patient is not blocked right now.');
    expect(button(h, 'Block')).toBeDefined();
  });

  it('shows an error instead of zero upcoming bookings and retries the list', () => {
    const h = open();
    blockState(h, {
      blocked: true, reason: 'Repeated missed visits', source: 'Manual', blockedByUserId: 'u1',
      blockedByName: 'Admin', blockedAt: '2026-11-14T08:00:00Z',
    });
    h.backend.expectOne((r) => r.method === 'GET' && r.url.endsWith('/dashboard/patient-blocks')).flush(
      { code: 'UNAVAILABLE' },
      { status: 503, statusText: 'Service unavailable' },
    );
    h.fixture.detectChanges();
    expect(h.el.textContent).toContain("Could not load this patient's upcoming bookings.");
    expect(h.el.textContent).not.toContain('Upcoming bookings: 0');
    expect(button(h, 'Cancel upcoming bookings')).toBeUndefined();
    button(h, 'Try again')!.click();
    h.fixture.detectChanges();
    blockState(h, {
      blocked: true, reason: 'Repeated missed visits', source: 'Manual', blockedByUserId: 'u1',
      blockedByName: 'Admin', blockedAt: '2026-11-14T08:00:00Z',
    });
    adminList(h, [{ patientUserId: 'p1', upcomingCount: 2 }]);
    h.fixture.detectChanges();
    expect(h.el.textContent).toContain('Upcoming bookings: 2');
    expect(button(h, 'Cancel upcoming bookings')).toBeDefined();
  });

  it('cancels old-patient block requests when the patient input changes', () => {
    const h = open();
    const oldState = h.backend.expectOne((r) => r.method === 'GET' && r.url.endsWith('/dashboard/patient-blocks/p1'));
    const oldList = h.backend.expectOne((r) => r.method === 'GET' && r.url.endsWith('/dashboard/patient-blocks'));

    h.fixture.componentRef.setInput('id', 'p2');
    h.fixture.detectChanges();
    expect(oldState.cancelled).toBe(true);
    expect(oldList.cancelled).toBe(true);

    h.backend.expectOne((r) => r.method === 'GET' && r.url.endsWith('/dashboard/patient-blocks/p2')).flush({
      blocked: true, reason: null, source: 'Manual', blockedByUserId: 'u2', blockedByName: 'Admin', blockedAt: '2026-11-14T08:00:00Z',
    });
    h.backend.expectOne((r) => r.method === 'GET' && r.url.endsWith('/dashboard/patient-blocks')).flush([
      { patientUserId: 'p2', upcomingCount: 4 },
    ]);
    h.fixture.detectChanges();
    expect(h.el.textContent).toContain('Blocked');
    expect(h.el.textContent).toContain('Upcoming bookings: 4');
  });

  it('does not request block data or show the panel when the switch is off', () => {
    const h = open(true, [], []);
    h.fixture.detectChanges();
    expect(h.el.querySelector('#patient-block-h')).toBeNull();
    h.backend.expectNone((r) => r.url.includes('/dashboard/patient-blocks'));
  });
});
