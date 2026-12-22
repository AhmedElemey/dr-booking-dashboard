import { answer, setupPage } from '../../../testing/phase2';
import { API_ROOT } from '../../core/config/api-url';
import { PlanDiscountSettings } from './plan-discount-settings';

describe('Plan discount cap', () => {
  async function open() {
    const h = setupPage(PlanDiscountSettings, { role: 'ClinicStaff', isClinicAdmin: true });
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/settings/plan-discount', { maxPercent: 20, platformMaxPercent: 50 });
    await h.settle();
    return h;
  }

  it('shows the clinic cap and saves a new one', async () => {
    const h = await open();
    const input = h.el.querySelector('input') as HTMLInputElement;
    expect(input.value).toBe('20');
    input.value = '35';
    input.dispatchEvent(new Event('input'));
    await h.settle();
    (h.el.querySelector('button') as HTMLButtonElement).click();
    const req = h.backend.expectOne((r) => r.method === 'PUT' && r.url === `${API_ROOT}/dashboard/settings/plan-discount`);
    expect(req.request.body).toEqual({ maxPercent: 35 });
    req.flush({ maxPercent: 35, platformMaxPercent: 50 });
    await h.settle();
    expect(h.snackOpen).toHaveBeenCalled();
  });

  it('refuses a cap above the platform ceiling', async () => {
    const h = await open();
    const input = h.el.querySelector('input') as HTMLInputElement;
    input.value = '60';
    input.dispatchEvent(new Event('input'));
    await h.settle();
    expect((h.el.querySelector('button') as HTMLButtonElement).disabled).toBe(true);
  });
});
