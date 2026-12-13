import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';

import { setupPage } from '../../../testing/phase2';
import { AuthService } from '../../core/auth/auth.service';
import { API_ROOT } from '../../core/config/api-url';
import { DoctorsList } from './doctors-list';

// The doctors screen is the one place that reaches a doctor with no staff record, so the removal lives here too.
// Only the clinic admin sees it: reception and a doctor himself read this screen.
describe('doctors list: removing a doctor from the clinic', () => {
  const doctor = {
    id: 'doc-1',
    clinicId: 'c1',
    userId: 'user-1',
    specialtyId: 'sp-1',
    slug: 'amr',
    nameAr: 'عمرو',
    nameEn: 'Amr',
    isPublished: true,
    offersVideo: false,
    insuranceProviders: [],
  };

  function open(role: 'ClinicStaff' | 'Doctor', isClinicAdmin = false) {
    const h = setupPage(DoctorsList, { role });
    TestBed.inject(AuthService).user.update((u) => (u ? { ...u, isClinicAdmin } : u));
    const dialog = TestBed.inject(MatDialog) as unknown as {
      open: () => { afterClosed: () => unknown };
    };
    dialog.open = () => ({ afterClosed: () => of(true) });
    h.fixture.detectChanges();
    for (const request of h.backend.match(
      (r) => r.method === 'GET' && r.url === `${API_ROOT}/dashboard/doctors`,
    )) {
      request.flush([doctor]);
    }
    for (const request of h.backend.match(
      (r) => r.method === 'GET' && r.url === `${API_ROOT}/dashboard/specialties`,
    )) {
      request.flush([]);
    }
    h.fixture.detectChanges();
    return h;
  }

  const button = (h: ReturnType<typeof open>) =>
    [...h.el.querySelectorAll('button')].find((b) => b.textContent?.includes('person_off'));

  it('asks the clinic admin, then removes the doctor by their user id and takes the card away', async () => {
    const h = open('ClinicStaff', true);
    await h.settle();

    expect(button(h)).toBeTruthy();
    button(h)!.click();

    const request = h.backend.expectOne(
      (r) => r.method === 'DELETE' && r.url === `${API_ROOT}/dashboard/team/user-1`,
    );
    request.flush(null, { status: 204, statusText: 'No Content' });
    await h.settle();

    expect(h.el.querySelector('article')).toBeNull();
  });

  it('offers nothing to reception or to a doctor', async () => {
    const reception = open('ClinicStaff');
    await reception.settle();
    expect(button(reception)).toBeUndefined();
    TestBed.resetTestingModule();

    const doctorView = open('Doctor');
    await doctorView.settle();
    expect(button(doctorView)).toBeUndefined();
  });
});
