import { setupPage } from '../../../testing/phase2';
import { NoShowSettings } from './no-show-settings';

const policy = { limit: 3, windowMonths: 6, autoBlock: true, patientsOverLimit: 2 };

describe('NoShowSettings patient-block link', () => {
  it('links to the patient-block screen while the switch is on', () => {
    const h = setupPage(NoShowSettings, { role: 'ClinicStaff', isClinicAdmin: true, features: ['patientBlock'] });
    h.fixture.detectChanges();
    h.backend.expectOne((r) => r.method === 'GET' && r.url.endsWith('/dashboard/settings/no-show')).flush(policy);
    h.fixture.detectChanges();
    expect(h.el.querySelector('a[routerLink="/patient-blocks"]')).not.toBeNull();
  });

  it('does not show the link while the patient-block switch is off', () => {
    const h = setupPage(NoShowSettings, { role: 'ClinicStaff', isClinicAdmin: true });
    h.fixture.detectChanges();
    h.backend.expectOne((r) => r.method === 'GET' && r.url.endsWith('/dashboard/settings/no-show')).flush(policy);
    h.fixture.detectChanges();
    expect(h.el.querySelector('a[routerLink="/patient-blocks"]')).toBeNull();
  });
});
