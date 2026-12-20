import { TestBed } from '@angular/core/testing';

import en from '../../../../public/i18n/en.json';
import { answer, setupPage, texts } from '../../../testing/phase2';
import { PermissionsService } from '../../core/auth/permissions.service';
import { routes } from '../../app.routes';
import { Inventory } from './inventory';

/**
 * Item 7 of the clinic plan: the shelf screen. It lists what the clinic keeps, marks what is running low, records the
 * movements that change it, and offers the purchase to the member the clinic's matrix gives expenses.edit, because that
 * one writes the money too (Ahmed, Dec 20, 2026).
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
    // The matrix the server answers with: expenses.edit is what the purchase asks for, so it is on by default here.
    TestBed.inject(PermissionsService).keys.set(new Set(['inventory.view', 'expenses.edit']));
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

  // Ahmed, Dec 20, 2026: the purchase is expenses.edit, so the owner can hand it to a member who is not an admin.
  it('offers the purchase to the member the matrix gives expenses.edit', async () => {
    const h = open();
    await h.settle();
    expect(h.el.textContent).toContain(en.inventory.purchaseTitle);
  });

  it('offers the purchase to a member who is not an admin', async () => {
    const h = open({ isClinicAdmin: false });
    await h.settle();
    expect(h.el.textContent).toContain(en.inventory.purchaseTitle);
  });

  it('keeps the purchase from a member the matrix refuses expenses.edit', async () => {
    const h = open();
    TestBed.inject(PermissionsService).keys.set(new Set(['inventory.view']));
    h.fixture.detectChanges();
    await h.settle();
    expect(h.el.textContent).not.toContain(en.inventory.purchaseTitle);
  });

  it('is a clinic feature route, behind its own switch and the matrix', () => {
    const inventory = (routes[2].children ?? []).find((r) => r.path === 'inventory');
    expect(inventory).toBeTruthy();
    // role + clinic access + the feature guard + inventory.view.
    expect(inventory!.canActivate).toHaveLength(4);
  });
});
