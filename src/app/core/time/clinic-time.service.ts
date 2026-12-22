import { Injectable, inject, signal } from '@angular/core';
import { Observable, catchError, map, of, tap } from 'rxjs';

import { ClinicApi } from '../api/clinic.api';
import { Clinic } from '../api/models';
import { LanguageService } from '../i18n/language.service';
import { Clock } from './clock';
import {
  DEFAULT_CLINIC_TZ,
  dateKeyOf,
  formatDate,
  formatDateKey,
  formatDateLong,
  formatRange,
  formatTime,
  todayKey,
} from './clinic-time';

/**
 * Holds the clinic timezone (from `GET /dashboard/clinic`) and formats instants with it, in the
 * current UI language. Components use this instead of formatting dates themselves.
 */
@Injectable({ providedIn: 'root' })
export class ClinicTime {
  private readonly clinicApi = inject(ClinicApi);
  private readonly languages = inject(LanguageService);
  private readonly clock = inject(Clock);

  readonly timezone = signal(DEFAULT_CLINIC_TZ);

  /** The clinic itself, from the same answer: the reminder needs its name and its address (F1.2). */
  readonly clinic = signal<Clinic | null>(null);

  /** Loads the clinic's timezone; keeps the default if the user has no clinic (admin). */
  load(): Observable<string> {
    return this.clinicApi.get().pipe(
      tap((clinic) => {
        this.clinic.set(clinic);
        this.timezone.set(clinic.timezone || DEFAULT_CLINIC_TZ);
      }),
      map((clinic) => clinic.timezone),
      catchError(() => of(this.timezone())),
    );
  }

  private get lang() {
    return this.languages.language();
  }

  time(iso: string, tz = this.timezone()): string {
    return formatTime(iso, tz, this.lang);
  }

  date(iso: string, tz = this.timezone()): string {
    return formatDate(iso, tz, this.lang);
  }

  dateLong(iso: string, tz = this.timezone()): string {
    return formatDateLong(iso, tz, this.lang);
  }

  range(startIso: string, endIso: string, tz = this.timezone()): string {
    return formatRange(startIso, endIso, tz, this.lang);
  }

  dateKey(iso: string, tz = this.timezone()): string {
    return dateKeyOf(iso, tz);
  }

  keyLabel(key: string, pattern = 'ccc d LLL'): string {
    return formatDateKey(key, pattern, this.lang);
  }

  /** The clinic's own clock, so a screen that measures "the last seven days" follows the fixed clock in tests. */
  now(): number {
    return this.clock.now().toMillis();
  }

  today(): string {
    return todayKey(this.timezone(), this.clock.now());
  }
}
