import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatProgressBar } from '@angular/material/progress-bar';
import { TranslatePipe } from '@ngx-translate/core';

import { AttendanceApi } from '../../core/api/attendance.api';
import { StaffAttendance, WorkSchedule } from '../../core/api/attendance.models';
import { ToastService } from '../../core/http/toast.service';
import { ClinicTime } from '../../core/time/clinic-time.service';

/** teamManagement: the clinic's attendance. Clinic admin only, and the backend enforces the same. */
@Component({
  selector: 'app-attendance',
  imports: [
    FormsModule,
    MatButton,
    MatIconButton,
    MatCheckbox,
    MatFormField,
    MatLabel,
    MatInput,
    MatIcon,
    MatProgressBar,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <div class="page-title">
        <h1>{{ 'attendance.title' | translate }}</h1>
      </div>
      <p class="muted intro">{{ 'attendance.intro' | translate }}</p>

      <div class="filters">
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>{{ 'attendance.from' | translate }}</mat-label>
          <input matInput type="date" [ngModel]="from()" (ngModelChange)="from.set($event); load()" />
        </mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>{{ 'attendance.to' | translate }}</mat-label>
          <input matInput type="date" [ngModel]="to()" (ngModelChange)="to.set($event); load()" />
        </mat-form-field>
      </div>

      <section class="panel">
        @if (loading()) {
          <mat-progress-bar mode="indeterminate" />
        }
        @if (rows().length === 0 && !loading()) {
          <p class="empty-state">{{ 'attendance.empty' | translate }}</p>
        } @else {
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th scope="col">{{ 'attendance.person' | translate }}</th>
                  <th scope="col">{{ 'attendance.lateMinutes' | translate }}</th>
                  <th scope="col">{{ 'attendance.worked' | translate }}</th>
                  <th scope="col">{{ 'attendance.absentDays' | translate }}</th>
                  <th scope="col">
                    <span class="sr-only">{{ 'common.actions' | translate }}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                @for (person of rows(); track person.staffMemberId) {
                  <tr>
                    <td>
                      <button mat-button type="button" (click)="toggle(person.staffMemberId)">
                        <mat-icon>{{ isOpen(person.staffMemberId) ? 'expand_less' : 'expand_more' }}</mat-icon>
                        {{ person.fullName }}
                      </button>
                    </td>
                    <td>{{ person.lateMinutes }}</td>
                    <td>{{ worked(person.minutesWorked) }}</td>
                    <td>{{ person.absentDays }}</td>
                    <td class="row-actions">
                      <button mat-icon-button type="button" [title]="'attendance.clockIn' | translate" (click)="checkIn(person)">
                        <mat-icon>login</mat-icon>
                      </button>
                      <button mat-icon-button type="button" [title]="'attendance.clockOut' | translate" (click)="checkOut(person)">
                        <mat-icon>logout</mat-icon>
                      </button>
                      <button mat-icon-button type="button" [title]="'attendance.schedule' | translate" (click)="openSchedule(person)">
                        <mat-icon>schedule</mat-icon>
                      </button>
                    </td>
                  </tr>
                  @if (isOpen(person.staffMemberId)) {
                    <tr>
                      <td colspan="5">
                        <table class="data-table nested">
                          <thead>
                            <tr>
                              <th scope="col">{{ 'attendance.day' | translate }}</th>
                              <th scope="col">{{ 'attendance.scheduled' | translate }}</th>
                              <th scope="col">{{ 'attendance.lateMinutes' | translate }}</th>
                              <th scope="col">{{ 'attendance.worked' | translate }}</th>
                              <th scope="col">{{ 'attendance.absent' | translate }}</th>
                            </tr>
                          </thead>
                          <tbody>
                            @for (day of person.days; track day.workDate) {
                              <tr>
                                <td>{{ time.dateKey(day.workDate) }}</td>
                                <td>{{ (day.scheduled ? 'attendance.yes' : 'attendance.no') | translate }}</td>
                                <td>{{ day.lateMinutes }}</td>
                                <td>{{ worked(day.minutesWorked) }}</td>
                                <td>{{ (day.absent ? 'attendance.yes' : 'attendance.no') | translate }}</td>
                              </tr>
                            }
                          </tbody>
                        </table>
                      </td>
                    </tr>
                  }
                }
              </tbody>
            </table>
          </div>
        }
      </section>

      @if (editing(); as person) {
        <section class="panel">
          <h2>{{ 'attendance.scheduleTitle' | translate }} — {{ person.fullName }}</h2>
          <div class="filters">
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>{{ 'attendance.startsAt' | translate }}</mat-label>
              <input matInput type="time" [ngModel]="draft().startsAt" (ngModelChange)="patch({ startsAt: $event })" />
            </mat-form-field>
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>{{ 'attendance.endsAt' | translate }}</mat-label>
              <input matInput type="time" [ngModel]="draft().endsAt" (ngModelChange)="patch({ endsAt: $event })" />
            </mat-form-field>
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>{{ 'attendance.grace' | translate }}</mat-label>
              <input matInput type="number" min="0" max="120" [ngModel]="draft().graceMinutes" (ngModelChange)="patch({ graceMinutes: +$event })" />
            </mat-form-field>
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>{{ 'attendance.effectiveFrom' | translate }}</mat-label>
              <input matInput type="date" [ngModel]="draft().effectiveFrom" (ngModelChange)="patch({ effectiveFrom: $event })" />
            </mat-form-field>
          </div>
          <div class="days">
            @for (day of weekDays(); track day.bit) {
              <mat-checkbox [checked]="hasDay(day.bit)" (change)="toggleDay(day.bit, $event.checked)">
                {{ day.label }}
              </mat-checkbox>
            }
          </div>
          <div class="row-actions">
            <button mat-flat-button type="button" (click)="saveSchedule()">{{ 'common.save' | translate }}</button>
            <button mat-button type="button" (click)="editing.set(null)">{{ 'common.cancel' | translate }}</button>
          </div>
        </section>
      }
    </div>
  `,
  styles: `
    .row-actions {
      display: flex;
      gap: 4px;
      justify-content: flex-end;
    }
    .days {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      margin: 8px 0 16px;
    }
    .nested {
      margin: 8px 0;
      background: transparent;
    }
  `,
})
export class Attendance {
  private readonly api = inject(AttendanceApi);
  private readonly toast = inject(ToastService);
  protected readonly time = inject(ClinicTime);

  protected readonly rows = signal<StaffAttendance[]>([]);
  protected readonly loading = signal(false);
  protected readonly from = signal(this.monthStart());
  protected readonly to = signal(this.time.today());
  protected readonly open = signal<ReadonlySet<string>>(new Set());
  protected readonly editing = signal<StaffAttendance | null>(null);
  protected readonly draft = signal<ScheduleDraft>({
    startsAt: '09:00',
    endsAt: '17:00',
    graceMinutes: 10,
    workDaysMask: 0b0111110,
    effectiveFrom: this.time.today(),
  });

  /** Sunday to Saturday, each with the bit the backend's mask uses for it. */
  protected readonly weekDays = computed(() => {
    const formatter = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
    // 1 January 2023 was a Sunday, so the week lines up from there.
    return Array.from({ length: 7 }, (_, index) => ({
      bit: 1 << index,
      label: formatter.format(new Date(2023, 0, 1 + index)),
    }));
  });

  constructor() {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.api.report({ from: this.from(), to: this.to() }).subscribe({
      next: (rows) => {
        this.rows.set(rows);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  protected worked(minutes: number): string {
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return `${hours}:${String(rest).padStart(2, '0')}`;
  }

  protected isOpen(id: string): boolean {
    return this.open().has(id);
  }

  protected toggle(id: string): void {
    const next = new Set(this.open());
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    this.open.set(next);
  }

  protected checkIn(person: StaffAttendance): void {
    this.api.checkIn(person.staffMemberId).subscribe({
      next: () => {
        this.toast.success('attendance.clockedIn');
        this.load();
      },
    });
  }

  protected checkOut(person: StaffAttendance): void {
    this.api.checkOut(person.staffMemberId).subscribe({
      next: () => {
        this.toast.success('attendance.clockedOut');
        this.load();
      },
    });
  }

  protected openSchedule(person: StaffAttendance): void {
    this.api.schedule(person.staffMemberId).subscribe({
      next: (schedule) => this.startEditing(person, schedule),
      error: () => this.startEditing(person, null),
    });
  }

  private startEditing(person: StaffAttendance, schedule: WorkSchedule | null): void {
    this.draft.set({
      startsAt: schedule?.startsAt ?? '09:00',
      endsAt: schedule?.endsAt ?? '17:00',
      graceMinutes: schedule?.graceMinutes ?? 10,
      workDaysMask: schedule?.workDaysMask ?? 0b0111110,
      effectiveFrom: this.time.today(),
    });
    this.editing.set(person);
  }

  protected patch(change: Partial<ScheduleDraft>): void {
    this.draft.set({ ...this.draft(), ...change });
  }

  protected hasDay(bit: number): boolean {
    return (this.draft().workDaysMask & bit) !== 0;
  }

  protected toggleDay(bit: number, checked: boolean): void {
    const mask = this.draft().workDaysMask;
    this.patch({ workDaysMask: checked ? mask | bit : mask & ~bit });
  }

  protected saveSchedule(): void {
    const person = this.editing();
    if (!person) {
      return;
    }
    this.api.setSchedule(person.staffMemberId, { ...this.draft() }).subscribe({
      next: () => {
        this.toast.success('attendance.saved');
        this.editing.set(null);
        this.load();
      },
    });
  }

  private monthStart(): string {
    return `${this.time.today().slice(0, 8)}01`;
  }
}

interface ScheduleDraft {
  startsAt: string;
  endsAt: string;
  graceMinutes: number;
  workDaysMask: number;
  effectiveFrom: string;
}
