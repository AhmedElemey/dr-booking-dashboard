import { ChangeDetectionStrategy, Component, computed, inject, signal, ViewChild } from '@angular/core';
import { FormBuilder, FormGroupDirective, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatError, MatFormField, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatOption, MatSelect } from '@angular/material/select';
import { MatProgressBar } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { DateTime } from 'luxon';
import { filter, switchMap } from 'rxjs';

import { DoctorsApi } from '../../core/api/doctors.api';
import { LeavesApi } from '../../core/api/leaves.api';
import { ClinicDoctorLeave } from '../../core/api/leaves.models';
import { DashboardAppointment, Doctor } from '../../core/api/models';
import { LanguageService } from '../../core/i18n/language.service';
import { localized } from '../../core/i18n/localized';
import { ToastService } from '../../core/http/toast.service';
import { ClinicTime } from '../../core/time/clinic-time.service';
import { ConfirmDialog } from '../../shared/confirm-dialog';
import { DateField } from '../../shared/date-field';
import { PhonePipe } from '../../shared/phone.pipe';
import { AppointmentDrawer } from '../appointments/appointment-drawer';

/**
 * doctorLeave: every doctor's days away, for the clinic admin. The window opens on the next ninety days. A leave is
 * entered for one doctor, called off with its note kept, and the bookings already inside it open in the ordinary
 * appointment drawer so they are cancelled or moved the way every other booking is.
 */
@Component({
  selector: 'app-clinic-leaves',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatButton,
    MatIconButton,
    MatFormField,
    MatLabel,
    MatError,
    MatInput,
    MatOption,
    MatSelect,
    MatIcon,
    MatProgressBar,
    TranslatePipe,
    DateField,
    PhonePipe,
    AppointmentDrawer,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <div class="page-title">
        <h1>{{ 'leaves.clinicTitle' | translate }}</h1>
      </div>
      <p class="muted intro">{{ 'leaves.clinicIntro' | translate }}</p>

      <form class="panel add" [formGroup]="form" (ngSubmit)="add()" novalidate>
        <h2>{{ 'leaves.add' | translate }}</h2>
        <div class="fields">
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ 'leaves.doctor' | translate }}</mat-label>
            <mat-select formControlName="doctorId">
              @for (doctor of doctors(); track doctor.id) {
                <mat-option [value]="doctor.id">{{ name(doctor) }}</mat-option>
              }
            </mat-select>
            @if (form.controls.doctorId.hasError('required') && form.controls.doctorId.touched) {
              <mat-error>{{ 'validation.required' | translate }}</mat-error>
            }
          </mat-form-field>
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
          </mat-form-field>
          <button mat-flat-button type="submit" [disabled]="saving()">
            <mat-icon>beach_access</mat-icon>{{ 'leaves.addAction' | translate }}
          </button>
        </div>
      </form>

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

      <section class="panel">
        @if (loading()) {
          <mat-progress-bar mode="indeterminate" />
        }
        @if (leaves().length === 0 && !loading()) {
          <p class="empty-state">{{ 'leaves.clinicEmpty' | translate }}</p>
        } @else {
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{{ 'leaves.doctor' | translate }}</th>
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
                    <td>
                      <a [routerLink]="['/doctors', leave.doctorId]">{{ leaveName(leave) }}</a>
                    </td>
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
                      <button mat-button type="button" (click)="checkConflicts(leave)">
                        <mat-icon>event_busy</mat-icon>{{ 'leaves.conflicts' | translate }}
                      </button>
                      @if (leave.isActive) {
                        <button mat-button type="button" (click)="cancel(leave)">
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
      </section>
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
      margin-bottom: 1rem;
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
  `,
})
export class ClinicLeaves {
  private readonly api = inject(LeavesApi);
  private readonly doctorsApi = inject(DoctorsApi);
  private readonly fb = inject(FormBuilder);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(ToastService);
  private readonly languages = inject(LanguageService);
  protected readonly clinicTime = inject(ClinicTime);

  protected readonly leaves = signal<ClinicDoctorLeave[]>([]);
  protected readonly doctors = signal<Doctor[]>([]);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly conflicts = signal<{ doctorId: string; leaveId: string; list: DashboardAppointment[] } | null>(
    null,
  );
  protected readonly openAppointment = signal<string | null>(null);

  /** The window the list covers: today and the ninety days after it. */
  protected readonly from = computed(() => this.clinicTime.today());
  protected readonly to = computed(
    () => DateTime.fromISO(this.from()).plus({ days: 90 }).toISODate() ?? this.from(),
  );

  protected readonly form = this.fb.nonNullable.group({
    doctorId: ['', Validators.required],
    fromDate: ['', Validators.required],
    toDate: ['', Validators.required],
    reason: [''],
  });

  @ViewChild(FormGroupDirective) private formDirective!: FormGroupDirective;

  constructor() {
    this.doctorsApi.list().subscribe((list) => this.doctors.set(list));
    this.load();
  }

  protected name(doctor: Doctor): string {
    return localized(this.languages.language(), doctor.nameAr, doctor.nameEn);
  }

  protected leaveName(leave: ClinicDoctorLeave): string {
    return localized(this.languages.language(), leave.doctorNameAr, leave.doctorNameEn);
  }

  private load(): void {
    this.loading.set(true);
    this.api.clinicList(this.from(), this.to()).subscribe({
      next: (list) => {
        this.leaves.set([...list].sort((a, b) => a.fromDate.localeCompare(b.fromDate)));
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
      .create(v.doctorId, { fromDate: v.fromDate, toDate: v.toDate, reason: v.reason })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.toast.success('leaves.created');
          this.formDirective.resetForm({ doctorId: '', fromDate: '', toDate: '', reason: '' });
          this.load();
        },
        error: () => this.saving.set(false),
      });
  }

  protected cancel(leave: ClinicDoctorLeave): void {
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
        switchMap(() => this.api.cancel(leave.doctorId, leave.id)),
      )
      .subscribe(() => {
        this.toast.success('leaves.cancelledToast');
        this.conflicts.set(null);
        this.load();
      });
  }

  protected checkConflicts(leave: ClinicDoctorLeave): void {
    this.api.conflicts(leave.doctorId, leave.id).subscribe((list) => {
      this.conflicts.set({ doctorId: leave.doctorId, leaveId: leave.id, list });
    });
  }

  protected reloadConflicts(): void {
    const current = this.conflicts();
    if (!current) return;
    this.api.conflicts(current.doctorId, current.leaveId).subscribe((list) => {
      this.conflicts.set({ ...current, list });
    });
  }
}
