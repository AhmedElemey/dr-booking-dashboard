import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatOption, MatSelect } from '@angular/material/select';
import { TranslatePipe } from '@ngx-translate/core';
import {
  catchError,
  defaultIfEmpty,
  filter,
  forkJoin,
  map,
  merge,
  of,
  Subject,
  switchMap,
  tap,
} from 'rxjs';

import { AuthService } from '../../core/auth/auth.service';
import { DoctorsApi } from '../../core/api/doctors.api';
import { Doctor } from '../../core/api/models';
import { PaymentsApi } from '../../core/api/payments.api';
import { PaymentReceiptSheet } from './payment-receipt-sheet';
import {
  DashboardPayment,
  DashboardPlanPayment,
  PatientBalance,
  PaymentRecordStatus,
} from '../../core/api/phase2.models';
import { FeaturesService } from '../../core/config/features.service';
import { ToastService } from '../../core/http/toast.service';
import { LanguageService } from '../../core/i18n/language.service';
import { localized } from '../../core/i18n/localized';
import { addDays } from '../../core/time/clinic-time';
import { ClinicTime } from '../../core/time/clinic-time.service';
import { egp } from '../../core/util/format';
import { ConfirmDialog, ConfirmDialogData } from '../../shared/confirm-dialog';
import { DateField } from '../../shared/date-field';
import {
  MarkPaidDialog,
  MarkPaidDialogData,
  MarkPaidDialogResult,
} from '../../shared/mark-paid-dialog';
import {
  PartialRefundDialog,
  PartialRefundDialogData,
  PartialRefundDialogResult,
} from '../../shared/partial-refund-dialog';

const STATUSES: PaymentRecordStatus[] = ['Pending', 'Paid', 'Failed', 'Refunded', 'Cancelled'];

/** The clinic's payments: what was collected in cash, with filters and refund. Not behind onlinePayments. */
@Component({
  selector: 'app-payments',
  imports: [
    DateField,
    FormsModule,
    MatButton,
    MatCheckbox,
    MatFormField,
    MatInput,
    MatLabel,
    MatSelect,
    MatOption,
    MatIcon,
    MatProgressBar,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <div class="page-title">
        <h1>{{ 'payments.title' | translate }}</h1>
        <span class="grow"></span>
        <div class="views">
          <button
            mat-stroked-button
            type="button"
            [class.active]="view() === 'payments'"
            (click)="view.set('payments')"
          >
            {{ 'payments.view.payments' | translate }}
          </button>
          <button
            mat-stroked-button
            type="button"
            [class.active]="view() === 'balances'"
            (click)="view.set('balances')"
          >
            {{ 'payments.view.owing' | translate }}
          </button>
        </div>
      </div>

      @if (view() === 'payments') {
        <div class="filters">
          <app-date-field
            [label]="'payments.from' | translate"
            subscriptSizing="dynamic"
            [ngModel]="from()"
            (ngModelChange)="from.set($event)"
          />
          <app-date-field
            [label]="'payments.to' | translate"
            subscriptSizing="dynamic"
            [ngModel]="to()"
            (ngModelChange)="to.set($event)"
          />
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ 'agenda.status' | translate }}</mat-label>
            <mat-select [value]="status()" (selectionChange)="status.set($event.value)">
              <mat-option value="">{{ 'common.all' | translate }}</mat-option>
              @for (s of statuses; track s) {
                <mat-option [value]="s">{{ 'payments.status.' + s | translate }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
          @if (doctors().length > 1) {
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>{{ 'agenda.doctor' | translate }}</mat-label>
              <mat-select [value]="doctorId()" (selectionChange)="doctorId.set($event.value)">
                <mat-option value="">{{ 'common.all' | translate }}</mat-option>
                @for (d of doctors(); track d.id) {
                  <mat-option [value]="d.id">{{ doctorName(d) }}</mat-option>
                }
              </mat-select>
            </mat-form-field>
          }
          <span class="grow"></span>
          @if (!loadFailed()) {
            <p class="total">
              {{ 'payments.collected' | translate }}:
              <strong class="num">{{ collected() }} {{ 'common.egp' | translate }}</strong>
            </p>
          }
        </div>

        <section class="panel">
          @if (loading()) {
            <mat-progress-bar mode="indeterminate" />
          }
          @if (loadFailed() && !loading()) {
            <p class="empty-state">{{ 'payments.loadFailed' | translate }}</p>
          } @else if (listRows().length === 0 && !loading()) {
            <p class="empty-state">{{ 'payments.empty' | translate }}</p>
          } @else {
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th scope="col">{{ 'payments.col.date' | translate }}</th>
                    <th scope="col">{{ 'payments.col.patient' | translate }}</th>
                    <th scope="col">{{ 'agenda.col.doctor' | translate }}</th>
                    <th scope="col">{{ 'payments.col.method' | translate }}</th>
                    <th scope="col">{{ 'payments.col.amount' | translate }}</th>
                    <th scope="col">{{ 'agenda.col.status' | translate }}</th>
                    <th scope="col">
                      <span class="sr-only">{{ 'common.actions' | translate }}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  @for (row of listRows(); track row.kind + row.payment.id) {
                    <tr>
                      <td [attr.data-label]="'payments.col.date' | translate">
                        @if (row.kind === 'visit') {
                          {{ clinicTime.date(row.payment.paidAt || row.payment.createdAt) }}
                          <span class="ltr-text muted">{{
                            clinicTime.time(row.payment.paidAt || row.payment.createdAt)
                          }}</span>
                        } @else {
                          {{ clinicTime.keyLabel(row.payment.paidOn, 'd LLL yyyy') }}
                        }
                      </td>
                      <td [attr.data-label]="'payments.col.patient' | translate">
                        @if (row.kind === 'visit') {
                          <span dir="auto">{{ row.payment.patient?.fullName || '-' }}</span>
                        } @else {
                          <span dir="auto">{{ row.payment.patientName || '-' }}</span>
                          <span class="muted plan-detail" dir="auto">
                            {{ 'payments.planInstallmentLabel' | translate }}:
                            {{ row.payment.planTitle }} · #{{ row.payment.installmentNumber }}
                          </span>
                        }
                      </td>
                      <td [attr.data-label]="'agenda.col.doctor' | translate">
                        <span dir="auto">
                          @if (row.kind === 'visit') {
                            {{ row.payment.doctor?.name || ('payments.noDoctor' | translate) }}
                          } @else {
                            {{ row.payment.doctor?.name || ('payments.noDoctor' | translate) }}
                          }
                        </span>
                      </td>
                      <td [attr.data-label]="'payments.col.method' | translate">
                        @if (row.kind === 'visit') {
                          {{ 'payments.method.' + row.payment.method | translate }}
                          @if (row.payment.transactionRef) {
                            <span class="ltr-text muted">{{ row.payment.transactionRef }}</span>
                          }
                        } @else {
                          {{ 'payments.method.' + row.payment.method | translate }}
                          @if (row.payment.referenceNumber) {
                            <span class="ltr-text muted">{{ row.payment.referenceNumber }}</span>
                          }
                        }
                      </td>
                      <td class="num" [attr.data-label]="'payments.col.amount' | translate">
                        {{ amount(row.payment.amountEgp) }} {{ 'common.egp' | translate }}
                        @if (row.kind === 'visit' && isPartlyRefunded(row.payment)) {
                          <span class="muted partial">
                            {{
                              'payments.partiallyRefunded'
                                | translate
                                  : {
                                      refunded: amount(refundedOf(row.payment)),
                                      total: amount(row.payment.amountEgp),
                                    }
                            }}
                          </span>
                        }
                      </td>
                      <td [attr.data-label]="'agenda.col.status' | translate">
                        @if (row.kind === 'visit') {
                          <span class="pill" [class]="'pill ' + tone(row.payment.status)">{{
                            'payments.status.' + row.payment.status | translate
                          }}</span>
                        } @else {
                          <span class="pill" [class]="'pill ' + tone(row.payment.status)">
                            {{
                              (row.payment.status === 'Recorded'
                                ? 'payments.status.Paid'
                                : 'payments.status.Cancelled'
                              ) | translate
                            }}
                          </span>
                        }
                      </td>
                      <td class="end">
                        @if (row.kind === 'visit') {
                          @if (paymentReceiptsEnabled() && receiptable(row.payment.status)) {
                            <button
                              mat-stroked-button
                              type="button"
                              [disabled]="busyId() === row.payment.id"
                              (click)="openReceipt(row.payment)"
                            >
                              <mat-icon>receipt_long</mat-icon>{{ 'receipt.action' | translate }}
                            </button>
                          }
                          @if (row.payment.status === 'Paid' && canRefund()) {
                            <button
                              mat-stroked-button
                              type="button"
                              [disabled]="busyId() === row.payment.id"
                              (click)="correctMethod(row.payment)"
                            >
                              <mat-icon>edit</mat-icon>{{ 'payments.correct' | translate }}
                            </button>
                            @if (partialRefundEnabled()) {
                              <button
                                mat-stroked-button
                                type="button"
                                class="danger-outline"
                                [disabled]="
                                  busyId() === row.payment.id ||
                                  refundedOf(row.payment) >= row.payment.amountEgp
                                "
                                (click)="partialRefund(row.payment)"
                              >
                                <mat-icon>exposure_minus_2</mat-icon
                                >{{ 'payments.partialRefund' | translate }}
                              </button>
                            }
                            <button
                              mat-stroked-button
                              type="button"
                              class="danger-outline"
                              [disabled]="busyId() === row.payment.id"
                              (click)="refund(row.payment)"
                            >
                              <mat-icon>undo</mat-icon>{{ 'payments.refund' | translate }}
                            </button>
                          }
                        } @else if (paymentReceiptsEnabled() && row.payment.status === 'Recorded') {
                          <button
                            mat-stroked-button
                            type="button"
                            [disabled]="busyId() === row.payment.id"
                            (click)="openReceipt(row.payment)"
                          >
                            <mat-icon>receipt_long</mat-icon>{{ 'receipt.action' | translate }}
                          </button>
                        }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </section>
      } @else {
        <div class="filters">
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ 'payments.balances.search' | translate }}</mat-label>
            <input matInput [ngModel]="search()" (ngModelChange)="search.set($event)" />
          </mat-form-field>
          <mat-checkbox [ngModel]="onlyOwing()" (ngModelChange)="onlyOwing.set($event)">
            {{ 'payments.balances.onlyOwing' | translate }}
          </mat-checkbox>
          <span class="grow"></span>
        </div>

        <section class="panel">
          @if (loadingBalances()) {
            <mat-progress-bar mode="indeterminate" />
          }
          @if (balances().length === 0 && !loadingBalances()) {
            <p class="empty-state">{{ 'payments.balances.empty' | translate }}</p>
          } @else {
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th scope="col">{{ 'payments.col.patient' | translate }}</th>
                    <th scope="col">{{ 'payments.col.phone' | translate }}</th>
                    <th scope="col">{{ 'payments.balances.total' | translate }}</th>
                    <th scope="col">{{ 'payments.balances.paid' | translate }}</th>
                    <th scope="col">{{ 'payments.balances.remaining' | translate }}</th>
                  </tr>
                </thead>
                <tbody>
                  @for (b of balances(); track b.userId) {
                    <tr>
                      <td [attr.data-label]="'payments.col.patient' | translate">
                        <span dir="auto">{{ b.fullName || '-' }}</span>
                      </td>
                      <td [attr.data-label]="'payments.col.phone' | translate">
                        <span class="ltr-text">{{ b.phone }}</span>
                      </td>
                      <td class="num" [attr.data-label]="'payments.balances.total' | translate">
                        {{ amount(b.totalEgp) }}
                      </td>
                      <td class="num" [attr.data-label]="'payments.balances.paid' | translate">
                        {{ amount(b.paidEgp) }}
                      </td>
                      <td class="num" [attr.data-label]="'payments.balances.remaining' | translate">
                        <strong>{{ amount(b.remainingEgp) }}</strong>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </section>
      }
    </div>
  `,
  styles: `
    .grow {
      flex: 1;
    }
    .total {
      margin: 0;
    }
    .views {
      display: flex;
      gap: 8px;
    }
    .views .active {
      --mat-button-outlined-label-text-color: #0e9f9a;
    }
    .partial,
    .plan-detail {
      display: block;
      font-size: 12px;
    }
    .danger-outline {
      --mat-button-outlined-label-text-color: #b3261e;
      --mat-button-outlined-outline-color: #b3261e;
    }
  `,
})
export class Payments {
  private readonly api = inject(PaymentsApi);
  private readonly doctorsApi = inject(DoctorsApi);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(ToastService);
  private readonly languages = inject(LanguageService);
  protected readonly clinicTime = inject(ClinicTime);

  private readonly auth = inject(AuthService);
  private readonly features = inject(FeaturesService);
  /** A refund is the clinic admin's call: the API answers 403 to reception and to the visit's own doctor. The
   *  admin flag is the membership's, so a doctor who owns the clinic is an admin here too (#80). */
  protected readonly canRefund = computed(() => this.auth.isClinicAdmin());

  /** The clinic's partial refund switch, which the console opens: while it is off the API answers FEATURE_DISABLED. */
  protected readonly partialRefundEnabled = computed(
    () => this.features.features()['partialRefund'] === true,
  );

  /** The clinic's receipt switch, which the console opens: while it is off the API answers FEATURE_DISABLED (F5.1). */
  protected readonly paymentReceiptsEnabled = computed(
    () => this.features.features()['paymentReceipts'] === true,
  );

  /**
   * The statuses a receipt exists for, the same set the API answers for: money that was taken. A pending, failed or
   * cancelled payment prints nothing, so the button is not offered for one.
   */
  private static readonly receiptStatuses: readonly string[] = ['Paid', 'Refunded', 'Refunding'];

  protected receiptable(status: string): boolean {
    return Payments.receiptStatuses.includes(status);
  }

  protected readonly statuses = STATUSES;
  protected readonly doctors = signal<Doctor[]>([]);
  protected readonly from = signal(addDays(this.clinicTime.today(), -29));
  protected readonly to = signal(this.clinicTime.today());
  protected readonly status = signal<PaymentRecordStatus | ''>('');
  protected readonly doctorId = signal('');
  protected readonly payments = signal<DashboardPayment[]>([]);
  protected readonly planPayments = signal<DashboardPlanPayment[]>([]);
  protected readonly loadFailed = signal(false);
  private readonly refreshPayments$ = new Subject<void>();
  protected readonly visiblePlanPayments = computed(() => {
    const selected = this.status();
    if (!selected) return this.planPayments();
    return selected === 'Paid'
      ? this.planPayments().filter((payment) => payment.status === 'Recorded')
      : [];
  });
  protected readonly listRows = computed(() => {
    const rows: (
      | {
          kind: 'visit';
          payment: DashboardPayment;
          day: string;
        }
      | {
          kind: 'plan';
          payment: DashboardPlanPayment;
          day: string;
        }
    )[] = [
      ...this.payments().map((payment) => ({
        kind: 'visit' as const,
        payment,
        day: this.clinicTime.dateKey(payment.paidAt || payment.createdAt),
      })),
      ...this.visiblePlanPayments().map((payment) => ({
        kind: 'plan' as const,
        payment,
        day: payment.paidOn,
      })),
    ];
    return rows.sort((a, b) => b.day.localeCompare(a.day));
  });
  protected readonly view = signal<'payments' | 'balances'>('payments');
  protected readonly balances = signal<PatientBalance[]>([]);
  protected readonly onlyOwing = signal(true);
  protected readonly search = signal('');
  protected readonly loadingBalances = signal(false);
  protected readonly loading = signal(false);
  protected readonly busyId = signal<string | null>(null);

  /**
   * What this list actually collected: a payment that still stands, less whatever of it was given back. A refunded
   * payment is not in the list's money at all, and a part refund only counts what the clinic kept
   * (Ahmed, Dec 22, 2026).
   */
  protected readonly collected = computed(() =>
    egp(
      this.payments()
        .filter((p) => p.status === 'Paid')
        .reduce((sum, p) => sum + p.amountEgp - this.refundedOf(p), 0) +
        this.visiblePlanPayments()
          .filter((p) => p.status === 'Recorded')
          .reduce((sum, p) => sum + p.amountEgp, 0),
    ),
  );

  constructor() {
    this.doctorsApi.list().subscribe((d) => this.doctors.set(d));
    const query$ = toObservable(
      computed(() => ({
        from: this.from(),
        to: this.to(),
        status: this.status(),
        doctorId: this.doctorId(),
      })),
    );
    merge(
      query$,
      this.refreshPayments$.pipe(
        map(() => ({
          from: this.from(),
          to: this.to(),
          status: this.status(),
          doctorId: this.doctorId(),
        })),
      ),
    )
      .pipe(
        switchMap((query) =>
          of(query).pipe(
            filter((q) => !!q.from && !!q.to),
            tap(() => {
              this.loading.set(true);
              this.loadFailed.set(false);
            }),
            switchMap((validQuery) =>
              forkJoin({
                visits: this.api.list(validQuery),
                plan: this.api.planPayments({
                  from: validQuery.from,
                  to: validQuery.to,
                  doctorId: validQuery.doctorId,
                }),
              }).pipe(catchError(() => of(null))),
            ),
            defaultIfEmpty(undefined),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((result) => {
        if (result === undefined) {
          this.loading.set(false);
          return;
        }
        if (result === null) {
          // The two ledgers are one view: never leave a partial list or total on screen.
          this.payments.set([]);
          this.planPayments.set([]);
          this.loadFailed.set(true);
        } else {
          this.payments.set(result.visits.items);
          this.planPayments.set(result.plan);
        }
        this.loading.set(false);
      });
    effect(() => {
      const query = { search: this.search(), onlyOwing: this.onlyOwing() };
      if (this.view() === 'balances') this.loadBalances(query);
    });
  }

  private loadBalances(query = { search: this.search(), onlyOwing: this.onlyOwing() }): void {
    this.loadingBalances.set(true);
    this.api.balances(query).subscribe({
      next: (rows) => {
        this.balances.set(rows);
        this.loadingBalances.set(false);
      },
      error: () => this.loadingBalances.set(false),
    });
  }

  /** Correcting which way a recorded payment came in is the clinic admin's call, and it is audited. */
  /**
   * The receipt for one payment, on the screen and on paper from the same answer: the desk payment or the plan
   * installment payment, whichever this row is (F5.2, Dec 22, 2026).
   */
  protected openReceipt(payment: DashboardPayment | DashboardPlanPayment): void {
    this.busyId.set(payment.id);
    this.api.receipt(payment.id).subscribe({
      next: (receipt) => {
        this.busyId.set(null);
        this.dialog.open(PaymentReceiptSheet, { data: receipt, width: '520px', maxWidth: '95vw' });
      },
      error: () => this.busyId.set(null),
    });
  }

  protected correctMethod(payment: DashboardPayment): void {
    this.dialog
      .open<MarkPaidDialog, MarkPaidDialogData, MarkPaidDialogResult | null>(MarkPaidDialog, {
        data: { correct: true, method: payment.method, transactionRef: payment.transactionRef },
      })
      .afterClosed()
      .pipe(
        filter((answer): answer is MarkPaidDialogResult => answer !== null && answer !== undefined),
        switchMap((answer) => {
          this.busyId.set(payment.id);
          return this.api.changeMethod(payment.id, answer);
        }),
      )
      .subscribe({
        next: () => {
          this.busyId.set(null);
          this.toast.success('payments.corrected');
          this.load();
        },
        error: () => {
          this.busyId.set(null);
          this.load();
        },
      });
  }

  private load(): void {
    this.refreshPayments$.next();
  }

  protected amount(value: number): string {
    return egp(value);
  }

  protected doctorName(d: Doctor): string {
    return localized(this.languages.language(), d.nameAr, d.nameEn);
  }

  protected tone(status: PaymentRecordStatus | 'Recorded'): string {
    return {
      Paid: 'ok',
      Pending: 'info',
      Failed: 'bad',
      Refunded: 'warn',
      Cancelled: '',
      Recorded: 'ok',
    }[status];
  }

  /** What has already gone back of this payment, whatever its status. */
  protected refundedOf(payment: DashboardPayment): number {
    return payment.refundedEgp ?? 0;
  }

  /**
   * A refund that left part of the money on the payment. When the whole amount went back the status already says
   * Refunded, and "partly refunded 250 of 250" under it reads as if something were still owed.
   */
  protected isPartlyRefunded(payment: DashboardPayment): boolean {
    const refunded = this.refundedOf(payment);
    return refunded > 0 && refunded < payment.amountEgp;
  }

  /**
   * Part of a desk payment going back: the amount (at most what is left) and the reason, which is required. The payment
   * stays paid, the visit stays paid, and the report counts the money on the day it went back.
   */
  protected partialRefund(payment: DashboardPayment): void {
    const remaining = payment.remainingEgp ?? payment.amountEgp - this.refundedOf(payment);
    this.dialog
      .open<PartialRefundDialog, PartialRefundDialogData, PartialRefundDialogResult | null>(
        PartialRefundDialog,
        {
          data: {
            patientName: payment.patient?.fullName ?? '',
            amountEgp: payment.amountEgp,
            refundedEgp: this.refundedOf(payment),
            remainingEgp: remaining,
          },
        },
      )
      .afterClosed()
      .pipe(
        filter(
          (answer): answer is PartialRefundDialogResult => answer !== null && answer !== undefined,
        ),
        switchMap((answer) => {
          this.busyId.set(payment.id);
          return this.api.partialRefund(payment.id, {
            amountEgp: answer.amountEgp,
            reason: answer.reason,
            appointmentId: payment.appointmentId ?? null,
          });
        }),
      )
      .subscribe({
        next: () => {
          this.busyId.set(null);
          this.toast.success('payments.partialRefunded');
          this.load();
        },
        error: () => {
          this.busyId.set(null);
          this.load();
        },
      });
  }

  /** A cash refund is logged with the person and the reason, so the reason is asked for and required. */
  protected refund(payment: DashboardPayment): void {
    this.dialog
      .open<ConfirmDialog, ConfirmDialogData, boolean | string>(ConfirmDialog, {
        data: {
          titleKey: 'payments.refundTitle',
          messageKey: 'payments.refundMessage',
          messageParams: { amount: egp(payment.amountEgp), name: payment.patient?.fullName ?? '' },
          confirmKey: 'payments.refund',
          destructive: true,
          reason: { labelKey: 'drawer.refundReason', required: true },
        },
      })
      .afterClosed()
      .pipe(
        filter(
          (reason): reason is string => typeof reason === 'string' && reason.trim().length > 0,
        ),
        switchMap((reason) => {
          this.busyId.set(payment.id);
          return this.api.refund(payment.id, reason.trim());
        }),
      )
      .subscribe({
        next: () => {
          this.busyId.set(null);
          this.toast.success('payments.refunded');
          this.load();
        },
        error: () => {
          this.busyId.set(null);
          this.load();
        },
      });
  }
}
