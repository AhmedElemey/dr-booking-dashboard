import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatError, MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { TranslatePipe } from '@ngx-translate/core';

import { TeamApi } from '../../core/api/team.api';
import { StaffMember, StaffRequest } from '../../core/api/team.models';
import { numOrNull } from '../../core/util/format';
import { MAX_AMOUNT_EGP, MAX_AMOUNT_LABEL } from '../../core/validators/amount';
import { DateField } from '../../shared/date-field';

export interface StaffDialogData {
  member?: StaffMember;
}

/** Add someone to the team, or change what is known about them. Closes with the saved record. */
@Component({
  selector: 'app-staff-dialog',
  imports: [
    DateField,
    ReactiveFormsModule,
    MatDialogModule,
    MatButton,
    MatFormField,
    MatLabel,
    MatHint,
    MatError,
    MatInput,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>
      {{ (data.member ? 'team.editTitle' : 'team.addTitle') | translate }}
    </h2>
    <form [formGroup]="form" (ngSubmit)="save()" novalidate>
      <mat-dialog-content>
        <div class="form-grid dialog-form">
          <mat-form-field appearance="outline">
            <mat-label>{{ 'team.fullName' | translate }}</mat-label>
            <input matInput formControlName="fullName" dir="auto" maxlength="200" />
            @if (form.controls.fullName.hasError('required')) {
              <mat-error>{{ 'validation.required' | translate }}</mat-error>
            }
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>{{ 'team.jobTitle' | translate }}</mat-label>
            <input matInput formControlName="jobTitle" dir="auto" maxlength="100" />
            @if (form.controls.jobTitle.hasError('required')) {
              <mat-error>{{ 'validation.required' | translate }}</mat-error>
            }
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>{{ 'team.phone' | translate }}</mat-label>
            <input matInput formControlName="phone" dir="ltr" maxlength="20" />
            @if (form.controls.phone.hasError('pattern')) {
              <mat-error>{{ 'team.phoneInvalid' | translate }}</mat-error>
            }
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>{{ 'team.salary' | translate }}</mat-label>
            <input matInput type="number" formControlName="monthlySalaryEgp" min="0" step="0.01" />
            <span matTextSuffix>{{ 'common.egp' | translate }}</span>
            @if (form.controls.monthlySalaryEgp.hasError('min')) {
              <mat-error>{{ 'team.salaryInvalid' | translate }}</mat-error>
            }
            @if (form.controls.monthlySalaryEgp.hasError('max')) {
              <mat-error>{{ 'common.amountLimit' | translate: { amount: maxAmountLabel } }}</mat-error>
            }
            <mat-hint>{{ 'team.salaryHint' | translate }}</mat-hint>
          </mat-form-field>
          <app-date-field [label]="'team.hiredOn' | translate" formControlName="hiredOn" />
          <div></div>
          <mat-form-field appearance="outline" class="wide">
            <mat-label>{{ 'team.notes' | translate }}</mat-label>
            <textarea matInput rows="2" formControlName="notes" dir="auto" maxlength="1000"></textarea>
          </mat-form-field>
        </div>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | translate }}</button>
        <button mat-flat-button type="submit" [disabled]="saving()">
          {{ 'common.save' | translate }}
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    .wide {
      grid-column: 1 / -1;
    }
  `,
})
export class StaffDialog {
  protected readonly data = inject<StaffDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<StaffDialog, StaffMember>>(MatDialogRef);
  private readonly api = inject(TeamApi);
  private readonly fb = inject(FormBuilder);

  protected readonly saving = signal(false);

  protected readonly form = this.fb.group({
    fullName: [this.data.member?.fullName ?? '', [Validators.required, Validators.maxLength(200)]],
    jobTitle: [this.data.member?.jobTitle ?? '', [Validators.required, Validators.maxLength(100)]],
    phone: [
      this.data.member?.phone ?? '',
      [Validators.pattern(/^(\+20|0)?1[0-9]{9}$/)],
    ],
    monthlySalaryEgp: [
      this.data.member?.monthlySalaryEgp ?? null,
      [Validators.min(0), Validators.max(MAX_AMOUNT_EGP)],
    ],
    hiredOn: [this.data.member?.hiredOn ?? ''],
    notes: [this.data.member?.notes ?? ''],
  });

  /** The sentence under the salary field names the same limit the API enforces. */
  protected readonly maxAmountLabel = MAX_AMOUNT_LABEL;

  protected save(): void {
    if (this.form.invalid || this.saving()) {
      this.form.markAllAsTouched();
      return;
    }

    const body = staffRequest(this.form.getRawValue());

    this.saving.set(true);
    const request = this.data.member
      ? this.api.update(this.data.member.id, body)
      : this.api.create(body);
    request.subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.ref.close(saved);
      },
      error: () => this.saving.set(false),
    });
  }
}

/**
 * The body an add or an edit sends. A cleared phone or notes goes as "" and never as null: the backend reads null as
 * "leave this alone", so a null here is exactly the clear that never happens, and it turns "" into null itself.
 */
export function staffRequest(value: {
  fullName: string | null;
  jobTitle: string | null;
  phone: string | null;
  monthlySalaryEgp: string | number | null;
  hiredOn: string | null;
  notes: string | null;
}): StaffRequest {
  return {
    fullName: value.fullName?.trim() ?? '',
    jobTitle: value.jobTitle?.trim() ?? '',
    phone: value.phone?.trim() ?? '',
    monthlySalaryEgp: numOrNull(value.monthlySalaryEgp),
    hiredOn: value.hiredOn || null,
    notes: value.notes?.trim() ?? '',
  };
}
