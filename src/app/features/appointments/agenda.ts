import { DateTime } from 'luxon';

import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { MatDatepicker, MatDatepickerInput } from '@angular/material/datepicker';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatOption, MatSelect } from '@angular/material/select';
import { MatProgressBar } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { EMPTY, Subject, catchError, merge, of, switchMap, tap, timer } from 'rxjs';

import { AppointmentDeletionNotice, AppointmentsApi } from '../../core/api/appointments.api';
import { DoctorsApi } from '../../core/api/doctors.api';
import {
  AppointmentStatus,
  DashboardAppointment,
  Doctor,
  DueBackVisit,
} from '../../core/api/models';
import { OpenVisit } from '../../core/api/phase2.models';
import { AuthService } from '../../core/auth/auth.service';
import { FeaturesService } from '../../core/config/features.service';
import { Counted } from '../../core/i18n/counted';
import { LanguageService } from '../../core/i18n/language.service';
import { localized } from '../../core/i18n/localized';
import { addDays, dateRange, startOfWeek } from '../../core/time/clinic-time';
import { ClinicTime } from '../../core/time/clinic-time.service';
import { dateTimeToKey, keyToDateTime } from '../../shared/date-key';
import { StatusChip } from '../../shared/status-chip';
import { PhonePipe } from '../../shared/phone.pipe';
import { AppointmentDrawer } from './appointment-drawer';
import { reminderHref as buildReminderHref } from './whatsapp-reminder';

export const AGENDA_REFRESH_MS = 60_000;

/** Where this browser keeps the deletion notices the desk has put away. */
export const AGENDA_DISMISSED_KEY = 'dr-booking.agenda.dismissed-notices';

export function deletionNoticeKey(notice: AppointmentDeletionNotice): string {
  return `${notice.appointmentId}|${notice.startsAt}`;
}

function readDismissedNotices(): ReadonlySet<string> {
  try {
    const raw = localStorage.getItem(AGENDA_DISMISSED_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return new Set(
      Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [],
    );
  } catch {
    return new Set();
  }
}

const STATUSES: AppointmentStatus[] = [
  'Pending',
  'Confirmed',
  'CheckedIn',
  'InProgress',
  'Completed',
  'NoShow',
  'Cancelled',
];

interface DayGroup {
  key: string;
  items: DashboardAppointment[];
}

/**
 * The notices worth showing: a visit still to come or one cancelled in the last seven days, once each. The API answers
 * every notice it holds, so old ones and repeats are dropped here rather than in the banner.
 */
export function recentDeletionNotices(
  notices: AppointmentDeletionNotice[],
  now: number,
): AppointmentDeletionNotice[] {
  const oldest = now - 7 * 24 * 60 * 60 * 1000;
  const seen = new Set<string>();
  return notices.filter((notice) => {
    const startsAt = new Date(notice.startsAt).getTime();
    if (Number.isNaN(startsAt) || startsAt < oldest) return false;
    const key = deletionNoticeKey(notice);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Today / agenda: appointments for a day or week, filterable, refreshed every 60 seconds. */
@Component({
  selector: 'app-agenda',
  imports: [
    PhonePipe,
    FormsModule,
    RouterLink,
    MatButton,
    MatIconButton,
    MatIcon,
    MatButtonToggleGroup,
    MatButtonToggle,
    MatFormField,
    MatLabel,
    MatDatepicker,
    MatDatepickerInput,
    MatSelect,
    MatOption,
    MatProgressBar,
    TranslatePipe,
    StatusChip,
    AppointmentDrawer,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './agenda.html',
  styleUrl: './agenda.scss',
})
export class Agenda {
  protected readonly features = inject(FeaturesService);
  private readonly translate = inject(TranslateService);
  private readonly api = inject(AppointmentsApi);
  private readonly doctorsApi = inject(DoctorsApi);
  private readonly languages = inject(LanguageService);
  private readonly auth = inject(AuthService);
  protected readonly clinicTime = inject(ClinicTime);

  /**
   * The WhatsApp reminder for a row, or '' when there is none: the visit is not still ahead, the clinic is not loaded
   * yet, or the payload carries no number (the API answers '' to a caller without patients.phone).
   */
  protected reminder(a: DashboardAppointment): string {
    const clinic = this.clinicTime.clinic();
    return clinic ? buildReminderHref(a, clinic, DateTime.fromMillis(this.clinicTime.now())) : '';
  }

  protected readonly statuses = STATUSES;

  protected readonly view = signal<'day' | 'week'>('day');
  protected readonly anchor = signal(this.clinicTime.today());
  /**
   * The plan for an owner-doctor's agenda (#80): the clinic's whole agenda, starting on his own column. He is a
   * doctor, so the plain default of "all doctors" would open on the clinic instead of on his day; the filter is
   * his to clear, and clearing it shows the clinic. A plain doctor keeps "all", which for him is his own list.
   */
  private readonly initialDoctorId = (() => {
    const user = this.auth.user();
    return user?.role === 'Doctor' && user.isClinicAdmin === true ? (user.doctorId ?? '') : '';
  })();
  protected readonly doctorId = signal<string>(this.initialDoctorId);
  protected readonly status = signal<AppointmentStatus | ''>('');

  protected readonly doctors = signal<Doctor[]>([]);
  protected readonly items = signal<DashboardAppointment[]>([]);
  protected readonly loading = signal(true);
  protected readonly deletionNotices = signal<AppointmentDeletionNotice[]>([]);
  /** The notices the desk has put away, kept in this browser so a refresh does not bring them back. */
  protected readonly dismissedNotices = signal<ReadonlySet<string>>(readDismissedNotices());
  /**
   * What the strip is worth showing: a visit still to come, or one cancelled in the last seven days, once each. The
   * API answers every notice it holds, so old ones and repeats are dropped here rather than in the banner.
   */
  protected readonly visibleNotices = computed<AppointmentDeletionNotice[]>(() => {
    const dismissed = this.dismissedNotices();
    return recentDeletionNotices(this.deletionNotices(), this.clinicTime.now()).filter(
      (notice) => !dismissed.has(deletionNoticeKey(notice)),
    );
  });

  /** Puts every notice on screen away for good in this browser; a new cancellation still shows up. */
  protected dismissNotices(): void {
    const dismissed = new Set(this.dismissedNotices());
    for (const notice of this.visibleNotices()) dismissed.add(deletionNoticeKey(notice));
    this.dismissedNotices.set(dismissed);
    try {
      localStorage.setItem(AGENDA_DISMISSED_KEY, JSON.stringify([...dismissed]));
    } catch {
      // Private mode or a full quota: the strip comes back on the next load, which is not worth an error.
    }
  }
  protected readonly selectedId = signal<string | null>(null);

  /**
   * The visits left open from earlier days (backend #288). Reception and the clinic admin only — the API refuses a plain
   * doctor — and the card is not drawn at all while the list is empty (Ahmed, Dec 22, 2026).
   */
  protected readonly readsOpenVisits = computed(() => {
    const user = this.auth.user();
    return !!user && !(user.role === 'Doctor' && user.isClinicAdmin !== true);
  });
  protected readonly openVisits = signal<OpenVisit[]>([]);
  /** F4.3: the patients due back, read on the same refresh and only for the desk that may book them. */
  protected readonly dueBack = signal<DueBackVisit[]>([]);
  protected readonly readsDueBack = computed(
    () => this.readsOpenVisits() && this.features.isOn('followUpVisits'),
  );

  /** "3 days late" / "due back today" / "in 5 days", read off the server's own count so the clock cannot disagree. */
  private readonly counted = inject(Counted);

  protected dueBackWhen(visit: DueBackVisit): string {
    const days = visit.daysFromToday;
    const key = days === 0 ? 'dueBack.today' : days < 0 ? 'dueBack.late' : 'dueBack.soon';
    return this.translate.instant(key, { days: this.counted.text('days', Math.abs(days)) });
  }

  private readonly manualRefresh$ = new Subject<void>();

  protected readonly range = computed(() => {
    const anchor = this.anchor();
    if (this.view() === 'day') return { from: anchor, to: anchor };
    const from = startOfWeek(anchor);
    return { from, to: addDays(from, 6) };
  });

  protected readonly rangeLabel = computed(() => {
    const { from, to } = this.range();
    return this.view() === 'day'
      ? this.clinicTime.keyLabel(from, 'cccc, d LLLL yyyy')
      : `${this.clinicTime.keyLabel(from, 'd LLL')} - ${this.clinicTime.keyLabel(to, 'd LLL yyyy')}`;
  });

  protected readonly isToday = computed(() => {
    const { from, to } = this.range();
    const today = this.clinicTime.today();
    return from <= today && today <= to;
  });

  protected readonly groups = computed<DayGroup[]>(() => {
    const { from, to } = this.range();
    const byDay = new Map<string, DashboardAppointment[]>();
    for (const a of this.items()) {
      const key = this.clinicTime.dateKey(a.startsAt, a.timezone);
      byDay.set(key, [...(byDay.get(key) ?? []), a]);
    }
    const keys = this.view() === 'day' ? [from] : dateRange(from, to);
    return keys
      .map((key) => ({ key, items: byDay.get(key) ?? [] }))
      .filter((g) => this.view() === 'day' || g.items.length > 0);
  });

  protected readonly counts = computed(() => {
    const counts: Record<AppointmentStatus, number> = {
      Pending: 0,
      Confirmed: 0,
      Completed: 0,
      NoShow: 0,
      Cancelled: 0,
      CheckedIn: 0,
      InProgress: 0,
    };
    for (const a of this.items()) counts[a.status]++;
    return counts;
  });

  constructor() {
    // The calendar is read for the doctors the clinic takes bookings for; an
    // unpublished one has no open times and made the day look empty (QC-03).
    this.doctorsApi
      .list()
      .subscribe((doctors) => this.doctors.set(doctors.filter((d) => d.isPublished)));

    merge(timer(0, AGENDA_REFRESH_MS), this.manualRefresh$)
      .pipe(
        switchMap(() => this.api.deletionNotices().pipe(catchError(() => EMPTY))),
        takeUntilDestroyed(),
      )
      .subscribe((notices) => this.deletionNotices.set(notices));

    // The two lists ride the same refresh, so closing a visit in the drawer takes it off the card without a reload.
    // They follow their condition instead of reading it once here (D1): the clinic's switches and the session arrive
    // after this page is built, so a desk that signs in and stays on the agenda used to read neither list at all.
    toObservable(this.readsDueBack)
      .pipe(
        tap((on) => {
          if (!on) this.dueBack.set([]);
        }),
        switchMap((on) =>
          on
            ? merge(timer(0, AGENDA_REFRESH_MS), this.manualRefresh$).pipe(
                switchMap(() => this.api.dueBack().pipe(catchError(() => of([])))),
              )
            : EMPTY,
        ),
        takeUntilDestroyed(),
      )
      .subscribe((visits) => this.dueBack.set(visits));

    toObservable(this.readsOpenVisits)
      .pipe(
        tap((on) => {
          if (!on) this.openVisits.set([]);
        }),
        switchMap((on) =>
          on
            ? merge(timer(0, AGENDA_REFRESH_MS), this.manualRefresh$).pipe(
                switchMap(() => this.api.openVisits().pipe(catchError(() => of([])))),
              )
            : EMPTY,
        ),
        takeUntilDestroyed(),
      )
      .subscribe((visits) => this.openVisits.set(visits));

    const query$ = toObservable(
      computed(() => ({
        ...this.range(),
        doctorId: this.doctorId() || undefined,
        status: this.status() || undefined,
      })),
    );

    query$
      .pipe(
        tap(() => this.loading.set(true)),
        switchMap((query) =>
          merge(timer(0, AGENDA_REFRESH_MS), this.manualRefresh$).pipe(
            switchMap(() => this.api.list(query).pipe(catchError(() => EMPTY))),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((page) => {
        this.items.set(page.items);
        this.loading.set(false);
      });
  }

  /**
   * Whose visit this is: the family member the visit was booked for, when there is one, and the account holder otherwise
   * (backend #288 carries the member). The desk is looking for the person who will walk in, not the account it is under.
   */
  protected visitName(visit: OpenVisit): string {
    return visit.familyMember?.fullName?.trim() || visit.patientName || '';
  }

  protected doctorName(doctor: Doctor): string {
    return localized(this.languages.language(), doctor.nameAr, doctor.nameEn);
  }

  protected shift(direction: 1 | -1): void {
    this.anchor.update((key) => addDays(key, direction * (this.view() === 'day' ? 1 : 7)));
  }

  protected today(): void {
    this.anchor.set(this.clinicTime.today());
  }

  protected readonly anchorDate = computed(() => keyToDateTime(this.anchor()));

  protected setAnchor(date: unknown): void {
    const key = dateTimeToKey(date);
    if (key) this.anchor.set(key);
  }

  protected refresh(): void {
    this.manualRefresh$.next();
  }
}
