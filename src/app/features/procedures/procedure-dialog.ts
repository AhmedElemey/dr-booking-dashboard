import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatError, MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { TranslatePipe } from '@ngx-translate/core';

import { ProceduresApi } from '../../core/api/procedures.api';
import { ClinicProcedure, ClinicProcedureRequest } from '../../core/api/phase2.models';
import { numOrNull } from '../../core/util/format';

/** The API's own ceilings (ClinicProcedure.MaxNameLength and MaxPriceEgp). */
export const MAX_PROCEDURE_NAME = 100;
export const MAX_PROCEDURE_PRICE = 1_000_000;

export interface ProcedureDialogData {
  procedure?: ClinicProcedure;
}

/** Add or edit one treatment on the clinic's price list. Closes with the saved row. */
@Component({
  selector: 'app-procedure-dialog',
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButton,
    MatFormField,
    MatLabel,
    MatHint,
    MatError,
    MatInput,
    MatSlideToggle,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>
      {{ (data.procedure ? 'procedures.editTitle' : 'procedures.addTitle') | translate }}
    </h2>
    <form [formGroup]="form" (ngSubmit)="save()" novalidate>
      <mat-dialog-content>
        <div class="form-grid dialog-form">
          <mat-form-field appearance="outline">
            <mat-label>{{ 'procedures.nameAr' | translate }}</mat-label>
            <input matInput formControlName="nameAr" dir="rtl" maxlength="100" />
            @if (form.controls.nameAr.hasError('required')) {
              <mat-error>{{ 'validation.required' | translate }}</mat-error>
            }
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>{{ 'procedures.nameEn' | translate }}</mat-label>
            <input matInput formControlName="nameEn" dir="ltr" maxlength="100" />
            @if (form.controls.nameEn.hasError('required')) {
              <mat-error>{{ 'validation.required' | translate }}</mat-error>
            }
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>{{ 'procedures.price' | translate }}</mat-label>
            <input matInput type="number" formControlName="priceEgp" min="0" max="1000000" />
            <span matTextSuffix>{{ 'common.egp' | translate }}</span>
            @if (form.controls.priceEgp.hasError('required')) {
              <mat-error>{{ 'validation.required' | translate }}</mat-error>
            } @else if (form.controls.priceEgp.invalid) {
              <mat-error>{{ 'procedures.priceInvalid' | translate }}</mat-error>
            }
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>{{ 'procedures.sortOrder' | translate }}</mat-label>
            <input matInput type="number" formControlName="sortOrder" min="0" max="999" />
            <mat-hint>{{ 'procedures.sortHint' | translate }}</mat-hint>
          </mat-form-field>
        </div>
        <mat-slide-toggle formControlName="isActive">
          {{ 'procedures.active' | translate }}
        </mat-slide-toggle>
        <p class="muted hint">{{ 'procedures.activeHint' | translate }}</p>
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
    .hint {
      margin: 4px 0 0;
      font-size: 12px;
    }
  `,
})
export class ProcedureDialog {
  protected readonly data = inject<ProcedureDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<ProcedureDialog, ClinicProcedure>>(MatDialogRef);
  private readonly api = inject(ProceduresApi);
  private readonly fb = inject(FormBuilder);

  protected readonly saving = signal(false);

  protected readonly form = this.fb.nonNullable.group({
    nameAr: [this.data.procedure?.nameAr ?? '', Validators.required],
    nameEn: [this.data.procedure?.nameEn ?? '', Validators.required],
    priceEgp: [
      this.data.procedure?.priceEgp ?? 0,
      [Validators.required, Validators.min(0), Validators.max(MAX_PROCEDURE_PRICE)],
    ],
    sortOrder: [this.data.procedure?.sortOrder ?? 0, [Validators.min(0), Validators.max(999)]],
    isActive: [this.data.procedure?.isActive ?? true],
  });

  protected save(): void {
    if (this.form.invalid || this.saving()) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const body: ClinicProcedureRequest = {
      nameAr: v.nameAr.trim(),
      nameEn: v.nameEn.trim(),
      priceEgp: numOrNull(v.priceEgp),
      sortOrder: numOrNull(v.sortOrder),
      isActive: v.isActive,
    };
    this.saving.set(true);
    const call = this.data.procedure
      ? this.api.update(this.data.procedure.id, body)
      : this.api.create(body);
    call.subscribe({
      next: (saved) => this.ref.close(saved),
      error: () => this.saving.set(false),
    });
  }
}
