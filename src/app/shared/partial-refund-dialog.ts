import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatError, MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { TranslatePipe } from '@ngx-translate/core';

import { egp } from '../core/util/format';

export interface PartialRefundDialogData {
  patientName: string;
  /** What the payment is for. */
  amountEgp: number;
  /** What the clinic has already given back of it. */
  refundedEgp: number;
  /** What is left of it: the most this refund can be. */
  remainingEgp: number;
}

export interface PartialRefundDialogResult {
  amountEgp: number;
  reason: string;
}

/**
 * Part of a desk payment going back (Ahmed, Dec 21, 2026): the amount, up to what is left on the payment, and the reason,
 * which is required and written to the clinic's audit log. The summary says what the payment was, what has already gone
 * back and what is left, so the admin never gives back more than the clinic holds. The amount starts at what is left,
 * which is the usual case: the rest of the payment.
 */
@Component({
  selector: 'app-partial-refund-dialog',
  imports: [MatDialogModule, MatButton, MatFormField, MatLabel, MatError, MatInput, FormsModule, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ 'payments.partialRefundTitle' | translate }}</h2>
    <mat-dialog-content>
      <p class="patient" dir="auto">{{ data.patientName }}</p>

      <dl class="summary">
        <dt>{{ 'payments.partialRefundPaid' | translate }}</dt>
        <dd class="num">{{ money(data.amountEgp) }} {{ 'common.egp' | translate }}</dd>
        <dt>{{ 'payments.partialRefundBefore' | translate }}</dt>
        <dd class="num">{{ money(data.refundedEgp) }} {{ 'common.egp' | translate }}</dd>
        <dt>{{ 'payments.partialRefundRemaining' | translate }}</dt>
        <dd class="num"><strong>{{ money(data.remainingEgp) }} {{ 'common.egp' | translate }}</strong></dd>
      </dl>

      <mat-form-field appearance="outline" class="field">
        <mat-label>{{ 'payments.partialRefundAmount' | translate }}</mat-label>
        <input
          matInput
          type="number"
          inputmode="decimal"
          min="0.01"
          step="0.01"
          [max]="data.remainingEgp"
          [ngModel]="amount()"
          (ngModelChange)="amount.set($event === '' || $event === null ? null : +$event)"
        />
        @if (tooMuch()) {
          <mat-error>{{ 'payments.partialRefundTooMuch' | translate }}</mat-error>
        }
      </mat-form-field>

      <mat-form-field appearance="outline" class="field">
        <mat-label>{{ 'drawer.refundReason' | translate }}</mat-label>
        <textarea matInput rows="2" maxlength="500" [ngModel]="reason()" (ngModelChange)="reason.set($event)"></textarea>
        @if (reasonMissing()) {
          <mat-error>{{ 'validation.required' | translate }}</mat-error>
        }
      </mat-form-field>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" [mat-dialog-close]="null">{{ 'common.cancel' | translate }}</button>
      <button mat-flat-button type="button" [disabled]="invalid()" (click)="confirm()" cdkFocusInitial>
        {{ 'payments.partialRefundAction' | translate }}
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    .field {
      display: block;
      margin-block-start: 12px;
    }
    .patient {
      margin: 0 0 8px;
      font-weight: 500;
    }
    .summary {
      display: grid;
      grid-template-columns: 1fr auto;
      gap: 4px 12px;
      margin: 0 0 8px;
    }
    .summary dt {
      color: var(--mat-sys-on-surface-variant);
    }
    .summary dd {
      margin: 0;
      text-align: end;
    }
  `,
})
export class PartialRefundDialog {
  protected readonly data = inject<PartialRefundDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<PartialRefundDialog, PartialRefundDialogResult | null>);

  /** What is left of the payment, to the piaster: the most this refund can be. */
  protected readonly max = Math.round(this.data.remainingEgp * 100) / 100;
  protected readonly amount = signal<number | null>(this.max);
  protected readonly reason = signal('');

  protected readonly tooMuch = computed(() => {
    const amount = this.amount();
    return amount !== null && Number.isFinite(amount) && amount > this.max;
  });

  protected readonly reasonMissing = computed(() => this.reason().trim().length === 0);

  protected readonly invalid = computed(() => {
    const amount = this.amount();
    return (
      amount === null || !Number.isFinite(amount) || amount <= 0 || this.tooMuch() || this.reasonMissing()
    );
  });

  protected money(value: number): string {
    return egp(value);
  }

  protected confirm(): void {
    const amount = this.amount();
    if (this.invalid() || amount === null) {
      return;
    }

    this.ref.close({ amountEgp: Math.round(amount * 100) / 100, reason: this.reason().trim() });
  }
}
