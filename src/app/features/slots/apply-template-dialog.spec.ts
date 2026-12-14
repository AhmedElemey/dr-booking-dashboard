import { MAT_DIALOG_DATA, MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';
import { vi } from 'vitest';

import { internals, setupPage } from '../../../testing/phase2';
import { ApplyTemplateDialog } from './apply-template-dialog';

/**
 * D-09: applying a working-hours template creates a month of slots, and the dialog never said whose
 * slots they were, so the wrong doctor could be filled silently.
 */
describe('ApplyTemplateDialog', () => {
  const template = {
    id: 't1',
    name: 'Morning week',
    slotMinutes: 30,
    days: [],
    isActive: true,
  };

  async function open(confirmAnswer: boolean) {
    const h = setupPage(ApplyTemplateDialog, {
      providers: [
        {
          provide: MAT_DIALOG_DATA,
          useValue: { doctorId: 'd1', doctorName: 'د. سارة حسن', startDate: '2026-12-14' },
        },
      ],
    });
    h.fixture.detectChanges();
    h.backend
      .expectOne((r) => r.url.endsWith('/dashboard/working-hours-templates'))
      .flush([template]);
    await h.settle();

    // The dialog is injected inside the component's own module scope, so the spy goes on the instance.
    const dialog = h.fixture.debugElement.injector.get(MatDialog);
    const open = vi
      .spyOn(dialog, 'open')
      .mockReturnValue({ afterClosed: () => of(confirmAnswer) } as never);
    return { ...h, open, apply: () => internals(h.fixture)['apply']() };
  }

  it('names the doctor the template will be applied to', async () => {
    const h = await open(true);
    expect(h.el.textContent).toContain('Applies to: د. سارة حسن');
  });

  it('asks before it creates the slots, and creates nothing when that is declined', async () => {
    const h = await open(false);
    h.apply();

    expect(h.open).toHaveBeenCalledTimes(1);
    // Declined: no request, and the dialog is still on the form.
    h.backend.expectNone((r) => r.url.includes('/apply-template'));
    expect(h.el.textContent).toContain('Applies to:');
  });

  it('creates the slots for that doctor once the confirmation is accepted', async () => {
    const h = await open(true);
    h.apply();

    expect(h.open).toHaveBeenCalledTimes(1);
    const req = h.backend.expectOne((r) =>
      r.url.endsWith('/dashboard/doctors/d1/slots/apply-template'),
    );
    expect(req.request.body).toEqual({
      templateId: 't1',
      fromDate: '2026-12-14',
      toDate: '2027-01-10',
    });
    req.flush({ created: 12, skipped: 0, skippedSlots: [] });
    await h.settle();

    expect(h.el.textContent).toContain('12');
  });
});
