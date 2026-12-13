import { of } from 'rxjs';

import { TestBed } from '@angular/core/testing';
import { FormGroup } from '@angular/forms';

import { setupPage } from '../../../testing/phase2';
import { DoctorsApi } from '../../core/api/doctors.api';
import { Role } from '../../core/api/models';
import { AuthService } from '../../core/auth/auth.service';
import { DoctorEditor } from './doctor-editor';

// What the editor lets each role touch. The API refuses a doctor's fee change and any reception edit with a 403, so the
// page must not offer a field that looks editable and answers with a generic refusal after it is filled in.
describe('Doctor editor permissions', () => {
  const doctor = {
    id: 'doc-1',
    slug: 'amr',
    nameAr: 'عمرو',
    nameEn: 'Amr',
    specialtyId: 'sp-1',
    bioAr: 'نبذة',
    bioEn: 'Bio',
    yearsExperience: 8,
    consultationFeeEgp: 250,
    isPublished: true,
    offersVideo: false,
    insuranceProviders: [],
  };

  const api = {
    get: () => of(doctor),
    specialties: () => of([]),
    update: () => of(doctor),
    listServices: () => of([]),
    services: () => of([]),
  };

  const render = (role: Role, clinicAdmin = false) => {
    const harness = setupPage(DoctorEditor, {
      role,
      providers: [{ provide: DoctorsApi, useValue: api }],
    });
    if (clinicAdmin) {
      const auth = TestBed.inject(AuthService);
      auth.user.update((u) => (u ? { ...u, isClinicAdmin: true } : u));
    }
    harness.fixture.componentRef.setInput('id', 'doc-1');
    return harness;
  };

  const form = (h: ReturnType<typeof setupPage>) =>
    (h.fixture.componentInstance as unknown as { form: FormGroup }).form;

  const field = (el: HTMLElement, name: string) =>
    el.querySelector<HTMLInputElement>(`[formcontrolname="${name}"]`);

  it('gives a clinic admin every field and the save button', async () => {
    const h = render('ClinicStaff', true);
    await h.settle();

    expect(field(h.el, 'consultationFeeEgp')?.hasAttribute('readonly')).toBe(false);
    expect(field(h.el, 'nameAr')?.hasAttribute('readonly')).toBe(false);
    expect(h.el.querySelector('button[type="submit"]')).toBeTruthy();
    expect(form(h).controls['offersVideo'].disabled).toBe(false);
  });

  it("makes a doctor's fee, name and years read-only but keeps his save button", async () => {
    const h = render('Doctor');
    await h.settle();

    expect(field(h.el, 'consultationFeeEgp')?.hasAttribute('readonly')).toBe(true);
    expect(field(h.el, 'yearsExperience')?.hasAttribute('readonly')).toBe(true);
    expect(field(h.el, 'nameAr')?.hasAttribute('readonly')).toBe(true);
    // His bio and specialty stay his to edit, so the form is still savable.
    expect(field(h.el, 'bioAr')?.hasAttribute('readonly')).toBe(false);
    expect(h.el.querySelector('button[type="submit"]')).toBeTruthy();
    // The backend refuses a doctor's change to the video switch since #112, so it is locked like the fee and the name
    // instead of answering 403 after he flips it.
    expect(form(h).controls['offersVideo'].disabled).toBe(true);
  });

  // Coupons, recall campaigns and doctor services became the clinic admin's on the API (backend #135), so the price
  // list is the admin's tab too; everyone else would only reach a 403 from its Add button.
  const tabs = (h: ReturnType<typeof setupPage>) =>
    [...h.el.querySelectorAll('.mat-mdc-tab')].map((t) => t.textContent!.trim());

  it('shows the services tab to the clinic admin', async () => {
    const h = render('ClinicStaff', true);
    await h.settle();

    expect(tabs(h)).toEqual(['Profile', 'Services']);
  });

  it('hides the services tab from reception and from a doctor', async () => {
    const reception = render('ClinicStaff');
    await reception.settle();
    expect(tabs(reception)).toEqual(['Profile']);
    TestBed.resetTestingModule();

    const doctor = render('Doctor');
    await doctor.settle();
    expect(tabs(doctor)).toEqual(['Profile']);
  });

  it('gives reception no save button and nothing that looks editable', async () => {
    const h = render('ClinicStaff');
    await h.settle();

    expect(h.el.querySelector('button[type="submit"]')).toBeNull();
    expect(field(h.el, 'bioAr')?.hasAttribute('readonly')).toBe(true);
    expect(field(h.el, 'nameEn')?.hasAttribute('readonly')).toBe(true);
  });
});
