import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatError, MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatOption, MatSelect } from '@angular/material/select';
import { TranslatePipe } from '@ngx-translate/core';

import { DoctorsApi } from '../../core/api/doctors.api';
import { Doctor, Specialty } from '../../core/api/models';

export interface AddDoctorDialogData {
  specialties: Specialty[];
}

/** Egyptian mobile, the same shape the API normalizes: 010 / 011 / 012 / 015 and eight digits. */
const EGYPTIAN_MOBILE = /^(?:\+?20|0)?1[0125]\d{8}$/;

/**
 * Item 14: a clinic admin adds a doctor to his own clinic from the dashboard, without the console. The clinic is the
 * session's, so the dialog never asks which clinic; the API answers 403 for anyone who is not the clinic's admin.
 * A new doctor starts unpublished and the admin publishes him from the profile editor.
 */
@Component({
  selector: 'app-add-doctor-dialog',
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButton,
    MatFormField,
    MatLabel,
    MatError,
    MatInput,
    MatSelect,
    MatOption,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ 'doctors.addTitle' | translate }}</h2>
    <form [formGroup]="form" (ngSubmit)="save()" novalidate>
      <mat-dialog-content>
        <p class="hint muted">{{ 'doctors.addHint' | translate }}</p>
        <div class="form-grid">
          <mat-form-field appearance="outline">
            <mat-label>{{ 'doctors.phone' | translate }}</mat-label>
            <input matInput formControlName="phone" dir="ltr" inputmode="tel" autocomplete="off" />
            @if (form.controls.phone.hasError('required')) {
              <mat-error>{{ 'validation.required' | translate }}</mat-error>
            } @else if (form.controls.phone.hasError('pattern')) {
              <mat-error>{{ 'doctors.phoneInvalid' | translate }}</mat-error>
            }
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>{{ 'doctors.name' | translate }}</mat-label>
            <input matInput formControlName="nameAr" dir="rtl" />
            @if (form.controls.nameAr.hasError('required')) {
              <mat-error>{{ 'validation.required' | translate }}</mat-error>
            }
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>{{ 'doctors.specialty' | translate }}</mat-label>
            <mat-select formControlName="specialtyId">
              @for (s of specialties; track s.id) {
                <mat-option [value]="s.id">{{ specialtyName(s) }}</mat-option>
              }
            </mat-select>
            @if (form.controls.specialtyId.hasError('required')) {
              <mat-error>{{ 'validation.required' | translate }}</mat-error>
            }
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>{{ 'doctors.fee' | translate }}</mat-label>
            <input matInput type="number" formControlName="consultationFeeEgp" min="0" />
            <span matTextSuffix>{{ 'common.egp' | translate }}</span>
          </mat-form-field>
        </div>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | translate }}</button>
        <button mat-flat-button type="submit" [disabled]="saving()">
          {{ 'doctors.add' | translate }}
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    .form-grid {
      min-inline-size: min(520px, 80vw);
      padding-block-start: 8px;
    }
    .hint {
      margin: 0 0 4px;
      font-size: 13px;
    }
  `,
})
export class AddDoctorDialog {
  protected readonly data = inject<AddDoctorDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<AddDoctorDialog, Doctor>>(MatDialogRef);
  private readonly api = inject(DoctorsApi);
  private readonly fb = inject(FormBuilder);

  protected readonly saving = signal(false);
  protected readonly specialties = this.data.specialties;

  protected readonly form = this.fb.group({
    phone: ['', [Validators.required, Validators.pattern(EGYPTIAN_MOBILE)]],
    nameAr: ['', Validators.required],
    specialtyId: ['', Validators.required],
    consultationFeeEgp: [null as number | null],
  });

  /** The API already sends the specialty name in the language the dashboard is showing. */
  protected specialtyName(s: Specialty): string {
    return s.name;
  }

  protected save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const raw = this.form.getRawValue();
    const fee =
      raw.consultationFeeEgp === null || (raw.consultationFeeEgp as unknown) === ''
        ? null
        : Number(raw.consultationFeeEgp);
    this.saving.set(true);
    this.api
      .create({
        phone: raw.phone!.trim(),
        nameAr: raw.nameAr!.trim(),
        specialtyId: raw.specialtyId!,
        consultationFeeEgp: fee,
      })
      .subscribe({
        next: (doctor) => this.ref.close(doctor),
        error: () => this.saving.set(false),
      });
  }
}
