import en from '../../../../public/i18n/en.json';
import { answer, setupPage, texts } from '../../../testing/phase2';
import { routes } from '../../app.routes';
import { LabOrders } from './lab-orders';

/**
 * Item 8 of the clinic plan: the lab-orders screen. The desk writes an order down, moves it to the lab and back, and the
 * clinic admin can put its cost in the clinic's books.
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

  it('offers the cost recording to the clinic admin', async () => {
    const h = open();
    await h.settle();

    [...h.el.querySelectorAll<HTMLButtonElement>('tbody button')]
      .find((b) => b.textContent!.includes(en.labOrders.recordCost))!
      .click();
    h.fixture.detectChanges();

    h.backend.expectOne((r) => r.url.endsWith('/dashboard/lab-orders/o1/expense')).flush('e1');
    await h.settle();
  });

  it('keeps the cost recording from a plain doctor', async () => {
    const h = open({ role: 'Doctor', isClinicAdmin: false });
    await h.settle();

    expect(texts(h.el, 'tbody button').join('|')).not.toContain(en.labOrders.recordCost);
  });

  it('is a clinic feature route, behind its own switch', () => {
    const labOrders = (routes[2].children ?? []).find((r) => r.path === 'lab-orders');
    expect(labOrders).toBeTruthy();
    expect(labOrders!.canActivate).toHaveLength(3);
  });
});
