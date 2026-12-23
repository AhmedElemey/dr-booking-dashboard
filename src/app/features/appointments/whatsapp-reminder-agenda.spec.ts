import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { provideFixedClock, provideTestTranslations } from '../../../testing/test-providers';
import { Clinic, DashboardAppointment } from '../../core/api/models';
import { API_ROOT } from '../../core/config/api-url';
import { ClinicTime } from '../../core/time/clinic-time.service';
import { Agenda } from './agenda';

const CLINIC = {
  id: 'c1',
  nameAr: 'عيادة النور',
  nameEn: 'El Nour Clinic',
  addressAr: '١٢ شارع الجيش',
  addressEn: '12 El Geish St',
  timezone: 'Africa/Cairo',
} as Clinic;

const row = (over: Partial<DashboardAppointment> = {}): DashboardAppointment => ({
  id: 'a1',
  status: 'Confirmed',
  slotId: 's-a1',
  // 12:00Z is 14:00 in Cairo, ahead of the fixed clock below.
  startsAt: '2026-11-03T12:00:00Z',
  endsAt: '2026-11-03T12:30:00Z',
  timezone: 'Africa/Cairo',
  doctor: { id: 'd1', name: 'Dr. Sara' },
  patientLanguage: 'en',
  patient: { id: 'p', fullName: 'Ahmed', phone: '+201001234567' },
  ...over,
});

describe('the WhatsApp reminder on the agenda row', () => {
  async function open(a: DashboardAppointment) {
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
    backend
      .expectOne((r) => r.url === `${API_ROOT}/dashboard/appointments`)
      .flush({ items: [a], page: 1, pageSize: 100, totalCount: 1 });
    await fixture.whenStable();

    // The clinic comes from the shell in the running app; here it is set the way ClinicTime.load() sets it.
    TestBed.inject(ClinicTime).clinic.set(CLINIC);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows the action on a visit still ahead, worded in the patient language', async () => {
    const el = await open(row());
    const link = el.querySelector<HTMLAnchorElement>('tbody tr a.wa-reminder');

    expect(link).not.toBeNull();
    const href = link!.getAttribute('href')!;
    expect(href.startsWith('https://wa.me/201001234567?text=')).toBe(true);
    expect(decodeURIComponent(href)).toContain('Reminder of your appointment at El Nour Clinic');
    expect(link!.getAttribute('target')).toBe('_blank');
  });

  it('shows no action once the visit is not still ahead, or when the payload carries no number', async () => {
    for (const visit of [
      row({ status: 'Cancelled' }),
      row({ status: 'Completed' }),
      row({ status: 'NoShow' }),
      row({ patient: { id: 'p', fullName: 'Ahmed', phone: '' } }),
    ]) {
      TestBed.resetTestingModule();
      const el = await open(visit);
      expect(el.querySelector('tbody tr a.wa-reminder')).toBeNull();
    }
  });
});
