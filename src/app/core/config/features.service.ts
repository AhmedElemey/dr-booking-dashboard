import { HttpClient, HttpContext } from '@angular/common/http';
import { DestroyRef, Injectable, Injector, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, Observable, catchError, map, of, switchMap, take, timer } from 'rxjs';
import { toObservable } from '@angular/core/rxjs-interop';

import { AuthService } from '../auth/auth.service';
import { SKIP_ERROR_TOAST } from '../http/http-context';
import { BRAND, FEATURE_KEYS, FeatureFlags, FeatureKey } from './brand';
import { apiUrl } from './api-url';

export const FEATURES_CACHE_KEY = 'drbooking.features';
export const FEATURES_REFRESH_MS = 60 * 1000;

interface FeaturesResponse {
  features?: Record<string, unknown>;
  source?: string;
  updatedAt?: string;
}

/** Keeps only known boolean switches; anything else falls back to the config default. */
export function mergeFeatures(raw: unknown): FeatureFlags {
  const merged = { ...BRAND.features } as FeatureFlags;
  if (raw && typeof raw === 'object') {
    for (const key of FEATURE_KEYS) {
      const value = (raw as Record<string, unknown>)[key];
      if (typeof value === 'boolean') merged[key] = value;
    }
  }
  return merged;
}

/**
 * The clinic's feature switches. Starts from the last value seen (localStorage) or the defaults in
 * clinic.config.json, then follows `GET /features` at startup and every minute. A minute, not five: the owner turns a
 * switch on in the console and the open tab is what he is watching, so five minutes read as "it did not work".
 */
@Injectable({ providedIn: 'root' })
export class FeaturesService {
  // Resolved lazily so that merely reading a switch never needs the HTTP stack.
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  readonly features = signal<FeatureFlags>(this.cached());

  /** A feature the backend refused because it is switched off; shown as a banner. */
  readonly disabledNotice = signal<FeatureKey | null>(null);

  readonly englishLanguage = computed(() => this.features().englishLanguage);
  readonly multiBranch = computed(() => this.features().multiBranch);
  /** Exposed for completeness: staff can always cancel, whatever patients may do. */
  readonly patientSelfService = computed(() => this.features().patientSelfService);

  /** True once the backend has answered (or failed to) at least once since startup. */
  readonly settled = signal(false);

  /**
   * The token the last answer was asked with: `null` for the deployment defaults, the session's token for the clinic's
   * own switches. A deep link is only decided on an answer that belongs to the session asking for it.
   */
  private readonly answeredFor = signal<string | null>(null);

  /** Reads one switch; reactive when called from a template, computed or effect. */
  isOn(key: FeatureKey): boolean {
    return this.features()[key];
  }

  private started = false;

  /**
   * Emits once the first `GET /features` has settled, so a deep link to a page of a switched-on
   * feature is not bounced because the cached default was still "off". Immediate when the
   * service was never started (tests) or already settled.
   */
  whenSettled(): Observable<boolean> {
    if (!this.started || this.ready()) return of(true);
    return toObservable(this.ready, { injector: this.injector }).pipe(
      switchMap((done) => (done ? of(true) : EMPTY)),
      take(1),
      map(() => true),
    );
  }

  /**
   * True once the switches in hand were answered for the session that is signed in now. The first fetch at startup
   * runs before the session is restored and answers with the deployment defaults; deciding a deep link on that answer
   * sent a signed-in clinic admin away from Team and Attendance on every cold load.
   */
  private readonly ready = computed(() => {
    if (!this.settled()) return false;
    const token = this.injector.get(AuthService).accessToken?.() ?? null;
    return this.answeredFor() === token;
  });

  /** Fetches now and every minute, and again whenever the session's token changes. Safe to call more than once. */
  start(): void {
    if (this.started) return;
    this.started = true;
    timer(0, FEATURES_REFRESH_MS)
      .pipe(
        switchMap(() => this.fetch()),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();

    // Before sign-in the backend answers with the deployment defaults, and the first fetch at startup always runs
    // before the session is restored. Signing in, and switching clinic, both mint a new token: ask again then, so the
    // clinic's own switches arrive now instead of at the next refresh tick.
    const auth = this.injector.get(AuthService);
    let asked: string | null = auth.accessToken();
    let clinic = auth.user?.()?.clinicId ?? null;
    effect(
      () => {
        const token = auth.accessToken();
        if (token === asked) return;
        const hadSession = asked !== null;
        asked = token;
        if (!token) {
          // Signing out must not leave the clinic's switches behind: the next account on this browser would start
          // from the clinic that just left until its own answer lands.
          if (hadSession) this.forget();
          return;
        }
        this.fetch().pipe(takeUntilDestroyed(this.destroyRef)).subscribe();
      },
      { injector: this.injector },
    );
    // The banner names a switch of the clinic that refused: it means nothing in the next one.
    effect(
      () => {
        const next = auth.user?.()?.clinicId ?? null;
        if (next === clinic) return;
        clinic = next;
        this.dismissNotice();
      },
      { injector: this.injector },
    );
  }

  /** One fetch; failures are swallowed so the last known value stays in force. */
  private fetch() {
    // The switches are the clinic's, so only an answer the backend gave for this session's clinic may replace the
    // cached ones: an answer asked for without a token is the deployment default, and applying it flipped a clinic's
    // teamManagement and attendance off again on every reload.
    const auth = this.injector.get(AuthService);
    const asked = auth.accessToken?.() ?? null;
    const authenticated = asked !== null;
    return this.injector
      .get(HttpClient)
      .get<FeaturesResponse>(apiUrl('/features'), {
        context: new HttpContext().set(SKIP_ERROR_TOAST, true),
      })
      .pipe(
        switchMap((response) => {
          // The answer belongs to the clinic whose token asked for it. Switching clinic mints a new token and asks
          // again, and the older answer can still be in flight: applying it would put the clinic the user just left
          // back on the screen, so it is dropped instead.
          if ((auth.accessToken?.() ?? null) !== asked) return EMPTY;
          if (authenticated) this.apply(response?.features);
          this.answeredFor.set(asked);
          this.settled.set(true);
          return EMPTY;
        }),
        catchError(() => {
          this.answeredFor.set(asked);
          this.settled.set(true);
          return EMPTY;
        }),
      );
  }

  /** Drops the remembered switches so a new session on this browser starts from the deployment defaults. */
  private forget(): void {
    this.features.set(mergeFeatures(null));
    this.dismissNotice();
    try {
      localStorage.removeItem(FEATURES_CACHE_KEY);
    } catch {
      // Storage unavailable: nothing was remembered anyway.
    }
  }

  private apply(raw: unknown): void {
    const next = mergeFeatures(raw);
    this.features.set(next);
    try {
      localStorage.setItem(FEATURES_CACHE_KEY, JSON.stringify(next));
    } catch {
      // Storage unavailable: the value just is not remembered.
    }
  }

  private cached(): FeatureFlags {
    try {
      const stored = localStorage.getItem(FEATURES_CACHE_KEY);
      if (stored) return mergeFeatures(JSON.parse(stored));
    } catch {
      // Unreadable cache: use the defaults.
    }
    return mergeFeatures(null);
  }

  /** The API answered 403 FEATURE_DISABLED: believe it now rather than at the next refresh. */
  reportDisabled(feature: string | undefined): void {
    const key = FEATURE_KEYS.find((k) => k === feature);
    if (!key) return;
    this.features.update((f) => ({ ...f, [key]: false }));
    this.disabledNotice.set(key);
  }

  dismissNotice(): void {
    this.disabledNotice.set(null);
  }
}
