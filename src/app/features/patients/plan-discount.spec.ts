import { answer, setupPage, texts } from '../../../testing/phase2';
import { PlanSummary, TreatmentPlan } from '../../core/api/phase2.models';
import { API_ROOT } from '../../core/config/api-url';
import { TreatmentPlans } from './treatment-plans';

/**
 * F8.3: the clinic admin's discount on a treatment plan. The control shows the clinic's cap and asks for a reason; the
 * plan shows the discounted total and what the discount took off; the lines are locked while a discount is on. The
 * doctor and the desk never see the control.
 */
describe('Plan discount', () => {
  const summary: PlanSummary = {
    id: 'plan-1',
    title: 'خطة الضروس',
    status: 'Active',
    totalEgp: 3000,
    stageCount: 1,
    itemCount: 1,
    createdAt: '2026-12-19T10:00:00Z',
  };

  const plan = (over: Partial<TreatmentPlan> = {}): TreatmentPlan => ({
    id: 'plan-1',
    patientUserId: 'patient-1',
    familyMemberId: null,
    doctorId: 'doc-1',
    doctorName: 'Dr Sara',
    title: 'خطة الضروس',
    note: null,
    status: 'Active',
    totalEgp: 3000,
    stages: [
      {
        id: 'stage-1',
        title: 'المرحلة الأولى',
        note: null,
        sortOrder: 0,
        subtotalEgp: 3000,
        items: [
          {
            id: 'item-1',
            stageId: 'stage-1',
            procedureId: 'proc-1',
            nameAr: 'تاج',
            nameEn: 'Crown',
            priceEgp: 3000,
            quantity: 1,
            lineTotalEgp: 3000,
            tooth: 36,
            surfaces: null,
            note: null,
          },
        ],
      },
    ],
    createdByUserId: 'u-1',
    createdAt: '2026-12-19T10:00:00Z',
    updatedAt: '2026-12-19T10:00:00Z',
    ...over,
  });

  async function open(options: { admin: boolean; switchOn?: boolean; detail?: TreatmentPlan }) {
    const h = setupPage(TreatmentPlans, {
      features: options.switchOn === false ? ['dentalPlans'] : ['dentalPlans', 'treatmentPlanDiscount'],
      role: options.admin ? 'ClinicStaff' : 'Doctor',
      isClinicAdmin: options.admin,
      doctorId: options.admin ? undefined : 'doc-1',
    });
    h.fixture.componentRef.setInput('userId', 'patient-1');
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/patients/patient-1/treatment-plans', [summary]);
    answer(h.backend, 'GET', '/dashboard/procedures', []);
    answer(h.backend, 'GET', '/dashboard/patients/patient-1/chart', { entries: [] });
    await h.settle();
    (h.el.querySelector('tbody tr td button') as HTMLButtonElement).click();
    answer(h.backend, 'GET', '/dashboard/treatment-plans/plan-1', options.detail ?? plan());
    return h;
  }

  const type = (el: Element | null, value: string) => {
    const input = el as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  };

  it('shows the cap and takes a percentage with a reason', async () => {
    const h = await open({ admin: true });
    answer(h.backend, 'GET', '/dashboard/settings/plan-discount', { maxPercent: 20, platformMaxPercent: 50 });
    await h.settle();

    expect(texts(h.el, '.discount .muted').join(' ')).toContain('Up to 20%');
    const apply = () =>
      [...h.el.querySelectorAll('.discount button')].find((b) => b.textContent!.includes('Apply discount')) as HTMLButtonElement;
    // Nothing goes out until both the percentage and a reason of at least five characters are there.
    expect(apply().disabled).toBe(true);
    const inputs = h.el.querySelectorAll('.discount input');
    type(inputs[0], '15');
    type(inputs[1], 'old patient');
    await h.settle();
    expect(apply().disabled).toBe(false);

    apply().click();
    const req = h.backend.expectOne((r) => r.method === 'POST' && r.url === `${API_ROOT}/dashboard/treatment-plans/plan-1/discount`);
    expect(req.request.body).toEqual({ percent: 15, reason: 'old patient' });
    req.flush({ planId: 'plan-1', totalEgp: 2550, scheduledEgp: 2550, paidEgp: 0, remainingEgp: 2550, installments: [] });
    // The new total comes from the server, not from arithmetic here.
    answer(h.backend, 'GET', '/dashboard/treatment-plans/plan-1', plan({
      totalEgp: 2550,
      grossTotalEgp: 3000,
      discountEgp: 450,
      discountPercent: 15,
      discountReason: 'old patient',
    }));
    answer(h.backend, 'GET', '/dashboard/patients/patient-1/treatment-plans', [{ ...summary, totalEgp: 2550, discountEgp: 450 }]);
    answer(h.backend, 'GET', '/dashboard/procedures', []);
    answer(h.backend, 'GET', '/dashboard/patients/patient-1/chart', { entries: [] });
    await h.settle();

    expect(texts(h.el, '.plan-head .total')[0]).toContain('2,550');
    const note = texts(h.el, '.discount-note')[0];
    expect(note).toContain('15% off');
    expect(note).toContain('450');
    expect(note).toContain('3,000');
    expect(note).toContain('old patient');
  });

  it('refuses a percentage over the clinic cap and a reason that is too short', async () => {
    const h = await open({ admin: true });
    answer(h.backend, 'GET', '/dashboard/settings/plan-discount', { maxPercent: 20, platformMaxPercent: 50 });
    await h.settle();

    const apply = [...h.el.querySelectorAll('.discount button')].find((b) => b.textContent!.includes('Apply discount')) as HTMLButtonElement;
    const inputs = h.el.querySelectorAll('.discount input');
    type(inputs[0], '25');
    type(inputs[1], 'old patient');
    await h.settle();
    expect(apply.disabled).toBe(true);
    type(inputs[0], '20');
    type(inputs[1], 'abc');
    await h.settle();
    expect(apply.disabled).toBe(true);
    type(inputs[1], 'abcde');
    await h.settle();
    expect(apply.disabled).toBe(false);
  });

  it('locks the lines of a discounted plan and offers to clear the discount', async () => {
    const h = await open({
      admin: true,
      detail: plan({ totalEgp: 2550, grossTotalEgp: 3000, discountEgp: 450, discountPercent: 15, discountReason: 'old patient' }),
    });
    answer(h.backend, 'GET', '/dashboard/settings/plan-discount', { maxPercent: 20, platformMaxPercent: 50 });
    await h.settle();

    const lockedButtons = [...h.el.querySelectorAll('.stage button[mat-icon-button]')] as HTMLButtonElement[];
    expect(lockedButtons.length).toBeGreaterThan(0);
    expect(lockedButtons.every((b) => b.disabled)).toBe(true);

    const clear = [...h.el.querySelectorAll('.discount button')].find((b) => b.textContent!.includes('Clear discount')) as HTMLButtonElement;
    clear.click();
    const req = h.backend.expectOne((r) => r.method === 'DELETE' && r.url === `${API_ROOT}/dashboard/treatment-plans/plan-1/discount`);
    req.flush({ planId: 'plan-1', totalEgp: 3000, scheduledEgp: 0, paidEgp: 0, remainingEgp: 3000, installments: [] });
    answer(h.backend, 'GET', '/dashboard/treatment-plans/plan-1', plan());
    answer(h.backend, 'GET', '/dashboard/patients/patient-1/treatment-plans', [summary]);
    answer(h.backend, 'GET', '/dashboard/procedures', []);
    answer(h.backend, 'GET', '/dashboard/patients/patient-1/chart', { entries: [] });
    await h.settle();
    expect(texts(h.el, '.discount-note')).toHaveLength(0);
  });

  it('shows no control to a doctor, and never asks for the cap', async () => {
    const h = await open({ admin: false });
    await h.settle();
    expect(h.el.querySelector('.discount')).toBeNull();
    // The server would refuse him too, so the cap is never even asked for.
    h.backend.expectNone(`${API_ROOT}/dashboard/settings/plan-discount`);
  });

  it('shows no control while the switch is off', async () => {
    const h = await open({ admin: true, switchOn: false });
    await h.settle();
    expect(h.el.querySelector('.discount')).toBeNull();
    h.backend.expectNone(`${API_ROOT}/dashboard/settings/plan-discount`);
  });

  it('offers no discount on a cancelled plan', async () => {
    const h = await open({ admin: true, detail: plan({ status: 'Cancelled' }) });
    answer(h.backend, 'GET', '/dashboard/settings/plan-discount', { maxPercent: 20, platformMaxPercent: 50 });
    await h.settle();
    expect(h.el.querySelector('.discount')).toBeNull();
  });
});
