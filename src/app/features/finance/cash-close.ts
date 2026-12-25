import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatProgressBar } from '@angular/material/progress-bar';
import { TranslatePipe } from '@ngx-translate/core';

import { CashCloseApi, CashCloseDay, CashCloseRecord } from '../../core/api/cash-close.api';
import { AuthService } from '../../core/auth/auth.service';
import { errorCode } from '../../core/http/error-codes';
import { ToastService } from '../../core/http/toast.service';
import { addDays } from '../../core/time/clinic-time';
import { ClinicTime } from '../../core/time/clinic-time.service';
import { egp, numOrNull } from '../../core/util/format';
import { MAX_COUNTED_CASH_LABEL, MAX_COUNTED_CASH_EGP, overLimit } from '../../core/validators/amount';
import { ConfirmDialog, ConfirmDialogData } from '../../shared/confirm-dialog';
import { DateField } from '../../shared/date-field';

/** How many days of closes the history shows, the picked day included. */
const HISTORY_DAYS = 30;

/**
 * F7.2: the day's cash box. What the system expected in the drawer, what the person closing counted, the difference, the
 * day's history, and a reopen the clinic admin can do with a reason.
 *
 * Money out is information, never subtracted: an expense has no payment method, so the system cannot know which drawer
 * it left (the backend's own rule, F7.1).
 */
@Component({
  selector: 'app-cash-close',
  imports: [
    DateField,
    FormsModule,
    MatButton,
    MatFormField,
    MatHint,
    MatLabel,
    MatInput,
    MatProgressBar,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <div class="page-title">
        <h1>{{ 'cashClose.title' | translate }}</h1>
      </div>
      <p class="muted intro">{{ 'cashClose.intro' | translate }}</p>

      <div class="filters">
        <app-date-field
          [label]="'cashClose.day' | translate"
          [ngModel]="date()"
          (ngModelChange)="pick($event)"
        />
      </div>

      @if (loading()) {
        <mat-progress-bar mode="indeterminate" />
      }

      @if (day(); as d) {
        <div class="panel box">
          <h2>{{ 'cashClose.expected' | translate }}</h2>
          <dl class="figures">
            <div>
              <dt>{{ 'cashClose.cashPayments' | translate }}</dt>
              <dd>{{ egp(d.figures.cashPaymentsEgp) }}</dd>
            </div>
            <div>
              <dt>{{ 'cashClose.planCash' | translate }}</dt>
              <dd>{{ egp(d.figures.planCashEgp) }}</dd>
            </div>
            <div>
              <dt>{{ 'cashClose.cashRefunds' | translate }}</dt>
              <dd>{{ d.figures.cashRefundsEgp > 0 ? '-' : '' }}{{ egp(d.figures.cashRefundsEgp) }}</dd>
            </div>
            <div class="total">
              <dt>{{ 'cashClose.expectedTotal' | translate }}</dt>
              <dd>{{ egp(d.figures.expectedCashEgp) }}</dd>
            </div>
          </dl>
          <p class="muted">
            {{ 'cashClose.notCounted' | translate }}: {{ 'cashClose.instaPay' | translate }}
            {{ egp(d.figures.instaPayEgp) }} · {{ 'cashClose.wallet' | translate }}
            {{ egp(d.figures.walletEgp) }}
          </p>
          <p class="muted">
            {{ 'cashClose.moneyOut' | translate }}: {{ egp(d.figures.moneyOutEgp) }}.
            {{ 'cashClose.moneyOutNote' | translate }}
          </p>
        </div>

        @if (alreadyClosed()) {
          <p class="already-closed">{{ 'cashClose.alreadyClosed' | translate }}</p>
        }

        @if (d.close; as close) {
          <div class="panel box">
            <h2>{{ 'cashClose.closed' | translate }}</h2>
            <dl class="figures">
              <div>
                <dt>{{ 'cashClose.counted' | translate }}</dt>
                <dd>{{ egp(close.countedCashEgp) }}</dd>
              </div>
              <div class="total">
                <dt>{{ 'cashClose.difference' | translate }}</dt>
                <dd [class.short]="close.differenceEgp < 0">
                  {{ close.differenceEgp > 0 ? '+' : '' }}{{ egp(close.differenceEgp) }}
                </dd>
              </div>
            </dl>
            <p class="muted">
              {{ differenceText(close) | translate }} {{ 'cashClose.closedBy' | translate }}
              {{ close.closedByName ?? '' }} · {{ closedAt(close) }}
            </p>
            @if (close.note) {
              <p class="muted">{{ close.note }}</p>
            }
            @if (close.changedAfterCloseEgp !== 0) {
              <p class="muted">
                {{ 'cashClose.changedAfterClose' | translate }}: {{ egp(close.changedAfterCloseEgp) }}.
                {{ 'cashClose.changedAfterCloseNote' | translate }}
              </p>
            }
            @if (isAdmin()) {
              <button mat-stroked-button type="button" (click)="reopen(close)">
                {{ 'cashClose.reopen' | translate }}
              </button>
            }
          </div>
        } @else {
          <div class="panel box">
            <h2>{{ 'cashClose.count' | translate }}</h2>
            <div class="filters">
              <mat-form-field appearance="outline" subscriptSizing="dynamic">
                <mat-label>{{ 'cashClose.counted' | translate }}</mat-label>
                <input matInput type="number" min="0" step="0.01" [(ngModel)]="counted" />
                @if (countedTooLarge()) {
                  <mat-hint class="amount-limit">{{ 'common.amountLimit' | translate: { amount: maxCountedCashLabel } }}</mat-hint>
                }
              </mat-form-field>
              <mat-form-field appearance="outline" subscriptSizing="dynamic" class="wide">
                <mat-label>{{ 'cashClose.note' | translate }}</mat-label>
                <input matInput [(ngModel)]="note" [maxlength]="500" />
              </mat-form-field>
            </div>
            <button
              mat-flat-button
              type="button"
              [disabled]="counted === null || countedTooLarge() || closing()"
              (click)="closeDay()"
            >
              {{ 'cashClose.closeDay' | translate }}
            </button>
          </div>
        }

        <div class="panel box">
          <h2>{{ 'cashClose.history' | translate }}</h2>
          @if (history().length === 0) {
            <p class="muted">{{ 'cashClose.noHistory' | translate }}</p>
          } @else {
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th scope="col">{{ 'cashClose.day' | translate }}</th>
                    <th scope="col">{{ 'cashClose.closedAt' | translate }}</th>
                    <th scope="col">{{ 'cashClose.counted' | translate }}</th>
                    <th scope="col">{{ 'cashClose.difference' | translate }}</th>
                    <th scope="col">{{ 'cashClose.closedBy' | translate }}</th>
                  </tr>
                </thead>
                <tbody>
                  @for (row of history(); track row.id) {
                    <tr [class.inactive]="row.superseded">
                      <td [attr.data-label]="'cashClose.day' | translate">
                        {{ time.keyLabel(row.businessDate) }}
                      </td>
                      <td [attr.data-label]="'cashClose.closedAt' | translate">
                        {{ closedAt(row) }}
                        @if (row.superseded) {
                          <span class="muted">· {{ 'cashClose.superseded' | translate }}</span>
                        }
                      </td>
                      <td class="num" [attr.data-label]="'cashClose.counted' | translate">
                        <span class="ltr-text">{{ egp(row.countedCashEgp) }}</span>
                      </td>
                      <td class="num" [attr.data-label]="'cashClose.difference' | translate">
                        <span class="ltr-text" [class.short]="row.differenceEgp < 0"
                          >{{ row.differenceEgp > 0 ? '+' : '' }}{{ egp(row.differenceEgp) }}</span
                        >
                      </td>
                      <td [attr.data-label]="'cashClose.closedBy' | translate">
                        {{ row.closedByName ?? '' }}
                        @if (row.reopenReason) {
                          <span class="muted">· {{ row.reopenReason }}</span>
                        }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </div>
      }
    </div>
  `,
  styles: `
    /* D5: an amount over the API's limit reads as a refusal under the field, not as a hint. */
    .amount-limit {
      color: var(--ml-noshow, #b3261e);
    }

    .box {
      padding: 20px;
      margin-block-end: 16px;
    }
    h2 {
      margin: 0 0 12px;
      font: var(--mat-sys-title-medium);
    }
    .figures {
      margin: 0 0 12px;
      max-inline-size: 420px;
    }
    .figures > div {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      padding-block: 4px;
    }
    .figures .total {
      border-block-start: 1px solid var(--mat-sys-outline-variant);
      font-weight: 600;
    }
    dd {
      margin: 0;
      direction: ltr;
      font-variant-numeric: tabular-nums;
    }
    .short {
      color: var(--mat-sys-error);
    }
  `,
})
export class CashClose {
  private readonly api = inject(CashCloseApi);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(ToastService);
  protected readonly time = inject(ClinicTime);

  protected readonly date = signal<string>(this.time.today());
  protected readonly day = signal<CashCloseDay | null>(null);
  /** The closes of the month up to the picked day, newest first, superseded ones included. */
  protected readonly history = signal<CashCloseRecord[]>([]);
  protected readonly loading = signal(false);
  protected readonly closing = signal(false);
  protected readonly alreadyClosed = signal(false);
  protected readonly isAdmin = this.auth.isClinicAdmin;

  protected counted: number | null = null;
  protected readonly maxCountedCashLabel = MAX_COUNTED_CASH_LABEL;

  /** D5: the counted cash has its own, larger limit; over it the API refuses the close. */
  protected countedTooLarge(): boolean {
    return overLimit(this.counted, MAX_COUNTED_CASH_EGP);
  }
  protected note = '';

  protected readonly egp = egp;

  constructor() {
    this.load();
  }

  protected pick(date: string): void {
    this.date.set(date);
    this.counted = null;
    this.note = '';
    this.alreadyClosed.set(false);
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.api.day(this.date()).subscribe({
      next: (day) => {
        this.day.set(day);
        this.loading.set(false);
      },
      error: (error) => {
        this.loading.set(false);
        this.toast.error(error);
      },
    });
    const date = this.date();
    this.api.history(addDays(date, 1 - HISTORY_DAYS), date).subscribe({
      // The day can be changed while the answer is on its way: only the last one asked for is shown.
      next: (rows) => {
        if (date === this.date()) this.history.set(rows);
      },
      error: () => {
        if (date === this.date()) this.history.set([]);
      },
    });
  }

  /** The day and the hour, clinic time: one day can be closed twice. */
  protected closedAt(close: CashCloseRecord): string {
    return `${this.time.date(close.closedAt)} ${this.time.time(close.closedAt)}`;
  }

  protected closeDay(): void {
    const counted = numOrNull(this.counted);
    if (counted === null || counted < 0 || this.closing()) return;
    this.closing.set(true);
    this.api.close({ businessDate: this.date(), countedCashEgp: counted, note: this.note || null }).subscribe({
      next: () => {
        this.closing.set(false);
        this.alreadyClosed.set(false);
        this.counted = null;
        this.note = '';
        this.toast.success('cashClose.closedToast');
        this.load();
      },
      error: (error) => {
        this.closing.set(false);
        // A second close of the same day is the one refusal this screen has words of its own for.
        if (errorCode(error) === 'INVALID_TRANSITION') {
          this.alreadyClosed.set(true);
          this.load();
          return;
        }
        this.toast.error(error);
      },
    });
  }

  protected reopen(close: CashCloseRecord): void {
    const data: ConfirmDialogData = {
      titleKey: 'cashClose.reopen',
      messageKey: 'cashClose.reopenMessage',
      // Isolated left-to-right: after Arabic words the minus would jump to the other side of the number.
      messageParams: { difference: `\u2066${egp(close.differenceEgp)}\u2069` },
      confirmKey: 'cashClose.reopen',
      destructive: true,
      reason: { labelKey: 'cashClose.reopenReason', required: true, maxLength: 500 },
    };
    this.dialog
      .open<ConfirmDialog, ConfirmDialogData, string | false | null>(ConfirmDialog, { data })
      .afterClosed()
      .subscribe((reason) => {
        if (!reason) return;
        this.api.reopen(close.id, reason).subscribe({
          next: () => {
            this.alreadyClosed.set(false);
            this.toast.success('cashClose.reopenedToast');
            this.load();
          },
          error: (error) => this.toast.error(error),
        });
      });
  }

  /** The difference in words: more in the drawer than expected, less, or exactly what was expected. */
  protected differenceText(close: CashCloseRecord): string {
    if (close.differenceEgp > 0) return 'cashClose.differenceOver';
    if (close.differenceEgp < 0) return 'cashClose.differenceShort';
    return 'cashClose.differenceEven';
  }
}
