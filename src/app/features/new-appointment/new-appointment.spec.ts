import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { provideFixedClock, provideTestTranslations } from '../../../testing/test-providers';
import { Doctor, Slot } from '../../core/api/models';
import { API_ROOT } from '../../core/config/api-url';
import { FeaturesService } from '../../core/config/features.service';
import { flushDoctors, setupPage } from '../../../testing/phase2';
import { NewAppointment } from './new-appointment';

const doctor: Doctor = {
  id: 'd1',
  clinicId: 'c1',
  specialtyId: 's1',
  slug: 'amr-hassan',
  nameAr: 'د. عمرو حسن',
  nameEn: 'Dr. Amr Hassan',
  isPublished: true,
  offersVideo: false,
};

const slot = (id: string, startsAt: string): Slot => ({
  id,
  doctorId: 'd1',
  startsAt,
  endsAt: startsAt,
  status: 'Open',
});

/** The lookup of a known patient belongs to patientRecords, which is off by default. */
function withPatientRecords(): void {
  TestBed.inject(FeaturesService).features.update((f) => ({ ...f, patientRecords: true }));
}

describe('NewAppointment', () => {
  it('asks for no patient while patientRecords is off, so nothing is refused on screen', async () => {
    const h = setupPage(NewAppointment);
    h.fixture.detectChanges();
    flushDoctors(h.backend);
    h.fixture.componentInstance['form'].controls.patientPhone.setValue('01000000088');
    await new Promise((resolve) => setTimeout(resolve, 450));

    h.backend.expectNone((r) => r.url === `${API_ROOT}/dashboard/patients`);
    expect(h.snackOpen).not.toHaveBeenCalled();
  });

  it('hides slots whose start time has already passed, like the public site', async () => {
    TestBed.configureTestingModule({
      imports: [NewAppointment],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTestTranslations('en'),
        // 12:30 in Cairo on 2026-11-24.
        provideFixedClock('2026-11-24T12:30:00'),
      ],
    });
    const backend = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(NewAppointment);
    fixture.detectChanges();

    backend.expectOne(`${API_ROOT}/dashboard/doctors`).flush([doctor]);
    await fixture.whenStable();
    fixture.detectChanges();

    const slotsReq = backend.expectOne((r) => r.url === `${API_ROOT}/dashboard/doctors/d1/slots`);
    expect(slotsReq.request.params.get('from')).toBe('2026-11-24');
    slotsReq.flush([
      slot('past-morning', '2026-11-24T08:00:00Z'), // 10:00 Cairo, gone
      slot('past-noon', '2026-11-24T10:30:00Z'), // 12:30 Cairo, starting now
      slot('future-today', '2026-11-24T11:00:00Z'), // 13:00 Cairo
      slot('future-tomorrow', '2026-11-25T08:00:00Z'),
    ]);
    backend.expectOne(`${API_ROOT}/dashboard/doctors/d1/services`).flush([]);
    await fixture.whenStable();

    const shown = fixture.componentInstance['openSlots']().map((s: Slot) => s.id);
    expect(shown).toEqual(['future-today', 'future-tomorrow']);
  });


  it('names the patient the phone already belongs to, before the booking is saved', async () => {
    TestBed.configureTestingModule({
      imports: [NewAppointment],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTestTranslations('en'),
        provideFixedClock('2026-11-24T12:30:00'),
      ],
    });
    const backend = TestBed.inject(HttpTestingController);
    withPatientRecords();
    const fixture = TestBed.createComponent(NewAppointment);
    fixture.detectChanges();

    backend.expectOne(`${API_ROOT}/dashboard/doctors`).flush([doctor]);
    await fixture.whenStable();
    backend.expectOne((r) => r.url === `${API_ROOT}/dashboard/doctors/d1/slots`).flush([]);
    backend.expectOne(`${API_ROOT}/dashboard/doctors/d1/services`).flush([]);
    await fixture.whenStable();

    const form = fixture.componentInstance['form'];
    form.controls.patientPhone.setValue('01000000088');
    // The lookup waits for the typing to settle before it asks.
    await new Promise((resolve) => setTimeout(resolve, 450));
    const lookup = backend.expectOne((r) => r.url === `${API_ROOT}/dashboard/patients`);
    expect(lookup.request.params.get('search')).toBe('+201000000088');
    lookup.flush([
      {
        id: 'p1',
        fullName: 'Claude Live Test',
        phone: '+201000000088',
        appointmentsCount: 1,
        noShowCount: 0,
      },
    ]);
    await fixture.whenStable();
    fixture.detectChanges();

    const known = fixture.componentInstance['existingPatient']();
    expect(known?.fullName).toBe('Claude Live Test');
    expect(fixture.nativeElement.textContent).toContain('Claude Live Test');
    // A record with no saved name says nothing, so the hint stays away.
    form.controls.patientPhone.setValue('01000000089');
    await new Promise((resolve) => setTimeout(resolve, 450));
    backend.expectOne((r) => r.url === `${API_ROOT}/dashboard/patients`).flush([
      {
        id: 'p2',
        fullName: null,
        phone: '+201000000089',
        appointmentsCount: 1,
        noShowCount: 0,
      },
    ]);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.componentInstance['existingPatient']()).toBeNull();
  });

  it('says why a name longer than 120 characters cannot be saved', async () => {
    TestBed.configureTestingModule({
      imports: [NewAppointment],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTestTranslations('en'),
        provideFixedClock('2026-11-24T12:30:00'),
      ],
    });
    const backend = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(NewAppointment);
    fixture.detectChanges();

    backend.expectOne(`${API_ROOT}/dashboard/doctors`).flush([doctor]);
    await fixture.whenStable();
    backend.expectOne((r) => r.url === `${API_ROOT}/dashboard/doctors/d1/slots`).flush([]);
    backend.expectOne(`${API_ROOT}/dashboard/doctors/d1/services`).flush([]);
    await fixture.whenStable();

    const form = fixture.componentInstance['form'];
    form.controls.patientName.setValue('م'.repeat(150));
    form.controls.patientName.markAsTouched();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('120 characters at most');
  });

  it('offers only published doctors, so an unpublished one cannot be picked (QC-02)', async () => {
    TestBed.configureTestingModule({
      imports: [NewAppointment],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTestTranslations('en'),
        provideFixedClock('2026-11-24T12:30:00'),
      ],
    });
    const backend = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(NewAppointment);
    fixture.detectChanges();

    backend
      .expectOne(`${API_ROOT}/dashboard/doctors`)
      .flush([doctor, { ...doctor, id: 'd2', slug: 'hidden', isPublished: false }]);
    await fixture.whenStable();
    fixture.detectChanges();

    const offered = (fixture.componentInstance as unknown as { doctors: () => Doctor[] }).doctors();
    expect(offered.map((d) => d.id)).toEqual(['d1']);
  });

  it('confirms the booking with the number in the +20 form', async () => {
    TestBed.configureTestingModule({
      imports: [NewAppointment],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTestTranslations('en'),
        provideFixedClock('2026-11-24T12:30:00'),
      ],
    });
    const backend = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(NewAppointment);
    fixture.detectChanges();

    backend.expectOne(`${API_ROOT}/dashboard/doctors`).flush([doctor]);
    await fixture.whenStable();
    backend.expectOne((r) => r.url === `${API_ROOT}/dashboard/doctors/d1/slots`).flush([]);
    backend.expectOne(`${API_ROOT}/dashboard/doctors/d1/services`).flush([]);
    await fixture.whenStable();

    // The confirmation the desk reads back to the patient, with the number as the dashboard writes it.
    fixture.componentInstance['created'].set({
      id: 'a1',
      status: 'Confirmed',
      slotId: 's1',
      startsAt: '2026-11-24T11:00:00Z',
      endsAt: '2026-11-24T11:30:00Z',
      timezone: 'Africa/Cairo',
      doctor: { id: 'd1', name: 'Dr. Amr Hassan' },
      patient: { id: 'p1', fullName: 'Ahmed', phone: '01012345678' },
    });
    fixture.detectChanges();

    const shown = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(
      '.done span.ltr-text',
    )!;
    expect(shown.textContent!.trim()).toBe('+201012345678');
  });

  // Review on #84: the same for the hint that names the patient a number already belongs to.
  it('isolates the number when the hint falls back to it', async () => {
    TestBed.configureTestingModule({
      imports: [NewAppointment],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTestTranslations('en'),
        provideFixedClock('2026-11-24T12:30:00'),
      ],
    });
    const backend = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(NewAppointment);
    fixture.detectChanges();

    backend.expectOne(`${API_ROOT}/dashboard/doctors`).flush([doctor]);
    await fixture.whenStable();
    backend.expectOne((r) => r.url === `${API_ROOT}/dashboard/doctors/d1/slots`).flush([]);
    backend.expectOne(`${API_ROOT}/dashboard/doctors/d1/services`).flush([]);
    await fixture.whenStable();

    fixture.componentInstance['existingPatient'].set({
      fullName: '',
      phone: '+201012345678',
      noShowInWindow: null,
    });
    fixture.detectChanges();

    const hint = (fixture.nativeElement as HTMLElement).querySelector('.existing-patient')!;
    expect(hint.textContent).toContain('\u2066+201012345678\u2069');
  });
});
