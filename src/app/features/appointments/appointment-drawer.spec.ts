import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import en from '../../../../public/i18n/en.json';
import { provideFixedClock, provideTestTranslations } from '../../../testing/test-providers';
import { CurrentUser, DashboardAppointment } from '../../core/api/models';
import { AuthService } from '../../core/auth/auth.service';
import { FeaturesService } from '../../core/config/features.service';
import { API_ROOT } from '../../core/config/api-url';
import { ClinicTime } from '../../core/time/clinic-time.service';
import { AppointmentDrawer } from './appointment-drawer';

const clinicAdmin: CurrentUser = {
  id: 'u1',
  phone: '+201000000001',
  fullName: 'Admin',
  role: 'ClinicStaff',
  preferredLanguage: 'en',
  clinicId: 'c1',
  isClinicAdmin: true,
};

const appointment = (over: Partial<DashboardAppointment> = {}): DashboardAppointment => ({
  id: 'a1',
  status: 'Confirmed',
  slotId: 's1',
  startsAt: '2026-11-02T07:00:00Z', // 09:00 in Cairo
  endsAt: '2026-11-02T07:30:00Z',
  timezone: 'Africa/Cairo',
  doctor: { id: 'd1', name: 'Dr. Sara' },
  patient: { id: 'p1', fullName: 'Ahmed', phone: '+201001234567' },
  service: null,
  ...over,
});

@Component({
  imports: [AppointmentDrawer],
  template: `<app-appointment-drawer appointmentId="a1" (changed)="changes.set(changes() + 1)" />`,
})
class Host {
  changes = signal(0);
}

describe('AppointmentDrawer', () => {
  let backend: HttpTestingController;

  async function open(
    now: string,
    a: DashboardAppointment,
    user: CurrentUser = clinicAdmin,
    features: string[] = [],
  ) {
    TestBed.configureTestingModule({
      imports: [Host],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTestTranslations('en'),
        provideFixedClock(now),
      ],
    });
    backend = TestBed.inject(HttpTestingController);
    if (features.length) {
      const service = TestBed.inject(FeaturesService);
      service.features.update((f) => ({
        ...f,
        ...Object.fromEntries(features.map((k) => [k, true])),
      }));
    }
    TestBed.inject(AuthService).user.set(user);
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    backend.expectOne(`${API_ROOT}/dashboard/appointments/a1`).flush(a);
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const buttons = () =>
      [...el.querySelectorAll('.actions button')].map((b) => b.textContent!.trim());
    return { fixture, el, buttons, host: fixture.componentInstance };
  }

  // QA DEF-10: the dialog labelled the service type and the visit mode with the same words, so the two rows read
  // "Visit type" twice for two different values.
  it('names the service type apart from the visit mode', async () => {
    const { el } = await open('2026-11-02T08:00:00', appointment());
    // Each term carries its icon's ligature text, so match on containment.
    const terms = [...el.querySelectorAll('dt')].map((d) => d.textContent!.trim());
    expect(en.drawer.service).not.toBe(en.drawer.mode);
    expect(terms.filter((t) => t.includes(en.drawer.service)).length).toBe(1);
    // The mode row only exists when the clinic offers video visits; the phase 2 spec covers both rows together.
    expect(terms.filter((t) => t.includes(en.drawer.mode)).length).toBe(0);
  });

  // QA DEF-10: "No available slots in 14 days" appeared before the availability request answered.
  it('shows a spinner, not "no available slots", until the slot list arrives', async () => {
    const { fixture, el } = await open('2026-11-02T08:00:00', appointment());
    [...el.querySelectorAll<HTMLButtonElement>('.actions button')]
      .find((b) => b.textContent!.includes(en.drawer.reschedule))!
      .click();
    fixture.detectChanges();

    // The request is still open: nothing may claim the fortnight is empty.
    expect(el.textContent).not.toContain(en.slotPicker.none);
    expect(el.querySelector('mat-spinner')).not.toBeNull();

    backend
      .expectOne((r) => r.url.includes('/dashboard/doctors/d1/slots'))
      .flush([{ id: 's9', startsAt: '2026-11-03T09:00:00Z', endsAt: '2026-11-03T09:30:00Z', status: 'Open' }]);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el.querySelector('mat-spinner')).toBeNull();
    expect(el.textContent).not.toContain(en.slotPicker.none);
  });

  // Review note on #54: a failed availability request fell back to "no open slots", which is a different fact.
  it('says the slot request failed, and retries it, instead of claiming there are no slots', async () => {
    const { fixture, el } = await open('2026-11-02T08:00:00', appointment());
    [...el.querySelectorAll<HTMLButtonElement>('.actions button')]
      .find((b) => b.textContent!.includes(en.drawer.reschedule))!
      .click();
    fixture.detectChanges();

    backend
      .expectOne((r) => r.url.includes('/dashboard/doctors/d1/slots'))
      .flush({ title: 'boom' }, { status: 500, statusText: 'Server Error' });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.textContent).toContain(en.drawer.slotsLoadError);
    expect(el.textContent).not.toContain(en.slotPicker.none);
    const retry = [...el.querySelectorAll<HTMLButtonElement>('.slots-error button')].find((b) =>
      b.textContent!.includes(en.drawer.slotsRetry),
    )!;
    expect(retry).toBeTruthy();

    retry.click();
    fixture.detectChanges();
    expect(el.textContent).not.toContain(en.drawer.slotsLoadError);
    backend
      .expectOne((r) => r.url.includes('/dashboard/doctors/d1/slots'))
      .flush([{ id: 's9', startsAt: '2026-11-03T09:00:00Z', endsAt: '2026-11-03T09:30:00Z', status: 'Open' }]);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el.querySelector('app-slot-picker')).not.toBeNull();
    expect(el.textContent).not.toContain(en.slotPicker.none);
  });

  it('shows the time in the clinic timezone', async () => {
    const { el } = await open('2026-11-02T08:00:00', appointment());
    expect(el.textContent).toContain('09:00 - 09:30');
    expect(el.textContent).toContain('Ahmed');
  });

  it('before the start offers reschedule and cancel only', async () => {
    const { buttons } = await open('2026-11-02T08:00:00', appointment());
    expect(buttons().join('|')).toContain(en.drawer.reschedule);
    expect(buttons().join('|')).toContain(en.drawer.cancel);
    expect(buttons().join('|')).not.toContain(en.drawer.complete);
    expect(buttons().join('|')).not.toContain(en.drawer.noShow);
  });

  it('after the start offers complete and no-show instead of cancel', async () => {
    const { buttons } = await open('2026-11-02T10:00:00', appointment());
    const text = buttons().join('|');
    expect(text).toContain(en.drawer.complete);
    expect(text).toContain(en.drawer.noShow);
    expect(text).not.toContain(en.drawer.cancel + '|');
  });

  // Item 1 of the clinic requests: the desk says why the patient did not turn up, and the reason travels with the
  // visit instead of the visit only saying that someone did not come.
  it('asks for a reason before it records a no-show and sends it', async () => {
    const { fixture, el } = await open('2026-11-02T10:00:00', appointment());
    [...el.querySelectorAll<HTMLButtonElement>('.actions button')]
      .find((b) => b.textContent!.includes(en.drawer.noShow))!
      .click();
    fixture.detectChanges();

    expect(el.textContent).toContain(en.drawer.noShowTitle);

    const drawer = fixture.debugElement.children[0].componentInstance as unknown as {
      noShowReason: string | null;
      noShowNote: string;
    };
    drawer.noShowReason = 'Transport';
    drawer.noShowNote = '  المواصلات اتأخرت  ';
    fixture.detectChanges();

    [...el.querySelectorAll<HTMLButtonElement>('.sub button')]
      .find((b) => b.textContent!.includes(en.drawer.noShowConfirmAction))!
      .click();

    const req = backend.expectOne(`${API_ROOT}/dashboard/appointments/a1/no-show`);
    expect(req.request.method).toBe('POST');
    // The desk's own words are trimmed; the picklist answer travels by name.
    expect(req.request.body).toEqual({ reason: 'Transport', note: 'المواصلات اتأخرت' });
    const closed = appointment({
      status: 'NoShow',
      noShowReason: 'Transport',
      noShowNote: 'المواصلات اتأخرت',
    });
    req.flush(closed);
    backend.expectOne(`${API_ROOT}/dashboard/appointments/a1`).flush(closed);
    fixture.detectChanges();

    expect(el.textContent).toContain(en.drawer.noShowWhy);
    expect(el.textContent).toContain(en.drawer.noShowReasons.Transport);
    expect(el.textContent).toContain('المواصلات اتأخرت');
  });

  it('a no-show with no reason sends nulls and still closes the visit', async () => {
    const { fixture, el } = await open('2026-11-02T10:00:00', appointment());
    [...el.querySelectorAll<HTMLButtonElement>('.actions button')]
      .find((b) => b.textContent!.includes(en.drawer.noShow))!
      .click();
    fixture.detectChanges();

    [...el.querySelectorAll<HTMLButtonElement>('.sub button')]
      .find((b) => b.textContent!.includes(en.drawer.noShowConfirmAction))!
      .click();

    const req = backend.expectOne(`${API_ROOT}/dashboard/appointments/a1/no-show`);
    expect(req.request.body).toEqual({ reason: null, note: null });
    req.flush(appointment({ status: 'NoShow' }));
    backend.expectOne(`${API_ROOT}/dashboard/appointments/a1`).flush(appointment({ status: 'NoShow' }));
    fixture.detectChanges();
  });

  it('shows no actions for a terminal appointment older than 24 hours', async () => {
    const { el, buttons } = await open('2026-11-04T10:00:00', appointment({ status: 'Completed' }));
    expect(buttons()).toEqual([]);
    expect(el.textContent).toContain(en.drawer.final);
  });

  it('a pending booking offers approve and reject only', async () => {
    const { buttons } = await open('2026-11-02T08:00:00', appointment({ status: 'Pending' }));
    const text = buttons().join('|');
    expect(text).toContain(en.drawer.approve);
    expect(text).toContain(en.drawer.reject);
    expect(text).not.toContain(en.drawer.reschedule);
    expect(text).not.toContain(en.drawer.complete);
  });

  it('approves a pending booking through the approve endpoint', async () => {
    const { fixture, el, host } = await open(
      '2026-11-02T08:00:00',
      appointment({ status: 'Pending' }),
    );
    [...el.querySelectorAll<HTMLButtonElement>('.actions button')]
      .find((b) => b.textContent!.includes(en.drawer.approve))!
      .click();

    const req = backend.expectOne(`${API_ROOT}/dashboard/appointments/a1/approve`);
    expect(req.request.method).toBe('POST');
    req.flush(appointment({ status: 'Confirmed' }));
    backend
      .expectOne(`${API_ROOT}/dashboard/appointments/a1`)
      .flush(appointment({ status: 'Confirmed' }));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(host.changes()).toBe(1);
    expect(el.textContent).toContain(en.status.Confirmed);
  });

  it('rejects a pending booking with a reason', async () => {
    const { fixture, el, host } = await open(
      '2026-11-02T08:00:00',
      appointment({ status: 'Pending' }),
    );
    [...el.querySelectorAll<HTMLButtonElement>('.actions button')]
      .find((b) => b.textContent!.includes(en.drawer.reject))!
      .click();
    fixture.detectChanges();
    const textarea = el.querySelector('textarea')!;
    textarea.value = 'Doctor is on leave';
    textarea.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('.row .danger')!.click();

    const req = backend.expectOne(`${API_ROOT}/dashboard/appointments/a1/reject`);
    expect(req.request.body).toEqual({ reason: 'Doctor is on leave' });
    req.flush(appointment({ status: 'Cancelled', cancelledBy: 'Clinic' }));
    backend.expectOne(`${API_ROOT}/dashboard/appointments/a1`).flush(
      appointment({
        status: 'Cancelled',
        cancelledBy: 'Clinic',
        cancelReason: 'Doctor is on leave',
      }),
    );
    await fixture.whenStable();
    fixture.detectChanges();
    expect(host.changes()).toBe(1);
    expect(el.textContent).toContain(en.status.Cancelled);
  });

  it('a recently completed visit offers a correction to no-show with a reason', async () => {
    const { fixture, el, buttons } = await open(
      '2026-11-02T10:00:00',
      appointment({ status: 'Completed' }),
    );
    expect(buttons().join('|')).toContain(en.drawer.correctToNoShow);

    const correctBtn = [...el.querySelectorAll<HTMLButtonElement>('.actions button')].find((b) =>
      b.textContent!.includes(en.drawer.correctToNoShow),
    )!;
    correctBtn.click();
    fixture.detectChanges();
    const textarea = el.querySelector('textarea')!;
    textarea.value = 'Patient arrived late';
    textarea.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    [...el.querySelectorAll<HTMLButtonElement>('.row button')]
      .find((b) => b.textContent!.includes(en.drawer.correctConfirm))!
      .click();

    const req = backend.expectOne(`${API_ROOT}/dashboard/appointments/a1/correct-status`);
    expect(req.request.body).toEqual({ toStatus: 'NoShow', reason: 'Patient arrived late' });
    req.flush(appointment({ status: 'NoShow' }));
    backend
      .expectOne(`${API_ROOT}/dashboard/appointments/a1`)
      .flush(appointment({ status: 'NoShow' }));
    await fixture.whenStable();
  });

  it('cancels with a reason via the clinic endpoint', async () => {
    const { fixture, el, host } = await open('2026-11-02T08:00:00', appointment());
    const cancelBtn = [...el.querySelectorAll<HTMLButtonElement>('.actions button')].find((b) =>
      b.textContent!.includes(en.drawer.cancel),
    )!;
    cancelBtn.click();
    fixture.detectChanges();
    const textarea = el.querySelector('textarea')!;
    textarea.value = 'Doctor unavailable';
    textarea.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('.row .danger')!.click();

    const req = backend.expectOne(`${API_ROOT}/dashboard/appointments/a1/cancel`);
    expect(req.request.body).toEqual({ reason: 'Doctor unavailable' });
    req.flush(appointment({ status: 'Cancelled' }));
    backend.expectOne(`${API_ROOT}/dashboard/appointments/a1`).flush(
      appointment({
        status: 'Cancelled',
        cancelledBy: 'Clinic',
        cancelReason: 'Doctor unavailable',
      }),
    );
    await fixture.whenStable();
    fixture.detectChanges();
    expect(host.changes()).toBe(1);
    expect(el.textContent).toContain(en.status.Cancelled);
  });

  it('reception staff who are not clinic admins get no correction button', async () => {
    const { buttons } = await open('2026-11-02T10:00:00', appointment({ status: 'Completed' }), {
      ...clinicAdmin,
      isClinicAdmin: false,
    });
    expect(buttons().join('|')).not.toContain(en.drawer.correctToNoShow);
  });

  it('a doctor can correct a closed visit', async () => {
    const { buttons } = await open('2026-11-02T10:00:00', appointment({ status: 'Completed' }), {
      ...clinicAdmin,
      role: 'Doctor',
      isClinicAdmin: undefined,
    });
    expect(buttons().join('|')).toContain(en.drawer.correctToNoShow);
  });

  // The number the desk taps to call the patient: the same +20 form, and the link dials what is shown.
  it('shows a locally typed patient number as +20, and dials that', async () => {
    const { el } = await open(
      '2026-11-02T08:00:00',
      appointment({ patient: { id: 'p1', fullName: 'Ahmed', phone: '01012345678' } }),
    );
    const link = el.querySelector<HTMLAnchorElement>('a[href^="tel:"]')!;
    expect(link.textContent!.trim()).toBe('+201012345678');
    expect(link.getAttribute('href')).toBe('tel:+201012345678');
    expect(link.classList).toContain('ltr-text');
  });

  // Review on #84: inside the "booked for a family member" sentence the number has no element of its own, so the
  // sentence's direction put the + at the end of it in Arabic. The number now carries its own isolate characters.
  it('isolates the number when the sentence names the booker by phone', async () => {
    const { el } = await open(
      '2026-11-02T08:00:00',
      appointment({
        patient: { id: 'p1', fullName: null, phone: '01012345678' },
        familyMember: { id: 'fm1', fullName: 'Omar', relation: 'Child' },
      }),
      clinicAdmin,
      ['familyAccounts'],
    );
    const line = el.querySelector('.family')!;
    expect(line.textContent).toContain('\u2066+201012345678\u2069');
  });
// F1.2: the same reminder the agenda row carries, on the visit the drawer is open on.
describe('AppointmentDrawer — the WhatsApp reminder', () => {
  const clinic = {
    id: 'c1',
    nameAr: 'عيادة النور',
    nameEn: 'El Nour Clinic',
    addressAr: '١٢ شارع الجيش',
    addressEn: '12 El Geish St',
    timezone: 'Africa/Cairo',
  };

  it('shows the action for a visit still ahead', async () => {
    const { fixture, el } = await open(
      '2026-11-02T08:00:00',
      appointment({ startsAt: '2026-11-02T12:00:00Z', endsAt: '2026-11-02T12:30:00Z' }),
    );
    TestBed.inject(ClinicTime).clinic.set(clinic as never);
    fixture.detectChanges();

    const link = el.querySelector<HTMLAnchorElement>('a.wa-reminder');
    expect(link).not.toBeNull();
    expect(link!.getAttribute('href')).toContain('https://wa.me/201001234567?text=');
  });

  it('shows nothing on a visit that is not still ahead, and nothing without a number', async () => {
    const cancelled = await open('2026-11-02T08:00:00', appointment({ status: 'Cancelled', startsAt: '2026-11-02T12:00:00Z' }));
    TestBed.inject(ClinicTime).clinic.set(clinic as never);
    cancelled.fixture.detectChanges();
    expect(cancelled.el.querySelector('a.wa-reminder')).toBeNull();

    TestBed.resetTestingModule();
    const noNumber = await open('2026-11-02T08:00:00', appointment({ patient: { id: 'p1', fullName: 'Ahmed', phone: '' } }));
    TestBed.inject(ClinicTime).clinic.set(clinic as never);
    noNumber.fixture.detectChanges();
    expect(noNumber.el.querySelector('a.wa-reminder')).toBeNull();
  });
});
});
