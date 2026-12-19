import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';

import { answer, setupPage } from '../../../testing/phase2';
import { ClinicProcedure } from '../../core/api/phase2.models';
import { ToothDialog } from './tooth-dialog';

/**
 * item 3, the chart's half: the doctor names the priced treatment on a tooth, and the entry keeps the price it was
 * written with, so a later change to the clinic's list never rewrites an old visit.
 */
describe('tooth dialog and the clinic price list', () => {
  const filling: ClinicProcedure = {
    id: 'proc-2',
    nameAr: 'حشو تجميلي',
    nameEn: 'Composite filling',
    priceEgp: 700,
    isActive: true,
    sortOrder: 20,
  };

  function open(entry?: Record<string, unknown>) {
    const h = setupPage(ToothDialog, {
      role: 'Doctor',
      providers: [
        { provide: MatDialogRef, useValue: { close: () => undefined } },
        {
          provide: MAT_DIALOG_DATA,
          useValue: { userId: 'p1', familyMemberId: null, tooth: 46, entry },
        },
      ],
    });
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/procedures', [
      filling,
      { ...filling, id: 'proc-8', nameAr: 'تقويم متحرك', nameEn: 'Removable braces', isActive: false },
    ]);
    return h;
  }

  const component = (h: ReturnType<typeof open>) =>
    h.fixture.componentInstance as unknown as {
      form: { controls: { procedureId: { setValue: (v: string) => void } } };
      pickedId: { set: (v: string) => void };
      save: () => void;
      procedures: () => ClinicProcedure[];
    };

  it('offers only what the clinic still offers', async () => {
    const h = open();
    await h.settle();
    expect(component(h).procedures().map((p) => p.id)).toEqual(['proc-2']);
  });

  it('sends the picked line, so the entry keeps its price', async () => {
    const h = open();
    await h.settle();
    const c = component(h);
    c.form.controls.procedureId.setValue('proc-2');
    c.pickedId.set('proc-2');
    c.save();
    const post = h.backend.expectOne(
      (r) => r.method === 'POST' && r.url.endsWith('/dashboard/patients/p1/chart'),
    );
    expect(post.request.body).toMatchObject({ tooth: 46, procedureId: 'proc-2' });
    post.flush({ id: 'tooth-9' });
  });

  it('shows the price the entry was written with, not today’s list price', async () => {
    const h = open({
      id: 'tooth-1',
      tooth: 46,
      surfaces: 'O',
      condition: 'Filling',
      status: 'Done',
      note: null,
      procedureId: 'proc-2',
      procedureName: 'حشو تجميلي',
      priceEgp: 500,
      createdAt: '2026-11-01T10:00:00Z',
    });
    await h.settle();
    h.fixture.detectChanges();
    // The list now says 700; the entry was written at 500 and keeps it.
    expect(h.el.textContent).toContain('500');
  });
});
