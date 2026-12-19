import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { TranslatePipe } from '@ngx-translate/core';
import { filter } from 'rxjs';

import { PatientsApi } from '../../core/api/patients.api';
import {
  ClinicProcedure,
  PlanStage,
  PlanSummary,
  ToothEntry,
  TreatmentPlan,
  TreatmentPlanStatus,
} from '../../core/api/phase2.models';
import { PlansApi } from '../../core/api/plans.api';
import { ProceduresApi } from '../../core/api/procedures.api';
import { AuthService } from '../../core/auth/auth.service';
import { ToastService } from '../../core/http/toast.service';
import { LanguageService } from '../../core/i18n/language.service';
import { localized } from '../../core/i18n/localized';
import { egp } from '../../core/util/format';
import { ConfirmDialog } from '../../shared/confirm-dialog';
import { PlanDialog, PlanDialogResult } from './plan-dialog';

/**
 * item 10: the patient's treatment plans. The doctor builds a plan from the dental chart — treatments and teeth — in
 * stages, and every line carries the clinic's price for that treatment as it stood when the line was written, so a
 * later change to the price list never rewrites a quote the patient already has.
 */
@Component({
  selector: 'app-treatment-plans',
  imports: [MatButton, MatIconButton, MatIcon, MatProgressBar, TranslatePipe],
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
                    {{ 'plans.stageCount' | translate: { count: p.stageCount, items: p.itemCount } }}
                  </div>
                </td>
                <td>{{ 'plans.status.' + p.status | translate }}</td>
                <td class="ltr-text">{{ egp(p.totalEgp) }} {{ 'common.egp' | translate }}</td>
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
          @if (plan.note) {
            <p class="muted" dir="auto">{{ plan.note }}</p>
          }

          @for (stage of plan.stages; track stage.id) {
            <div class="stage">
              <div class="stage-head">
                <strong dir="auto">{{ stage.sortOrder + 1 }}. {{ stage.title }}</strong>
                <span class="muted ltr-text">{{ egp(stage.subtotalEgp) }} {{ 'common.egp' | translate }}</span>
                <button mat-icon-button type="button" (click)="removeStage(stage)" [attr.aria-label]="'plans.removeStage' | translate">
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
                  <button mat-icon-button type="button" (click)="removeItem(stage, item.id)" [attr.aria-label]="'plans.removeLine' | translate">
                    <mat-icon>close</mat-icon>
                  </button>
                </div>
              }
              @if (stage.items.length === 0) {
                <p class="muted small">{{ 'plans.stageEmpty' | translate }}</p>
              }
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
              <button mat-stroked-button type="button" (click)="setStatus('Cancelled')">{{ 'plans.cancel' | translate }}</button>
            }
            </div>
          }
        </div>
      }
    </section>
  `,
  styles: `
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
  `,
})
export class TreatmentPlans {
  readonly userId = input.required<string>();
  readonly memberId = input<string | null>(null);

  private readonly plansApi = inject(PlansApi);
  private readonly proceduresApi = inject(ProceduresApi);
  private readonly patientsApi = inject(PatientsApi);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(ToastService);
  private readonly lang = inject(LanguageService);
  private readonly auth = inject(AuthService);

  /** Writing a plan is the doctor's or the admin's work; the desk reads plans and records the money (Ahmed, Dec 19, 2026). */
  protected readonly canPlan = computed(() => this.auth.role() === 'Doctor' || this.auth.isClinicAdmin() === true);

  protected readonly egp = egp;
  protected readonly plans = signal<PlanSummary[]>([]);
  protected readonly detail = signal<TreatmentPlan | null>(null);
  protected readonly loading = signal(false);
  protected readonly procedures = signal<ClinicProcedure[]>([]);
  protected readonly teeth = signal<number[]>([]);

  protected readonly name = (ar: string, en: string) => localized(this.lang.language(), ar, en);

  constructor() {
    effect(() => {
      const userId = this.userId();
      const memberId = this.memberId();
      this.detail.set(null);
      this.load(userId, memberId);
    });
  }

  protected openNew(): void {
    const ref = this.dialog.open<PlanDialog, unknown, PlanDialogResult>(PlanDialog, {
      width: '720px',
      data: {
        procedures: this.procedures().filter((p) => p.isActive),
        teeth: this.teeth(),
      },
    });
    ref
      .afterClosed()
      .pipe(filter((result): result is PlanDialogResult => !!result))
      .subscribe((result) => {
        this.plansApi.create(this.userId(), { ...result, familyMemberId: this.memberId() }).subscribe((plan) => {
          this.toast.success('plans.saved');
          this.detail.set(plan);
          this.load(this.userId(), this.memberId());
        });
      });
  }

  protected open(plan: PlanSummary): void {
    this.plansApi.get(plan.id).subscribe((full) => this.detail.set(full));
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
