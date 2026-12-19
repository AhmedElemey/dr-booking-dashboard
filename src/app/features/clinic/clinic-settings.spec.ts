import { answer, setupPage } from '../../../testing/phase2';
import { ClinicSettings } from './clinic-settings';

const clinic = {
  id: 'c1',
  nameAr: 'عيادة النور',
  nameEn: 'Noor Clinic',
  addressAr: '',
  addressEn: '',
  city: 'Cairo',
  phone: '+201000000000',
  timezone: 'Africa/Cairo',
  isActive: true,
  showPrices: true,
};

/** The platform's place list, as `GET /places` answers it: the clinic's own place is Cairo, in Cairo. */
const places = [
  {
    id: 'g1',
    name: 'Cairo',
    cities: [{ id: 'c1', name: 'Cairo' }],
  },
];

async function open(publicPrices: boolean) {
  const h = setupPage(ClinicSettings, { role: 'ClinicStaff' });
  h.features.features.update((f) => ({ ...f, publicPrices }));
  h.fixture.detectChanges();
  answer(h.backend, 'GET', '/places', places);
  answer(h.backend, 'GET', '/dashboard/clinic', clinic);
  await h.settle();
  await h.settle();
  return h;
}

describe('ClinicSettings price switch', () => {
  it('is editable while the platform allows public prices', async () => {
    const h = await open(true);
    expect(h.fixture.componentInstance['form'].controls.showPrices.disabled).toBe(false);
    expect(h.el.textContent).not.toContain('locked by the platform');
  });

  it('is locked with a note when the platform turns publicPrices off, keeping its value', async () => {
    const h = await open(false);
    const control = h.fixture.componentInstance['form'].controls.showPrices;
    expect(control.disabled).toBe(true);
    expect(control.value).toBe(true);
    expect(h.el.textContent).toContain('locked by the platform');
  });

  // #80: the clinic's settings are the clinic admin's, and a doctor who owns the clinic is one.
  it('is editable for a doctor who owns the clinic', async () => {
    const h = setupPage(ClinicSettings, { role: 'Doctor', isClinicAdmin: true });
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/places', places);
    answer(h.backend, 'GET', '/dashboard/clinic', clinic);
    await h.settle();
    await h.settle();

    expect(h.fixture.componentInstance['canEdit']()).toBe(true);
    expect(h.fixture.componentInstance['form'].controls.showPrices.disabled).toBe(false);
    expect(h.el.textContent).not.toContain('Only clinic staff can change whether prices show.');
  });

  // D-02: as a doctor the switch looked live even though the screen is read-only for that role.
  it('is disabled, with a note, for a doctor', async () => {
    const h = setupPage(ClinicSettings, { role: 'Doctor' });
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/places', places);
    answer(h.backend, 'GET', '/dashboard/clinic', clinic);
    await h.settle();
    await h.settle();

    const control = h.fixture.componentInstance['form'].controls.showPrices;
    expect(control.disabled).toBe(true);
    expect(control.value).toBe(true);
    const toggle = h.el.querySelector('mat-slide-toggle button') as HTMLButtonElement;
    expect(toggle.disabled).toBe(true);
    expect(h.el.textContent).toContain('Only clinic staff can change whether prices show.');
  });
});
