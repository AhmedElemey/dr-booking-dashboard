import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatOption, MatSelect } from '@angular/material/select';
import { MatProgressBar } from '@angular/material/progress-bar';
import { TranslatePipe } from '@ngx-translate/core';

import { PayslipsApi } from '../../core/api/payslips.api';
import {
  Payslip,
  PayslipLine,
  PayslipLineKind,
  PayslipPaymentMethod,
  PayslipSuggestion,
} from '../../core/api/payroll.models';
import { StaffMember } from '../../core/api/team.models';
import { TeamApi } from '../../core/api/team.api';
import { isForbidden } from '../../core/http/error-codes';
import { ToastService } from '../../core/http/toast.service';
import { ClinicTime } from '../../core/time/clinic-time.service';
import { egp, numOrNull } from '../../core/util/format';
import { MAX_AMOUNT_LABEL, overLimit } from '../../core/validators/amount';
import { DateField } from '../../shared/date-field';

/**
 * teamManagement: the clinic's payroll. One payslip per person per month: open the month, add the bonuses and deductions
 * with their reasons, close it (the advance instalment is taken then), mark it paid, and print it. Clinic admin only,
 * and the backend enforces the same. Nothing is paid from here and nothing is sent anywhere.
 */
@Component({
  selector: 'app-payroll',
  imports: [
    DateField,
    FormsModule,
    MatButton,
    MatFormField,
    MatHint,
    MatLabel,
    MatInput,
    MatOption,
    MatProgressBar,
    MatSelect,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <div class="page-title">
        <h1>{{ 'payroll.title' | translate }}</h1>
      </div>
      <p class="muted intro">{{ 'payroll.intro' | translate }}</p>

      <div class="filters">
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>{{ 'payroll.person' | translate }}</mat-label>
          <mat-select
            [value]="staffMemberId()"
            (selectionChange)="staffMemberId.set($event.value); load()"
          >
            <mat-option [value]="null">{{ 'payroll.everyone' | translate }}</mat-option>
            @for (member of staff(); track member.id) {
              <mat-option [value]="member.id">{{ member.fullName }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>{{ 'payroll.status' | translate }}</mat-label>
          <mat-select [value]="status()" (selectionChange)="status.set($event.value); load()">
            <mat-option [value]="null">{{ 'payroll.allStatuses' | translate }}</mat-option>
            <mat-option value="Draft">{{ 'payroll.statusDraft' | translate }}</mat-option>
            <mat-option value="Finalized">{{ 'payroll.statusFinalized' | translate }}</mat-option>
            <mat-option value="Paid">{{ 'payroll.statusPaid' | translate }}</mat-option>
          </mat-select>
        </mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>{{ 'payroll.year' | translate }}</mat-label>
          <mat-select [value]="year()" (selectionChange)="year.set($event.value); load()">
            <mat-option [value]="null">{{ 'payroll.everyMonth' | translate }}</mat-option>
            @for (option of years(); track option) {
              <mat-option [value]="option">{{ option }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>{{ 'payroll.month' | translate }}</mat-label>
          <mat-select [value]="month()" (selectionChange)="month.set($event.value); load()">
            <mat-option [value]="null">{{ 'payroll.everyMonth' | translate }}</mat-option>
            @for (option of months(); track option.value) {
              <mat-option [value]="option.value">{{ option.label }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
      </div>

      <section class="panel">
        @if (loading()) {
          <mat-progress-bar mode="indeterminate" />
        }
        @if (denied()) {
          <p class="empty-state" role="alert">{{ 'common.unauthorized' | translate }}</p>
        } @else if (rows().length === 0 && !loading()) {
          <p class="empty-state">{{ 'payroll.empty' | translate }}</p>
        } @else {
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th scope="col">{{ 'payroll.month' | translate }}</th>
                  <th scope="col">{{ 'payroll.person' | translate }}</th>
                  <th scope="col">{{ 'payroll.base' | translate }}</th>
                  <th scope="col">{{ 'payroll.bonuses' | translate }}</th>
                  <th scope="col">{{ 'payroll.deductions' | translate }}</th>
                  <th scope="col">{{ 'payroll.instalment' | translate }}</th>
                  <th scope="col">{{ 'payroll.net' | translate }}</th>
                  <th scope="col">{{ 'payroll.status' | translate }}</th>
                  <th scope="col">{{ 'payroll.paidOn' | translate }}</th>
                  <th scope="col">
                    <span class="sr-only">{{ 'common.actions' | translate }}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                @for (row of rows(); track row.id) {
                  <tr>
                    <td [attr.data-label]="'payroll.month' | translate">{{ monthLabel(row.periodYear, row.periodMonth) }}</td>
                    <td [attr.data-label]="'payroll.person' | translate">{{ row.staffName }}</td>
                    <td [attr.data-label]="'payroll.base' | translate">{{ egp(row.baseSalaryEgp) }}</td>
                    <td [attr.data-label]="'payroll.bonuses' | translate">{{ egp(row.bonusEgp) }}</td>
                    <td [attr.data-label]="'payroll.deductions' | translate">{{ egp(row.deductionEgp) }}</td>
                    <td [attr.data-label]="'payroll.instalment' | translate">{{ egp(row.advanceInstalmentEgp) }}</td>
                    <td [attr.data-label]="'payroll.net' | translate">{{ egp(row.netEgp) }} {{ 'common.egp' | translate }}</td>
                    <td [attr.data-label]="'payroll.status' | translate">{{ 'payroll.status' + row.status | translate }}</td>
                    <td [attr.data-label]="'payroll.paidOn' | translate">{{ row.paidOn ? time.keyLabel(row.paidOn, 'dd/MM/yyyy') : '-' }}</td>
                    <td class="row-actions">
                      <button mat-button type="button" (click)="open(row)">
                        {{ 'payroll.openPayslip' | translate }}
                      </button>
                      <button mat-button type="button" (click)="print(row)">
                        {{ 'payroll.print' | translate }}
                      </button>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <p class="muted">{{ 'payroll.total' | translate }}: {{ total() }}</p>
        }
      </section>

      @if (selected(); as slip) {
        <section class="panel">
          <h2>{{ slip.staffName }} — {{ monthLabel(slip.periodYear, slip.periodMonth) }}</h2>
          <p class="muted">
            {{ 'payroll.jobTitle' | translate }}: {{ slip.jobTitle }} —
            {{ 'payroll.status' + slip.status | translate }}
            @if (slip.paidOn) {
              <span>
                — {{ 'payroll.paidOn' | translate }}:
                {{ time.keyLabel(slip.paidOn, 'dd/MM/yyyy') }} ({{
                  'payroll.method' + slip.paymentMethod | translate
                }})</span
              >
            }
          </p>

          <div class="tiles">
            <div class="tile">
              <span class="tile-label">{{ 'payroll.base' | translate }}</span>
              <span class="tile-value">{{ egp(slip.baseSalaryEgp) }}</span>
            </div>
            <div class="tile">
              <span class="tile-label">{{ 'payroll.bonuses' | translate }}</span>
              <span class="tile-value">{{ egp(slip.bonusEgp) }}</span>
            </div>
            <div class="tile">
              <span class="tile-label">{{ 'payroll.deductions' | translate }}</span>
              <span class="tile-value">{{ egp(slip.deductionEgp) }}</span>
            </div>
            <div class="tile">
              <span class="tile-label">{{ 'payroll.instalment' | translate }}</span>
              <span class="tile-value">{{ egp(slip.advanceInstalmentEgp) }}</span>
            </div>
            <div class="tile total">
              <span class="tile-label">{{ 'payroll.net' | translate }}</span>
              <span class="tile-value">{{ egp(slip.netEgp) }} {{ 'common.egp' | translate }}</span>
            </div>
          </div>

          @if (suggestion(); as hint) {
            <p class="muted">
              {{
                'payroll.suggestion'
                  | translate
                    : {
                        scheduled: hint.scheduledDays,
                        absent: hint.absentDays,
                        late: hint.lateMinutes,
                        deduction: egp(hint.suggestedDeductionEgp),
                        outstanding: egp(hint.outstandingAdvanceEgp),
                      }
              }}
            </p>
            @if (hintNoteKey(hint); as key) {
              <p class="muted">{{ key | translate }}</p>
            } @else if (hint.note) {
              <p class="muted">{{ hint.note }}</p>
            }
          }

          @if (slip.lines.length > 0) {
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th scope="col">{{ 'payroll.kind' | translate }}</th>
                    <th scope="col">{{ 'payroll.amount' | translate }}</th>
                    <th scope="col">{{ 'payroll.reason' | translate }}</th>
                    <th scope="col">
                      <span class="sr-only">{{ 'common.actions' | translate }}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  @for (line of slip.lines; track line.id) {
                    <tr>
                      <td [attr.data-label]="'payroll.kind' | translate">{{ 'payroll.line' + line.kind | translate }}</td>
                      <td [attr.data-label]="'payroll.amount' | translate">{{ egp(line.amountEgp) }} {{ 'common.egp' | translate }}</td>
                      <td [attr.data-label]="'payroll.reason' | translate">
                        {{ line.reason }}
                        @if (line.cancelledReason) {
                          <span class="muted">
                            — {{ 'payroll.lineCancelled' | translate }}:
                            {{ line.cancelledReason }}</span
                          >
                        }
                      </td>
                      <td class="row-actions">
                        @if (slip.status === 'Draft' && !line.cancelledAt) {
                          <button mat-button type="button" (click)="openLineCancel(line)">
                            {{ 'payroll.cancelLine' | translate }}
                          </button>
                        }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }

          @if (slip.status === 'Draft') {
            <h3>{{ 'payroll.addLineTitle' | translate }}</h3>
            <div class="filters">
              <mat-form-field appearance="outline" subscriptSizing="dynamic">
                <mat-label>{{ 'payroll.kind' | translate }}</mat-label>
                <mat-select
                  [value]="lineDraft().kind"
                  (selectionChange)="patchLine({ kind: $event.value })"
                >
                  <mat-option value="Bonus">{{ 'payroll.lineBonus' | translate }}</mat-option>
                  <mat-option value="Deduction">{{
                    'payroll.lineDeduction' | translate
                  }}</mat-option>
                </mat-select>
              </mat-form-field>
              <mat-form-field appearance="outline" subscriptSizing="dynamic">
                <mat-label>{{ 'payroll.amount' | translate }}</mat-label>
                <input
                  matInput
                  type="number"
                  min="0"
                  step="0.01"
                  [ngModel]="lineDraft().amount"
                  (ngModelChange)="patchLine({ amount: numOrNull($event) })"
                />
                @if (lineTooLarge()) {
                  <mat-hint class="amount-limit">{{ 'common.amountLimit' | translate: { amount: maxAmountLabel } }}</mat-hint>
                }
              </mat-form-field>
              <mat-form-field appearance="outline" subscriptSizing="dynamic" class="note">
                <mat-label>{{ 'payroll.reason' | translate }}</mat-label>
                <input
                  matInput
                  [ngModel]="lineDraft().reason"
                  (ngModelChange)="patchLine({ reason: $event })"
                />
              </mat-form-field>
            </div>
            <div class="row-actions">
              <button mat-flat-button type="button" [disabled]="!canAddLine()" (click)="addLine()">
                {{ 'payroll.addLine' | translate }}
              </button>
            </div>

            <h3>{{ 'payroll.notes' | translate }}</h3>
            <div class="filters">
              <mat-form-field appearance="outline" subscriptSizing="dynamic" class="note">
                <mat-label>{{ 'payroll.notes' | translate }}</mat-label>
                <input matInput [ngModel]="notes()" (ngModelChange)="notes.set($event)" />
              </mat-form-field>
            </div>
            <div class="row-actions">
              <button mat-button type="button" (click)="saveNotes()">
                {{ 'payroll.saveNotes' | translate }}
              </button>
            </div>

            <h3>{{ 'payroll.finalizeTitle' | translate }}</h3>
            <p class="muted">{{ 'payroll.finalizeHint' | translate }}</p>
            <p class="muted">{{ 'payroll.oldestFirst' | translate }}</p>
            <div class="filters">
              <mat-form-field appearance="outline" subscriptSizing="dynamic">
                <mat-label>{{ 'payroll.instalment' | translate }}</mat-label>
                <input
                  matInput
                  type="number"
                  min="0"
                  step="0.01"
                  [ngModel]="instalment()"
                  (ngModelChange)="instalment.set(numOrNull($event))"
                />
              </mat-form-field>
            </div>
            <div class="row-actions">
              <button mat-flat-button type="button" (click)="finalize()">
                {{ 'payroll.finalize' | translate }}
              </button>
            </div>
          }

          @if (slip.status === 'Finalized') {
            <h3>{{ 'payroll.markPaidTitle' | translate }}</h3>
            <p class="muted">{{ 'payroll.markPaidHint' | translate }}</p>
            <div class="filters">
              <app-date-field
                [label]="'payroll.paidOn' | translate"
                [ngModel]="paidOn()"
                (ngModelChange)="paidOn.set($event)"
              />
              <mat-form-field appearance="outline" subscriptSizing="dynamic">
                <mat-label>{{ 'payroll.method' | translate }}</mat-label>
                <mat-select [value]="method()" (selectionChange)="method.set($event.value)">
                  <mat-option value="Cash">{{ 'payroll.methodCash' | translate }}</mat-option>
                  <mat-option value="Transfer">{{
                    'payroll.methodTransfer' | translate
                  }}</mat-option>
                </mat-select>
              </mat-form-field>
            </div>
            <div class="row-actions">
              <button
                mat-flat-button
                type="button"
                [disabled]="paidOn() === ''"
                (click)="markPaid()"
              >
                {{ 'payroll.markPaid' | translate }}
              </button>
            </div>
          }

          @if (slip.status === 'Finalized' || slip.status === 'Paid') {
            <h3>{{ 'payroll.reopenTitle' | translate }}</h3>
            <p class="muted">{{ 'payroll.reopenHint' | translate }}</p>
            <div class="filters">
              <mat-form-field appearance="outline" subscriptSizing="dynamic" class="note">
                <mat-label>{{ 'payroll.reopenReason' | translate }}</mat-label>
                <input
                  matInput
                  [ngModel]="reopenReason()"
                  (ngModelChange)="reopenReason.set($event)"
                />
              </mat-form-field>
            </div>
            <div class="row-actions">
              <button
                mat-button
                type="button"
                [disabled]="reopenReason().trim() === ''"
                (click)="reopen()"
              >
                {{ 'payroll.reopen' | translate }}
              </button>
            </div>
          }

          @if (cancellingLine(); as line) {
            <h3>{{ 'payroll.cancelLineTitle' | translate }}</h3>
            <div class="filters">
              <mat-form-field appearance="outline" subscriptSizing="dynamic" class="note">
                <mat-label>{{ 'payroll.cancelLineReason' | translate }}</mat-label>
                <input
                  matInput
                  [ngModel]="lineCancelReason()"
                  (ngModelChange)="lineCancelReason.set($event)"
                />
              </mat-form-field>
            </div>
            <div class="row-actions">
              <button
                mat-flat-button
                type="button"
                [disabled]="lineCancelReason().trim() === ''"
                (click)="cancelLine(line)"
              >
                {{ 'common.save' | translate }}
              </button>
              <button mat-button type="button" (click)="cancellingLine.set(null)">
                {{ 'common.cancel' | translate }}
              </button>
            </div>
          }

          <div class="row-actions">
            <button mat-button type="button" (click)="print(slip)">
              {{ 'payroll.print' | translate }}
            </button>
            <button mat-button type="button" (click)="selected.set(null)">
              {{ 'payroll.close' | translate }}
            </button>
          </div>
        </section>
      }

      <section class="panel">
        <h2>{{ 'payroll.openTitle' | translate }}</h2>
        <p class="muted">{{ 'payroll.openHint' | translate }}</p>
        <div class="filters">
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ 'payroll.person' | translate }}</mat-label>
            <mat-select
              [value]="opening().staffMemberId"
              (selectionChange)="patchOpening({ staffMemberId: $event.value })"
            >
              @for (member of activeStaff(); track member.id) {
                <mat-option [value]="member.id">{{ member.fullName }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ 'payroll.year' | translate }}</mat-label>
            <mat-select
              [value]="opening().year"
              (selectionChange)="patchOpening({ year: $event.value })"
            >
              @for (option of years(); track option) {
                <mat-option [value]="option">{{ option }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ 'payroll.month' | translate }}</mat-label>
            <mat-select
              [value]="opening().month"
              (selectionChange)="patchOpening({ month: $event.value })"
            >
              @for (option of months(); track option.value) {
                <mat-option [value]="option.value">{{ option.label }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="note">
            <mat-label>{{ 'payroll.notes' | translate }}</mat-label>
            <input
              matInput
              [ngModel]="opening().notes"
              (ngModelChange)="patchOpening({ notes: $event })"
            />
          </mat-form-field>
        </div>
        <div class="row-actions">
          <button
            mat-flat-button
            type="button"
            [disabled]="!canOpen() || saving()"
            (click)="create()"
          >
            {{ 'payroll.openMonth' | translate }}
          </button>
        </div>
      </section>
    </div>
  `,
  styles: `
    /* D5: an amount over the API's limit reads as a refusal under the field, not as a hint. */
    .amount-limit {
      color: var(--ml-noshow, #b3261e);
    }

    .tiles {
      display: flex;
      flex-wrap: wrap;
      gap: 16px;
      margin: 12px 0 16px;
    }
    .tile {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 160px;
      padding: 12px 16px;
      border-radius: 12px;
      background: var(--mat-sys-surface-container, #f4f2ff);
    }
    .tile.total {
      font-weight: 600;
    }
    .tile-label {
      font-size: 12px;
      opacity: 0.8;
    }
    .tile-value {
      font-size: 20px;
    }
    .row-actions {
      display: flex;
      gap: 8px;
      justify-content: flex-end;
    }
    .note {
      min-width: 260px;
    }
  `,
})
export class Payroll {
  private readonly api = inject(PayslipsApi);
  private readonly team = inject(TeamApi);
  private readonly toast = inject(ToastService);
  private loadSeq = 0;
  protected readonly time = inject(ClinicTime);

  protected readonly rows = signal<Payslip[]>([]);
  protected readonly total = signal(0);
  protected readonly staff = signal<StaffMember[]>([]);
  protected readonly loading = signal(false);
  /** The API refused the month for this member: the page says «غير مصرح» instead of an empty table. */
  protected readonly denied = signal(false);
  protected readonly saving = signal(false);

  protected readonly staffMemberId = signal<string | null>(null);
  protected readonly status = signal<string | null>(null);
  protected readonly year = signal<number | null>(Number(this.time.today().slice(0, 4)));
  protected readonly month = signal<number | null>(Number(this.time.today().slice(5, 7)));

  protected readonly selected = signal<Payslip | null>(null);
  protected readonly suggestion = signal<PayslipSuggestion | null>(null);

  protected readonly lineDraft = signal<LineDraft>({ kind: 'Bonus', amount: null, reason: '' });
  protected readonly notes = signal('');
  protected readonly instalment = signal<number | null>(null);
  protected readonly paidOn = signal(this.time.today());
  protected readonly method = signal<PayslipPaymentMethod>('Cash');
  protected readonly reopenReason = signal('');
  protected readonly cancellingLine = signal<PayslipLine | null>(null);
  protected readonly lineCancelReason = signal('');

  protected readonly opening = signal<OpeningDraft>({
    staffMemberId: null,
    year: Number(this.time.today().slice(0, 4)),
    month: Number(this.time.today().slice(5, 7)),
    notes: '',
  });

  protected readonly egp = egp;
  protected readonly numOrNull = numOrNull;

  /** The year the payroll screen is looking at, for its month names. */
  private readonly labelYear = computed(() => this.year() ?? Number(this.time.today().slice(0, 4)));

  /** This year and the two before it: a payroll is opened for a month that has ended, never a future one. */
  protected readonly years = computed(() => {
    const current = Number(this.time.today().slice(0, 4));
    return [current, current - 1, current - 2];
  });

  protected readonly months = computed(() =>
    Array.from({ length: 12 }, (_, index) => ({
      value: index + 1,
      label: this.time.keyLabel(
        `${this.labelYear()}-${String(index + 1).padStart(2, '0')}-01`,
        'LLLL',
      ),
    })),
  );

  /** Only someone still on the team can have a month opened; the backend refuses the rest. */
  protected activeStaff(): StaffMember[] {
    return this.staff().filter((member) => member.status === 'Active');
  }

  protected monthLabel(year: number, month: number): string {
    return this.time.keyLabel(`${year}-${String(month).padStart(2, '0')}-01`, 'LLLL yyyy');
  }

  protected readonly maxAmountLabel = MAX_AMOUNT_LABEL;

  /** D5: a payslip line over a million is refused by the API, so the field says so before the form is sent. */
  protected lineTooLarge(): boolean {
    return overLimit(this.lineDraft().amount);
  }

  protected canAddLine(): boolean {
    const line = this.lineDraft();
    return line.amount !== null && line.amount > 0 && !this.lineTooLarge() && line.reason.trim() !== '';
  }

  protected canOpen(): boolean {
    const opening = this.opening();
    return opening.staffMemberId !== null && opening.year !== null && opening.month !== null;
  }

  constructor() {
    this.team.list({ status: '' }, 1, 100).subscribe({
      next: (page) => this.staff.set(page.items),
    });
    this.load();
  }

  protected load(): void {
    const query = {
      staffMemberId: this.staffMemberId(),
      status: this.status(),
      year: this.year(),
      month: this.month(),
    };

    // Filters can change faster than the answers arrive; only the newest request may write the screen.
    const seq = ++this.loadSeq;
    this.loading.set(true);
    this.api.list(query).subscribe({
      next: (page) => {
        if (seq !== this.loadSeq) {
          return;
        }
        this.rows.set(page.items);
        this.total.set(page.totalCount);
        this.loading.set(false);
      },
      error: (error) => {
        if (seq !== this.loadSeq) {
          return;
        }
        this.loading.set(false);
        // A member without team.view is refused here; the page says so instead of showing an empty month.
        if (isForbidden(error)) {
          this.denied.set(true);
          return;
        }
        this.toast.error(error);
      },
    });
  }

  /** Reads one payslip and the month's attendance suggestion behind its deduction. */
  protected open(row: Payslip): void {
    this.api.get(row.id).subscribe({
      next: (slip) => this.show(slip),
      error: (error) => this.toast.error(error),
    });
  }

  private show(slip: Payslip): void {
    this.selected.set(slip);
    this.notes.set(slip.notes ?? '');
    this.instalment.set(null);
    this.lineDraft.set({ kind: 'Bonus', amount: null, reason: '' });
    this.paidOn.set(this.time.today());
    this.method.set('Cash');
    this.reopenReason.set('');
    this.cancellingLine.set(null);
    this.suggestion.set(null);
    this.loadSuggestion(slip);
  }

  /** Reads the month's attendance suggestion; a hint, never the record. */
  private loadSuggestion(slip: Payslip): void {
    this.api.suggestion(slip.staffMemberId, slip.periodYear, slip.periodMonth).subscribe({
      next: (hint) => {
        // A slower answer for a payslip the admin has already left must not land on the next one.
        if (this.selected()?.id === slip.id) this.suggestion.set(hint);
      },
      // A month with no attendance still has a payslip: the hint is optional.
      error: () => this.suggestion.set(null),
    });
  }

  /** Codes this screen words itself; anything else falls back to the backend's sentence. */
  private static readonly HINT_CODES = ['noSchedule', 'attendance'] as const;

  protected hintNoteKey(hint: PayslipSuggestion): string | null {
    const code = hint.noteCode;
    return code && (Payroll.HINT_CODES as readonly string[]).includes(code)
      ? `payroll.hint.${code}`
      : null;
  }

  private refresh(slip: Payslip): void {
    this.selected.set(slip);
    this.notes.set(slip.notes ?? '');
    // Closing a month takes the instalment off the advance, and reopening gives it back: the hint's outstanding figure
    // is stale until it is read again, so a screen that keeps the first answer shows money that is no longer owed.
    this.loadSuggestion(slip);
    this.load();
  }

  protected patchLine(change: Partial<LineDraft>): void {
    this.lineDraft.set({ ...this.lineDraft(), ...change });
  }

  protected patchOpening(change: Partial<OpeningDraft>): void {
    this.opening.set({ ...this.opening(), ...change });
  }

  protected addLine(): void {
    const slip = this.selected();
    const line = this.lineDraft();
    if (!slip || !this.canAddLine()) {
      return;
    }

    this.api
      .addLine(slip.id, {
        kind: line.kind,
        amountEgp: line.amount,
        reason: line.reason.trim(),
      })
      .subscribe({
        next: (updated) => {
          this.toast.success('payroll.lineSaved');
          this.lineDraft.set({ kind: line.kind, amount: null, reason: '' });
          this.refresh(updated);
        },
        error: (error) => this.toast.error(error),
      });
  }

  protected openLineCancel(line: PayslipLine): void {
    this.lineCancelReason.set('');
    this.cancellingLine.set(line);
  }

  protected cancelLine(line: PayslipLine): void {
    const slip = this.selected();
    const reason = this.lineCancelReason().trim();
    if (!slip || reason === '') {
      return;
    }

    this.api.cancelLine(slip.id, line.id, reason).subscribe({
      next: (updated) => {
        this.toast.success('payroll.lineCancelledSaved');
        this.cancellingLine.set(null);
        this.refresh(updated);
      },
      error: (error) => this.toast.error(error),
    });
  }

  protected saveNotes(): void {
    const slip = this.selected();
    if (!slip) {
      return;
    }

    const notes = this.notes().trim();
    this.api.updateNotes(slip.id, notes === '' ? null : notes).subscribe({
      next: (updated) => {
        this.toast.success('payroll.notesSaved');
        this.refresh(updated);
      },
      error: (error) => this.toast.error(error),
    });
  }

  /** Closes the month. An empty instalment lets the month take as much of the advance as it can carry. */
  protected finalize(): void {
    const slip = this.selected();
    if (!slip) {
      return;
    }

    this.api.finalize(slip.id, this.instalment()).subscribe({
      next: (updated) => {
        this.toast.success('payroll.finalized');
        this.refresh(updated);
      },
      error: (error) => this.toast.error(error),
    });
  }

  protected markPaid(): void {
    const slip = this.selected();
    if (!slip || this.paidOn() === '') {
      return;
    }

    this.api.markPaid(slip.id, { paidOn: this.paidOn(), method: this.method() }).subscribe({
      next: (updated) => {
        this.toast.success('payroll.markedPaid');
        this.refresh(updated);
      },
      error: (error) => this.toast.error(error),
    });
  }

  protected reopen(): void {
    const slip = this.selected();
    const reason = this.reopenReason().trim();
    if (!slip || reason === '') {
      return;
    }

    this.api.reopen(slip.id, reason).subscribe({
      next: (updated) => {
        this.toast.success('payroll.reopened');
        this.refresh(updated);
      },
      error: (error) => this.toast.error(error),
    });
  }

  /** The printable page comes from the API with the bearer token, so it is opened from a blob, not a bare link. */
  protected print(slip: Payslip): void {
    this.api.print(slip.id).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        window.open(url, '_blank');
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      },
      error: (error) => this.toast.error(error),
    });
  }

  protected create(): void {
    const opening = this.opening();
    if (!this.canOpen() || this.saving()) {
      return;
    }

    this.saving.set(true);
    this.api
      .create({
        staffMemberId: opening.staffMemberId,
        year: opening.year,
        month: opening.month,
        notes: opening.notes.trim() === '' ? null : opening.notes.trim(),
      })
      .subscribe({
        next: (created) => {
          this.saving.set(false);
          this.toast.success('payroll.opened');
          this.opening.set({ ...opening, staffMemberId: null, notes: '' });
          this.load();
          this.show(created);
        },
        error: (error) => {
          this.saving.set(false);
          this.toast.error(error);
        },
      });
  }
}

interface LineDraft {
  kind: PayslipLineKind;
  amount: number | null;
  reason: string;
}

interface OpeningDraft {
  staffMemberId: string | null;
  year: number | null;
  month: number | null;
  notes: string;
}
