import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatOption, MatSelect } from '@angular/material/select';
import { MatProgressBar } from '@angular/material/progress-bar';
import { TranslatePipe } from '@ngx-translate/core';

import { AdvancesApi } from '../../core/api/advances.api';
import { Advance, AdvanceBalance } from '../../core/api/payroll.models';
import { StaffMember } from '../../core/api/team.models';
import { TeamApi } from '../../core/api/team.api';
import { isForbidden } from '../../core/http/error-codes';
import { ToastService } from '../../core/http/toast.service';
import { ClinicTime } from '../../core/time/clinic-time.service';
import { egp, numOrNull } from '../../core/util/format';
import { MAX_AMOUNT_LABEL, overLimit } from '../../core/validators/amount';
import { DateField } from '../../shared/date-field';

/**
 * teamManagement: the clinic's advances, money handed to someone before it was earned and paid back out of later
 * payslips. Clinic admin only, and the backend enforces the same. An advance is not an expense: it is money out on the
 * day it was given, which the expenses screen's money-out view already counts.
 */
@Component({
  selector: 'app-advances',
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
        <h1>{{ 'advances.title' | translate }}</h1>
      </div>
      <p class="muted intro">{{ 'advances.intro' | translate }}</p>

      @if (balances().length > 0) {
        <section class="panel">
          <h2>{{ 'advances.owedTitle' | translate }}</h2>
          <p class="muted">{{ 'advances.owedHint' | translate }}</p>
          <div class="tiles">
            @for (person of balances(); track person.staffMemberId) {
              <div class="tile">
                <span class="tile-label">{{ person.staffName }}</span>
                <span class="tile-value">{{ egp(person.outstandingEgp) }}</span>
                <span class="muted">{{ 'common.egp' | translate }}</span>
              </div>
            }
          </div>
        </section>
      }

      <div class="filters">
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>{{ 'advances.person' | translate }}</mat-label>
          <mat-select
            [value]="staffMemberId()"
            (selectionChange)="staffMemberId.set($event.value); load()"
          >
            <mat-option [value]="null">{{ 'advances.everyone' | translate }}</mat-option>
            @for (member of staff(); track member.id) {
              <mat-option [value]="member.id">{{ member.fullName }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>{{ 'advances.status' | translate }}</mat-label>
          <mat-select [value]="status()" (selectionChange)="status.set($event.value); load()">
            <mat-option [value]="null">{{ 'advances.allStatuses' | translate }}</mat-option>
            <mat-option value="Open">{{ 'advances.statusOpen' | translate }}</mat-option>
            <mat-option value="Closed">{{ 'advances.statusClosed' | translate }}</mat-option>
            <mat-option value="Cancelled">{{ 'advances.statusCancelled' | translate }}</mat-option>
          </mat-select>
        </mat-form-field>
        <app-date-field
          [label]="'advances.from' | translate"
          [ngModel]="from()"
          (ngModelChange)="from.set($event); load()"
        />
        <app-date-field
          [label]="'advances.to' | translate"
          [ngModel]="to()"
          (ngModelChange)="to.set($event); load()"
        />
      </div>

      <section class="panel">
        @if (loading()) {
          <mat-progress-bar mode="indeterminate" />
        }
        @if (denied()) {
          <p class="empty-state" role="alert">{{ 'common.unauthorized' | translate }}</p>
        } @else if (rows().length === 0 && !loading()) {
          <p class="empty-state">{{ 'advances.empty' | translate }}</p>
        } @else {
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th scope="col">{{ 'advances.givenOn' | translate }}</th>
                  <th scope="col">{{ 'advances.person' | translate }}</th>
                  <th scope="col">{{ 'advances.amount' | translate }}</th>
                  <th scope="col">{{ 'advances.repaid' | translate }}</th>
                  <th scope="col">{{ 'advances.outstanding' | translate }}</th>
                  <th scope="col">{{ 'advances.status' | translate }}</th>
                  <th scope="col">{{ 'advances.reason' | translate }}</th>
                  <th scope="col">
                    <span class="sr-only">{{ 'common.actions' | translate }}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                @for (row of rows(); track row.id) {
                  <tr>
                    <td [attr.data-label]="'advances.givenOn' | translate">{{ time.keyLabel(row.givenOn, 'dd/MM/yyyy') }}</td>
                    <td [attr.data-label]="'advances.person' | translate">{{ row.staffName }}</td>
                    <td [attr.data-label]="'advances.amount' | translate">{{ egp(row.amountEgp) }} {{ 'common.egp' | translate }}</td>
                    <td [attr.data-label]="'advances.repaid' | translate">{{ egp(row.repaidEgp) }}</td>
                    <td [attr.data-label]="'advances.outstanding' | translate">{{ egp(outstandingOf(row)) }}</td>
                    <td [attr.data-label]="'advances.status' | translate">
                      {{ statusLabel(row) | translate }}
                      @if (row.cancelledReason) {
                        <span class="muted"> — {{ row.cancelledReason }}</span>
                      }
                    </td>
                    <td [attr.data-label]="'advances.reason' | translate">{{ row.reason || '-' }}</td>
                    <td class="row-actions">
                      @if (canCancel(row)) {
                        <button mat-button type="button" (click)="openCancel(row)">
                          {{ 'advances.cancel' | translate }}
                        </button>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <p class="muted">{{ 'advances.total' | translate }}: {{ total() }}</p>
        }
      </section>

      @if (cancelling(); as row) {
        <section class="panel">
          <h2>{{ 'advances.cancelTitle' | translate }} — {{ row.staffName }}</h2>
          <p class="muted">{{ 'advances.cancelHint' | translate }}</p>
          <div class="filters">
            <mat-form-field appearance="outline" subscriptSizing="dynamic" class="note">
              <mat-label>{{ 'advances.cancelReason' | translate }}</mat-label>
              <input
                matInput
                [ngModel]="cancelReason()"
                (ngModelChange)="cancelReason.set($event)"
              />
            </mat-form-field>
          </div>
          <div class="row-actions">
            <button
              mat-flat-button
              type="button"
              [disabled]="cancelReason().trim() === ''"
              (click)="saveCancel()"
            >
              {{ 'common.save' | translate }}
            </button>
            <button mat-button type="button" (click)="cancelling.set(null)">
              {{ 'common.cancel' | translate }}
            </button>
          </div>
        </section>
      }

      <section class="panel">
        <h2>{{ 'advances.recordTitle' | translate }}</h2>
        <p class="muted">{{ 'advances.recordHint' | translate }}</p>
        <div class="filters">
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ 'advances.person' | translate }}</mat-label>
            <mat-select
              [value]="draft().staffMemberId"
              (selectionChange)="patch({ staffMemberId: $event.value })"
            >
              @for (member of activeStaff(); track member.id) {
                <mat-option [value]="member.id">{{ member.fullName }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ 'advances.amount' | translate }}</mat-label>
            <input
              matInput
              type="number"
              min="0"
              step="0.01"
              [ngModel]="draft().amount"
              (ngModelChange)="patch({ amount: numOrNull($event) })"
            />
            @if (amountTooLarge()) {
              <mat-hint class="amount-limit">{{ 'common.amountLimit' | translate: { amount: maxAmountLabel } }}</mat-hint>
            }
          </mat-form-field>
          <app-date-field
            [label]="'advances.givenOn' | translate"
            [ngModel]="draft().givenOn"
            (ngModelChange)="patch({ givenOn: $event })"
          />
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="note">
            <mat-label>{{ 'advances.reason' | translate }}</mat-label>
            <input
              matInput
              [ngModel]="draft().reason"
              (ngModelChange)="patch({ reason: $event })"
            />
          </mat-form-field>
        </div>
        <div class="row-actions">
          <button
            mat-flat-button
            type="button"
            [disabled]="!canSave() || saving()"
            (click)="save()"
          >
            {{ 'common.save' | translate }}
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
export class Advances {
  private readonly api = inject(AdvancesApi);
  private readonly team = inject(TeamApi);
  private readonly toast = inject(ToastService);
  private loadSeq = 0;
  protected readonly time = inject(ClinicTime);

  protected readonly rows = signal<Advance[]>([]);
  protected readonly total = signal(0);
  protected readonly balances = signal<AdvanceBalance[]>([]);
  protected readonly staff = signal<StaffMember[]>([]);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  /** The API refused the list for this member: the page says «غير مصرح» instead of an empty table. */
  protected readonly denied = signal(false);

  protected readonly staffMemberId = signal<string | null>(null);
  protected readonly status = signal<string | null>(null);
  protected readonly from = signal(this.monthStart());
  protected readonly to = signal(this.time.today());

  protected readonly cancelling = signal<Advance | null>(null);
  protected readonly cancelReason = signal('');

  protected readonly draft = signal<AdvanceDraft>({
    staffMemberId: null,
    amount: null,
    givenOn: this.time.today(),
    reason: '',
  });

  protected readonly egp = egp;
  protected readonly numOrNull = numOrNull;

  /** Only someone still on the team can be handed an advance; the backend refuses the rest. */
  protected activeStaff(): StaffMember[] {
    return this.staff().filter((member) => member.status === 'Active');
  }

  protected readonly maxAmountLabel = MAX_AMOUNT_LABEL;

  /** D5: the API refuses an amount over a million, so the field says so before the form is sent. */
  protected amountTooLarge(): boolean {
    return overLimit(this.draft().amount);
  }

  protected canSave(): boolean {
    const draft = this.draft();
    return (
      !this.amountTooLarge() &&
      draft.staffMemberId !== null &&
      draft.amount !== null &&
      draft.amount > 0 &&
      draft.givenOn !== ''
    );
  }

  /** An advance that instalments have already been taken off cannot be cancelled: the money is partly back. */
  protected canCancel(row: Advance): boolean {
    return row.status === 'Open' && row.repaidEgp === 0;
  }

  /** What is still owed on one advance. A cancelled advance owes nothing, whatever its amount was. */
  protected outstandingOf(row: Advance): number {
    return row.status === 'Cancelled' ? 0 : row.outstandingEgp;
  }

  protected statusLabel(row: Advance): string {
    return `advances.status${row.status}`;
  }

  constructor() {
    this.team.list({ status: '' }, 1, 100).subscribe({
      next: (page) => this.staff.set(page.items),
    });
    this.loadBalances();
    this.load();
  }

  protected load(): void {
    const query = {
      staffMemberId: this.staffMemberId(),
      status: this.status(),
      from: this.from(),
      to: this.to(),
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
        // A member without team.view is refused here; the page says so instead of showing an empty list.
        if (isForbidden(error)) {
          this.denied.set(true);
          return;
        }
        this.toast.error(error);
      },
    });
  }

  private loadBalances(): void {
    this.api.balances().subscribe({
      next: (balances) => this.balances.set(balances),
      // A clinic with nothing outstanding is an empty list, not a failure worth a toast.
      error: () => this.balances.set([]),
    });
  }

  protected patch(change: Partial<AdvanceDraft>): void {
    this.draft.set({ ...this.draft(), ...change });
  }

  protected save(): void {
    if (!this.canSave() || this.saving()) {
      return;
    }

    const draft = this.draft();
    this.saving.set(true);
    this.api
      .create({
        staffMemberId: draft.staffMemberId,
        amountEgp: draft.amount,
        givenOn: draft.givenOn,
        reason: draft.reason.trim() === '' ? null : draft.reason.trim(),
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.toast.success('advances.saved');
          this.draft.set({
            staffMemberId: null,
            amount: null,
            givenOn: this.time.today(),
            reason: '',
          });
          this.loadBalances();
          this.load();
        },
        error: (error) => {
          this.saving.set(false);
          this.toast.error(error);
        },
      });
  }

  protected openCancel(row: Advance): void {
    this.cancelReason.set('');
    this.cancelling.set(row);
  }

  protected saveCancel(): void {
    const row = this.cancelling();
    const reason = this.cancelReason().trim();
    if (!row || reason === '') {
      return;
    }

    this.api.cancel(row.id, reason).subscribe({
      next: () => {
        this.toast.success('advances.cancelSaved');
        this.cancelling.set(null);
        this.loadBalances();
        this.load();
      },
      error: (error) => this.toast.error(error),
    });
  }

  private monthStart(): string {
    return `${this.time.today().slice(0, 8)}01`;
  }
}

interface AdvanceDraft {
  staffMemberId: string | null;
  amount: number | null;
  givenOn: string;
  reason: string;
}
