import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatOption, MatSelect } from '@angular/material/select';
import { TranslatePipe } from '@ngx-translate/core';
import { interval } from 'rxjs';

import { AppointmentsApi } from '../../core/api/appointments.api';
import { DoctorsApi } from '../../core/api/doctors.api';
import { Doctor } from '../../core/api/models';
import { DashboardQueueEntry } from '../../core/api/phase2.models';
import { FeaturesService } from '../../core/config/features.service';
import { ToastService } from '../../core/http/toast.service';
import { LanguageService } from '../../core/i18n/language.service';
import { localized } from '../../core/i18n/localized';
import { Clock } from '../../core/time/clock';
import { ClinicTime } from '../../core/time/clinic-time.service';
import { StatusChip } from '../../shared/status-chip';
import { PhonePipe } from '../../shared/phone.pipe';
import { availableActions } from '../appointments/appointment-actions';
import { CompleteVisitDialog, CompleteVisitResult } from './complete-visit-dialog';

/** The queue reloads by itself this often (ms) so it stays current without pressing refresh. */
export const QUEUE_REFRESH_MS = 30_000;

/** liveQueue: today's queue - with the doctor, checked-in by arrival, then upcoming. */
@Component({
  selector: 'app-queue',
  imports: [
    PhonePipe,
    MatButton,
    MatFormField,
    MatLabel,
    MatSelect,
    MatOption,
    MatIcon,
    MatProgressBar,
    StatusChip,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <div class="page-title">
        <h1>{{ 'queue.title' | translate }}</h1>
        <button mat-stroked-button type="button" (click)="load()">
          <mat-icon>refresh</mat-icon>{{ 'agenda.refresh' | translate }}
        </button>
      </div>
      <p class="muted intro">{{ 'queue.intro' | translate }}</p>

      @if (doctors().length > 1) {
        <div class="filters">
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ 'agenda.doctor' | translate }}</mat-label>
            <mat-select [value]="doctorId()" (selectionChange)="doctorId.set($event.value)">
              <mat-option value="">{{ 'common.all' | translate }}</mat-option>
              @for (d of doctors(); track d.id) {
                <mat-option [value]="d.id">{{ doctorName(d) }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
        </div>
      }

      <section class="panel">
        @if (loading()) {
          <mat-progress-bar mode="indeterminate" />
        }
        @if (entries().length === 0 && !loading()) {
          <p class="empty-state">{{ 'queue.empty' | translate }}</p>
        } @else {
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">{{ 'agenda.col.patient' | translate }}</th>
                  <th scope="col">{{ 'agenda.col.phone' | translate }}</th>
                  <th scope="col">{{ 'agenda.col.doctor' | translate }}</th>
                  <th scope="col">{{ 'agenda.col.time' | translate }}</th>
                  <th scope="col">{{ 'agenda.col.status' | translate }}</th>
                  <th scope="col">{{ 'queue.col.checkedIn' | translate }}</th>
                  <th scope="col" class="actions-cell">
                    <span class="sr-only">{{ 'common.actions' | translate }}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                @for (e of entries(); track e.appointment.id) {
                  <tr>
                    <td [attr.data-label]="'queue.col.position' | translate">
                      <strong>{{ e.position }}</strong>
                    </td>
                    <td [attr.data-label]="'agenda.col.patient' | translate">
                      <span class="name" dir="auto" [title]="e.appointment.patient.fullName || ''">{{
                        e.appointment.patient.fullName || '-'
                      }}</span>
                      @if (e.appointment.blocked) {
                        <span class="chip bad">{{ 'agenda.blocked' | translate }}</span>
                      }
                      @if (e.appointment.familyMember; as m) {
                        <div class="muted small">
                          {{ 'waitingList.forMember' | translate: { name: m.fullName } }}
                        </div>
                      }
                    </td>
                    <td [attr.data-label]="'agenda.col.phone' | translate">
                      <span class="ltr-text">{{ e.appointment.patient.phone | phone }}</span>
                    </td>
                    <td class="doctor" [attr.data-label]="'agenda.col.doctor' | translate">
                      <span dir="auto" [title]="e.appointment.doctor.name">{{
                        e.appointment.doctor.name
                      }}</span>
                    </td>
                    <td class="time" [attr.data-label]="'agenda.col.time' | translate">
                      <span class="ltr-text">{{ clinicTime.time(e.appointment.startsAt) }}</span>
                    </td>
                    <td [attr.data-label]="'agenda.col.status' | translate">
                      <app-status-chip [status]="e.appointment.status" />
                    </td>
                    <td class="checked-in" [attr.data-label]="'queue.col.checkedIn' | translate">
                      @if (e.appointment.checkedInAt) {
                        <span class="ltr-text">{{
                          clinicTime.time(e.appointment.checkedInAt)
                        }}</span>
                      } @else {
                        <span class="muted">-</span>
                      }
                    </td>
                    <td class="end actions-cell">
                      @if (e.appointment.status === 'Confirmed') {
                        <button
                          mat-stroked-button
                          class="row-action"
                          type="button"
                          [attr.aria-label]="'queue.checkIn' | translate"
                          [title]="'queue.checkIn' | translate"
                          [disabled]="busyId() === e.appointment.id"
                          (click)="checkIn(e)"
                        >
                          <mat-icon>how_to_reg</mat-icon><span class="label">{{ 'queue.checkIn' | translate }}</span>
                        </button>
                      }
                      @if (e.appointment.status === 'CheckedIn') {
                        <button
                          mat-stroked-button
                          class="row-action"
                          type="button"
                          [attr.aria-label]="'queue.start' | translate"
                          [title]="'queue.start' | translate"
                          [disabled]="busyId() === e.appointment.id"
                          (click)="start(e)"
                        >
                          <mat-icon>play_arrow</mat-icon><span class="label">{{ 'queue.start' | translate }}</span>
                        </button>
                      }
                      @if (e.appointment.status === 'InProgress') {
                        <button
                          mat-stroked-button
                          class="row-action"
                          type="button"
                          [attr.aria-label]="'queue.complete' | translate"
                          [title]="'queue.complete' | translate"
                          [disabled]="busyId() === e.appointment.id"
                          (click)="complete(e)"
                        >
                          <mat-icon>check_circle</mat-icon><span class="label">{{ 'queue.complete' | translate }}</span>
                        </button>
                      }
                      @if (canNoShow(e)) {
                        <button
                          mat-stroked-button
                          class="row-action"
                          type="button"
                          [attr.aria-label]="'queue.noShow' | translate"
                          [title]="'queue.noShow' | translate"
                          [disabled]="busyId() === e.appointment.id"
                          (click)="noShow(e)"
                        >
                          <mat-icon>person_off</mat-icon><span class="label">{{ 'queue.noShow' | translate }}</span>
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
    </div>
  `,
  styles: `
    .intro {
      margin-block: -8px 16px;
    }
    .small {
      font-size: 12px;
    }
    /* The queue has eight columns and they have to fit the panel: the two name columns take one line each and stop
       at 18ch, the padding is tighter than the dashboard's other tables, and the times keep their own width. Nothing
       is dropped, and nothing ends up under the pinned actions column. */
    @media (min-width: 701px) {
      td,
      th {
        padding-inline: 8px;
      }
      .doctor span {
        display: inline-block;
        max-inline-size: 18ch;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        vertical-align: bottom;
      }
      .name {
        display: inline-block;
        max-inline-size: 18ch;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        vertical-align: bottom;
      }

      /* The times are the one thing on the row that must never be cut: they keep their own width, so the pinned
         actions column has nothing to sit on top of. */
      .time,
      .checked-in {
        white-space: nowrap;
      }
      .time {
        min-inline-size: 84px;
      }
      .checked-in {
        min-inline-size: 108px;
      }

      /* The row actions are the desk's next move, so the column and its heading stay at the inline end while the
         table scrolls sideways - never behind it. */
      .actions-cell {
        position: sticky;
        inset-inline-end: 0;
        z-index: 1;
        background: var(--mat-sys-surface-container-lowest);
        border-inline-start: 1px solid var(--mat-sys-outline-variant);
      }
    }

    /* A name with no spaces has nothing to wrap at, so in the card layout it used to break anywhere and run down the
       card - twenty lines for a long imported name. Two lines and an ellipsis keep the row a row; the full name stays
       in the tooltip. */
    @media (max-width: 700px) {
      .name {
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
        overflow-wrap: anywhere;
      }
    }

    /* Below 1400px the buttons shrink to their icon, with the word kept in the tooltip and the accessible name. */
    @media (min-width: 701px) and (max-width: 1399px) {
      .actions-cell .label {
        display: none;
      }
      .actions-cell .row-action {
        min-inline-size: 0;
        padding-inline: 6px;
      }
    }

  `,
})
export class Queue {
  private readonly api = inject(AppointmentsApi);
  private readonly doctorsApi = inject(DoctorsApi);
  private readonly dialog = inject(MatDialog);
  private readonly features = inject(FeaturesService);
  private readonly toast = inject(ToastService);
  private readonly languages = inject(LanguageService);
  private readonly clock = inject(Clock);
  protected readonly clinicTime = inject(ClinicTime);

  protected readonly doctors = signal<Doctor[]>([]);
  protected readonly doctorId = signal('');
  protected readonly entries = signal<DashboardQueueEntry[]>([]);
  protected readonly loading = signal(false);
  protected readonly busyId = signal<string | null>(null);

  constructor() {
    this.doctorsApi.list().subscribe((d) => this.doctors.set(d));
    effect(() => {
      const doctorId = this.doctorId();
      this.load(doctorId);
    });
    // Refresh in the background: no progress bar, and a failed refresh keeps the list on screen.
    interval(QUEUE_REFRESH_MS)
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.load(this.doctorId(), true));
  }

  protected load(doctorId = this.doctorId(), background = false): void {
    if (!background) this.loading.set(true);
    this.api.queue(doctorId || undefined).subscribe({
      next: (entries) => {
        this.entries.set(entries);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  /** "Didn't attend": a checked-in visit, or a confirmed one whose time has come. */
  protected canNoShow(entry: DashboardQueueEntry): boolean {
    const { status, startsAt, endsAt } = entry.appointment;
    return availableActions(status, startsAt, endsAt, this.clock.now()).noShow;
  }

  protected doctorName(d: Doctor): string {
    return localized(this.languages.language(), d.nameAr, d.nameEn);
  }

  protected checkIn(entry: DashboardQueueEntry): void {
    this.act(entry, 'checkIn', 'queue.checkedIn');
  }

  protected start(entry: DashboardQueueEntry): void {
    this.act(entry, 'start', 'queue.started');
  }

  protected complete(entry: DashboardQueueEntry): void {
    if (!this.features.isOn('followUpVisits')) {
      this.act(entry, 'complete', 'queue.completed');
      return;
    }
    // With follow-ups on, the desk picks when the patient comes back in the same step that closes the visit (F4).
    this.dialog
      .open<CompleteVisitDialog, void, CompleteVisitResult>(CompleteVisitDialog, {
        width: '420px',
        maxWidth: '95vw',
      })
      .afterClosed()
      .subscribe((result) => {
        if (result) this.act(entry, 'complete', 'queue.completed', result.followUpDays);
      });
  }

  protected noShow(entry: DashboardQueueEntry): void {
    this.act(entry, 'noShow', 'queue.noShowDone');
  }

  private act(
    entry: DashboardQueueEntry,
    action: 'checkIn' | 'start' | 'complete' | 'noShow',
    toastKey: string,
    followUpDays: number | null = null,
  ): void {
    const id = entry.appointment.id;
    this.busyId.set(id);
    const call =
      action === 'complete' ? this.api.complete(id, followUpDays) : this.api[action](id);
    call.subscribe({
      next: () => {
        this.busyId.set(null);
        this.toast.success(toastKey);
        this.load();
      },
      error: () => this.busyId.set(null),
    });
  }
}
