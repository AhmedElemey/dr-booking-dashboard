import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatOption, MatSelect } from '@angular/material/select';
import { TranslatePipe } from '@ngx-translate/core';
import { filter } from 'rxjs';

import { PatientsApi } from '../../core/api/patients.api';
import { ClinicApi } from '../../core/api/clinic.api';
import { PlanInstallmentsApi } from '../../core/api/plan-installments.api';
import {
  ClinicProcedure,
  PlanMoney,
  PlanPayment,
  PlanPaymentMethod,
  PlanStage,
  PlanSummary,
  ToothEntry,
  TreatmentPlan,
  TreatmentPlanStatus,
} from '../../core/api/phase2.models';
import { PlansApi } from '../../core/api/plans.api';
import { ProceduresApi } from '../../core/api/procedures.api';
import { AuthService } from '../../core/auth/auth.service';
import { FeaturesService } from '../../core/config/features.service';
import { Counted } from '../../core/i18n/counted';
import { ToastService } from '../../core/http/toast.service';
import { LanguageService } from '../../core/i18n/language.service';
import { localized } from '../../core/i18n/localized';
import { ClinicTime } from '../../core/time/clinic-time.service';
import { egp } from '../../core/util/format';
import { MAX_AMOUNT_LABEL, overLimit } from '../../core/validators/amount';
import { ConfirmDialog } from '../../shared/confirm-dialog';
import { PlanDialog, PlanDialogData, PlanDialogResult } from './plan-dialog';

/** The most instalments the API splits a plan into. */
const MAX_INSTALLMENTS = 60;

/**
 * item 10: the patient's treatment plans. The doctor builds a plan from the dental chart — treatments and teeth — in
 * stages, and every line carries the clinic's price for that treatment as it stood when the line was written, so a
 * later change to the price list never rewrites a quote the patient already has.
 */
@Component({
  selector: 'app-treatment-plans',
  imports: [MatButton, MatIconButton, MatIcon, MatProgressBar, MatFormField, MatHint, MatLabel, MatInput, MatSelect, MatOption, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel box" aria-labelledby="plans-h">
      <div class="page-title">
        <h2 id="plans-h">{{ 'plans.title' | translate }}</h2>
        @if (canPlan()) {
          <button mat-flat-button type="button" (click)="openNew()">
            <mat-icon>add</mat-icon>{{ 'plans.add' | translate }}
          </button>
        }
      </div>

      @if (loading()) {
        <mat-progress-bar mode="indeterminate" />
      }

      @if (plans().length === 0 && !loading()) {
        <p class="muted">{{ 'plans.empty' | translate }}</p>
      } @else if (plans().length > 0) {
        <table>
          <thead>
            <tr>
              <th>{{ 'plans.plan' | translate }}</th>
              <th>{{ 'plans.statusLabel' | translate }}</th>
              <th>{{ 'plans.total' | translate }}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            @for (p of plans(); track p.id) {
              <tr [class.selected]="detail()?.id === p.id">
                <td>
                  <button type="button" class="link" (click)="open(p)">
                    <span dir="auto">{{ p.title }}</span>
                  </button>
                  <div class="muted small">
                    {{ 'plans.stageCount'
                        | translate
                          : {
                              stages: counted.text('stages', p.stageCount),
                              lines: counted.text('lines', p.itemCount),
                            } }}
                  </div>
                </td>
                <td>{{ 'plans.status.' + p.status | translate }}</td>
                <td><span class="ltr-text">{{ egp(p.totalEgp) }} {{ 'common.egp' | translate }}</span></td>
                <td class="actions-cell">
                  @if (p.status === 'Draft' && canPlan()) {
                    <button mat-icon-button type="button" (click)="remove(p)" [attr.aria-label]="'plans.delete' | translate">
                      <mat-icon>delete</mat-icon>
                    </button>
                  }
                </td>
              </tr>
            }
          </tbody>
        </table>
      }

      @if (detail(); as plan) {
        <div class="plan-detail">
          <div class="plan-head">
            <h3 dir="auto">{{ plan.title }}</h3>
            <span class="chip">{{ 'plans.status.' + plan.status | translate }}</span>
            <span class="muted">{{ 'plans.doctor' | translate }}: {{ plan.doctorName || '—' }}</span>
            <span class="total ltr-text">{{ egp(plan.totalEgp) }} {{ 'common.egp' | translate }}</span>
          </div>
          @if (plan.discountEgp && plan.discountEgp > 0) {
            <p class="muted discount-note" dir="auto">
              {{
                'plans.discount.applied'
                  | translate
                    : {
                        percent: plan.discountPercent,
                        amount: egp(plan.discountEgp),
                        gross: egp(plan.grossTotalEgp ?? plan.totalEgp + plan.discountEgp)
                      }
              }}
              @if (plan.discountReason) {
                · {{ 'plans.discount.by' | translate }}: {{ plan.discountReason }}
              }
            </p>
          }
          @if (plan.note) {
            <p class="muted" dir="auto">{{ plan.note }}</p>
          }

          @for (stage of plan.stages; track stage.id) {
            <div class="stage">
              <div class="stage-head">
                <strong dir="auto">{{ stage.sortOrder + 1 }}. {{ stage.title }}</strong>
                <span class="muted ltr-text">{{ egp(stage.subtotalEgp) }} {{ 'common.egp' | translate }}</span>
                <button
                  mat-icon-button
                  type="button"
                  (click)="removeStage(stage)"
                  [disabled]="locked()"
                  [attr.title]="locked() ? ('plans.discount.locked' | translate) : null"
                  [attr.aria-label]="'plans.removeStage' | translate"
                >
                  <mat-icon>remove_circle_outline</mat-icon>
                </button>
              </div>
              @for (item of stage.items; track item.id) {
                <div class="line">
                  <span dir="auto">{{ name(item.nameAr, item.nameEn) }}</span>
                  @if (item.tooth) {
                    <span class="tooth ltr-text">#{{ item.tooth }}</span>
                  } @else {
                    <span class="muted">{{ 'plans.wholeMouth' | translate }}</span>
                  }
                  @if (item.quantity > 1) {
                    <span class="muted">× {{ item.quantity }}</span>
                  }
                  <span class="ltr-text">{{ egp(item.lineTotalEgp) }} {{ 'common.egp' | translate }}</span>
                  <button
                    mat-icon-button
                    type="button"
                    (click)="removeItem(stage, item.id)"
                    [disabled]="locked()"
                    [attr.title]="locked() ? ('plans.discount.locked' | translate) : null"
                    [attr.aria-label]="'plans.removeLine' | translate"
                  >
                    <mat-icon>close</mat-icon>
                  </button>
                </div>
              }
              @if (stage.items.length === 0) {
                <p class="muted small">{{ 'plans.stageEmpty' | translate }}</p>
              }
            </div>
          }

          @if (installmentsOn()) {
            <div class="money">
              <h4>{{ 'plans.money' | translate }}</h4>
              @if (money(); as m) {
                <p class="muted ltr-text">
                  {{ 'plans.scheduled' | translate }}: {{ egp(m.scheduledEgp) }} ·
                  {{ 'plans.paid' | translate }}: {{ egp(m.paidEgp) }} ·
                  {{ 'plans.remaining' | translate }}: {{ egp(m.remainingEgp) }}
                  {{ 'common.egp' | translate }}
                </p>

                @if (m.installments.length === 0) {
                  <p class="muted">{{ 'plans.noInstallments' | translate }}</p>
                } @else {
                  <table>
                    <thead>
                      <tr>
                        <th>{{ 'plans.dueOn' | translate }}</th>
                        <th>{{ 'plans.amount' | translate }}</th>
                        <th>{{ 'plans.paid' | translate }}</th>
                        <th>{{ 'plans.remaining' | translate }}</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (i of m.installments; track i.id) {
                        <tr>
                          <td>{{ clinicTime.keyLabel(i.dueOn, 'd LLL yyyy') }}</td>
                          <td><span class="ltr-text">{{ egp(i.amountEgp) }}</span></td>
                          <td><span class="ltr-text">{{ egp(i.paidEgp) }}</span></td>
                          <td><span class="ltr-text">{{ egp(i.remainingEgp) }}</span></td>
                          <td class="actions-cell">
                            @for (p of i.payments; track p.id) {
                              @if (p.status === 'Recorded' && canCancel()) {
                                <button
                                  mat-icon-button
                                  type="button"
                                  (click)="cancelPayment(i.id, p)"
                                  [attr.aria-label]="'plans.cancelPayment' | translate"
                                >
                                  <mat-icon>undo</mat-icon>
                                </button>
                              }
                            }
                            @if (i.remainingEgp > 0 && !isDraft()) {
                              <button mat-button type="button" (click)="startPayment(i)">
                                {{ 'plans.recordPayment' | translate }}
                              </button>
                            }
                          </td>
                        </tr>
                      }
                    </tbody>
                  </table>
                  @if (isDraft()) {
                    <p class="muted start-to-pay">{{ 'plans.startToPay' | translate }}</p>
                  }
                }

                @if (paying(); as p) {
                  <div class="inline-form">
                    <mat-form-field appearance="outline" subscriptSizing="dynamic">
                      <mat-label>{{ 'plans.amount' | translate }}</mat-label>
                      <input matInput type="number" min="1" [value]="payAmount()" (input)="payAmount.set(number($event))" />
                      @if (payTooLarge()) {
                        <mat-hint class="amount-limit">{{ 'common.amountLimit' | translate: { amount: maxAmountLabel } }}</mat-hint>
                      }
                    </mat-form-field>
                    <mat-form-field appearance="outline" subscriptSizing="dynamic">
                      <mat-label>{{ 'plans.method' | translate }}</mat-label>
                      <mat-select [value]="payMethod()" (selectionChange)="payMethod.set($event.value)">
                        <mat-option value="Cash">{{ 'plans.methods.Cash' | translate }}</mat-option>
                        <mat-option value="InstaPay">{{ 'plans.methods.InstaPay' | translate }}</mat-option>
                        <mat-option value="Wallet">{{ 'plans.methods.Wallet' | translate }}</mat-option>
                      </mat-select>
                    </mat-form-field>
                    @if (payMethod() !== 'Cash') {
                      <mat-form-field appearance="outline" subscriptSizing="dynamic">
                        <mat-label>{{ 'plans.referenceNumber' | translate }}</mat-label>
                        <input matInput maxlength="100" [value]="payReference()" (input)="payReference.set(value($event))" />
                      </mat-form-field>
                    }
                    <button mat-flat-button type="button" [disabled]="payTooLarge()" (click)="recordPayment()">
                      {{ 'plans.save' | translate }}
                    </button>
                    <button mat-button type="button" (click)="paying.set(null)">{{ 'common.cancel' | translate }}</button>
                    <span class="muted small">{{ p.dueOn }} · {{ egp(p.remainingEgp) }}</span>
                  </div>
                }

                <div class="inline-form">
                  <mat-form-field appearance="outline" subscriptSizing="dynamic">
                    <mat-label>{{ 'plans.splitCount' | translate }}</mat-label>
                    <input matInput type="number" min="1" [max]="maxInstallments" [value]="splitCount()" (input)="splitCount.set(number($event))" [attr.aria-invalid]="!splitValid()" [attr.aria-describedby]="splitValid() ? null : 'split-error'" />
                  </mat-form-field>
                  <mat-form-field appearance="outline" subscriptSizing="dynamic">
                    <mat-label>{{ 'plans.firstDueOn' | translate }}</mat-label>
                    <input matInput type="date" [value]="firstDueOn()" (input)="firstDueOn.set(value($event))" />
                  </mat-form-field>
                  <button mat-stroked-button type="button" [disabled]="!splitValid()" (click)="split()">{{ 'plans.split' | translate }}</button>
                </div>
                @if (!splitValid()) {
                  <p class="split-error" id="split-error" role="alert">{{ 'plans.splitCountInvalid' | translate: { max: maxInstallments } }}</p>
                }
              }
            </div>
          }

          @if (canDiscount(plan)) {
            <div class="money discount">
              <h4>{{ 'plans.discount.title' | translate }}</h4>
              <p class="muted small">{{ 'plans.discount.cap' | translate: { percent: cap() } }}</p>
              <div class="inline-form">
                <mat-form-field appearance="outline" subscriptSizing="dynamic">
                  <mat-label>{{ 'plans.discount.percent' | translate }}</mat-label>
                  <input
                    matInput
                    type="number"
                    min="1"
                    [max]="cap()"
                    [value]="discountPercent() ?? ''"
                    (input)="discountPercent.set(number($event) || null)"
                  />
                </mat-form-field>
                <mat-form-field appearance="outline" subscriptSizing="dynamic" class="wide">
                  <mat-label>{{ 'plans.discount.reason' | translate }}</mat-label>
                  <input matInput maxlength="500" [value]="discountReason()" (input)="discountReason.set(value($event))" />
                </mat-form-field>
                <button mat-flat-button type="button" [disabled]="!discountValid() || savingDiscount()" (click)="applyDiscount()">
                  {{ (plan.discountEgp && plan.discountEgp > 0 ? 'plans.discount.change' : 'plans.discount.apply') | translate }}
                </button>
                @if (plan.discountEgp && plan.discountEgp > 0) {
                  <button mat-stroked-button type="button" [disabled]="savingDiscount()" (click)="clearDiscount()">
                    {{ 'plans.discount.clear' | translate }}
                  </button>
                }
              </div>
            </div>
          }

          @if (canPlan()) {
            <div class="plan-actions">
            @if (plan.status === 'Draft') {
              <button mat-stroked-button type="button" (click)="setStatus('Active')">{{ 'plans.activate' | translate }}</button>
            }
            @if (plan.status === 'Active') {
              <button mat-stroked-button type="button" (click)="setStatus('Completed')">{{ 'plans.complete' | translate }}</button>
            }
            @if (plan.status === 'Draft' || plan.status === 'Active') {
              <button mat-stroked-button type="button" (click)="cancelPlan()">{{ 'plans.cancel' | translate }}</button>
            }
            </div>
          }
        </div>
      }
    </section>
  `,
  styles: `
    /* D5: an amount over the API's limit reads as a refusal under the field, not as a hint. */
    .amount-limit {
      color: var(--ml-noshow, #b3261e);
    }

    // The card sits in the patient page beside the other panels, so it takes the same padding and
    // spacing they do: 20px inside, 16px between cards (patient-record's own .box rule does not
    // reach a child component's template).
    .box {
      padding: 20px;
      overflow: visible;
      margin-block-end: 16px;
    }
    // The card's heading matches the x-ray card's heading next to it (Ahmed, Dec 22, 2026).
    h2 {
      margin: 0;
      font: var(--mat-sys-title-medium);
    }
    // The columns share the card's width instead of bunching at its start.
    table {
      inline-size: 100%;
      border-collapse: collapse;
      table-layout: fixed;
    }
    thead th {
      padding-block: 8px;
      padding-inline: 12px;
      text-align: start;
      font: var(--mat-sys-label-large);
      color: var(--mat-sys-on-surface-variant);
      border-block-end: 1px solid var(--mat-sys-outline-variant);
    }
    tbody td {
      padding-block: 10px;
      padding-inline: 12px;
      border-block-end: 1px solid var(--mat-sys-outline-variant);
      vertical-align: middle;
    }
    tbody tr:last-child td {
      border-block-end: none;
    }
    th:first-child,
    td:first-child {
      padding-inline-start: 0;
      overflow-wrap: anywhere;
    }
    th:nth-child(2),
    td:nth-child(2) {
      inline-size: 20%;
      white-space: nowrap;
    }
    th:nth-child(3),
    td:nth-child(3) {
      inline-size: 24%;
      white-space: nowrap;
    }
    th:last-child,
    td:last-child {
      inline-size: 56px;
      padding-inline-end: 0;
      text-align: end;
    }
    // A phone is too narrow for four columns: the row keeps its title on one line and puts the
    // status, the total and the delete button on the next one, so nothing has to be squeezed.
    @media (max-width: 700px) {
      thead {
        display: none;
      }
      tbody tr {
        display: grid;
        grid-template-columns: auto auto 1fr;
        align-items: center;
        column-gap: 12px;
        row-gap: 4px;
        padding-block: 10px;
        border-block-end: 1px solid var(--mat-sys-outline-variant);
      }
      tbody tr:last-child {
        border-block-end: none;
      }
      tbody td {
        display: block;
        padding: 0;
        border: 0;
      }
      td:first-child {
        grid-column: 1 / -1;
      }
      td:nth-child(2) {
        grid-column: 1;
        inline-size: auto;
        white-space: nowrap;
      }
      td:nth-child(3) {
        grid-column: 2;
        inline-size: auto;
        white-space: nowrap;
      }
      td:last-child {
        grid-column: 3;
        inline-size: auto;
        justify-self: end;
      }
    }
    .plan-detail {
      margin-top: 16px;
      border-top: 1px solid var(--mat-sys-outline-variant);
      padding-top: 12px;
    }
    .plan-head {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
    }
    .plan-head h3 {
      margin: 0;
    }
    .total {
      margin-inline-start: auto;
      font-weight: 600;
    }
    .stage {
      margin-top: 12px;
    }
    .stage-head,
    .line {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 4px 0;
    }
    .line {
      border-top: 1px dashed var(--mat-sys-outline-variant);
      padding-inline-start: 16px;
    }
    .tooth {
      color: var(--mat-sys-primary);
    }
    .plan-actions {
      display: flex;
      gap: 8px;
      margin-top: 16px;
      flex-wrap: wrap;
    }
    .link {
      background: none;
      border: 0;
      padding: 0;
      color: var(--mat-sys-primary);
      cursor: pointer;
      font: inherit;
      text-align: start;
    }
    tr.selected {
      background: var(--mat-sys-surface-container);
    }
    .small {
      font-size: 0.85em;
    }
    .money {
      margin-top: 16px;
      border-top: 1px solid var(--mat-sys-outline-variant);
      padding-top: 12px;
    }
    .money h4 {
      margin: 0 0 8px;
    }
    .inline-form {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      margin-top: 8px;
    }
    .split-error {
      color: var(--mat-sys-error);
      margin: 4px 0 0;
    }
    .inline-form mat-form-field {
      width: 140px;
    }
    .inline-form mat-form-field.wide {
      width: 280px;
    }
  `,
})
export class TreatmentPlans {
  protected readonly counted = inject(Counted);
  readonly userId = input.required<string>();
  readonly memberId = input<string | null>(null);

  private readonly plansApi = inject(PlansApi);
  private readonly moneyApi = inject(PlanInstallmentsApi);
  private readonly features = inject(FeaturesService);
  private readonly auth = inject(AuthService);
  private readonly clinicApi = inject(ClinicApi);
  private readonly proceduresApi = inject(ProceduresApi);
  private readonly patientsApi = inject(PatientsApi);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(ToastService);
  private readonly lang = inject(LanguageService);

  protected readonly egp = egp;
  protected readonly plans = signal<PlanSummary[]>([]);
  protected readonly detail = signal<TreatmentPlan | null>(null);
  protected readonly loading = signal(false);
  protected readonly procedures = signal<ClinicProcedure[]>([]);
  protected readonly money = signal<PlanMoney | null>(null);
  /** D8: a draft takes no payment, so the money section offers none until the plan is started. */
  protected readonly isDraft = computed(() => this.detail()?.status === 'Draft');
  protected readonly paying = signal<{ id: string; dueOn: string; remainingEgp: number } | null>(null);
  protected readonly payAmount = signal(0);
  protected readonly payMethod = signal<PlanPaymentMethod>('Cash');
  protected readonly payReference = signal('');
  protected readonly splitCount = signal(3);
  protected readonly maxInstallments = MAX_INSTALLMENTS;
  protected readonly splitValid = computed(() => {
    const count = this.splitCount();
    return Number.isInteger(count) && count >= 1 && count <= MAX_INSTALLMENTS;
  });
  /** The clinic's day, not the UTC one: between midnight and 2 AM in Cairo the UTC day is still yesterday. */
  protected readonly clinicTime = inject(ClinicTime);
  protected readonly firstDueOn = signal(this.clinicTime.today());
  protected readonly installmentsOn = computed(() => this.features.features().dentalInstallments === true);
  /** Writing a plan is the doctor's or the admin's work; the desk reads plans and records the money (Ahmed, Dec 19, 2026). */
  protected readonly canPlan = computed(() => this.auth.role() === 'Doctor' || this.auth.isClinicAdmin() === true);
  /** Only the clinic admin cancels a recorded payment (Ahmed, Dec 19, 2026). */
  protected readonly canCancel = computed(() => this.auth.isClinicAdmin() === true);
  protected readonly teeth = signal<number[]>([]);

  /**
   * The plan discount is the clinic admin's, behind its own switch (F8, Dec 22, 2026). The cap is the clinic's own
   * percentage; the server holds the platform's 50 above it and refuses anything over either.
   */
  protected readonly discountOn = computed(
    () => this.features.isOn('treatmentPlanDiscount') && this.auth.isClinicAdmin() === true,
  );
  protected readonly cap = signal(20);
  protected readonly discountPercent = signal<number | null>(null);
  protected readonly discountReason = signal('');
  protected readonly savingDiscount = signal(false);
  protected readonly discountValid = computed(() => {
    const percent = this.discountPercent();
    return percent !== null && percent > 0 && percent <= this.cap() && this.discountReason().trim().length >= 5;
  });

  /** The lines are a percentage of the quote the discount was given on, so they are locked while one is on. */
  protected readonly locked = computed(() => (this.detail()?.discountEgp ?? 0) > 0);

  /** A cancelled or completed plan takes no discount; the server says so too. */
  protected canDiscount(plan: TreatmentPlan): boolean {
    return this.discountOn() && (plan.status === 'Draft' || plan.status === 'Active');
  }

  protected readonly name = (ar: string, en: string) => localized(this.lang.language(), ar, en);

  constructor() {
    effect(() => {
      const userId = this.userId();
      const memberId = this.memberId();
      this.detail.set(null);
      this.money.set(null);
      this.load(userId, memberId);
    });
  }

  protected openNew(): void {
    const ref = this.dialog.open<PlanDialog, PlanDialogData, PlanDialogResult>(PlanDialog, {
      width: '720px',
      maxWidth: '96vw',
      data: {
        userId: this.userId(),
        familyMemberId: this.memberId() || null,
        procedures: this.procedures().filter((p) => p.isActive),
        teeth: this.teeth(),
      },
    });
    ref
      .afterClosed()
      .pipe(filter((plan): plan is PlanDialogResult => !!plan))
      .subscribe((plan) => {
        this.toast.success('plans.saved');
        this.detail.set(plan);
        this.loadMoney(plan.id);
        this.load(this.userId(), this.memberId());
      });
  }

  protected open(plan: PlanSummary): void {
    this.plansApi.get(plan.id).subscribe((full) => {
      this.detail.set(full);
      this.loadMoney(full.id);
      this.loadCap();
    });
  }

  private loadCap(): void {
    if (!this.discountOn()) return;
    this.clinicApi.planDiscountCap().subscribe((c) => this.cap.set(c.maxPercent));
  }

  protected applyDiscount(): void {
    const plan = this.detail();
    const percent = this.discountPercent();
    if (!plan || percent === null || !this.discountValid() || this.savingDiscount()) return;
    this.savingDiscount.set(true);
    this.plansApi.setDiscount(plan.id, { percent, reason: this.discountReason().trim() }).subscribe({
      next: (m) => this.discountDone(plan.id, m, 'plans.discount.saved'),
      error: () => this.savingDiscount.set(false),
    });
  }

  protected clearDiscount(): void {
    const plan = this.detail();
    if (!plan || this.savingDiscount()) return;
    this.dialog
      .open(ConfirmDialog, {
        data: { titleKey: 'plans.discount.clearTitle', messageKey: 'plans.discount.clearBody', destructive: true },
      })
      .afterClosed()
      .pipe(filter((yes) => yes === true))
      .subscribe(() => {
        this.savingDiscount.set(true);
        this.plansApi.clearDiscount(plan.id).subscribe({
          next: (m) => this.discountDone(plan.id, m, 'plans.discount.cleared'),
          error: () => this.savingDiscount.set(false),
        });
      });
  }

  /** The plan, its schedule and the list all read the new total from the server, never from arithmetic done here. */
  private discountDone(planId: string, m: PlanMoney, toastKey: string): void {
    this.savingDiscount.set(false);
    this.toast.success(toastKey);
    this.discountPercent.set(null);
    this.discountReason.set('');
    if (this.installmentsOn()) this.money.set(m);
    this.plansApi.get(planId).subscribe((full) => this.detail.set(full));
    this.load(this.userId(), this.memberId());
  }

  /** The plan's money, only when the clinic turned installments on. */
  protected loadMoney(planId: string): void {
    if (!this.installmentsOn()) {
      this.money.set(null);
      return;
    }
    this.moneyApi.get(planId).subscribe((m) => this.money.set(m));
  }

  protected split(): void {
    const plan = this.detail();
    if (!plan || !this.splitValid()) return;
    this.moneyApi
      // A cleared date is null, so the server starts from the clinic's own day; it refuses an empty string.
      .split(plan.id, { count: this.splitCount(), firstDueOn: this.firstDueOn() || null })
      .subscribe((m) => {
        this.toast.success('plans.saved');
        this.money.set(m);
      });
  }

  protected startPayment(installment: { id: string; dueOn: string; remainingEgp: number }): void {
    this.paying.set(installment);
    this.payAmount.set(installment.remainingEgp);
    this.payMethod.set('Cash');
    this.payReference.set('');
  }

  protected readonly maxAmountLabel = MAX_AMOUNT_LABEL;

  /** D5: a payment over a million is refused by the API, so the field says so before the form is sent. */
  protected payTooLarge(): boolean {
    return overLimit(this.payAmount());
  }

  protected recordPayment(): void {
    const plan = this.detail();
    const installment = this.paying();
    if (!plan || !installment || this.payTooLarge()) return;
    this.moneyApi
      .pay(plan.id, installment.id, {
        amountEgp: Number(this.payAmount()),
        method: this.payMethod(),
        referenceNumber: this.payMethod() === 'Cash' ? null : this.payReference().trim() || null,
      })
      .subscribe((m) => {
        this.toast.success('plans.saved');
        this.money.set(m);
        this.paying.set(null);
      });
  }

  /** Cancelling is the clinic admin's call, and it asks for a reason: the row stays, marked cancelled. */
  protected cancelPayment(installmentId: string, payment: PlanPayment): void {
    const plan = this.detail();
    if (!plan) return;
    this.dialog
      .open(ConfirmDialog, {
        data: {
          titleKey: 'plans.cancelPaymentTitle',
          messageKey: 'plans.cancelPaymentBody',
          messageParams: { amount: egp(payment.amountEgp) },
          destructive: true,
          reason: { labelKey: 'plans.cancelReason', required: true, maxLength: 500 },
        },
      })
      .afterClosed()
      .pipe(filter((reason): reason is string => typeof reason === 'string' && reason.trim().length > 0))
      .subscribe((reason) => {
        this.moneyApi.cancelPayment(plan.id, installmentId, payment.id, reason.trim()).subscribe((m) => {
          this.toast.success('plans.saved');
          this.money.set(m);
        });
      });
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement | HTMLSelectElement).value;
  }

  protected number(event: Event): number {
    return Number((event.target as HTMLInputElement).value);
  }

  /** There is no way back from a cancelled plan on this screen, so it asks first. */
  protected cancelPlan(): void {
    this.dialog
      .open(ConfirmDialog, {
        data: {
          titleKey: 'plans.cancelTitle',
          messageKey: 'plans.cancelBody',
          confirmKey: 'plans.cancel',
          cancelKey: 'plans.keep',
          destructive: true,
        },
      })
      .afterClosed()
      .pipe(filter((yes) => yes === true))
      .subscribe(() => this.setStatus('Cancelled'));
  }

  protected setStatus(status: TreatmentPlanStatus): void {
    const plan = this.detail();
    if (!plan) return;
    this.plansApi.update(plan.id, { status }).subscribe((updated) => {
      this.toast.success('plans.saved');
      this.detail.set(updated);
      this.load(this.userId(), this.memberId());
    });
  }

  protected remove(plan: PlanSummary): void {
    this.dialog
      .open(ConfirmDialog, { data: { titleKey: 'plans.deleteTitle', messageKey: 'plans.deleteBody', destructive: true } })
      .afterClosed()
      .pipe(filter((yes) => yes === true))
      .subscribe(() => {
        this.plansApi.remove(plan.id).subscribe(() => {
          if (this.detail()?.id === plan.id) this.detail.set(null);
          this.toast.success('plans.deleted');
          this.load(this.userId(), this.memberId());
        });
      });
  }

  protected removeStage(stage: PlanStage): void {
    const plan = this.detail();
    if (!plan) return;
    this.plansApi.removeStage(plan.id, stage.id).subscribe((updated) => {
      this.toast.success('plans.saved');
      this.detail.set(updated);
      this.load(this.userId(), this.memberId());
    });
  }

  protected removeItem(stage: PlanStage, itemId: string): void {
    const plan = this.detail();
    if (!plan) return;
    this.plansApi.removeItem(plan.id, stage.id, itemId).subscribe((updated) => {
      this.toast.success('plans.saved');
      this.detail.set(updated);
      this.load(this.userId(), this.memberId());
    });
  }

  private load(userId: string, memberId: string | null): void {
    this.loading.set(true);
    this.plansApi.list(userId, memberId).subscribe({
      next: (rows) => {
        this.plans.set(rows);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
    this.proceduresApi.list().subscribe((rows) => this.procedures.set(rows));
    this.patientsApi
      .chart(userId, memberId)
      .subscribe((entries) => this.teeth.set([...new Set(entries.map((e: ToothEntry) => e.tooth))].sort((a, b) => a - b)));
  }
}
