import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatOption, MatSelect } from '@angular/material/select';
import { MatProgressBar } from '@angular/material/progress-bar';
import { TranslatePipe } from '@ngx-translate/core';
import { DateTime } from 'luxon';

import { AttendanceApi } from '../../core/api/attendance.api';
import { StaffAttendance, WorkSchedule } from '../../core/api/attendance.models';
import { LanguageService } from '../../core/i18n/language.service';
import { ToastService } from '../../core/http/toast.service';
import { ClinicTime } from '../../core/time/clinic-time.service';
import { DateField } from '../../shared/date-field';

/** teamManagement: the clinic's attendance. Clinic admin only, and the backend enforces the same. */
@Component({
  selector: 'app-attendance',
  imports: [
    DateField,
    FormsModule,
    MatButton,
    MatIconButton,
    MatCheckbox,
    MatFormField,
    MatLabel,
    MatInput,
    MatIcon,
    MatOption,
    MatProgressBar,
    MatSelect,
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
        <app-date-field
          [label]="'attendance.from' | translate"
          [ngModel]="from()"
          (ngModelChange)="from.set($event); load()"
        />
        <app-date-field
          [label]="'attendance.to' | translate"
          [ngModel]="to()"
          (ngModelChange)="to.set($event); load()"
        />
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
                    <td [attr.data-label]="'attendance.person' | translate">
                      <button mat-button type="button" (click)="toggle(person.staffMemberId)">
                        <mat-icon>{{ isOpen(person.staffMemberId) ? 'expand_less' : 'expand_more' }}</mat-icon>
                        {{ person.fullName }}
                      </button>
                    </td>
                    <td [attr.data-label]="'attendance.lateMinutes' | translate">{{ person.lateMinutes }}</td>
                    <td [attr.data-label]="'attendance.worked' | translate">{{ worked(person.minutesWorked) }}</td>
                    <td [attr.data-label]="'attendance.absentDays' | translate">{{ person.absentDays }}</td>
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
                      <button mat-icon-button type="button" [title]="'attendance.fix' | translate" (click)="openFix(person)">
                        <mat-icon>edit_calendar</mat-icon>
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
                                <td [attr.data-label]="'attendance.day' | translate">{{ time.dateKey(day.workDate) }}</td>
                                <td [attr.data-label]="'attendance.scheduled' | translate">{{ (day.scheduled ? 'attendance.yes' : 'attendance.no') | translate }}</td>
                                <td [attr.data-label]="'attendance.lateMinutes' | translate">{{ day.lateMinutes }}</td>
                                <td [attr.data-label]="'attendance.worked' | translate">{{ worked(day.minutesWorked) }}</td>
                                <td [attr.data-label]="'attendance.absent' | translate">{{ (day.absent ? 'attendance.yes' : 'attendance.no') | translate }}</td>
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

      @if (fixing(); as person) {
        <section class="panel">
          <h2>{{ 'attendance.fixTitle' | translate }} — {{ person.fullName }}</h2>
          <p class="muted">{{ 'attendance.fixHint' | translate }}</p>
          <div class="filters">
            <app-date-field
              [label]="'attendance.day' | translate"
              [ngModel]="fix().date"
              (ngModelChange)="patchFix({ date: $event })"
            />
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>{{ 'attendance.fixTime' | translate }}</mat-label>
              <input matInput type="time" [ngModel]="fix().time" (ngModelChange)="patchFix({ time: $event })" />
            </mat-form-field>
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>{{ 'attendance.fixKind' | translate }}</mat-label>
              <mat-select [value]="fix().kind" (selectionChange)="patchFix({ kind: $event.value })">
                <mat-option value="in">{{ 'attendance.fixIn' | translate }}</mat-option>
                <mat-option value="out">{{ 'attendance.fixOut' | translate }}</mat-option>
              </mat-select>
            </mat-form-field>
            <mat-form-field appearance="outline" subscriptSizing="dynamic" class="reason">
              <mat-label>{{ 'attendance.fixReason' | translate }}</mat-label>
              <input matInput [ngModel]="fix().reason" (ngModelChange)="patchFix({ reason: $event })" />
            </mat-form-field>
          </div>
          <div class="row-actions">
            <button mat-flat-button type="button" [disabled]="!fix().reason.trim()" (click)="saveFix()">
              {{ 'common.save' | translate }}
            </button>
            <button mat-button type="button" (click)="fixing.set(null)">{{ 'common.cancel' | translate }}</button>
          </div>
        </section>
      }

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
            <app-date-field
              [label]="'attendance.effectiveFrom' | translate"
              [ngModel]="draft().effectiveFrom"
              (ngModelChange)="patch({ effectiveFrom: $event })"
            />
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
    .reason {
      min-width: 260px;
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
  private readonly language = inject(LanguageService);
  protected readonly time = inject(ClinicTime);

  protected readonly rows = signal<StaffAttendance[]>([]);
  protected readonly loading = signal(false);
  protected readonly from = signal(this.monthStart());
  protected readonly to = signal(this.time.today());
  protected readonly open = signal<ReadonlySet<string>>(new Set());
  protected readonly editing = signal<StaffAttendance | null>(null);
  protected readonly fixing = signal<StaffAttendance | null>(null);
  protected readonly fix = signal<FixDraft>({
    date: this.time.today(),
    time: '09:00',
    kind: 'in',
    reason: '',
  });
  protected readonly draft = signal<ScheduleDraft>({
    startsAt: '09:00',
    endsAt: '17:00',
    graceMinutes: 10,
    workDaysMask: 0b0111110,
    effectiveFrom: this.time.today(),
  });

  /** Sunday to Saturday, each with the bit the backend's mask uses for it. */
  protected readonly weekDays = computed(() => {
    const locale = this.language.language() === 'ar' ? 'ar-EG' : 'en-GB';
    const formatter = new Intl.DateTimeFormat(locale, { weekday: 'short' });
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

  protected openFix(person: StaffAttendance): void {
    this.fix.set({ date: this.time.today(), time: '09:00', kind: 'in', reason: '' });
    this.fixing.set(person);
  }

  protected patchFix(change: Partial<FixDraft>): void {
    this.fix.set({ ...this.fix(), ...change });
  }

  /**
   * Saves the correction. The backend reads `at` as UTC, so the clinic wall-clock the admin picked is converted here and
   * sent with its trailing Z; sending it without one would land two hours off in Cairo.
   */
  protected saveFix(): void {
    const person = this.fixing();
    if (!person) {
      return;
    }

    const draft = this.fix();
    const at = DateTime.fromISO(`${draft.date}T${draft.time}`, { zone: this.time.timezone() }).toUTC().toISO();
    if (!at) {
      return;
    }

    const reason = draft.reason.trim();
    const call =
      draft.kind === 'in'
        ? this.api.checkIn(person.staffMemberId, null, at, reason)
        : this.api.checkOut(person.staffMemberId, at, reason);
    call.subscribe({
      next: () => {
        this.toast.success('attendance.fixSaved');
        this.fixing.set(null);
        this.load();
      },
    });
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

interface FixDraft {
  date: string;
  time: string;
  kind: 'in' | 'out';
  reason: string;
}

interface ScheduleDraft {
  startsAt: string;
  endsAt: string;
  graceMinutes: number;
  workDaysMask: number;
  effectiveFrom: string;
}
