import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { TranslatePipe } from '@ngx-translate/core';
import { filter } from 'rxjs';

import { BlockedPatient, PatientBlocksApi } from '../../core/api/patient-blocks.api';
import { ClinicTime } from '../../core/time/clinic-time.service';
import { FeaturesService } from '../../core/config/features.service';
import { ToastService } from '../../core/http/toast.service';
import { ConfirmDialog, ConfirmDialogData } from '../../shared/confirm-dialog';
import { PhonePipe } from '../../shared/phone.pipe';

/** The clinic-admin list of patients currently blocked from booking at this clinic. */
@Component({
  selector: 'app-patient-blocks',
  imports: [MatButton, MatIcon, MatProgressBar, RouterLink, TranslatePipe, PhonePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <div class="page-title">
        <h1>{{ 'blocks.title' | translate }}</h1>
      </div>
      <p class="muted intro">{{ 'blocks.intro' | translate }}</p>

      <section class="panel box" aria-live="polite">
        @if (loading()) {
          <mat-progress-bar mode="indeterminate" />
        }
        @if (loadFailed()) {
          <div class="load-error" role="alert">
            <p>{{ 'blocks.loadFailed' | translate }}</p>
            <button mat-stroked-button type="button" (click)="load()">
              <mat-icon>refresh</mat-icon>{{ 'blocks.retry' | translate }}
            </button>
          </div>
        } @else if (!loading() && rows().length === 0) {
          <p class="muted empty">{{ 'blocks.empty' | translate }}</p>
        } @else if (rows().length > 0) {
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th scope="col">{{ 'blocks.patient' | translate }}</th>
                  <th scope="col">{{ 'blocks.phone' | translate }}</th>
                  <th scope="col">{{ 'blocks.reason' | translate }}</th>
                  <th scope="col">{{ 'blocks.sourceLabel' | translate }}</th>
                  <th scope="col">{{ 'blocks.blockedBy' | translate }}</th>
                  <th scope="col">{{ 'blocks.upcoming' | translate }}</th>
                  <th scope="col">{{ 'common.actions' | translate }}</th>
                </tr>
              </thead>
              <tbody>
                @for (row of rows(); track row.patientUserId) {
                  <tr>
                    <td [attr.data-label]="'blocks.patient' | translate">
                      @if (patientRecordsOn()) {
                        <a [routerLink]="['/patients', row.patientUserId]" dir="auto">
                          {{ row.fullName || ('patients.noName' | translate) }}
                        </a>
                      } @else {
                        <span dir="auto">{{ row.fullName || ('patients.noName' | translate) }}</span>
                      }
                    </td>
                    <td [attr.data-label]="'blocks.phone' | translate">
                      @if (row.phone) {
                        <span class="ltr-text">{{ row.phone | phone }}</span>
                      } @else {
                        <span class="muted">—</span>
                      }
                    </td>
                    <td [attr.data-label]="'blocks.reason' | translate">
                      <span class="reason" dir="auto" [title]="row.reason">{{ row.reason }}</span>
                    </td>
                    <td [attr.data-label]="'blocks.sourceLabel' | translate">
                      <span class="chip" [class.auto]="row.source === 'AutoNoShow'">
                        {{ ('blocks.source.' + row.source) | translate }}
                      </span>
                    </td>
                    <td [attr.data-label]="'blocks.blockedBy' | translate">
                      @if (row.blockedByName) {
                        <span dir="auto">{{ row.blockedByName }}</span>
                        <span class="muted small">{{ clinicTime.date(row.blockedAt) }} · {{ clinicTime.time(row.blockedAt) }}</span>
                      } @else {
                        <span>{{ 'blocks.byAutomatic' | translate }}</span>
                        <span class="muted small">{{ clinicTime.date(row.blockedAt) }} · {{ clinicTime.time(row.blockedAt) }}</span>
                      }
                    </td>
                    <td [attr.data-label]="'blocks.upcoming' | translate">
                      <span class="ltr-text count">{{ row.upcomingCount }}</span>
                      @if (row.upcomingCount > 0) {
                        <button mat-button type="button" class="cancel-link" (click)="askCancel(row)">
                          {{ 'blocks.cancelUpcoming' | translate }}
                        </button>
                      }
                    </td>
                    <td [attr.data-label]="'common.actions' | translate">
                      <div class="actions">
                        <button mat-button type="button" [disabled]="busyId() === row.patientUserId" (click)="askUnblock(row)">
                          {{ 'blocks.unblock' | translate }}
                        </button>
                        @if (patientRecordsOn()) {
                          <a mat-button [routerLink]="['/patients', row.patientUserId]">
                            {{ 'blocks.openRecord' | translate }}
                          </a>
                        }
                      </div>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </section>
    </div>
  `,
  styles: `
    .box {
      padding: 20px;
      margin-block-end: 16px;
    }
    .intro {
      margin-block: 8px 16px;
      max-width: 80ch;
    }
    .empty {
      margin: 0;
      padding-block: 16px;
    }
    .load-error {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px;
    }
    .load-error p {
      margin: 0;
    }
    .table-wrap {
      overflow-x: auto;
    }
    .data-table {
      width: 100%;
      table-layout: fixed;
    }
    .data-table th {
      white-space: normal;
    }
    .data-table th:nth-child(1) { width: 12%; }
    .data-table th:nth-child(2) { width: 14%; }
    .data-table th:nth-child(3) { width: 16%; }
    .data-table th:nth-child(4) { width: 13%; }
    .data-table th:nth-child(5) { width: 14%; }
    .data-table th:nth-child(6) { width: 14%; }
    .data-table th:nth-child(7) { width: 17%; }
    .data-table td {
      overflow-wrap: anywhere;
      vertical-align: top;
    }
    .data-table td:nth-child(2) .ltr-text {
      font-size: 12px;
    }
    .reason {
      display: -webkit-box;
      overflow: hidden;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      white-space: normal;
    }
    .small {
      display: block;
      margin-block-start: 4px;
      font-size: 12px;
    }
    .chip {
      display: inline-block;
      max-width: 100%;
      padding: 2px 8px;
      border-radius: 999px;
      background: var(--ml-surface-container, #eee);
      font-size: 12px;
      white-space: normal;
    }
    .chip.auto {
      background: var(--ml-warning-bg, #fff4d6);
    }
    .count {
      display: inline-block;
      min-width: 1.5em;
    }
    .cancel-link {
      display: block;
      padding-inline: 0;
      text-align: start;
      line-height: 1.35;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 2px;
    }
    @media (max-width: 700px) {
      .box { padding: 12px; }
      .table-wrap { overflow: visible; }
      .data-table tbody td[data-label] {
        padding-inline-start: 46%;
      }
    }
  `,
})
export class PatientBlocks {
  private readonly api = inject(PatientBlocksApi);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(ToastService);
  private readonly features = inject(FeaturesService);
  protected readonly patientRecordsOn = computed(() => this.features.isOn('patientRecords'));
  protected readonly clinicTime = inject(ClinicTime);

  protected readonly rows = signal<BlockedPatient[]>([]);
  protected readonly loading = signal(true);
  protected readonly loadFailed = signal(false);
  protected readonly busyId = signal<string | null>(null);

  constructor() {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.loadFailed.set(false);
    this.api.list().subscribe({
      next: (rows) => {
        this.rows.set(rows);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadFailed.set(true);
      },
    });
  }

  protected askUnblock(row: BlockedPatient): void {
    this.dialog
      .open(ConfirmDialog, {
        data: {
          titleKey: 'blocks.unblockTitle',
          messageKey: 'blocks.unblockMessage',
          messageParams: { name: row.fullName || row.phone },
          confirmKey: 'blocks.unblock',
          reason: { labelKey: 'blocks.unblockNote', required: false, maxLength: 300 },
        } satisfies ConfirmDialogData,
      })
      .afterClosed()
      .pipe(filter((value): value is string => typeof value === 'string'))
      .subscribe((note) => {
        this.busyId.set(row.patientUserId);
        this.api.unblock(row.patientUserId, note.trim() || null).subscribe({
          next: () => {
            this.toast.success('blocks.unblocked');
            this.load();
            this.busyId.set(null);
          },
          error: (error) => {
            this.busyId.set(null);
            this.toast.error(error);
            this.load();
          },
        });
      });
  }

  protected askCancel(row: BlockedPatient): void {
    if (row.upcomingCount <= 0 || this.busyId() === row.patientUserId) return;
    this.dialog
      .open(ConfirmDialog, {
        data: {
          titleKey: 'blocks.cancelUpcomingTitle',
          messageKey: 'blocks.cancelUpcomingMessage',
          messageParams: { count: row.upcomingCount },
          confirmKey: 'blocks.cancelUpcoming',
          cancelKey: 'blocks.keepBookings',
          focusCancel: true,
          reason: { labelKey: 'blocks.cancelUpcomingReason', required: false, maxLength: 500 },
        } satisfies ConfirmDialogData,
      })
      .afterClosed()
      .pipe(filter((value): value is string => typeof value === 'string'))
      .subscribe((reason) => this.cancel(row, reason.trim() || null));
  }

  private cancel(row: BlockedPatient, reason: string | null): void {
    this.busyId.set(row.patientUserId);
    this.api.cancelUpcoming(row.patientUserId, reason).subscribe({
      next: ({ cancelled }) => {
        this.toast.success(cancelled > 0 ? 'blocks.cancelUpcomingDone' : 'blocks.cancelUpcomingNone', { count: cancelled });
        this.load();
        this.busyId.set(null);
      },
      error: (error) => {
        this.busyId.set(null);
        this.toast.error(error);
        this.load();
      },
    });
  }
}
