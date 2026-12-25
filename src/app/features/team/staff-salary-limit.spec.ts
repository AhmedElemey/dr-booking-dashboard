import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { FormGroup } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';

import { provideTestTranslations } from '../../../testing/test-providers';
import { StaffDialog } from './staff-dialog';

/**
 * D5: a salary over the API's limit was sent and came back as the general sentence only. The field says the limit under
 * itself now, and the dialog will not send while it is over.
 */
describe('D5 the salary field', () => {
  function open() {
    TestBed.configureTestingModule({
      imports: [StaffDialog],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTestTranslations('en'),
        { provide: MAT_DIALOG_DATA, useValue: {} },
        { provide: MatDialogRef, useValue: { close: () => undefined } },
      ],
    });
    const fixture = TestBed.createComponent(StaffDialog);
    fixture.detectChanges();
    return fixture;
  }

  it('refuses a salary over a million under the field', () => {
    const fixture = open();
    const form = (fixture.componentInstance as unknown as { form: FormGroup }).form;

    form.controls['monthlySalaryEgp'].setValue(2_000_000);
    form.controls['monthlySalaryEgp'].markAsTouched();
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain('At most 1,000,000 EGP.');
    expect(form.invalid).toBe(true);
  });

  it('accepts a salary at the limit', () => {
    const fixture = open();
    const form = (fixture.componentInstance as unknown as { form: FormGroup }).form;

    form.controls['monthlySalaryEgp'].setValue(1_000_000);
    fixture.detectChanges();

    expect(form.controls['monthlySalaryEgp'].valid).toBe(true);
  });
});
