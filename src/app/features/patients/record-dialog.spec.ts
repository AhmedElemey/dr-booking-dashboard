import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';

import { answer, internals, setupPage } from '../../../testing/phase2';
import { PrescriptionTemplate } from '../../core/api/prescription-templates.models';
import { RecordDialog } from './record-dialog';

/**
 * F3.3: one tap adds a template's lines to the prescription the doctor is writing. It appends, never replaces, and the
 * body is still the one thing that gets saved.
 */
describe('record dialog: prescription templates', () => {
  const template = (over: Partial<PrescriptionTemplate> = {}): PrescriptionTemplate => ({
    id: 'tpl-1',
    name: 'Chest infection',
    items: [
      { drug: 'Augmentin 1g', dose: '1 tablet', frequency: 'twice a day', duration: '7 days', instructions: null },
      { drug: 'Panadol', dose: '500 mg', frequency: null, duration: null, instructions: null },
    ],
    createdAt: '2026-12-20T09:00:00Z',
    updatedAt: '2026-12-20T09:00:00Z',
    ...over,
  });

  function open() {
    return setupPage(RecordDialog, {
      role: 'Doctor',
      features: ['prescriptionTemplates'],
      providers: [
        { provide: MatDialogRef, useValue: { close: () => undefined } },
        {
          provide: MAT_DIALOG_DATA,
          useValue: { userId: 'p1', familyMemberId: null, appointments: [] },
        },
      ],
    });
  }

  const body = (h: ReturnType<typeof open>) =>
    (h.el.querySelector('textarea') as HTMLTextAreaElement).value;
  const buttons = (h: ReturnType<typeof open>) =>
    [...h.el.querySelectorAll('.template-buttons button')] as HTMLButtonElement[];

  it('offers no templates until the kind is a prescription', async () => {
    const h = open();
    h.fixture.detectChanges();
    expect(buttons(h).length).toBe(0);

    internals(h.fixture)['onKind']('Prescription');
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/prescription-templates', [template()]);
    await h.settle();

    expect(buttons(h).map((b) => b.textContent!.trim())).toEqual(['Chest infection']);
  });

  it('appends the lines in order on one tap', async () => {
    const h = open();
    h.fixture.detectChanges();
    internals(h.fixture)['onKind']('Prescription');
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/prescription-templates', [template()]);
    await h.settle();

    buttons(h)[0].click();
    h.fixture.detectChanges();

    expect(body(h)).toBe('Augmentin 1g - 1 tablet - twice a day - 7 days\nPanadol - 500 mg');
  });

  it('keeps what he already typed above the template, never replacing it', async () => {
    const h = open();
    h.fixture.detectChanges();
    internals(h.fixture)['onKind']('Prescription');
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/prescription-templates', [template()]);
    await h.settle();

    const c = internals(h.fixture);
    c['form'].controls.body.setValue('Chest clear, throat red.');
    buttons(h)[0].click();
    h.fixture.detectChanges();

    expect(body(h)).toBe(
      'Chest clear, throat red.\n\nAugmentin 1g - 1 tablet - twice a day - 7 days\nPanadol - 500 mg',
    );
  });

  it('says he has none rather than showing an empty picker', async () => {
    const h = open();
    h.fixture.detectChanges();
    internals(h.fixture)['onKind']('Prescription');
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/prescription-templates', []);
    await h.settle();

    expect(buttons(h).length).toBe(0);
    expect(h.el.textContent).toContain('You have no templates yet');
  });
});
