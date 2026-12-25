import { TestBed } from '@angular/core/testing';
import { answer, setupPage } from '../../../testing/phase2';
import { AuthService } from '../../core/auth/auth.service';
import { API_ROOT } from '../../core/config/api-url';
import { PatientRow } from '../../core/api/phase2.models';
import { Patients } from './patients';

/**
 * D2: signing out on /patients sent one more `GET /dashboard/patients`, with no token. It came back 401 and the desk
 * was told its session had ended, on a session it had just ended on purpose. /doctors and /agenda do not do this.
 *
 * A unit test cannot reproduce the live signal that re-runs the read, so the spec re-runs it the way the page would:
 * after the session is gone, the page is asked for another page of the list.
 */
const row = (over: Partial<PatientRow> = {}): PatientRow => ({
  id: 'p1',
  fullName: 'Ali Hassan',
  phone: '+201001234567',
  lastVisitAt: '2026-11-10T09:00:00Z',
  appointmentsCount: 3,
  noShowCount: 0,
  ...over,
});

const PATIENTS = `${API_ROOT}/dashboard/patients`;
const listRead = (r: { method: string; url: string }) => r.method === 'GET' && r.url === PATIENTS;

async function open() {
  const h = setupPage(Patients, { role: 'ClinicStaff', features: ['patientRecords'] });
  h.fixture.detectChanges();
  answer(h.backend, 'GET', '/dashboard/patients', [row()]);
  await h.settle();
  return h;
}

describe('D2 the patients list after the session ends', () => {
  it('sends no list request once the session is gone', async () => {
    const h = await open();

    TestBed.inject(AuthService).clearSession();
    TestBed.tick();
    await h.settle();

    // Whatever re-runs the read next (a page change, a search, a late signal) must find the door closed.
    h.fixture.componentInstance['page'].set(2);
    TestBed.tick();
    await h.settle();

    h.backend.expectNone(listRead);
  });

  it('still reads the list while the session is open', async () => {
    const h = await open();

    const input = h.el.querySelector('input[name="search"]') as HTMLInputElement;
    input.value = 'Ali';
    input.dispatchEvent(new Event('input'));
    (h.el.querySelector('form.filters') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await h.settle();

    const req = h.backend.expectOne(listRead);
    expect(req.request.params.get('search')).toBe('Ali');
    req.flush([row()]);
    await h.settle();
  });
});
