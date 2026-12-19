import { answer, setupPage, texts } from '../../../testing/phase2';
import { PlanSummary, TreatmentPlan } from '../../core/api/phase2.models';
import { TreatmentPlans } from './treatment-plans';

/**
 * item 10: the patient's treatment plans. The doctor reads a plan stage by stage with the clinic's price on every
 * line, and the price shown is the one stored with the line, not today's price list.
 */
describe('Treatment plans', () => {
  const summary = (over: Partial<PlanSummary> = {}): PlanSummary => ({
    id: 'plan-1',
    title: 'خطة الضروس',
    status: 'Draft',
    totalEgp: 3550,
    stageCount: 2,
    itemCount: 3,
    createdAt: '2026-12-19T10:00:00Z',
    ...over,
  });

  const plan = (over: Partial<TreatmentPlan> = {}): TreatmentPlan => ({
    id: 'plan-1',
    patientUserId: 'patient-1',
    familyMemberId: null,
    doctorId: 'doc-1',
    doctorName: 'Dr Sara',
    title: 'خطة الضروس',
    note: null,
    status: 'Draft',
    totalEgp: 3550,
    stages: [
      {
        id: 'stage-1',
        title: 'المرحلة الأولى',
        note: null,
        sortOrder: 0,
        subtotalEgp: 3200,
        items: [
          {
            id: 'item-1',
            stageId: 'stage-1',
            procedureId: 'proc-1',
            nameAr: 'حشو',
            nameEn: 'Filling',
            priceEgp: 350,
            quantity: 2,
            lineTotalEgp: 700,
            tooth: 36,
            surfaces: 'MOD',
            note: null,
          },
          {
            id: 'item-2',
            stageId: 'stage-1',
            procedureId: 'proc-2',
            nameAr: 'تاج',
            nameEn: 'Crown',
            priceEgp: 2500,
            quantity: 1,
            lineTotalEgp: 2500,
            tooth: null,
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

  async function open(rows: PlanSummary[], lang: 'ar' | 'en' = 'en') {
    const h = setupPage(TreatmentPlans, {
      lang,
      features: ['dentalPlans'],
      role: 'Doctor',
      doctorId: 'doc-1',
    });
    h.fixture.componentRef.setInput('userId', 'patient-1');
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/patients/patient-1/treatment-plans', rows);
    answer(h.backend, 'GET', '/dashboard/procedures', []);
    answer(h.backend, 'GET', '/dashboard/patients/patient-1/chart', { entries: [] });
    await h.settle();
    return h;
  }

  it('lists the patient plans with what each totals', async () => {
    const h = await open([summary(), summary({ id: 'plan-2', title: 'خطة التقويم', totalEgp: 1200, status: 'Active' })]);
    const rows = texts(h.el, 'tbody tr');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain('خطة الضروس');
    expect(rows[0]).toContain('Draft');
    expect(rows[0]).toContain('3,550');
    expect(rows[1]).toContain('خطة التقويم');
    expect(rows[1]).toContain('Active');
  });

  it('reads a plan stage by stage, with the price kept on every line', async () => {
    const h = await open([summary()]);
    const row = h.el.querySelector('tbody tr td button') as HTMLButtonElement;
    row.click();
    answer(h.backend, 'GET', '/dashboard/treatment-plans/plan-1', plan());
    await h.settle();

    const stage = texts(h.el, '.stage');
    expect(stage[0]).toContain('المرحلة الأولى');
    expect(stage[0]).toContain('3,200');
    const lines = texts(h.el, '.line');
    expect(lines[0]).toContain('Filling');
    expect(lines[0]).toContain('#36');
    expect(lines[0]).toContain('700');
    // A line with no tooth is the whole mouth, not a tooth numbered zero.
    expect(lines[1]).toContain('Crown');
    expect(lines[1]).toContain('Whole mouth');
    expect(lines[1]).toContain('2,500');
  });

  it('lets the desk read the plans but not write one', async () => {
    const h = setupPage(TreatmentPlans, {
      features: ['dentalPlans'],
      role: 'ClinicStaff',
      isClinicAdmin: false,
    });
    h.fixture.componentRef.setInput('userId', 'patient-1');
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/patients/patient-1/treatment-plans', [summary()]);
    answer(h.backend, 'GET', '/dashboard/procedures', []);
    answer(h.backend, 'GET', '/dashboard/patients/patient-1/chart', { entries: [] });
    await h.settle();

    // No "new plan" for the desk, and the plan it opens offers no status change.
    expect(texts(h.el, '.page-title button')).toHaveLength(0);
    (h.el.querySelector('tbody tr td button') as HTMLButtonElement).click();
    answer(h.backend, 'GET', '/dashboard/treatment-plans/plan-1', plan());
    await h.settle();
    expect(texts(h.el, '.plan-actions button')).toHaveLength(0);
  });

  it('offers the next step the plan allows and hides the ones it does not', async () => {
    const h = await open([summary({ status: 'Active' })]);
    const row = h.el.querySelector('tbody tr td button') as HTMLButtonElement;
    row.click();
    answer(h.backend, 'GET', '/dashboard/treatment-plans/plan-1', plan({ status: 'Active' }));
    await h.settle();

    const actions = texts(h.el, '.plan-actions button');
    expect(actions.some((a) => a.includes('Plan completed'))).toBe(true);
    expect(actions.some((a) => a.includes('Start the plan'))).toBe(false);
  });
});
