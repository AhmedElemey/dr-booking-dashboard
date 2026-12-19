import en from '../../../../public/i18n/en.json';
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

/**
 * Item 11 of the clinic plan: the clinic owner opens and closes the dental parts for his own clinic from its settings, while
 * the platform keeps its own control.
 */
describe('the dental switches in clinic settings', () => {
  it('shows the dental chart switch to the clinic admin and opens it', async () => {
    const h = setupPage(ClinicSettings, { role: 'ClinicStaff', isClinicAdmin: true });
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/clinic', clinic);
    answer(h.backend, 'GET', '/dashboard/clinic/features', [{ key: 'dentalChart', enabled: false }]);
    await h.settle();
    await h.settle();

    expect(h.el.textContent).toContain(en.clinic.dentalTitle);
    expect(h.el.querySelector('.dental-row mat-slide-toggle')).toBeTruthy();
    // The switch is flipped through the component: Material's toggle does not emit change on a synthetic click.
    const component = h.fixture.componentInstance as unknown as {
      dentalFeatures: () => { key: string; enabled: boolean }[];
      toggleDental: (feature: { key: string; enabled: boolean }, enabled: boolean) => void;
    };
    component.toggleDental(component.dentalFeatures()[0], true);
    h.fixture.detectChanges();

    const request = h.backend.expectOne((r) => r.url.endsWith('/dashboard/clinic/features') && r.method === 'PUT');
    expect(request.request.body).toEqual({ features: { dentalChart: true } });
    request.flush([{ key: 'dentalChart', enabled: true }]);
    await h.settle();
  });

  it('shows a switch the platform set as read-only, with the reason', async () => {
    const h = setupPage(ClinicSettings, { role: 'ClinicStaff', isClinicAdmin: true });
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/clinic', clinic);
    answer(h.backend, 'GET', '/dashboard/clinic/features', [{ key: 'dentalChart', enabled: false, pinned: true }]);
    await h.settle();
    await h.settle();

    const toggle = h.el.querySelector('.dental-row mat-slide-toggle button') as HTMLButtonElement | null;
    expect(toggle?.disabled).toBe(true);
    expect(h.el.textContent).toContain(en.clinic.dentalPinned);
  });

  it('keeps the dental switches away from reception', async () => {
    const h = setupPage(ClinicSettings, { role: 'ClinicStaff', isClinicAdmin: false });
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/clinic', clinic);
    await h.settle();
    await h.settle();

    expect(h.el.textContent).not.toContain(en.clinic.dentalTitle);
  });
});
