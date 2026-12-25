import en from '../../../../public/i18n/en.json';
import { answer, internals, setupPage, texts } from '../../../testing/phase2';
import { provideFixedClock } from '../../../testing/test-providers';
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

  async function open(rows: PlanSummary[], lang: 'ar' | 'en' = 'en', dialogResults?: unknown[]) {
    const h = setupPage(TreatmentPlans, {
      lang,
      dialogResults,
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

  it('asks before cancelling a plan, and cancels only on a yes', async () => {
    const h = await open([summary({ status: 'Active' })], 'en', [false, true]);
    (h.el.querySelector('tbody tr td button') as HTMLButtonElement).click();
    answer(h.backend, 'GET', '/dashboard/treatment-plans/plan-1', plan({ status: 'Active' }));
    await h.settle();
    const cancel = () =>
      [...h.el.querySelectorAll('button')].find((b) => b.textContent?.trim() === en.plans.cancel)!.click();

    cancel();
    expect(h.dialogOpen).toHaveBeenCalledTimes(1);
    expect(h.dialogOpen.mock.calls[0][1].data).toMatchObject({
      messageKey: 'plans.cancelBody',
      destructive: true,
    });
    h.backend.expectNone((r) => r.url.endsWith('/dashboard/treatment-plans/plan-1'));

    cancel();
    const sent = h.backend.expectOne((r) => r.url.endsWith('/dashboard/treatment-plans/plan-1'));
    expect(sent.request.body).toEqual({ status: 'Cancelled' });
    sent.flush(plan({ status: 'Cancelled' }));
    answer(h.backend, 'GET', '/dashboard/patients/patient-1/treatment-plans', [summary({ status: 'Cancelled' })]);
  });

  it('shows the schedule with what is paid and what is left, and records a payment', async () => {
    const h = setupPage(TreatmentPlans, {
      features: ['dentalPlans', 'dentalInstallments'],
      role: 'Doctor',
      doctorId: 'doc-1',
    });
    h.fixture.componentRef.setInput('userId', 'patient-1');
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/patients/patient-1/treatment-plans', [summary()]);
    answer(h.backend, 'GET', '/dashboard/procedures', []);
    answer(h.backend, 'GET', '/dashboard/patients/patient-1/chart', { entries: [] });
    await h.settle();

    (h.el.querySelector('tbody tr td button') as HTMLButtonElement).click();
    answer(h.backend, 'GET', '/dashboard/treatment-plans/plan-1', plan({ status: 'Active' }));
    answer(h.backend, 'GET', '/dashboard/treatment-plans/plan-1/installments', {
      planId: 'plan-1',
      totalEgp: 3550,
      scheduledEgp: 3550,
      paidEgp: 400,
      remainingEgp: 3150,
      installments: [
        { id: 'inst-1', sortOrder: 0, amountEgp: 1183.33, dueOn: '2027-01-10', note: null, paidEgp: 400, remainingEgp: 783.33, payments: [{ id: 'pay-1', amountEgp: 400, method: 'InstaPay', referenceNumber: 'TRX-9', paidOn: '2027-01-10', note: null, status: 'Recorded', recordedByUserId: 'u-1', createdAt: '2027-01-10T10:00:00Z', cancelledAt: null, cancelledByUserId: null, cancelReason: null }] },
        { id: 'inst-2', sortOrder: 1, amountEgp: 1183.33, dueOn: '2027-02-09', note: null, paidEgp: 0, remainingEgp: 1183.33, payments: [] },
      ],
    });
    await h.settle();

    const rows = texts(h.el, '.money tbody tr');
    // D3: the due date reads like a date on the record, not as the raw ISO key. A plan runs up to 60 instalments, so
    // the year has to be there: the same day and month can come round again.
    expect(rows[0]).toContain('10 Jan 2027');
    expect(rows[0]).not.toContain('2027-01-10');
    expect(rows[0]).toContain('400');
    expect(rows[0]).toContain('783.33');
    expect(rows[1]).toContain('Record payment');
    expect(texts(h.el, '.money p.muted').join(' ')).toContain('3,150');

    // `ltr-text` is an inline-block: on a cell it takes the cell out of its column, and "remaining" lands under the due
    // date. It belongs on a span inside the cell.
    expect(h.el.querySelector('td.ltr-text')).toBeNull();

    const moneyRows = [...h.el.querySelectorAll('.money tbody tr')];
    const pay = [...moneyRows[1].querySelectorAll('button')].find((b) =>
      b.textContent!.includes('Record payment'),
    ) as HTMLButtonElement;
    pay.click();
    await h.settle();
    const save = [...h.el.querySelectorAll('.inline-form button')].find((b) =>
      b.textContent!.includes('Save'),
    ) as HTMLButtonElement;
    save.click();
    const req = h.backend.expectOne((r) => r.method === 'POST' && r.url.endsWith('/installments/inst-2/payments'));
    expect(req.request.body).toEqual({ amountEgp: 1183.33, method: 'Cash', referenceNumber: null });
    req.flush({ planId: 'plan-1', totalEgp: 3550, scheduledEgp: 3550, paidEgp: 1583.33, remainingEgp: 1966.67, installments: [] });
    await h.settle();
  });

  it('writes the due date in Arabic with its year', async () => {
    const h = setupPage(TreatmentPlans, {
      lang: 'ar',
      features: ['dentalPlans', 'dentalInstallments'],
      role: 'Doctor',
      doctorId: 'doc-1',
    });
    h.fixture.componentRef.setInput('userId', 'patient-1');
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/patients/patient-1/treatment-plans', [summary()]);
    answer(h.backend, 'GET', '/dashboard/procedures', []);
    answer(h.backend, 'GET', '/dashboard/patients/patient-1/chart', { entries: [] });
    await h.settle();

    (h.el.querySelector('tbody tr td button') as HTMLButtonElement).click();
    answer(h.backend, 'GET', '/dashboard/treatment-plans/plan-1', plan());
    answer(h.backend, 'GET', '/dashboard/treatment-plans/plan-1/installments', {
      planId: 'plan-1',
      totalEgp: 3550,
      scheduledEgp: 3550,
      paidEgp: 400,
      remainingEgp: 3150,
      installments: [
        { id: 'inst-1', sortOrder: 0, amountEgp: 1183.33, dueOn: '2027-01-10', note: null, paidEgp: 400, remainingEgp: 783.33, payments: [] },
      ],
    });
    await h.settle();

    const row = texts(h.el, '.money tbody tr')[0];
    expect(row).toContain('يناير');
    expect(row).toContain('2027');
    expect(row).not.toContain('2027-01-10');
  });

  it('refuses a payment over a million under the amount field (D5)', async () => {
    const h = setupPage(TreatmentPlans, {
      features: ['dentalPlans', 'dentalInstallments'],
      role: 'Doctor',
      doctorId: 'doc-1',
    });
    h.fixture.componentRef.setInput('userId', 'patient-1');
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/patients/patient-1/treatment-plans', [summary()]);
    answer(h.backend, 'GET', '/dashboard/procedures', []);
    answer(h.backend, 'GET', '/dashboard/patients/patient-1/chart', { entries: [] });
    await h.settle();

    (h.el.querySelector('tbody tr td button') as HTMLButtonElement).click();
    answer(h.backend, 'GET', '/dashboard/treatment-plans/plan-1', plan({ status: 'Active' }));
    answer(h.backend, 'GET', '/dashboard/treatment-plans/plan-1/installments', {
      planId: 'plan-1',
      totalEgp: 3550,
      scheduledEgp: 3550,
      paidEgp: 0,
      remainingEgp: 3550,
      installments: [
        { id: 'inst-1', sortOrder: 0, amountEgp: 3550, dueOn: '2027-01-10', note: null, paidEgp: 0, remainingEgp: 3550, payments: [] },
      ],
    });
    await h.settle();

    const pay = [...h.el.querySelectorAll('.money button')].find((b) =>
      b.textContent!.includes('Record payment'),
    ) as HTMLButtonElement;
    pay.click();
    await h.settle();

    internals(h.fixture)['payAmount'].set(2_000_000);
    h.fixture.detectChanges();

    expect(texts(h.el, '.amount-limit').join(' ')).toContain('At most 1,000,000 EGP.');
    const save = [...h.el.querySelectorAll('.inline-form button')].find((b) =>
      b.textContent!.includes('Save'),
    ) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
  });

  // D8: a draft plan takes no payment — the API refuses it, because the money would sit in the cash close and not in
  // the patient's balance. The money section says so and offers no "Record payment" until the plan is started.
  it('offers no payment on a draft, and says why', async () => {
    const h = setupPage(TreatmentPlans, {
      features: ['dentalPlans', 'dentalInstallments'],
      role: 'Doctor',
      doctorId: 'doc-1',
    });
    h.fixture.componentRef.setInput('userId', 'patient-1');
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/patients/patient-1/treatment-plans', [summary()]);
    answer(h.backend, 'GET', '/dashboard/procedures', []);
    answer(h.backend, 'GET', '/dashboard/patients/patient-1/chart', { entries: [] });
    await h.settle();

    (h.el.querySelector('tbody tr td button') as HTMLButtonElement).click();
    answer(h.backend, 'GET', '/dashboard/treatment-plans/plan-1', plan());
    answer(h.backend, 'GET', '/dashboard/treatment-plans/plan-1/installments', {
      planId: 'plan-1',
      totalEgp: 3550,
      scheduledEgp: 3550,
      paidEgp: 0,
      remainingEgp: 3550,
      installments: [
        { id: 'inst-1', sortOrder: 0, amountEgp: 3550, dueOn: '2027-01-10', note: null, paidEgp: 0, remainingEgp: 3550, payments: [] },
      ],
    });
    await h.settle();

    expect(texts(h.el, '.money button').some((t) => t.includes('Record payment'))).toBe(false);
    expect(texts(h.el, '.money .start-to-pay').join(' ')).toContain('Start the plan to record payments.');
  });

  it('offers the payment once the plan is active', async () => {
    const h = setupPage(TreatmentPlans, {
      features: ['dentalPlans', 'dentalInstallments'],
      role: 'Doctor',
      doctorId: 'doc-1',
    });
    h.fixture.componentRef.setInput('userId', 'patient-1');
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/patients/patient-1/treatment-plans', [summary()]);
    answer(h.backend, 'GET', '/dashboard/procedures', []);
    answer(h.backend, 'GET', '/dashboard/patients/patient-1/chart', { entries: [] });
    await h.settle();

    (h.el.querySelector('tbody tr td button') as HTMLButtonElement).click();
    answer(h.backend, 'GET', '/dashboard/treatment-plans/plan-1', plan({ status: 'Active' }));
    answer(h.backend, 'GET', '/dashboard/treatment-plans/plan-1/installments', {
      planId: 'plan-1',
      totalEgp: 3550,
      scheduledEgp: 3550,
      paidEgp: 0,
      remainingEgp: 3550,
      installments: [
        { id: 'inst-1', sortOrder: 0, amountEgp: 3550, dueOn: '2027-01-10', note: null, paidEgp: 0, remainingEgp: 3550, payments: [] },
      ],
    });
    await h.settle();

    expect(texts(h.el, '.money button').some((t) => t.includes('Record payment'))).toBe(true);
    expect(texts(h.el, '.money .start-to-pay')).toHaveLength(0);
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

  // The patient page passes '' for the account holder, and the API refuses an empty string where it reads an id.
  it.each([
    [null, null],
    ['', null],
    ['member-1', 'member-1'],
  ])('opens a new plan for member %o as %o', async (memberId, sent) => {
    const h = setupPage(TreatmentPlans, {
      features: ['dentalPlans'],
      role: 'Doctor',
      doctorId: 'doc-1',
      dialogResults: [undefined],
    });
    h.fixture.componentRef.setInput('userId', 'patient-1');
    h.fixture.componentRef.setInput('memberId', memberId);
    h.fixture.detectChanges();
    (h.el.querySelector('.page-title button') as HTMLButtonElement).click();

    const [, config] = h.dialogOpen.mock.calls[0] as unknown as [unknown, { data: Record<string, unknown> }];
    expect(config.data['userId']).toBe('patient-1');
    expect(config.data['familyMemberId']).toBe(sent);
  });

  it('shows the plan the dialog saved without writing it a second time', async () => {
    const h = setupPage(TreatmentPlans, {
      features: ['dentalPlans'],
      role: 'Doctor',
      doctorId: 'doc-1',
      dialogResults: [plan()],
    });
    h.fixture.componentRef.setInput('userId', 'patient-1');
    h.fixture.detectChanges();
    (h.el.querySelector('.page-title button') as HTMLButtonElement).click();
    await h.settle();

    expect(texts(h.el, '.plan-head h3')).toEqual(['خطة الضروس']);
    h.backend.expectNone((r) => r.method === 'POST');
  });

  describe('splitting what is left into instalments', () => {
    const money = { planId: 'plan-1', totalEgp: 3550, scheduledEgp: 0, paidEgp: 0, remainingEgp: 3550, installments: [] };

    async function openMoney(lang: 'ar' | 'en' = 'ar') {
      const h = setupPage(TreatmentPlans, {
        lang,
        features: ['dentalPlans', 'dentalInstallments'],
        role: 'Doctor',
        doctorId: 'doc-1',
        // Half past midnight in Cairo: the UTC day is still 24 December.
        providers: [provideFixedClock('2026-12-25T00:30:00')],
      });
      h.fixture.componentRef.setInput('userId', 'patient-1');
      h.fixture.detectChanges();
      answer(h.backend, 'GET', '/dashboard/patients/patient-1/treatment-plans', [summary()]);
      await h.settle();
      (h.el.querySelector('tbody tr td button') as HTMLButtonElement).click();
      answer(h.backend, 'GET', '/dashboard/treatment-plans/plan-1', plan());
      answer(h.backend, 'GET', '/dashboard/treatment-plans/plan-1/installments', money);
      await h.settle();
      const field = (type: string) => h.el.querySelector(`.money input[type=${type}]`) as HTMLInputElement;
      const type = async (input: HTMLInputElement, value: string) => {
        input.value = value;
        input.dispatchEvent(new Event('input'));
        await h.settle();
      };
      const split = h.el.querySelector('.money .inline-form button') as HTMLButtonElement;
      return { ...h, count: field('number'), date: field('date'), type, split };
    }
    const SPLIT = '/dashboard/treatment-plans/plan-1/installments/split';

    it("proposes the clinic's day, not the UTC one", async () => {
      const h = await openMoney();
      expect(h.date.value).toBe('2026-12-25');
      h.split.click();
      expect(answer(h.backend, 'POST', SPLIT, money).request.body).toEqual({ count: 3, firstDueOn: '2026-12-25' });
    });

    it('sends null for a cleared date, so the server uses its own day', async () => {
      const h = await openMoney();
      await h.type(h.date, '');
      h.split.click();
      expect(answer(h.backend, 'POST', SPLIT, money).request.body).toEqual({ count: 3, firstDueOn: null });
    });

    it.each(['0', '-2', '2.5', '61', ''])('refuses %o instalments on the screen and sends nothing', async (value) => {
      const h = await openMoney();
      await h.type(h.count, value);
      expect(texts(h.el, '#split-error')).toEqual(['أدخل عددًا صحيحًا من الأقساط، من 1 إلى 60.']);
      expect(h.split.disabled).toBe(true);
      internals(h.fixture)['split']();
      h.backend.expectNone((r) => r.method === 'POST');
    });

    it.each(['1', '60'])('takes %s instalments', async (value) => {
      const h = await openMoney();
      await h.type(h.count, value);
      expect(h.el.querySelector('#split-error')).toBeNull();
      h.split.click();
      expect(answer(h.backend, 'POST', SPLIT, money).request.body.count).toBe(Number(value));
    });
  });
});
