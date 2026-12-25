import { TestBed } from '@angular/core/testing';
import { setupPage } from '../../../testing/phase2';
import { API_ROOT } from '../../core/config/api-url';
import { AuthService } from '../../core/auth/auth.service';
import { Agenda } from './agenda';

/**
 * D1: the agenda read `readsDueBack()` and `readsOpenVisits()` once, in its constructor. The clinic's switches and the
 * session both arrive after the page is built, so a desk that signed in and stayed on the agenda never asked for the
 * patients due back and never asked for the open visits. The lists follow their condition now.
 */
const dueBackVisit = () => ({
  id: 'v1',
  doctorId: 'd1',
  doctorName: 'Dr. Sara',
  patientUserId: 'p1',
  patientName: 'Ali Hassan',
  patientPhone: '+201001234567',
  dueBackOn: '2026-11-14',
  followUpDays: 14,
  daysFromToday: 0,
  serviceId: null,
  serviceName: null,
  familyMember: null,
});

const openVisit = () => ({
  id: 'v9',
  doctorId: 'd1',
  doctorName: 'Dr. Sara',
  patientUserId: 'p9',
  patientName: 'Hoda Ali',
  patientPhone: '+201000000009',
  startsAt: '2026-11-10T07:00:00Z',
  status: 'CheckedIn',
  serviceId: null,
  serviceName: null,
  familyMember: null,
});

/** The first reads every agenda page makes, answered so the page is idle before the test changes anything. */
async function openAgenda(options: Parameters<typeof setupPage>[1]) {
  const h = setupPage(Agenda, options);
  h.fixture.detectChanges();
  await new Promise((r) => setTimeout(r, 0));
  h.fixture.detectChanges();
  h.backend.expectOne(`${API_ROOT}/dashboard/doctors`).flush([]);
  h.backend.expectOne(`${API_ROOT}/dashboard/appointments/deletion-notices`).flush([]);
  h.backend.expectOne((r) => r.url === `${API_ROOT}/dashboard/appointments`).flush({
    items: [],
    page: 1,
    pageSize: 100,
    totalCount: 0,
  });
  await h.settle();
  return h;
}

describe('D1 the agenda reads its lists when the switches and the session arrive', () => {
  it('starts reading the patients due back when the switch turns on while the page is open', async () => {
    const h = await openAgenda({ features: [], lang: 'en', role: 'ClinicStaff' });

    // The switch is off, so the page asks for nothing.
    h.backend.expectNone(`${API_ROOT}/dashboard/visits/due-back`);

    h.features.features.update((f) => ({ ...f, followUpVisits: true }));
    TestBed.tick();
    // The lists ride a zero-delay timer, so the request is only in flight after one macrotask.
    await new Promise((r) => setTimeout(r, 0));
    await h.settle();

    h.backend.expectOne(`${API_ROOT}/dashboard/visits/due-back`).flush([dueBackVisit()]);
    await h.settle();

    expect(h.el.textContent).toContain('Ali Hassan');
  });

  it('stops reading and clears the list when the switch turns off again', async () => {
    const h = await openAgenda({ features: ['followUpVisits'], lang: 'en', role: 'ClinicStaff' });

    h.backend.expectOne(`${API_ROOT}/dashboard/visits/due-back`).flush([dueBackVisit()]);
    await h.settle();
    expect(h.el.textContent).toContain('Ali Hassan');

    h.features.features.update((f) => ({ ...f, followUpVisits: false }));
    TestBed.tick();
    // The lists ride a zero-delay timer, so the request is only in flight after one macrotask.
    await new Promise((r) => setTimeout(r, 0));
    await h.settle();

    expect(h.el.textContent).not.toContain('Ali Hassan');
    h.backend.expectNone(`${API_ROOT}/dashboard/visits/due-back`);
  });

  it('starts reading the open visits when the session arrives after the page', async () => {
    // Nobody signed in yet: the page must not ask for a list the API would refuse.
    const h = await openAgenda({ features: [], lang: 'en' });

    h.backend.expectNone(`${API_ROOT}/dashboard/visits/open`);

    TestBed.inject(AuthService).user.set({
      id: 'u-test',
      phone: '+201000000001',
      fullName: 'Test User',
      role: 'ClinicStaff',
      isClinicAdmin: true,
      preferredLanguage: 'en',
      clinicId: 'c1',
      doctorId: null,
    });
    TestBed.tick();
    // The lists ride a zero-delay timer, so the request is only in flight after one macrotask.
    await new Promise((r) => setTimeout(r, 0));
    await h.settle();

    h.backend.expectOne(`${API_ROOT}/dashboard/visits/open`).flush([openVisit()]);
    await h.settle();

    expect(h.el.textContent).toContain('Hoda Ali');
  });
});
