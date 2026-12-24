import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import {
  Observable,
  catchError,
  defer,
  finalize,
  firstValueFrom,
  from,
  map,
  of,
  shareReplay,
  switchMap,
  tap,
  throwError,
} from 'rxjs';

import { AuthApi } from '../api/auth.api';
import { AppLang, CurrentUser, Membership, OtpRequested, Role, TokenResponse } from '../api/models';
import { PermissionsService } from './permissions.service';
import { roleKey } from './role-key';

export const REFRESH_TOKEN_KEY = 'drbooking.refreshToken';
/** Web Locks name: one refresh at a time across every tab of the dashboard. */
export const REFRESH_LOCK = 'drbooking-refresh';

/** Thrown by `verifyOtp` when a Patient account signs in to the staff dashboard. */
export class RoleNotAllowedError extends Error {
  readonly code = 'ROLE_NOT_ALLOWED';
  constructor() {
    super('ROLE_NOT_ALLOWED');
  }
}

/**
 * Session state. The access token lives in memory only; the refresh token is kept in
 * `localStorage` (accepted MVP trade-off, spec section 4).
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly api = inject(AuthApi);
  private readonly router = inject(Router);
  private readonly permissions = inject(PermissionsService);

  readonly accessToken = signal<string | null>(null);
  readonly user = signal<CurrentUser | null>(null);
  /** Every clinic this account may act for. Empty until the first token answer arrives. */
  readonly memberships = signal<Membership[]>([]);
  readonly role = computed<Role | null>(() => this.user()?.role ?? null);
  /**
   * Whether this session's membership is the clinic's admin. It is a membership flag, not the account role:
   * a doctor who owns the clinic is an admin too, and reception with the flag is one the same way (issue #80).
   */
  readonly isClinicAdmin = computed(() => this.user()?.isClinicAdmin === true);
  /** The signed-in person's role as the screens name it. */
  readonly roleKey = computed(() => {
    const user = this.user();
    return user ? roleKey(user) : '';
  });
  readonly isAuthenticated = computed(() => this.user() !== null);

  /** The membership the session currently answers for, when there is one. */
  readonly currentClinic = computed<Membership | null>(() => {
    const clinicId = this.user()?.clinicId;
    return clinicId ? (this.memberships().find((m) => m.clinicId === clinicId) ?? null) : null;
  });

  /**
   * True when the account works in more than one clinic: the token answers for one of them, and
   * without a choice the person cannot reach the other until they pick it.
   */
  readonly multipleClinics = computed(() => this.memberships().length > 1);

  private refreshInFlight$: Observable<string> | null = null;

  // ---- refresh-token persistence (localStorage may be unavailable) ----

  get refreshToken(): string | null {
    try {
      return localStorage.getItem(REFRESH_TOKEN_KEY);
    } catch {
      return null;
    }
  }

  private storeRefreshToken(token: string | null): void {
    try {
      if (token) localStorage.setItem(REFRESH_TOKEN_KEY, token);
      else localStorage.removeItem(REFRESH_TOKEN_KEY);
    } catch {
      // Storage blocked: the session just will not survive a reload.
    }
  }

  private storeTokens(res: TokenResponse): void {
    this.accessToken.set(res.accessToken);
    this.storeRefreshToken(res.refreshToken);
    if (res.memberships) this.memberships.set(res.memberships);
  }

  // ---- login ----

  requestOtp(phone: string): Observable<OtpRequested | null> {
    return this.api.requestOtp(phone);
  }

  verifyOtp(phone: string, code: string): Observable<CurrentUser> {
    return this.api.verifyOtp(phone, code).pipe(
      tap((res) => this.storeTokens(res)),
      switchMap((res) => (res.user ? of(res.user) : this.api.me())),
      tap((user) => {
        if (user.role === 'Patient') {
          this.clearSession();
          throw new RoleNotAllowedError();
        }
        this.user.set(user);
      }),
    );
  }

  /**
   * Signs the session in to one of the account's clinics: the new token pair, and every screen
   * behind it, answers for that clinic.
   */
  chooseClinic(clinicId: string): Observable<CurrentUser> {
    return this.api.chooseClinic(clinicId).pipe(
      tap((res) => this.storeTokens(res)),
      switchMap((res) => (res.user ? of(res.user) : this.api.me())),
      tap((user) => this.user.set(user)),
    );
  }

  // ---- tokens ----

  hasRefreshToken(): boolean {
    return this.refreshToken !== null;
  }

  /**
   * Exchanges the refresh token for a new pair. Concurrent callers share one request.
   *
   * The token lives in localStorage, so every tab shares it, and the API treats it as single use:
   * two tabs that refresh at the same moment would race and the loser would be signed out. The
   * refresh therefore runs inside a cross-tab lock and reads the stored token once it holds it, so
   * a tab that waited uses the pair the other tab just got instead of the one it started with.
   */
  refreshAccessToken(): Observable<string> {
    if (this.refreshInFlight$) return this.refreshInFlight$;
    if (!this.refreshToken) return throwError(() => new Error('NO_REFRESH_TOKEN'));

    const refresh = async (): Promise<string> => {
      const token = this.refreshToken;
      if (!token) throw new Error('NO_REFRESH_TOKEN');
      const res = await firstValueFrom(this.api.refresh(token));
      this.storeTokens(res);
      return res.accessToken;
    };
    const locks = navigator.locks;

    const inFlight = defer(() =>
      from(
        (locks ? locks.request(REFRESH_LOCK, () => refresh()) : refresh()) as Promise<string>,
      ),
    ).pipe(
      finalize(() => (this.refreshInFlight$ = null)),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    this.refreshInFlight$ = inFlight;
    return inFlight;
  }

  /**
   * Resolves the current user, restoring the session from the refresh token after a page
   * reload. Emits `null` when nobody is signed in.
   */
  loadUser(): Observable<CurrentUser | null> {
    const current = this.user();
    if (current) return of(current);
    if (!this.accessToken() && !this.hasRefreshToken()) return of(null);

    const ensureToken$ = this.accessToken() ? of(this.accessToken()!) : this.refreshAccessToken();
    return ensureToken$.pipe(
      switchMap(() => this.api.me()),
      tap((user) => {
        if (user.role === 'Patient') throw new RoleNotAllowedError();
        this.user.set(user);
      }),
      catchError(() => {
        this.clearSession();
        return of(null);
      }),
    );
  }

  /** Best effort: remembers the UI language on the server profile. */
  savePreferredLanguage(language: AppLang): void {
    const user = this.user();
    if (!user || user.preferredLanguage === language) return;
    this.user.set({ ...user, preferredLanguage: language });
    this.api.updateMe({ preferredLanguage: language }).subscribe({ error: () => undefined });
  }

  // ---- logout ----

  logout(): Observable<void> {
    const request$ = this.accessToken() ? this.api.logout(this.refreshToken) : of(undefined);
    return request$.pipe(
      catchError(() => of(undefined)),
      map(() => undefined),
      finalize(() => {
        this.clearSession();
        void this.router.navigate(['/login']);
      }),
    );
  }

  /** Called when the session can no longer be recovered (refresh failed). */
  expireSession(): void {
    this.clearSession();
    if (!this.router.url.startsWith('/login')) {
      void this.router.navigate(['/login'], {
        queryParams: { returnUrl: this.router.url },
      });
    }
  }

  clearSession(): void {
    this.accessToken.set(null);
    this.user.set(null);
    this.memberships.set([]);
    this.refreshInFlight$ = null;
    this.storeRefreshToken(null);
    // The permission set belongs to the session that is ending: the next sign-in in this tab must read
    // its own, or reception would keep the admin's keys until a reload (Ahmed, Dec 22, 2026).
    this.permissions.reset();
  }
}
