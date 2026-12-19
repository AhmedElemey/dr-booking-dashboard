import en from '../../../../public/i18n/en.json';
import { answer, setupPage, texts } from '../../../testing/phase2';
import { routes } from '../../app.routes';
import { Inventory } from './inventory';

/**
 * Item 7 of the clinic plan: the shelf screen. It lists what the clinic keeps, marks what is running low, records the
 * movements that change it, and offers the purchase to the clinic admin only, because that one writes the money too.
 */
describe('the inventory screen', () => {
  const composite = {
    id: 'i1',
    name: 'Composite',
    unit: 'box',
    quantity: 1,
    minQuantity: 2,
    isLow: true,
    isActive: true,
    updatedAt: '2026-11-14T08:00:00Z',
  };

  function open(options: Parameters<typeof setupPage>[1] = {}) {
    const h = setupPage(Inventory, { role: 'ClinicStaff', isClinicAdmin: true, ...options });
    h.fixture.detectChanges();
    h.backend.expectOne((r) => r.url.endsWith('/dashboard/inventory/items')).flush([composite]);
    return h;
  }

  it('lists the shelf and marks what is running low', async () => {
    const h = open();
    await h.settle();

    expect(h.el.textContent).toContain('Composite');
    expect(h.el.textContent).toContain('box');
    expect(h.el.textContent).toContain(en.inventory.low);
    expect(texts(h.el, 'tbody tr')).toHaveLength(1);
  });

  it('asks for the items that are running low', async () => {
    const h = open();
    await h.settle();

    const box = [...h.el.querySelectorAll<HTMLElement>('mat-checkbox input')][0];
    box.click();
    h.fixture.detectChanges();

    const request = h.backend.expectOne((r) => r.url.endsWith('/dashboard/inventory/items'));
    expect(request.request.params.get('lowOnly')).toBe('true');
    request.flush([composite]);
    await h.settle();
  });

  it('records a movement against the chosen item', async () => {
    const h = open();
    await h.settle();

    const component = h.fixture.componentInstance as unknown as {
      moveItemId: { set: (v: string) => void };
      move: () => void;
    };
    component.moveItemId.set('i1');
    component.move();
    h.fixture.detectChanges();

    const request = h.backend.expectOne((r) => r.url.endsWith('/dashboard/inventory/items/i1/movements'));
    expect(request.request.body.kind).toBe('Out');
    request.flush(composite);
    answer(h.backend, 'GET', '/dashboard/inventory/items', [composite]);
    await h.settle();
  });

  it('offers the purchase to the clinic admin', async () => {
    const admin = open();
    await admin.settle();
    expect(admin.el.textContent).toContain(en.inventory.purchaseTitle);
  });

  it('keeps the purchase from reception', async () => {
    const reception = open({ isClinicAdmin: false });
    await reception.settle();
    expect(reception.el.textContent).not.toContain(en.inventory.purchaseTitle);
  });

  it('is a clinic feature route, behind its own switch', () => {
    const inventory = (routes[2].children ?? []).find((r) => r.path === 'inventory');
    expect(inventory).toBeTruthy();
    // role + clinic access + the feature guard.
    expect(inventory!.canActivate).toHaveLength(3);
  });
});
