import { ChangeDetectionStrategy, ChangeDetectorRef, Component, inject } from '@angular/core';
import { AbstractControl, FormControl, ReactiveFormsModule, ValidationErrors } from '@angular/forms';
import { MatOption } from '@angular/material/core';
import { MatError, MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatSelect } from '@angular/material/select';
import { TranslatePipe } from '@ngx-translate/core';

/** "No follow-up" is the default, so closing a visit is unchanged for anyone who ignores the picker (F4). */
export type FollowUpChoice = 'none' | '7' | '14' | '30' | 'custom';

export const FOLLOW_UP_CHOICES: readonly FollowUpChoice[] = ['none', '7', '14', '30', 'custom'];

/** The range the API accepts for a custom follow-up. */
export const FOLLOW_UP_MAX_DAYS = 365;

/** A whole number of days the API accepts; an empty field is as wrong as one out of range. */
export function followUpDaysValidator(control: AbstractControl): ValidationErrors | null {
  const days = control.value as number | null;
  return days !== null && Number.isInteger(days) && days >= 1 && days <= FOLLOW_UP_MAX_DAYS
    ? null
    : { followUpDays: true };
}

/**
 * How long until the patient comes back. The visit drawer and the queue both close visits, so both show this one:
 * the parent calls `submit()` and closes the visit only when it gets an answer.
 */
@Component({
  selector: 'app-follow-up-picker',
  imports: [
    ReactiveFormsModule,
    MatError,
    MatFormField,
    MatInput,
    MatLabel,
    MatOption,
    MatSelect,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="muted">{{ 'followUp.hint' | translate }}</p>
    <mat-form-field appearance="outline">
      <mat-label>{{ 'followUp.label' | translate }}</mat-label>
      <mat-select [formControl]="choice" data-testid="follow-up-choice">
        @for (option of choices; track option) {
          <mat-option [value]="option">{{ 'followUp.choices.' + option | translate }}</mat-option>
        }
      </mat-select>
    </mat-form-field>
    @if (choice.value === 'custom') {
      <mat-form-field appearance="outline">
        <mat-label>{{ 'followUp.days' | translate }}</mat-label>
        <input
          matInput
          type="number"
          min="1"
          [max]="maxDays"
          [formControl]="customDays"
          data-testid="follow-up-days"
        />
        <mat-error>{{ 'followUp.daysInvalid' | translate: { max: maxDays } }}</mat-error>
      </mat-form-field>
    }
  `,
  styles: `
    mat-form-field {
      inline-size: 100%;
    }
  `,
})
export class FollowUpPicker {
  private readonly cdr = inject(ChangeDetectorRef);

  protected readonly choices = FOLLOW_UP_CHOICES;
  protected readonly maxDays = FOLLOW_UP_MAX_DAYS;

  readonly choice = new FormControl<FollowUpChoice>('none', { nonNullable: true });
  readonly customDays = new FormControl<number | null>(null, followUpDaysValidator);

  /**
   * The answer to close the visit with (`days` is null for "no follow-up"), or null when the custom number is not one
   * the API accepts. The field then says so, and the visit must stay open: closing it would lose the follow-up.
   */
  submit(): { days: number | null } | null {
    if (this.choice.value === 'none') return { days: null };
    if (this.choice.value !== 'custom') return { days: Number(this.choice.value) };
    if (this.customDays.valid) return { days: this.customDays.value };
    this.customDays.markAsTouched();
    this.cdr.markForCheck();
    return null;
  }
}
