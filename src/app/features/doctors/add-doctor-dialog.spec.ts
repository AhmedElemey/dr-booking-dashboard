import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';

import en from '../../../../public/i18n/en.json';
import { setupPage } from '../../../testing/phase2';
import { provideFixedClock, provideTestTranslations } from '../../../testing/test-providers';
import { API_ROOT } from '../../core/config/api-url';
import { AddDoctorDialog } from './add-doctor-dialog';
import { DoctorsList } from './doctors-list';

// Item 14: the clinic admin adds a doctor to his own clinic from the doctors screen, without the console.
describe('add doctor dialog', () => {
  let backend: HttpTestingController;

  async function setup() {
    TestBed.configureTestingModule({
      imports: [AddDoctorDialog],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTestTranslations('en'),
        provideFixedClock('2026-12-17T09:00:00'),
        { provide: MatDialogRef, useValue: { close: vi.fn() } },
        {
          provide: MAT_DIALOG_DATA,
          useValue: { specialties: [{ id: 'sp-1', name: 'Internal Medicine' }] },
        },
      ],
    });
    backend = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(AddDoctorDialog);
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const save = () =>
      [...el.querySelectorAll<HTMLButtonElement>('mat-dialog-actions button')].find((b) =>
        b.textContent!.includes(en.doctors.add),
      )!;
    const form = (
      fixture.componentInstance as unknown as {
        form: { setValue(v: Record<string, unknown>): void; patchValue(v: Record<string, unknown>): void };
      }
    ).form;
    return { fixture, el, save, form };
  }

  it('offers every specialty and posts phone, name, specialty and fee', async () => {
    const { fixture, save, form } = await setup();

    form.setValue({ phone: '01012345678', nameAr: 'دكتور أحمد', specialtyId: 'sp-1', consultationFeeEgp: 250 });
    fixture.detectChanges();
    save().click();

    const request = backend.expectOne(`${API_ROOT}/dashboard/doctors`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      phone: '01012345678',
      nameAr: 'دكتور أحمد',
      specialtyId: 'sp-1',
      consultationFeeEgp: 250,
    });
    request.flush({ id: 'doc-9', clinicId: 'c1', isPublished: false });
    expect(TestBed.inject(MatDialogRef).close).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'doc-9' }),
    );
  });

  it('refuses a number that is not an Egyptian mobile and posts nothing', async () => {
    const { fixture, el, save, form } = await setup();

    form.setValue({ phone: '123', nameAr: 'دكتور أحمد', specialtyId: 'sp-1', consultationFeeEgp: null });
    fixture.detectChanges();
    save().click();
    fixture.detectChanges();

    backend.expectNone(`${API_ROOT}/dashboard/doctors`);
    expect(el.textContent).toContain(en.doctors.phoneInvalid);
  });
});

describe('doctors list: adding a doctor', () => {
  const added = {
    id: 'doc-9',
    clinicId: 'c1',
    userId: 'user-9',
    specialtyId: 'sp-1',
    slug: 'dr-ahmed',
    nameAr: 'دكتور أحمد',
    nameEn: 'Dr Ahmed',
    isPublished: false,
    offersVideo: false,
    insuranceProviders: [],
  };

  function open(options: { isClinicAdmin: boolean }) {
    const h = setupPage(DoctorsList, {
      role: 'ClinicStaff',
      isClinicAdmin: options.isClinicAdmin,
      dialogResults: [added],
    });
    h.fixture.detectChanges();
    for (const request of h.backend.match(
      (r) => r.method === 'GET' && r.url === `${API_ROOT}/dashboard/doctors`,
    )) {
      request.flush([]);
    }
    for (const request of h.backend.match(
      (r) => r.method === 'GET' && r.url === `${API_ROOT}/specialties`,
    )) {
      request.flush([{ id: 'sp-1', name: 'Internal Medicine' }]);
    }
    h.fixture.detectChanges();
    return h;
  }

  const addButton = (h: ReturnType<typeof open>) =>
    [...h.el.querySelectorAll('button')].find((b) => b.textContent?.includes('person_add'));

  it('shows the button to the clinic admin only', async () => {
    const admin = open({ isClinicAdmin: true });
    await admin.settle();
    expect(addButton(admin)).toBeTruthy();
  });

  it('hides the button from reception', async () => {
    const reception = open({ isClinicAdmin: false });
    await reception.settle();
    expect(addButton(reception)).toBeUndefined();
  });

  it('puts the new doctor on the screen as unpublished, with a way into his profile', async () => {
    const h = open({ isClinicAdmin: true });
    await h.settle();

    addButton(h)!.click();
    await h.settle();

    expect(h.el.textContent).toContain('Dr Ahmed');
    expect(h.el.textContent).toContain(en.doctors.unpublished);
    expect(h.el.textContent).toContain(en.doctors.unpublishedHint);
    expect(h.snackOpen).toHaveBeenCalled();
    const profile = [...h.el.querySelectorAll('a')].find((a) =>
      (a.getAttribute('href') ?? '').includes('/doctors/doc-9'),
    );
    expect(profile).toBeTruthy();
  });
});
