import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { TranslatePipe } from '@ngx-translate/core';

import { TeamApi } from '../../core/api/team.api';
import { StaffMember } from '../../core/api/team.models';
import { DateField } from '../../shared/date-field';

export interface StaffEndDialogData {
  member: StaffMember;
}

/** Work ended on a day, with a reason if one is wanted. The record and its history stay. */
@Component({
  selector: 'app-staff-end-dialog',
  imports: [
    DateField,
    ReactiveFormsModule,
    MatDialogModule,
    MatButton,
    MatFormField,
    MatLabel,
    MatInput,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ 'team.endTitle' | translate }}</h2>
    <form [formGroup]="form" (ngSubmit)="save()" novalidate>
      <mat-dialog-content>
        <p class="muted">{{ 'team.endIntro' | translate: { name: data.member.fullName } }}</p>
        <div class="form-grid dialog-form">
          <app-date-field
            [label]="'team.endedOn' | translate"
            [error]="form.controls.endedOn.hasError('required') ? ('validation.required' | translate) : null"
            formControlName="endedOn"
          />
          <div></div>
          <mat-form-field appearance="outline" class="wide">
            <mat-label>{{ 'team.endReason' | translate }}</mat-label>
            <input matInput formControlName="reason" dir="auto" maxlength="500" />
          </mat-form-field>
        </div>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | translate }}</button>
        <button mat-flat-button type="submit" [disabled]="saving()">
          {{ 'team.end' | translate }}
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
export class StaffEndDialog {
  protected readonly data = inject<StaffEndDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<StaffEndDialog, StaffMember>>(MatDialogRef);
  private readonly api = inject(TeamApi);
  private readonly fb = inject(FormBuilder);

  protected readonly saving = signal(false);

  protected readonly form = this.fb.group({
    endedOn: ['', [Validators.required]],
    reason: [''],
  });

  protected save(): void {
    if (this.form.invalid || this.saving()) {
      this.form.markAllAsTouched();
      return;
    }

    const value = this.form.getRawValue();
    this.saving.set(true);
    this.api
      .end(this.data.member.id, {
        endedOn: value.endedOn ?? '',
        reason: value.reason?.trim() ? value.reason.trim() : null,
      })
      .subscribe({
        next: (saved) => {
          this.saving.set(false);
          this.ref.close(saved);
        },
        error: () => this.saving.set(false),
      });
  }
}
