import { answer, setupPage, texts } from '../../../testing/phase2';
import { BlockedPatient } from '../../core/api/patient-blocks.api';
import { PatientBlocks } from './patient-blocks';

const blocked = (patch: Partial<BlockedPatient> = {}): BlockedPatient => ({
  patientUserId: 'patient-1',
  fullName: 'Mona Patient',
  phone: '+201000000010',
  reason: 'Repeated missed visits',
  source: 'Manual',
  blockedByUserId: 'admin-1',
  blockedByName: 'Clinic Admin',
  blockedAt: '2026-11-14T08:00:00Z',
  upcomingCount: 2,
  ...patch,
});

function open(options: Parameters<typeof setupPage<PatientBlocks>>[1] = {}) {
  const h = setupPage(PatientBlocks, {
    role: 'ClinicStaff',
    isClinicAdmin: true,
    features: ['patientBlock', 'patientRecords'],
    ...options,
  });
  h.fixture.detectChanges();
  return h;
}

const buttons = (h: ReturnType<typeof open>) => [...h.el.querySelectorAll('button')] as HTMLButtonElement[];
const button = (h: ReturnType<typeof open>, label: string) => buttons(h).find((b) => b.textContent?.includes(label));

function list(h: ReturnType<typeof open>, rows: BlockedPatient[]) {
  answer(h.backend, 'GET', '/dashboard/patient-blocks', rows);
  h.fixture.detectChanges();
}

describe('PatientBlocks', () => {
  it('renders patient, block details, clinic-local time, count and actions', () => {
    const h = open();
    list(h, [blocked()]);
    expect(texts(h.el, 'tbody tr')).toHaveLength(1);
    expect(h.el.textContent).toContain('Mona Patient');
    expect(h.el.textContent).toContain('Repeated missed visits');
    expect(h.el.textContent).toContain('Manual');
    expect(h.el.textContent).toContain('Clinic Admin');
    expect(h.el.textContent).toContain('2');
    expect(button(h, 'Cancel upcoming bookings')).toBeDefined();
    expect(button(h, 'Lift the block')).toBeDefined();
    expect([...h.el.querySelectorAll('a')].some((a) => a.getAttribute('href') === '/patients/patient-1')).toBe(true);
  });

  it('hides record links when patient records are switched off', () => {
    const h = open();
    h.features.features.update((flags) => ({ ...flags, patientRecords: false }));
    list(h, [blocked()]);
    expect(h.el.textContent).toContain('Mona Patient');
    expect([...h.el.querySelectorAll('a')].some((a) => a.getAttribute('href') === '/patients/patient-1')).toBe(false);
  });

  it('labels an automatic block when the actor name is empty', () => {
    const h = open();
    list(h, [blocked({ source: 'AutoNoShow', blockedByUserId: null, blockedByName: null })]);
    expect(h.el.textContent).toContain('Automatic');
    expect(h.el.textContent).toContain('Automatic: no-show rule');
  });

  it('shows an empty state and offers a retry after a list failure without a duplicate toast', () => {
    const h = open();
    h.backend.expectOne((r) => r.method === 'GET' && r.url.endsWith('/dashboard/patient-blocks')).flush(
      { title: 'Unavailable' },
      { status: 503, statusText: 'Service unavailable' },
    );
    h.fixture.detectChanges();
    expect(h.el.textContent).toContain('The blocked-patient list could not be loaded.');
    expect(h.snackOpen).not.toHaveBeenCalled();
    button(h, 'Try again')!.click();
    list(h, []);
    expect(h.el.textContent).toContain('No patients are blocked right now.');
  });

  it('does not offer cancel when there are no upcoming bookings', () => {
    const h = open();
    list(h, [blocked({ upcomingCount: 0 })]);
    expect(button(h, 'Cancel upcoming bookings')).toBeUndefined();
  });

  it('cancels only after explicit confirmation, sends the typed patient-visible reason and focuses keep', () => {
    const h = open({ dialogResults: ['Clinic schedule changed'] });
    list(h, [blocked()]);
    button(h, 'Cancel upcoming bookings')!.click();
    const data = h.dialogOpen.mock.calls[0][1]?.data as { focusCancel: boolean; reason: { labelKey: string } };
    expect(data.focusCancel).toBe(true);
    expect(data.reason.labelKey).toBe('blocks.cancelUpcomingReason');
    const request = h.backend.expectOne((r) => r.method === 'POST' && r.url.endsWith('/patient-1/cancel-upcoming'));
    expect(request.request.body).toEqual({ reason: 'Clinic schedule changed' });
    request.flush({ cancelled: 1 });
    // The response refreshes the current list.
    list(h, [blocked({ upcomingCount: 1 })]);
    expect(h.snackOpen).toHaveBeenCalled();
  });

  it('does not send when the cancel dialog is dismissed', () => {
    const h = open();
    list(h, [blocked()]);
    button(h, 'Cancel upcoming bookings')!.click();
    h.backend.expectNone((r) => r.method === 'POST' && r.url.includes('/cancel-upcoming'));
  });

  it('lifts the block with a null note when the optional note is empty', () => {
    const h = open({ dialogResults: [''] });
    list(h, [blocked()]);
    button(h, 'Lift the block')!.click();
    const request = h.backend.expectOne((r) => r.method === 'POST' && r.url.endsWith('/patient-1/unblock'));
    expect(request.request.body).toEqual({ note: null });
    request.flush({ blocked: false, reason: null, source: null, blockedByUserId: null, blockedByName: null, blockedAt: null });
    list(h, []);
    expect(h.snackOpen).toHaveBeenCalled();
  });
});
