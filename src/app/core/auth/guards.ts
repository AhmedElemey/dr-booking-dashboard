import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs';

import { Role } from '../api/models';
import { AuthService } from './auth.service';

/** Where each role lands after login. */
export function homeFor(role: Role | null): string {
  return role === 'PlatformAdmin' ? '/admin/clinics' : '/agenda';
}

/** Requires a signed-in non-patient user, restoring the session from `/me` if needed. */
export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return auth
    .loadUser()
    .pipe(
      map((user) =>
        user ? true : router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } }),
      ),
    );
};

/**
 * The clinic picker is for an account that answers for more than one clinic. A
 * single-clinic account has nothing to choose there, and landing on a page that
 * asks which clinic to work in when there is only one reads as a choice that
 * does not exist (QA QC-01), so it goes straight to its own home.
 */
export const multiClinicGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (auth.memberships().length > 1) return true;
  const returnUrl = state.root.queryParamMap.get('returnUrl');
  return router.createUrlTree([
    returnUrl?.startsWith('/') ? returnUrl : homeFor(auth.role()),
  ]);
};

/** Allows only the roles listed in route `data.roles`; others go to their own home. */
export const roleGuard: CanActivateFn = (route) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const allowed = (route.data['roles'] as Role[] | undefined) ?? [];
  return auth.loadUser().pipe(
    map((user) => {
      if (!user) return router.createUrlTree(['/login']);
      return allowed.includes(user.role) ? true : router.createUrlTree([homeFor(user.role)]);
    }),
  );
};

/**
 * Allows only a clinic admin. `roleGuard` separates staff from doctors, not an admin from a reception user,
 * so the admin-only screens (the team records) need this as well.
 *
 * The admin flag is the membership's, not the account role's: a doctor who owns his clinic administers it
 * too (issue #80), and reception with the flag is an admin the same way.
 */
export const clinicAdminGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return auth.loadUser().pipe(
    map((user) => {
      if (!user) return router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
      return auth.isClinicAdmin() ? true : router.createUrlTree([homeFor(user.role)]);
    }),
  );
};

/**
 * The clinic's own screens: every clinic staff member, and a doctor who owns the clinic. A plain doctor is
 * sent home, because those screens show the whole clinic rather than his own list.
 */
export const clinicAccessGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return auth.loadUser().pipe(
    map((user) => {
      if (!user) return router.createUrlTree(['/login']);
      const allowed = user.role === 'ClinicStaff' || user.role === 'PlatformAdmin' || auth.isClinicAdmin();
      return allowed ? true : router.createUrlTree([homeFor(user.role)]);
    }),
  );
};

/** For the login page: already signed-in users are sent straight to their home. */
export const guestGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return auth
    .loadUser()
    .pipe(map((user) => (user ? router.createUrlTree([homeFor(user.role)]) : true)));
};

/** Redirects the bare `/` to the signed-in user's home screen. */
export const homeRedirectGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return auth.loadUser().pipe(map((user) => router.createUrlTree([homeFor(user?.role ?? null)])));
};
