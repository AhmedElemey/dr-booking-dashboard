import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { LanguageService } from '../../core/i18n/language.service';
import { ToastService } from '../../core/http/toast.service';
import {
  PaymentReceipt,
  ReceiptLabels,
  forLines,
  formatReceiptDate,
  methodKey,
  money,
  printReceipt,
  receiptHtml,
} from './payment-receipt';

/**
 * The receipt on the screen, and the same receipt on paper: one component reads the answer the backend already gave, so
 * what the desk sees and what the patient takes away cannot disagree (F5.2, Dec 22, 2026). The remaining line is shown
 * only when the answer carries it, which is exactly when this caller can already see the patient's balance.
 */
@Component({
  selector: 'app-payment-receipt-sheet',
  imports: [MatDialogModule, MatButton, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ 'receipt.title' | translate }}</h2>
    <mat-dialog-content>
      <p class="clinic" dir="auto">{{ clinicName() }}</p>
      <p class="muted" dir="auto">{{ clinicAddress() }}</p>
      <p class="muted ltr-text">{{ receipt.clinicPhone }}</p>

      <dl class="meta">
        <dt>{{ 'receipt.patient' | translate }}</dt>
        <dd dir="auto">{{ receipt.patientName }}</dd>
        <dt>{{ 'receipt.date' | translate }}</dt>
        <dd>{{ paidOn() }}</dd>
        <dt>{{ 'receipt.method' | translate }}</dt>
        <dd>{{ methodKey(receipt.method) | translate }}</dd>
        <dt>{{ 'receipt.receiptId' | translate }}</dt>
        <dd class="ltr-text">{{ receipt.receiptId }}</dd>
      </dl>

      <p class="amount ltr-text">{{ money(receipt.amountEgp) }} {{ 'common.egp' | translate }}</p>

      <p class="muted">{{ 'receipt.whatFor' | translate }}</p>
      <ul class="for">
        @for (line of lines(); track line) {
          <li dir="auto">{{ line }}</li>
        }
      </ul>

      @if (receipt.refundedEgp !== null) {
        <dl class="meta">
          <dt>{{ 'receipt.refunded' | translate }}</dt>
          <dd class="ltr-text">{{ money(receipt.refundedEgp) }} {{ 'common.egp' | translate }}</dd>
          <dt>{{ 'receipt.netPaid' | translate }}</dt>
          <dd class="ltr-text">{{ money(receipt.netPaidEgp ?? 0) }} {{ 'common.egp' | translate }}</dd>
        </dl>
      }
      @if (receipt.remainingEgp !== null) {
        <dl class="meta">
          <dt>{{ 'receipt.remaining' | translate }}</dt>
          <dd class="ltr-text">{{ money(receipt.remainingEgp) }} {{ 'common.egp' | translate }}</dd>
        </dl>
      }

      <p class="disclaimer" dir="rtl">{{ receipt.disclaimerAr }}</p>
      <p class="disclaimer" dir="ltr">{{ receipt.disclaimerEn }}</p>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" (click)="close()">{{ 'receipt.close' | translate }}</button>
      <button mat-flat-button type="button" (click)="print()">
        <span class="print-icon" aria-hidden="true">🖨</span>{{ 'receipt.print' | translate }}
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    .clinic {
      font-weight: 700;
      margin: 0 0 2px;
    }
    .muted {
      color: #555;
      margin: 0 0 2px;
      font-size: 13px;
    }
    .meta {
      display: grid;
      grid-template-columns: auto 1fr;
      gap: 4px 12px;
      margin: 14px 0;
      font-size: 14px;
    }
    .meta dt {
      color: #555;
    }
    .meta dd {
      margin: 0;
      font-weight: 600;
    }
    .amount {
      font-size: 24px;
      font-weight: 700;
      margin: 8px 0;
    }
    .for {
      margin: 4px 0 12px;
      padding-inline-start: 18px;
    }
    .disclaimer {
      color: #333;
      font-size: 13px;
      margin: 4px 0;
    }
  `,
})
export class PaymentReceiptSheet {
  protected readonly receipt = inject<PaymentReceipt>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject(MatDialogRef<PaymentReceiptSheet>);
  private readonly translate = inject(TranslateService);
  private readonly language = inject(LanguageService);
  private readonly toast = inject(ToastService);

  protected money = money;
  protected methodKey = methodKey;

  protected paidOn(): string {
    return formatReceiptDate(this.receipt.paidOn, this.language.language());
  }

  protected lines(): string[] {
    return forLines(this.receipt, this.language.language());
  }

  protected clinicName(): string {
    return this.language.language() === 'ar' ? this.receipt.clinicNameAr : this.receipt.clinicNameEn;
  }

  protected clinicAddress(): string {
    return this.language.language() === 'ar' ? this.receipt.clinicAddressAr : this.receipt.clinicAddressEn;
  }

  protected close(): void {
    this.dialogRef.close();
  }

  protected print(): void {
    const lang = this.language.language();
    const labels: ReceiptLabels = {
      title: this.translate.instant('receipt.title'),
      clinic: this.translate.instant('receipt.clinic'),
      patient: this.translate.instant('receipt.patient'),
      date: this.translate.instant('receipt.date'),
      amount: this.translate.instant('receipt.amount'),
      method: this.translate.instant('receipt.method'),
      methodName: this.translate.instant(methodKey(this.receipt.method)),
      whatFor: this.translate.instant('receipt.whatFor'),
      refunded: this.translate.instant('receipt.refunded'),
      netPaid: this.translate.instant('receipt.netPaid'),
      remaining: this.translate.instant('receipt.remaining'),
      receiptId: this.translate.instant('receipt.receiptId'),
      print: this.translate.instant('receipt.print'),
      close: this.translate.instant('receipt.close'),
      blocked: this.translate.instant('receipt.blocked'),
    };
    if (!printReceipt(receiptHtml(this.receipt, lang, labels))) {
      this.toast.error('receipt.blocked');
    }
  }
}
