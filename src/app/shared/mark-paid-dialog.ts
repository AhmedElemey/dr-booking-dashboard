import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatOption, MatSelect } from '@angular/material/select';
import { TranslatePipe } from '@ngx-translate/core';

import { PaymentMethod } from '../core/api/phase2.models';

/** What the desk may write down. Online money is the provider's record, so it is not offered here. */
export const DESK_METHODS: PaymentMethod[] = ['Cash', 'InstaPay', 'Wallet'];

export interface MarkPaidDialogData {
  /** Correcting a payment already recorded instead of recording a new one: a reason is then asked for. */
  correct?: boolean;
  method?: PaymentMethod;
  transactionRef?: string | null;
}

export interface MarkPaidDialogResult {
  method: PaymentMethod;
  transactionRef?: string;
  reason?: string;
}

/**
 * How the desk took the money. Cash is one tap; InstaPay and wallet take an optional transfer number the desk may have.
 * In correcting mode it also asks why, because that change is written to the clinic's audit log.
 */
@Component({
  selector: 'app-mark-paid-dialog',
  imports: [
    MatDialogModule,
    MatButton,
    MatFormField,
    MatLabel,
    MatInput,
    MatSelect,
    MatOption,
    FormsModule,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>
      {{ (data.correct ? 'payments.correctTitle' : 'payments.markPaidTitle') | translate }}
    </h2>
    <mat-dialog-content>
      <mat-form-field appearance="outline" class="field">
        <mat-label>{{ 'payments.col.method' | translate }}</mat-label>
        <mat-select [ngModel]="method()" (ngModelChange)="method.set($event)">
          @for (m of methods; track m) {
            <mat-option [value]="m">{{ 'payments.method.' + m | translate }}</mat-option>
          }
        </mat-select>
      </mat-form-field>

      @if (needsReference()) {
        <mat-form-field appearance="outline" class="field">
          <mat-label>{{ 'payments.transactionRef' | translate }}</mat-label>
          <input matInput [ngModel]="reference()" (ngModelChange)="reference.set($event)" maxlength="60" />
        </mat-form-field>
      }

      @if (data.correct) {
        <mat-form-field appearance="outline" class="field">
          <mat-label>{{ 'drawer.refundReason' | translate }}</mat-label>
          <textarea
            matInput
            rows="2"
            maxlength="500"
            [ngModel]="reason()"
            (ngModelChange)="reason.set($event)"
          ></textarea>
        </mat-form-field>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" [mat-dialog-close]="null">
        {{ 'common.cancel' | translate }}
      </button>
      <button mat-flat-button type="button" (click)="confirm()" cdkFocusInitial>
        {{ 'common.confirm' | translate }}
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    .field {
      display: block;
      margin-top: 12px;
    }
  `,
})
export class MarkPaidDialog {
  protected readonly data = inject<MarkPaidDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<MarkPaidDialog, MarkPaidDialogResult | null>);

  protected readonly methods = DESK_METHODS;
  protected readonly method = signal<PaymentMethod>(this.data.method ?? 'Cash');
  protected readonly reference = signal(this.data.transactionRef ?? '');
  protected readonly reason = signal('');
  /** A transfer number only means something for a transfer: cash has none. */
  protected readonly needsReference = computed(() => this.method() !== 'Cash');

  protected confirm(): void {
    const transfer = this.reference().trim();
    this.ref.close({
      method: this.method(),
      transactionRef: this.method() === 'Cash' || transfer.length === 0 ? undefined : transfer,
      reason: this.data.correct ? this.reason().trim() || undefined : undefined,
    });
  }
}
