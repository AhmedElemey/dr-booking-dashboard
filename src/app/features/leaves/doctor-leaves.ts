import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatProgressBar } from '@angular/material/progress-bar';
import { TranslatePipe } from '@ngx-translate/core';
import { filter, switchMap } from 'rxjs';

import { LeavesApi } from '../../core/api/leaves.api';
import { DoctorLeave } from '../../core/api/leaves.models';
import { DashboardAppointment } from '../../core/api/models';
import { ToastService } from '../../core/http/toast.service';
import { ClinicTime } from '../../core/time/clinic-time.service';
import { ConfirmDialog } from '../../shared/confirm-dialog';
import { DateField } from '../../shared/date-field';
import { PhonePipe } from '../../shared/phone.pipe';
import { AppointmentDrawer } from '../appointments/appointment-drawer';

/**
 * doctorLeave: one doctor's days away, in his own page. The clinic admin enters a leave for any doctor and a doctor his
 * own. A leave closes his calendar: the bookings already inside it are listed here and are cancelled or moved through
 * the ordinary appointment drawer, so the patient gets the same message as any other cancellation.
 */
@Component({
  selector: 'app-doctor-leaves',
  imports: [
    ReactiveFormsModule,
    MatButton,
    MatIconButton,
    MatFormField,
    MatLabel,
    MatHint,
    MatInput,
    MatIcon,
    MatProgressBar,
    TranslatePipe,
    DateField,
    PhonePipe,
    AppointmentDrawer,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="panel box">
      <h2>{{ 'leaves.title' | translate }}</h2>
      <p class="muted intro">{{ 'leaves.intro' | translate }}</p>

      <form class="fields" [formGroup]="form" (ngSubmit)="add()" novalidate>
        <app-date-field
          [label]="'leaves.from' | translate"
          subscriptSizing="dynamic"
          formControlName="fromDate"
        />
        <app-date-field
          [label]="'leaves.to' | translate"
          subscriptSizing="dynamic"
          formControlName="toDate"
        />
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>{{ 'leaves.reason' | translate }}</mat-label>
          <input matInput formControlName="reason" maxlength="300" dir="auto" />
          <mat-hint>{{ 'leaves.reasonHint' | translate }}</mat-hint>
        </mat-form-field>
        <button mat-flat-button type="submit" [disabled]="saving()">
          <mat-icon>beach_access</mat-icon>{{ 'leaves.addAction' | translate }}
        </button>
      </form>

      @if (loading()) {
        <mat-progress-bar mode="indeterminate" />
      }
      @if (leaves().length === 0 && !loading()) {
        <p class="empty-state">{{ 'leaves.empty' | translate }}</p>
      } @else {
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{{ 'leaves.from' | translate }}</th>
                <th>{{ 'leaves.to' | translate }}</th>
                <th>{{ 'leaves.reason' | translate }}</th>
                <th>{{ 'leaves.state' | translate }}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              @for (leave of leaves(); track leave.id) {
                <tr [class.muted]="!leave.isActive">
                  <td><span class="ltr-text">{{ clinicTime.keyLabel(leave.fromDate) }}</span></td>
                  <td><span class="ltr-text">{{ clinicTime.keyLabel(leave.toDate) }}</span></td>
                  <td dir="auto">{{ leave.reason || '—' }}</td>
                  <td>
                    @if (leave.isActive) {
                      <span class="chip">{{ 'leaves.active' | translate }}</span>
                    } @else {
                      <span class="chip off">{{ 'leaves.cancelled' | translate }}</span>
                    }
                  </td>
                  <td class="actions">
                    <button
                      mat-button
                      type="button"
                      (click)="checkConflicts(leave)"
                      [attr.aria-label]="'leaves.conflicts' | translate"
                    >
                      <mat-icon>event_busy</mat-icon>{{ 'leaves.conflicts' | translate }}
                    </button>
                    @if (leave.isActive) {
                      <button
                        mat-button
                        type="button"
                        (click)="cancel(leave)"
                        [attr.aria-label]="'leaves.cancel' | translate"
                      >
                        <mat-icon>undo</mat-icon>{{ 'leaves.cancel' | translate }}
                      </button>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }

      @if (conflicts(); as c) {
        <div class="warning-box" role="alert">
          <mat-icon aria-hidden="true">warning</mat-icon>
          <div>
            <strong>{{ 'leaves.conflictsTitle' | translate: { count: c.list.length } }}</strong>
            <p class="note">{{ 'leaves.conflictsNote' | translate }}</p>
            @if (c.list.length === 0) {
              <p class="note">{{ 'leaves.noConflicts' | translate }}</p>
            } @else {
              <ul>
                @for (a of c.list; track a.id) {
                  <li>
                    <span class="ltr-text">{{ clinicTime.time(a.startsAt, a.timezone) }}</span>
                    ·
                    @if (a.patient.fullName) {
                      <span dir="auto">{{ a.patient.fullName }}</span>
                    } @else {
                      <span class="ltr-text">{{ a.patient.phone | phone }}</span>
                    }
                    ·
                    <button mat-button type="button" (click)="openAppointment.set(a.id)">
                      {{ 'leaves.openBooking' | translate }}
                    </button>
                  </li>
                }
              </ul>
            }
          </div>
          <button
            mat-icon-button
            type="button"
            [attr.aria-label]="'common.close' | translate"
            (click)="conflicts.set(null)"
          >
            <mat-icon>close</mat-icon>
          </button>
        </div>
      }
    </div>

    @if (openAppointment(); as appointmentId) {
      <app-appointment-drawer
        [appointmentId]="appointmentId"
        (changed)="reloadConflicts()"
        (closed)="openAppointment.set(null)"
      />
    }
  `,
  styles: `
    .fields {
      display: flex;
      flex-wrap: wrap;
      gap: 0.75rem;
      align-items: flex-start;
      margin-bottom: 1rem;
    }

    .table-wrap {
      overflow-x: auto;
    }

    table {
      width: 100%;
      border-collapse: collapse;
    }

    th,
    td {
      padding: 0.5rem;
      text-align: start;
      border-bottom: 1px solid var(--border, #e5e7eb);
    }

    .actions {
      display: flex;
      gap: 0.25rem;
      justify-content: flex-end;
    }

    .chip {
      display: inline-block;
      padding: 0.1rem 0.5rem;
      border-radius: 999px;
      background: var(--surface-muted, #f1f5f9);
      font-size: 0.8rem;
    }

    .chip.off {
      opacity: 0.7;
    }

    .warning-box {
      display: flex;
      gap: 0.75rem;
      align-items: flex-start;
      margin-top: 1rem;
      padding: 0.75rem 1rem;
      border-radius: 0.75rem;
      background: var(--warning-surface, #fff7ed);
    }

    .warning-box ul {
      margin: 0.25rem 0 0;
      padding-inline-start: 1.25rem;
    }

    .note {
      margin: 0.25rem 0 0;
    }

    .intro {
      margin-top: 0;
    }

    .empty-state {
      padding: 1rem 0;
    }
  `,
})
export class DoctorLeaves {
  private readonly api = inject(LeavesApi);
  private readonly fb = inject(FormBuilder);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(ToastService);
  protected readonly clinicTime = inject(ClinicTime);

  readonly doctorId = input.required<string>();

  protected readonly leaves = signal<DoctorLeave[]>([]);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly conflicts = signal<{ leaveId: string; list: DashboardAppointment[] } | null>(
    null,
  );
  protected readonly openAppointment = signal<string | null>(null);

  protected readonly form = this.fb.nonNullable.group({
    fromDate: ['', Validators.required],
    toDate: ['', Validators.required],
    reason: [''],
  });

  constructor() {
    effect(() => {
      const id = this.doctorId();
      if (id) this.load(id);
    });
  }

  private load(doctorId: string): void {
    this.loading.set(true);
    this.api.list(doctorId).subscribe({
      next: (list) => {
        this.leaves.set([...list].sort((a, b) => b.fromDate.localeCompare(a.fromDate)));
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  protected add(): void {
    if (this.form.invalid || this.saving()) {
      this.form.markAllAsTouched();
      return;
    }

    const v = this.form.getRawValue();
    this.saving.set(true);
    this.api
      .create(this.doctorId(), { fromDate: v.fromDate, toDate: v.toDate, reason: v.reason })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.toast.success('leaves.created');
          this.form.reset({ fromDate: '', toDate: '', reason: '' });
          this.load(this.doctorId());
        },
        error: () => this.saving.set(false),
      });
  }

  protected cancel(leave: DoctorLeave): void {
    this.dialog
      .open(ConfirmDialog, {
        data: {
          titleKey: 'leaves.cancelTitle',
          messageKey: 'leaves.cancelMessage',
          messageParams: { from: this.clinicTime.keyLabel(leave.fromDate) },
          confirmKey: 'leaves.cancel',
          destructive: true,
        },
      })
      .afterClosed()
      .pipe(
        filter((ok) => ok === true),
        switchMap(() => this.api.cancel(this.doctorId(), leave.id)),
      )
      .subscribe(() => {
        this.toast.success('leaves.cancelledToast');
        this.conflicts.set(null);
        this.load(this.doctorId());
      });
  }

  /** The bookings already inside the leave: they stay, and each one opens in the ordinary drawer. */
  protected checkConflicts(leave: DoctorLeave): void {
    this.api.conflicts(this.doctorId(), leave.id).subscribe((list) => {
      this.conflicts.set({ leaveId: leave.id, list });
    });
  }

  protected reloadConflicts(): void {
    const current = this.conflicts();
    if (!current) return;
    this.api.conflicts(this.doctorId(), current.leaveId).subscribe((list) => {
      this.conflicts.set({ leaveId: current.leaveId, list });
    });
  }
}
