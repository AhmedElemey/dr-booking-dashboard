import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { TranslateService } from '@ngx-translate/core';
import { TestBed } from '@angular/core/testing';

import { answer, setupPage } from '../../../testing/phase2';
import { ConsentDialog } from './consent-dialog';

const clinic = (isDental: boolean) => ({
  id: 'c1',
  nameAr: 'عيادة',
  nameEn: 'Clinic',
  addressAr: 'شارع',
  addressEn: 'Street',
  city: 'Cairo',
  phone: '+20221111111',
  timezone: 'Africa/Cairo',
  isActive: true,
  showPrices: true,
  isDental,
});

function open(lang: 'ar' | 'en' = 'en') {
  return setupPage(ConsentDialog, {
    role: 'Doctor',
    lang,
    providers: [
      { provide: MatDialogRef, useValue: { close: () => undefined } },
      {
        provide: MAT_DIALOG_DATA,
        useValue: { userId: 'p1', familyMemberId: null, patientName: 'Test Patient', appointments: [] },
      },
    ],
  });
}

const text = (h: ReturnType<typeof open>) => (h.el.querySelector('textarea') as HTMLTextAreaElement).value;
const picker = (h: ReturnType<typeof open>) => h.el.querySelectorAll('mat-select').length;

describe('consent dialog: which forms a clinic signs', () => {
  it('opens a dental clinic on its general dental form', async () => {
    const h = open();
    answer(h.backend, 'GET', '/dashboard/clinic', clinic(true));
    await h.settle();
    expect(picker(h)).toBe(2); // the form picker and the appointment picker
    expect(text(h)).toContain('dental examination');
  });

  it('opens a clinic of another specialty on the general form, not a dental one', async () => {
    const h = open();
    answer(h.backend, 'GET', '/dashboard/clinic', clinic(false));
    await h.settle();
    const form = (h.fixture.componentInstance as unknown as { form: { value: { template: string } } }).form;
    expect(form.value.template).toBe('generalExam');
    expect(text(h)).toContain('medical examination');
    expect(text(h)).not.toContain('dental');
  });

  it('marks the general form as a draft in the picker, never in the saved title', () => {
    const h = open();
    const translate = TestBed.inject(TranslateService);
    expect(translate.instant('consent.templates.generalExam.label')).toContain('draft');
    expect(translate.instant('consent.templates.generalExam.name')).not.toContain('draft');
    expect(h).toBeTruthy();
  });
});
