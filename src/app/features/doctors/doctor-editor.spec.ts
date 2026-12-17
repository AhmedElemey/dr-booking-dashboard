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

  const service = {
    id: 'sv-1',
    nameAr: 'تنظيف',
    nameEn: 'Cleaning',
    durationMinutes: 30,
    priceEgp: 400,
    isActive: true,
  };

  const api = {
    get: () => of(doctor),
    specialties: () => of([]),
    update: vi.fn(() => of(doctor)),
    listServices: () => of([]),
    services: () => of([service]),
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

  // Item 15: the price switch is the doctor's own. He may hide his prices himself, the clinic admin may do it for him,
  // and reception may not touch it.
  it('lets a doctor flip his own price switch', async () => {
    const h = render('Doctor');
    await h.settle();
    expect(form(h).controls['showPrices'].disabled).toBe(false);
    // Nothing said otherwise: his prices are shown.
    expect(form(h).controls['showPrices'].value).toBe(true);
  });

  it('lets the clinic admin flip a doctors price switch', async () => {
    const h = render('ClinicStaff', true);
    await h.settle();
    expect(form(h).controls['showPrices'].disabled).toBe(false);
  });

  it('keeps the price switch away from reception', async () => {
    const h = render('ClinicStaff');
    await h.settle();
    expect(form(h).controls['showPrices'].disabled).toBe(true);
  });

  it('sends the price switch with the profile, and reads a hidden one back', async () => {
    const hidden = { ...doctor, showPrices: false };
    api.get = () => of(hidden);
    const h = render('ClinicStaff', true);
    await h.settle();
    expect(form(h).controls['showPrices'].value).toBe(false);

    form(h).controls['showPrices'].setValue(true);
    (h.fixture.componentInstance as unknown as { save: () => void }).save();
    expect(api.update).toHaveBeenCalledWith('doc-1', expect.objectContaining({ showPrices: true }));
    api.get = () => of(doctor);
  });

  // #80: a doctor who owns the clinic takes the admin path - the fee, the name, publishing and the insurance tab -
  // while the plain doctor keeps the read-only path below.
  it('gives a doctor who owns the clinic the admin fields and the insurance tab', async () => {
    const h = render('Doctor', true);
    await h.settle();

    const internals = h.fixture.componentInstance as unknown as {
      basicsLocked: () => boolean;
      canEditInsurance: () => boolean;
      isReception: () => boolean;
    };
    expect(internals.basicsLocked()).toBe(false);
    expect(internals.canEditInsurance()).toBe(true);
    expect(internals.isReception()).toBe(false);
    expect(field(h.el, 'consultationFeeEgp')?.hasAttribute('readonly')).toBe(false);
    expect(field(h.el, 'nameAr')?.hasAttribute('readonly')).toBe(false);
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
    // And no insurance editing: that is the clinic admin's, and a plain doctor is not one.
    const internals = h.fixture.componentInstance as unknown as {
      canEditInsurance: () => boolean;
      basicsLocked: () => boolean;
    };
    expect(internals.basicsLocked()).toBe(true);
    expect(internals.canEditInsurance()).toBe(false);
  });

  // Coupons, recall campaigns and doctor services became the clinic admin's on the API (backend #135), so the price
  // list is the admin's tab too; everyone else would only reach a 403 from its Add button.
  const tabs = (h: ReturnType<typeof setupPage>) =>
    [...h.el.querySelectorAll('.mat-mdc-tab')].map((t) => t.textContent!.trim());
  /** Material renders a tab's body only once it is the selected one. */
  const openServices = async (h: ReturnType<typeof setupPage>) => {
    (h.el.querySelectorAll('.mat-mdc-tab')[1] as HTMLElement).click();
    await h.settle();
  };

  it('shows the services tab to the clinic admin', async () => {
    const h = render('ClinicStaff', true);
    await h.settle();

    expect(tabs(h)).toEqual(['Profile', 'Services']);
  });

  it('hides the services tab from reception', async () => {
    const reception = render('ClinicStaff');
    await reception.settle();

    expect(tabs(reception)).toEqual(['Profile']);
  });

  // The price list is the admin's to change (backend #135), but a doctor still reads his own.
  it('shows a doctor his own services with no way to change them', async () => {
    const h = render('Doctor');
    await h.settle();
    await openServices(h);

    expect(tabs(h)).toEqual(['Profile', 'Services']);
    const rows = [...h.el.querySelectorAll('tbody tr')];
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain('Cleaning');
    expect(rows[0].textContent).toContain('400');
    // No add, no edit, no delete anywhere in the list.
    expect(h.el.querySelectorAll('tbody button')).toHaveLength(0);
    expect([...h.el.querySelectorAll('button')].some((b) => b.textContent!.includes('add'))).toBe(
      false,
    );
  });

  it('gives the clinic admin the add, edit and delete controls on the same list', async () => {
    const h = render('ClinicStaff', true);
    await h.settle();
    await openServices(h);

    const add = [...h.el.querySelectorAll('button')].find((b) => b.textContent!.includes('add'));
    expect(add).toBeTruthy();
    const rowButtons = [...h.el.querySelectorAll('tbody button')].map((b) => b.textContent!.trim());
    expect(rowButtons).toEqual(['edit', 'delete_outline']);
  });

  it('gives reception no save button and nothing that looks editable', async () => {
    const h = render('ClinicStaff');
    await h.settle();

    expect(h.el.querySelector('button[type="submit"]')).toBeNull();
    expect(field(h.el, 'bioAr')?.hasAttribute('readonly')).toBe(true);
    expect(field(h.el, 'nameEn')?.hasAttribute('readonly')).toBe(true);
  });
});

// Item 15: prices can be hidden by the clinic admin (the clinic's own switch) or by the platform (publicPrices), and
// the line under the switch has to name whichever of the two is off. The clinic's answer comes from
// GET /dashboard/clinic, the platform's from the feature flags.
describe('Doctor editor price hint', () => {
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
    showPrices: true,
    offersVideo: false,
    insuranceProviders: [],
  };

  const api = {
    get: () => of(doctor),
    specialties: () => of([]),
    update: vi.fn(() => of(doctor)),
    listServices: () => of([]),
    services: () => of([]),
  };

  const render = (clinic: Record<string, unknown>, publicPrices = true) => {
    const harness = setupPage(DoctorEditor, {
      role: 'ClinicStaff',
      isClinicAdmin: true,
      providers: [{ provide: DoctorsApi, useValue: api }],
    });
    if (!publicPrices) {
      harness.features.features.update((f) => ({ ...f, publicPrices: false }));
    }
    harness.backend
      .expectOne((r) => r.method === 'GET' && r.url.endsWith('/dashboard/clinic'))
      .flush({ id: 'c1', timezone: 'Africa/Cairo', ...clinic });
    harness.fixture.componentRef.setInput('id', 'doc-1');
    return harness;
  };

  it('names the clinic admin when the clinic hid its prices', async () => {
    const h = render({ showPrices: false });
    await h.settle();

    expect(h.el.textContent).toContain("The clinic's prices are hidden right now");
    expect(h.el.textContent).not.toContain('turned off by the platform');
  });

  it('names the platform when only the platform switch is off', async () => {
    const h = render({ showPrices: true }, false);
    await h.settle();

    expect(h.el.textContent).toContain('turned off by the platform right now');
    expect(h.el.textContent).not.toContain("The clinic's prices are hidden right now");
  });

  it('says nothing when both switches are on', async () => {
    const h = render({ showPrices: true });
    await h.settle();

    expect(h.el.textContent).not.toContain('hidden right now');
    expect(h.el.textContent).not.toContain('turned off by the platform');
  });

  it('names the clinic when both are off, since that is the one the admin controls', async () => {
    const h = render({ showPrices: false }, false);
    await h.settle();

    expect(h.el.textContent).toContain("The clinic's prices are hidden right now");
    expect(h.el.textContent).not.toContain('turned off by the platform');
  });
});
