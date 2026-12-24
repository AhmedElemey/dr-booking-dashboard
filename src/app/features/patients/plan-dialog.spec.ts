import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { vi } from 'vitest';

import { answer, internals, setupPage } from '../../../testing/phase2';
import { PlanDialog, PlanDialogData } from './plan-dialog';

/**
 * C8: the dialog saves the plan itself, so a plan the server refuses stays on the screen with everything the doctor
 * typed and the reason beside it.
 */
describe('New treatment plan dialog', () => {
  const PATH = '/dashboard/patients/patient-1/treatment-plans';

  function open(familyMemberId: string | null, lang: 'ar' | 'en' = 'ar') {
    const ref = { close: vi.fn(), disableClose: false };
    const data: PlanDialogData = {
      userId: 'patient-1',
      familyMemberId,
      procedures: [
        { id: 'proc-1', nameAr: 'حشو', nameEn: 'Filling', priceEgp: 350, isActive: true, sortOrder: 0 },
      ],
      teeth: [36],
    };
    const h = setupPage(PlanDialog, {
      lang,
      role: 'Doctor',
      providers: [
        { provide: MatDialogRef, useValue: ref },
        { provide: MAT_DIALOG_DATA, useValue: data },
      ],
    });
    h.fixture.detectChanges();
    const form = internals(h.fixture)['form'];
    form.controls.title.setValue('خطة الضروس');
    form.controls.stages.at(0).get('title').setValue('المرحلة الأولى');
    h.fixture.detectChanges();
    const submit = () => h.el.querySelector('form')!.dispatchEvent(new Event('submit'));
    return { ...h, ref, form, submit };
  }

  const saved = { id: 'plan-1', title: 'خطة الضروس' };

  it('sends no member for the account holder: null, never an empty string', async () => {
    const h = open(null);
    h.submit();
    const req = answer(h.backend, 'POST', PATH, saved);
    expect(req.request.body).toEqual({
      title: 'خطة الضروس',
      note: null,
      familyMemberId: null,
      stages: [
        {
          title: 'المرحلة الأولى',
          sortOrder: 0,
          items: [{ procedureId: 'proc-1', tooth: null, quantity: 1 }],
        },
      ],
    });
    expect(h.ref.close).toHaveBeenCalledWith(saved);
  });

  it('sends the id of the family member the plan is for', () => {
    const h = open('member-1');
    h.submit();
    const req = answer(h.backend, 'POST', PATH, saved);
    expect(req.request.body.familyMemberId).toBe('member-1');
  });

  it('stays open with what was typed when the plan is refused, and says why in Arabic', async () => {
    const h = open(null);
    h.submit();
    expect(h.ref.close).not.toHaveBeenCalled();
    answer(
      h.backend,
      'POST',
      PATH,
      { code: 'VALIDATION_FAILED', detail: 'One or more fields are invalid.' },
      { status: 400, statusText: 'Bad Request' },
    );
    await h.settle();

    expect(h.ref.close).not.toHaveBeenCalled();
    expect(h.ref.disableClose).toBe(false);
    expect(h.el.querySelector('[role=alert]')!.textContent!.trim()).toBe(
      'بعض البيانات المدخلة غير صحيحة. راجعها وحاول مرة أخرى.',
    );
    expect((h.el.querySelector('input[formControlName=title]') as HTMLInputElement).value).toBe('خطة الضروس');

    // The same dialog saves on the second try, and the old reason goes away while it does.
    h.submit();
    await h.settle();
    expect(h.el.querySelector('[role=alert]')).toBeNull();
    answer(h.backend, 'POST', PATH, saved);
    expect(h.ref.close).toHaveBeenCalledWith(saved);
  });

  it('sends one request however many times save is pressed', () => {
    const h = open(null);
    h.submit();
    h.submit();
    answer(h.backend, 'POST', PATH, saved);
    expect(h.ref.close).toHaveBeenCalledTimes(1);
  });
});
