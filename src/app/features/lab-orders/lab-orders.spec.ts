import { TestBed } from '@angular/core/testing';

import en from '../../../../public/i18n/en.json';
import { answer, internals, setupPage, texts } from '../../../testing/phase2';
import { clinicAccessGuard } from '../../core/auth/guards';
import { PermissionsService } from '../../core/auth/permissions.service';
import { routes } from '../../app.routes';
import { LabOrders } from './lab-orders';

/**
 * Item 8 of the clinic plan: the lab-orders screen. The desk writes an order down, moves it to the lab and back, and a
 * member the clinic's matrix gives expenses.edit can put its cost in the clinic's books (Ahmed, Dec 20, 2026).
 */
describe('the lab-orders screen', () => {
  const order = {
    id: 'o1',
    patientUserId: 'p1',
    patientName: 'Ahmed',
    tooth: 36,
    workType: 'Zirconia crown',
    labName: 'El Nour',
    dueOn: '2026-11-21',
    status: 'Draft',
    costEgp: 1200,
    createdAt: '2026-11-14T08:00:00Z',
    updatedAt: '2026-11-14T08:00:00Z',
  } as const;

  function open(options: Parameters<typeof setupPage>[1] = {}) {
    const h = setupPage(LabOrders, { role: 'ClinicStaff', isClinicAdmin: true, ...options });
    // The matrix the server answers with: lab.edit is what the write form and the moves ask for, expenses.edit the cost.
    TestBed.inject(PermissionsService).keys.set(new Set(['lab.view', 'lab.edit', 'expenses.edit']));
    h.fixture.detectChanges();
    // The desk names the doctor on an order, so the screen reads the clinic's doctors; a doctor's screen never asks.
    if (options.role !== 'Doctor') {
      h.backend.expectOne((r) => r.url.endsWith('/dashboard/doctors')).flush([
        {
          id: 'd1',
          clinicId: 'c1',
          specialtyId: 'sp1',
          slug: 'dr-sara',
          nameAr: 'سارة',
          nameEn: 'Sara',
          isPublished: true,
        },
      ]);
    }
    h.backend.expectOne((r) => r.url.endsWith('/dashboard/lab-orders')).flush([order]);
    return h;
  }

  it('lists the orders with their state, work and cost', async () => {
    const h = open();
    await h.settle();

    expect(h.el.textContent).toContain('Ahmed');
    expect(h.el.textContent).toContain('Zirconia crown');
    expect(h.el.textContent).toContain(en.labOrders.state.Draft);
    expect(h.el.textContent).toContain('1,200');
    expect(texts(h.el, 'tbody tr')).toHaveLength(1);
  });

  it('moves a draft order to the lab', async () => {
    const h = open();
    await h.settle();

    [...h.el.querySelectorAll<HTMLButtonElement>('tbody button')]
      .find((b) => b.textContent!.includes(en.labOrders.to.Sent))!
      .click();
    h.fixture.detectChanges();

    const request = h.backend.expectOne((r) => r.url.endsWith('/dashboard/lab-orders/o1/status'));
    expect(request.request.body).toEqual({ status: 'Sent' });
    request.flush({ ...order, status: 'Sent' });
    answer(h.backend, 'GET', '/dashboard/lab-orders', [{ ...order, status: 'Sent' }]);
    await h.settle();
  });

  it('offers the cost recording to the member the matrix gives expenses.edit', async () => {
    const h = open();
    await h.settle();

    [...h.el.querySelectorAll<HTMLButtonElement>('tbody button')]
      .find((b) => b.textContent!.includes(en.labOrders.recordCost))!
      .click();
    h.fixture.detectChanges();

    h.backend.expectOne((r) => r.url.endsWith('/dashboard/lab-orders/o1/expense')).flush('e1');
    await h.settle();
  });

  // The owner can hand the money side to a member who is not an admin, so the admin flag no longer decides it.
  it('offers the cost recording to a member who is not an admin', async () => {
    const h = open({ isClinicAdmin: false });
    await h.settle();

    expect(texts(h.el, 'tbody button').join('|')).toContain(en.labOrders.recordCost);
  });

  it('keeps the cost recording from a member the matrix refuses expenses.edit', async () => {
    const h = open();
    TestBed.inject(PermissionsService).keys.set(new Set(['lab.view', 'lab.edit']));
    h.fixture.detectChanges();
    await h.settle();

    expect(texts(h.el, 'tbody button').join('|')).not.toContain(en.labOrders.recordCost);
  });

  it('cancels the previous patient search and shows only the newest results', async () => {
    const h = open();
    const c = internals(h.fixture);
    c['patientUserId'].set('p-old');
    c['searchPatients']('Mon');
    const previous = h.backend.expectOne(
      (r) => r.method === 'GET' && r.url.endsWith('/dashboard/patients') && r.params.get('search') === 'Mon',
    );

    c['searchPatients']('Mona');
    expect(previous.cancelled).toBe(true);
    const current = h.backend.expectOne(
      (r) => r.method === 'GET' && r.url.endsWith('/dashboard/patients') && r.params.get('search') === 'Mona',
    );
    expect(c['patientUserId']()).toBe('');
    current.flush(
      [{ id: 'p1', fullName: 'Mona Patient', phone: '+201000000010', appointmentsCount: 1, noShowCount: 0 }],
      { headers: { 'X-Total-Count': '1' } },
    );
    await h.settle();
    expect(c['patients']()).toEqual([
      { id: 'p1', fullName: 'Mona Patient', phone: '+201000000010', appointmentsCount: 1, noShowCount: 0 },
    ]);
    expect(h.el.textContent).not.toContain(en.labOrders.noPatientsFound);
  });

  it('shows a no-results hint only after an empty successful patient search', async () => {
    const h = open();
    internals(h.fixture)['searchPatients']('Nobody');
    const request = h.backend.expectOne(
      (r) => r.method === 'GET' && r.url.endsWith('/dashboard/patients') && r.params.get('search') === 'Nobody',
    );
    request.flush([], { headers: { 'X-Total-Count': '0' } });
    await h.settle();
    expect(h.el.textContent).toContain(en.labOrders.noPatientsFound);
    expect(h.el.querySelector('mat-hint[role="status"]')).not.toBeNull();
  });

  it('does not label a failed patient search as no matches', async () => {
    const h = open();
    internals(h.fixture)['searchPatients']('Mona');
    h.backend.expectOne(
      (r) => r.method === 'GET' && r.url.endsWith('/dashboard/patients') && r.params.get('search') === 'Mona',
    ).flush({ code: 'UNAVAILABLE' }, { status: 503, statusText: 'Service unavailable' });
    await h.settle();
    expect(h.el.textContent).toContain(en.labOrders.searchFailed);
    expect(h.el.textContent).not.toContain(en.labOrders.noPatientsFound);
  });

  it('is a staff feature route: a plain doctor opens it with lab.view, and the stock stays shut', () => {
    const children = routes[2].children ?? [];
    const labOrders = children.find((r) => r.path === 'lab-orders');
    const inventory = children.find((r) => r.path === 'inventory');
    expect(labOrders).toBeTruthy();
    // role + the feature guard + lab.view, and NOT the clinic-access guard that sends a plain doctor home.
    expect(labOrders!.canActivate).toHaveLength(3);
    expect(labOrders!.canActivate).not.toContain(clinicAccessGuard);
    // The stock is still the whole clinic's screen.
    expect(inventory!.canActivate).toContain(clinicAccessGuard);
  });

  // The owner's decision, 29 Dec 2026: a doctor's order is his own. He never picks a doctor, and the API fills his name.
  it("writes a doctor's order without a doctorId and without a doctor picker", async () => {
    const h = open({ role: 'Doctor', isClinicAdmin: false, doctorId: 'd1' });
    await h.settle();
    // A doctor is not offered the clinic's doctors at all.
    h.backend.expectNone((r) => r.url.endsWith('/dashboard/doctors'));

    const select = [...h.el.querySelectorAll('mat-label')].map((l) => l.textContent);
    expect(select).not.toContain(en.labOrders.doctor);

    // The form's own state, as the fields fill it: a patient and the work.
    const form = h.fixture.componentInstance as unknown as {
      patientUserId: { set: (v: string) => void };
      workType: { set: (v: string) => void };
    };
    form.patientUserId.set('p1');
    form.workType.set('Zirconia crown');
    h.fixture.detectChanges();

    const save = [...h.el.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      b.textContent!.includes(en.common.save),
    )!;
    save.click();
    h.fixture.detectChanges();

    const request = h.backend.expectOne(
      (r) => r.method === 'POST' && r.url.endsWith('/dashboard/lab-orders'),
    );
    expect(request.request.body.doctorId).toBeNull();
    request.flush({ ...order, doctorId: 'd1', doctorName: 'Sara' });
    answer(h.backend, 'GET', '/dashboard/lab-orders', [order]);
    await h.settle();
  });

  // The desk may write an order with no doctor on it (Claude's review of #190): the field is a choice, not a gate.
  it('lets the desk save an order with no doctor named', async () => {
    const h = open();
    await h.settle();

    const form = h.fixture.componentInstance as unknown as {
      patientUserId: { set: (v: string) => void };
      workType: { set: (v: string) => void };
    };
    form.patientUserId.set('p1');
    form.workType.set('Zirconia crown');
    h.fixture.detectChanges();

    const save = [...h.el.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      b.textContent!.includes(en.common.save),
    )!;
    expect(save.disabled).toBe(false);

    save.click();
    h.fixture.detectChanges();
    const request = h.backend.expectOne(
      (r) => r.method === 'POST' && r.url.endsWith('/dashboard/lab-orders'),
    );
    expect(request.request.body.doctorId).toBeNull();
    request.flush({ ...order, doctorId: null, doctorName: null });
    answer(h.backend, 'GET', '/dashboard/lab-orders', [order]);
    await h.settle();
  });

  // A doctor whose account the clinic has not linked is refused with 403: the screen says why instead of an empty list.
  it('says the account is not linked when the API refuses with 403', async () => {
    const h = setupPage(LabOrders, { role: 'Doctor', isClinicAdmin: false });
    TestBed.inject(PermissionsService).keys.set(new Set(['lab.view', 'lab.edit']));
    h.fixture.detectChanges();
    h.backend
      .expectOne((r) => r.url.endsWith('/dashboard/lab-orders'))
      .flush({ code: 'FORBIDDEN' }, { status: 403, statusText: 'Forbidden' });
    await h.settle();

    expect(h.el.textContent).toContain(en.labOrders.error.notLinked);
    // Nothing to write against, so the form is not offered either.
    expect(texts(h.el, 'section.form-panel')).toHaveLength(0);
  });

  // The same 403 on the desk is the API's own reason, not the doctor's "not linked" message.
  it("keeps the not-linked message for a doctor and leaves the desk the API's own words", async () => {
    const h = setupPage(LabOrders, { role: 'ClinicStaff', isClinicAdmin: true });
    TestBed.inject(PermissionsService).keys.set(new Set(['lab.view', 'lab.edit']));
    h.fixture.detectChanges();
    h.backend.expectOne((r) => r.url.endsWith('/dashboard/doctors')).flush([]);
    h.backend
      .expectOne((r) => r.url.endsWith('/dashboard/lab-orders'))
      .flush({ code: 'FORBIDDEN' }, { status: 403, statusText: 'Forbidden' });
    await h.settle();

    expect(h.el.textContent).not.toContain(en.labOrders.error.notLinked);
    expect(h.snackOpen).toHaveBeenCalled();
  });

  it('hides the write form from a member without lab.edit', async () => {
    const h = open();
    TestBed.inject(PermissionsService).keys.set(new Set(['lab.view']));
    h.fixture.detectChanges();
    await h.settle();

    expect(texts(h.el, 'section.form-panel')).toHaveLength(0);
    expect(texts(h.el, 'tbody button')).toHaveLength(0);
  });
});
