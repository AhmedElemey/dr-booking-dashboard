import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { provideFixedClock, provideTestTranslations } from '../../../testing/test-providers';
import { AuthService } from '../../core/auth/auth.service';
import { DashboardAppointment } from '../../core/api/models';
import { API_ROOT } from '../../core/config/api-url';
import { Agenda } from './agenda';

const row = (
  id: string,
  startsAt: string,
  status: DashboardAppointment['status'],
): DashboardAppointment => ({
  id,
  status,
  slotId: `s-${id}`,
  startsAt,
  endsAt: startsAt,
  timezone: 'Africa/Cairo',
  doctor: { id: 'd1', name: 'Dr. Sara' },
  patient: { id: 'p', fullName: `Patient ${id}`, phone: '+201001234567' },
});

describe('Agenda', () => {
  it('marks a blocked patient on the row, with the shared chip', async () => {
    TestBed.configureTestingModule({
      imports: [Agenda],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTestTranslations('en'),
        provideFixedClock('2026-11-03T01:30:00'),
      ],
    });
    const backend = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Agenda);
    fixture.detectChanges();
    await new Promise((r) => setTimeout(r, 0));
    fixture.detectChanges();

    backend.expectOne(`${API_ROOT}/dashboard/doctors`).flush([]);
    backend.expectOne(`${API_ROOT}/dashboard/appointments/deletion-notices`).flush([]);
    const req = backend.expectOne((r) => r.url === `${API_ROOT}/dashboard/appointments`);
    req.flush({
      items: [
        { ...row('1', '2026-11-03T07:00:00Z', 'Confirmed'), blocked: true },
        row('2', '2026-11-03T07:30:00Z', 'Confirmed'),
      ],
      page: 1,
      pageSize: 100,
      totalCount: 2,
    });
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const chips = [...el.querySelectorAll('tbody tr .chip.bad')];
    expect(chips).toHaveLength(1);
    expect(chips[0].textContent).toContain('Blocked');
    backend.verify();
  });

  it('loads today in the clinic zone, lists rows with clinic-local times, and refetches on filter change', async () => {
    TestBed.configureTestingModule({
      imports: [Agenda],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTestTranslations('en'),
        // 23:30 UTC on the 2nd is already the 3rd in Cairo.
        provideFixedClock('2026-11-03T01:30:00'),
      ],
    });
    const backend = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Agenda);
    fixture.detectChanges();
    await new Promise((r) => setTimeout(r, 0)); // the 60s poll timer fires immediately once
    fixture.detectChanges();

    backend.expectOne(`${API_ROOT}/dashboard/doctors`).flush([]);
    backend
      .expectOne(`${API_ROOT}/dashboard/appointments/deletion-notices`)
      .flush([
        { appointmentId: '3', startsAt: '2026-11-09T08:00:00Z', createdAt: '2026-11-03T06:00:00Z' },
      ]);
    const req = backend.expectOne((r) => r.url === `${API_ROOT}/dashboard/appointments`);
    expect(req.request.params.get('from')).toBe('2026-11-03');
    expect(req.request.params.get('to')).toBe('2026-11-03');
    req.flush({
      items: [
        row('1', '2026-11-03T07:00:00Z', 'Confirmed'),
        row('2', '2026-11-03T07:30:00Z', 'Completed'),
      ],
      page: 1,
      pageSize: 100,
      totalCount: 2,
    });
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const notice = el.querySelector('.deletion-notices');
    expect(notice?.textContent).toContain('Cancelled visit');
    expect(notice?.textContent).not.toContain('Patient 1');
    const rows = [...el.querySelectorAll('tbody tr')];
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('09:00');
    expect(rows[0].textContent).toContain('Patient 1');
    expect(rows[1].textContent).toContain('Completed');

    // Switching to the week view widens the range to Saturday..Friday.
    (fixture.componentInstance as unknown as { view: { set(v: string): void } }).view.set('week');
    fixture.detectChanges();
    await new Promise((r) => setTimeout(r, 0));
    const weekReq = backend.expectOne((r) => r.url === `${API_ROOT}/dashboard/appointments`);
    expect(weekReq.request.params.get('from')).toBe('2026-10-31');
    expect(weekReq.request.params.get('to')).toBe('2026-11-06');
    weekReq.flush({ items: [], page: 1, pageSize: 100, totalCount: 0 });
    fixture.destroy();
    backend.verify();
  });
  // D-07 for the agenda: a patient with no name on file used to show a bare "-", which reads as a
  // broken column. The patients list already says "No name"; the agenda now says the same words.
  it('says the patient has no name instead of a bare dash', async () => {
    TestBed.configureTestingModule({
      imports: [Agenda],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTestTranslations('en'),
        provideFixedClock('2026-11-03T01:30:00'),
      ],
    });
    const backend = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Agenda);
    fixture.detectChanges();
    await new Promise((r) => setTimeout(r, 0));
    fixture.detectChanges();

    backend.expectOne(`${API_ROOT}/dashboard/doctors`).flush([]);
    backend.expectOne(`${API_ROOT}/dashboard/appointments/deletion-notices`).flush([]);
    const req = backend.expectOne((r) => r.url === `${API_ROOT}/dashboard/appointments`);
    const unnamed = row('9', '2026-11-03T07:00:00Z', 'Confirmed');
    unnamed.patient = { ...unnamed.patient, fullName: null };
    req.flush({ items: [unnamed], page: 1, pageSize: 100, totalCount: 1 });
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const cells = [...el.querySelectorAll('tbody tr td')].map((td) => td.textContent?.trim() ?? '');
    expect(cells[1]).toBe('No name');
    expect(cells[1]).not.toBe('-');
    fixture.destroy();
    backend.verify();
  });

  // #80: an owner-doctor's agenda is the clinic's, starting on his own column. He can clear the filter to see it all,
  // and a plain doctor keeps the plain default.
  it('starts a doctor who owns the clinic on his own column, and lets him clear it', async () => {
    TestBed.configureTestingModule({
      imports: [Agenda],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTestTranslations('en'),
        provideFixedClock('2026-11-03T01:30:00'),
      ],
    });
    TestBed.inject(AuthService).user.set({
      id: 'u-doc',
      phone: '+201000000011',
      fullName: 'Dr. Amr',
      role: 'Doctor',
      isClinicAdmin: true,
      preferredLanguage: 'en',
      clinicId: 'c1',
      doctorId: 'd1',
    });
    const backend = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Agenda);
    fixture.detectChanges();
    await new Promise((r) => setTimeout(r, 0));
    fixture.detectChanges();

    const state = fixture.componentInstance as unknown as {
      doctorId: (() => string) & { set: (v: string) => void };
    };
    expect(state.doctorId()).toBe('d1');

    // The first list request already asks for his column.
    backend.expectOne(`${API_ROOT}/dashboard/doctors`).flush([]);
    backend.expectOne((r) => r.url === `${API_ROOT}/dashboard/appointments/deletion-notices`).flush([]);
    // A doctor who owns the clinic reads the open visits too (backend #288); the card is empty here.
    backend.expectOne(`${API_ROOT}/dashboard/visits/open`).flush([]);
    const req = backend.expectOne((r) => r.url === `${API_ROOT}/dashboard/appointments`);
    expect(req.request.params.get('doctorId')).toBe('d1');
    req.flush({ items: [], total: 0 });

    // Clearing the filter asks for the whole clinic.
    state.doctorId.set('');
    // The query signal reaches the stream a task later, and the request itself starts on the next timer tick.
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
    fixture.detectChanges();
    const all = backend.expectOne((r) => r.url === `${API_ROOT}/dashboard/appointments`);
    expect(all.request.params.has('doctorId')).toBe(false);
    all.flush({ items: [], total: 0 });
    fixture.destroy();
    backend.verify();
  });

  it('leaves a plain doctor on the plain default', async () => {
    TestBed.configureTestingModule({
      imports: [Agenda],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTestTranslations('en'),
        provideFixedClock('2026-11-03T01:30:00'),
      ],
    });
    TestBed.inject(AuthService).user.set({
      id: 'u-doc',
      phone: '+201000000012',
      fullName: 'Dr. Sara',
      role: 'Doctor',
      isClinicAdmin: false,
      preferredLanguage: 'en',
      clinicId: 'c1',
      doctorId: 'd2',
    });
    const fixture = TestBed.createComponent(Agenda);
    fixture.detectChanges();
    expect((fixture.componentInstance as unknown as { doctorId: () => string }).doctorId()).toBe('');
  });

  it('keeps unpublished doctors out of the doctor filter (QC-03)', async () => {
    TestBed.configureTestingModule({
      imports: [Agenda],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTestTranslations('en'),
        provideFixedClock('2026-11-03T01:30:00'),
      ],
    });
    const backend = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Agenda);
    fixture.detectChanges();
    await new Promise((r) => setTimeout(r, 0));
    fixture.detectChanges();

    const published = {
      id: 'd1',
      clinicId: 'c1',
      specialtyId: 's1',
      slug: 'amr',
      nameAr: 'د. عمرو',
      nameEn: 'Dr. Amr',
      isPublished: true,
      offersVideo: false,
    };
    backend
      .expectOne(`${API_ROOT}/dashboard/doctors`)
      .flush([published, { ...published, id: 'd2', slug: 'hidden', isPublished: false }]);
    await fixture.whenStable();
    fixture.detectChanges();

    const offered = (fixture.componentInstance as unknown as { doctors: () => { id: string }[] }).doctors();
    expect(offered.map((d) => d.id)).toEqual(['d1']);
  });

  // The agenda is where the desk reads a number before phoning the patient, so it shows the same +20 form the rest of
  // the dashboard does, in a run of its own inside the Arabic page.
  it('shows a locally typed patient number as +20, isolated LTR', async () => {
    TestBed.configureTestingModule({
      imports: [Agenda],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTestTranslations('en'),
        provideFixedClock('2026-11-03T01:30:00'),
      ],
    });
    const backend = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Agenda);
    fixture.detectChanges();
    await new Promise((r) => setTimeout(r, 0)); // the 60s poll timer fires immediately once
    fixture.detectChanges();

    backend.expectOne(`${API_ROOT}/dashboard/doctors`).flush([]);
    backend
      .expectOne((r) => r.url === `${API_ROOT}/dashboard/appointments/deletion-notices`)
      .flush([]);
    backend.expectOne((r) => r.url === `${API_ROOT}/dashboard/appointments`).flush({
      items: [
        {
          ...row('1', '2026-11-03T07:00:00Z', 'Confirmed'),
          patient: { id: 'p', fullName: 'Ali', phone: '01012345678' },
        },
      ],
      page: 1,
      pageSize: 100,
      totalCount: 1,
    });
    await fixture.whenStable();
    fixture.detectChanges();

    const cell = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(
      'td[data-label="Phone"] span',
    )!;
    expect(cell.textContent!.trim()).toBe('+201012345678');
    expect(cell.classList).toContain('ltr-text');
    fixture.destroy();
  });
});
