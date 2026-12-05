import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal } from '@angular/core';
import { MatProgressBar } from '@angular/material/progress-bar';
import { TranslatePipe } from '@ngx-translate/core';

import { TeamApi } from '../../core/api/team.api';
import { SalaryHistoryEntry, StaffAuditEntry, StaffMember } from '../../core/api/team.models';
import { ClinicTime } from '../../core/time/clinic-time.service';
import { egp } from '../../core/util/format';
import { Drawer } from '../../shared/drawer';

/** What a staff record has been paid and what was done to it. */
@Component({
  selector: 'app-staff-history-drawer',
  imports: [Drawer, MatProgressBar, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-drawer [heading]="member().fullName" (closed)="closed.emit()">
      @if (loading()) {
        <mat-progress-bar mode="indeterminate" />
      }

      <h3>{{ 'team.salaryHistory' | translate }}</h3>
      @if (salaries().length === 0) {
        <p class="empty-state">{{ 'team.noHistory' | translate }}</p>
      } @else {
        <table class="data-table">
          <thead>
            <tr>
              <th scope="col">{{ 'team.effectiveFrom' | translate }}</th>
              <th scope="col">{{ 'team.salary' | translate }}</th>
              <th scope="col">{{ 'team.when' | translate }}</th>
            </tr>
          </thead>
          <tbody>
            @for (h of salaries(); track h.id) {
              <tr>
                <td [attr.data-label]="'team.effectiveFrom' | translate">
                  {{ clinicTime.keyLabel(h.effectiveFrom, 'ccc d LLL yyyy') }}
                </td>
                <td [attr.data-label]="'team.salary' | translate">
                  <span class="ltr-text">{{ money(h.monthlySalaryEgp) }}</span>
                  {{ 'common.egp' | translate }}
                </td>
                <td [attr.data-label]="'team.when' | translate">
                  {{ clinicTime.date(h.createdAt) }}
                </td>
              </tr>
            }
          </tbody>
        </table>
      }

      <h3>{{ 'team.audit' | translate }}</h3>
      @if (entries().length === 0) {
        <p class="empty-state">{{ 'team.noAudit' | translate }}</p>
      } @else {
        <ul class="log">
          @for (e of entries(); track e.id) {
            <li>
              <div class="log-head">
                <span class="pill info">{{ 'team.actions.' + e.action | translate }}</span>
                <span class="muted small">{{ clinicTime.date(e.createdAt) }}</span>
              </div>
              @if (e.reason) {
                <div class="small" dir="auto">{{ e.reason }}</div>
              }
              @if (changeOf(e); as change) {
                <div class="small muted ltr-text">{{ change }}</div>
              }
            </li>
          }
        </ul>
      }
    </app-drawer>
  `,
  styles: `
    h3 {
      margin-block: 16px 8px;
      font-size: 14px;
    }
    .log {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 10px;
    }
    .log-head {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .small {
      font-size: 12px;
    }
  `,
})
export class StaffHistoryDrawer {
  readonly member = input.required<StaffMember>();
  readonly closed = output<void>();

  private readonly api = inject(TeamApi);
  protected readonly clinicTime = inject(ClinicTime);

  protected readonly salaries = signal<SalaryHistoryEntry[]>([]);
  protected readonly entries = signal<StaffAuditEntry[]>([]);
  protected readonly loading = signal(true);

  constructor() {
    effect(() => {
      const id = this.member().id;
      this.loading.set(true);
      this.api.salaryHistory(id).subscribe({
        next: (rows) => this.salaries.set(rows),
        error: () => this.salaries.set([]),
      });
      this.api.audit(id).subscribe({
        next: (rows) => {
          this.entries.set(rows);
          this.loading.set(false);
        },
        error: () => this.loading.set(false),
      });
    });
  }

  protected money(value: number): string {
    return egp(value);
  }

  /** The salary before and after, when the entry carries both: the only fields worth showing in a line. */
  protected changeOf(entry: StaffAuditEntry): string {
    const before = this.salaryOf(entry.beforeJson);
    const after = this.salaryOf(entry.afterJson);
    if (before === null && after === null) return '';
    if (before === null) return `→ ${egp(after as number)}`;
    if (after === null) return `${egp(before)} →`;
    return before === after ? egp(before) : `${egp(before)} → ${egp(after)}`;
  }

  private salaryOf(json: string | null): number | null {
    if (!json) return null;
    try {
      const parsed = JSON.parse(json) as { monthlySalaryEgp?: number | string };
      const value = parsed.monthlySalaryEgp;
      return value === undefined || value === null ? null : Number(value);
    } catch {
      return null;
    }
  }
}
