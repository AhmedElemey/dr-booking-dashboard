import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { ControlValueAccessor, NgControl } from '@angular/forms';
import { ErrorStateMatcher } from '@angular/material/core';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule, SubscriptSizing } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { DateTime } from 'luxon';

import { dateTimeToKey, keyToDateTime } from './date-key';

/**
 * Material date picker that reads and writes `yyyy-MM-dd` strings, so it drops into
 * `ngModel` / `formControlName` wherever a native `<input type="date">` was used.
 * Display and typing format come from the date adapter (day first, locale follows the UI language).
 */
@Component({
  selector: 'app-date-field',
  imports: [MatFormFieldModule, MatInputModule, MatDatepickerModule, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: contents;
    }
    .field-error {
      color: var(--mat-sys-error);
    }
  `,
  template: `
    <mat-form-field appearance="outline" [subscriptSizing]="subscriptSizing()">
      <mat-label>{{ label() }}</mat-label>
      <input
        matInput
        [matDatepicker]="picker"
        [value]="date()"
        [disabled]="disabled()"
        [errorStateMatcher]="matcher"
        (dateInput)="changed($event.value)"
        (dateChange)="changed($event.value)"
        (blur)="touched()"
      />
      <mat-datepicker-toggle matIconSuffix [for]="picker" />
      <mat-datepicker #picker (closed)="touched()" />
      <!-- The field owns the input, so the input is not a form control of its own and Material's
           error slot never opens. The message sits in the field's subscript area instead, where it
           is read out and where it does not disturb the row the field sits in (Ahmed, Dec 22, 2026).
           It waits for the field to be touched or edited, like every other error on a form. -->
      @if (message(); as text) {
        <mat-hint class="field-error" role="alert">{{ text }}</mat-hint>
      }
    </mat-form-field>
  `,
})
export class DateField implements ControlValueAccessor {
  readonly label = input.required<string>();
  /** Extra error text (for example a cross-field rule); shown as soon as it is set. */
  readonly error = input<string | null>(null);
  readonly subscriptSizing = input<SubscriptSizing>('fixed');

  protected readonly date = signal<DateTime | null>(null);
  protected readonly disabled = signal(false);
  private readonly translate = inject(TranslateService);
  private readonly ngControl = inject(NgControl, { optional: true, self: true });
  protected get control() {
    return this.ngControl?.control ?? null;
  }

  private onChange: (value: string) => void = () => undefined;
  private onTouched: () => void = () => undefined;

  protected readonly matcher: ErrorStateMatcher = {
    isErrorState: () => {
      const control = this.ngControl?.control;
      return !!control && this.waits(control) && (control.invalid || !!this.error());
    },
  };

  /**
   * The message under the field: the caller's cross-field error first — a coupon whose end is before its start is an
   * error this control cannot see, so it shows even when the date itself is valid — then a missing value. Neither shows
   * until the field has been touched or edited, the way the rest of the form's errors behave (Ahmed, Dec 22, 2026).
   */
  // A method, not a computed: touched and dirty are plain properties on the control, so a computed would cache the
  // first answer and never let the field start complaining.
  protected message(): string | null {
    const control = this.control;
    if (!control || !this.waits(control)) {
      return null;
    }
    if (this.error()) {
      return this.error();
    }
    return control.hasError('required') ? this.translate.instant('validation.required') : null;
  }

  /** Touched or edited: the point from which a field is allowed to complain. */
  private waits(control: { touched: boolean; dirty: boolean }): boolean {
    return control.touched || control.dirty;
  }

  constructor() {
    if (this.ngControl) this.ngControl.valueAccessor = this;
  }

  writeValue(value: string | null): void {
    this.date.set(keyToDateTime(value));
  }
  registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }
  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }
  setDisabledState(isDisabled: boolean): void {
    this.disabled.set(isDisabled);
  }

  protected changed(value: DateTime | null): void {
    this.date.set(value);
    this.onChange(dateTimeToKey(value));
  }
  protected touched(): void {
    this.onTouched();
  }
}
