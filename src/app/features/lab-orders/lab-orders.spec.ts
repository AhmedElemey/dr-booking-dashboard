import { TestBed } from '@angular/core/testing';

import en from '../../../../public/i18n/en.json';
import { answer, internals, setupPage, texts } from '../../../testing/phase2';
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
    // The matrix the server answers with: expenses.edit is what the cost button asks for.
    TestBed.inject(PermissionsService).keys.set(new Set(['lab.view', 'expenses.edit']));
    h.fixture.detectChanges();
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
    TestBed.inject(PermissionsService).keys.set(new Set(['lab.view']));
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

  it('is a clinic feature route, behind its own switch and the matrix', () => {
    const labOrders = (routes[2].children ?? []).find((r) => r.path === 'lab-orders');
    expect(labOrders).toBeTruthy();
    // role + clinic access + the feature guard + lab.view.
    expect(labOrders!.canActivate).toHaveLength(4);
  });
});
