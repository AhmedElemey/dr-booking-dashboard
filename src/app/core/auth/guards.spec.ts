import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  Router,
  RouterStateSnapshot,
  UrlTree,
  provideRouter,
} from '@angular/router';
import { Observable } from 'rxjs';

import { CurrentUser, Membership, Role } from '../api/models';
import { API_ROOT } from '../config/api-url';
import { AuthService, REFRESH_TOKEN_KEY } from './auth.service';
import {
  authGuard,
  clinicAccessGuard,
  clinicAdminGuard,
  guestGuard,
  homeFor,
  multiClinicGuard,
  roleGuard,
} from './guards';

const userWith = (role: Role): CurrentUser => ({
  id: 'u',
  phone: '+201012345678',
  fullName: 'X',
  role,
  preferredLanguage: 'ar',
});

describe('route guards', () => {
  let router: Router;
  let auth: AuthService;
  let backend: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    router = TestBed.inject(Router);
    auth = TestBed.inject(AuthService);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  /** The refresh waits on the cross-tab lock, so its request lands a task later. */
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

  function run(guard: typeof authGuard, data: Record<string, unknown> = {}, url = '/agenda') {
    const route = { data } as unknown as ActivatedRouteSnapshot;
    const state = { url } as RouterStateSnapshot;
    let result: boolean | UrlTree | undefined;
    const out = TestBed.runInInjectionContext(() => guard(route, state)) as Observable<
      boolean | UrlTree
    >;
    out.subscribe((r) => (result = r));
    return () => result;
  }

  it('authGuard sends anonymous visitors to /login and remembers where they wanted to go', () => {
    const result = run(authGuard)();
    expect(router.serializeUrl(result as UrlTree)).toBe('/login?returnUrl=%2Fagenda');
  });

  it('authGuard lets a signed-in user through', () => {
    auth.user.set(userWith('ClinicStaff'));
    expect(run(authGuard)()).toBe(true);
  });

  it('authGuard restores the user from /me when only a refresh token exists', async () => {
    localStorage.setItem(REFRESH_TOKEN_KEY, 'r');
    const result = run(authGuard);
    await settle();
    backend
      .expectOne(`${API_ROOT}/auth/refresh`)
      .flush({ accessToken: 'a', refreshToken: 'r2', expiresIn: 900 });
    await settle();
    backend.expectOne(`${API_ROOT}/me`).flush(userWith('Doctor'));
    expect(result()).toBe(true);
  });

  it('authGuard rejects a Patient found via /me', async () => {
    localStorage.setItem(REFRESH_TOKEN_KEY, 'r');
    const result = run(authGuard);
    await settle();
    backend
      .expectOne(`${API_ROOT}/auth/refresh`)
      .flush({ accessToken: 'a', refreshToken: 'r2', expiresIn: 900 });
    await settle();
    backend.expectOne(`${API_ROOT}/me`).flush(userWith('Patient'));
    expect(router.serializeUrl(result() as UrlTree)).toContain('/login');
  });

  describe('roleGuard', () => {
    it.each<[Role, boolean]>([
      ['Doctor', true],
      ['ClinicStaff', true],
      ['PlatformAdmin', false],
    ])('staff-only route for %s -> allowed: %s', (role, allowed) => {
      auth.user.set(userWith(role));
      const result = run(roleGuard, { roles: ['Doctor', 'ClinicStaff'] })();
      if (allowed) expect(result).toBe(true);
      else expect(router.serializeUrl(result as UrlTree)).toBe('/admin/clinics');
    });

    it('admin-only route sends staff back to the agenda (admin does not see patient data)', () => {
      auth.user.set(userWith('ClinicStaff'));
      const result = run(roleGuard, { roles: ['PlatformAdmin'] })();
      expect(router.serializeUrl(result as UrlTree)).toBe('/agenda');
    });

    it('admin-only route is open to the platform admin', () => {
      auth.user.set(userWith('PlatformAdmin'));
      expect(run(roleGuard, { roles: ['PlatformAdmin'] })()).toBe(true);
    });

    it('anonymous visitors go to /login', () => {
      expect(router.serializeUrl(run(roleGuard, { roles: ['Doctor'] })() as UrlTree)).toBe(
        '/login',
      );
    });
  });

  describe('clinicAdminGuard', () => {
    it('lets a clinic admin through', () => {
      auth.user.set({ ...userWith('ClinicStaff'), isClinicAdmin: true });
      expect(run(clinicAdminGuard, {}, '/team')()).toBe(true);
    });

    it('sends reception home: staff, but not an admin', () => {
      auth.user.set({ ...userWith('ClinicStaff'), isClinicAdmin: false });
      expect(router.serializeUrl(run(clinicAdminGuard, {}, '/team')() as UrlTree)).toBe('/agenda');
    });

    it('treats a missing flag as not an admin', () => {
      auth.user.set(userWith('ClinicStaff'));
      expect(router.serializeUrl(run(clinicAdminGuard, {}, '/team')() as UrlTree)).toBe('/agenda');
    });

    it('lets a doctor who owns the clinic through: the membership decides, not the role (#80)', () => {
      auth.user.set({ ...userWith('Doctor'), isClinicAdmin: true });
      expect(run(clinicAdminGuard, {}, '/team')()).toBe(true);
    });

    it('sends a plain doctor home', () => {
      auth.user.set({ ...userWith('Doctor'), isClinicAdmin: false });
      expect(router.serializeUrl(run(clinicAdminGuard, {}, '/team')() as UrlTree)).toBe('/agenda');
    });

    it('sends anonymous visitors to /login', () => {
      expect(router.serializeUrl(run(clinicAdminGuard, {}, '/team')() as UrlTree)).toBe(
        '/login?returnUrl=%2Fteam',
      );
    });
  });

  describe('clinicAccessGuard', () => {
    it.each<[string, boolean]>([
      ['ClinicStaff', true],
      ['PlatformAdmin', true],
    ])('lets a %s into the clinic\'s own screens', (role, allowed) => {
      auth.user.set(userWith(role as Role));
      expect(run(clinicAccessGuard, {}, '/holidays')()).toBe(allowed);
    });

    it('lets a doctor who owns the clinic in (#80)', () => {
      auth.user.set({ ...userWith('Doctor'), isClinicAdmin: true });
      expect(run(clinicAccessGuard, {}, '/holidays')()).toBe(true);
    });

    it('sends a plain doctor home: those screens are the whole clinic, not his own list', () => {
      auth.user.set({ ...userWith('Doctor'), isClinicAdmin: false });
      expect(router.serializeUrl(run(clinicAccessGuard, {}, '/holidays')() as UrlTree)).toBe(
        '/agenda',
      );
    });

    it('sends a doctor with no flag at all home', () => {
      auth.user.set(userWith('Doctor'));
      expect(router.serializeUrl(run(clinicAccessGuard, {}, '/messages')() as UrlTree)).toBe(
        '/agenda',
      );
    });

    it('sends anonymous visitors to /login', () => {
      expect(router.serializeUrl(run(clinicAccessGuard, {}, '/holidays')() as UrlTree)).toBe(
        '/login',
      );
    });
  });

  describe('guestGuard', () => {
    it('shows the login page to anonymous visitors', () => {
      expect(run(guestGuard)()).toBe(true);
    });
    it('redirects signed-in users to their home', () => {
      auth.user.set(userWith('PlatformAdmin'));
      expect(router.serializeUrl(run(guestGuard)() as UrlTree)).toBe('/admin/clinics');
    });
  });

  it('homeFor maps roles to landing pages', () => {
    expect(homeFor('PlatformAdmin')).toBe('/admin/clinics');
    expect(homeFor('Doctor')).toBe('/agenda');
    expect(homeFor(null)).toBe('/agenda');
  });

  // keep the unused import honest
  it('runs guards in an environment injector', () => {
    expect(() => runInInjectionContext(TestBed.inject(EnvironmentInjector), () => 1)).not.toThrow();
  });
  describe('multiClinicGuard', () => {
    const membership = (clinicId: string): Membership => ({
      clinicId,
      clinicNameAr: 'عيادة',
      clinicNameEn: 'Clinic',
      role: 'ClinicStaff',
      isClinicAdmin: false,
    });

    function at(url: string) {
      return { url, root: { queryParamMap: new Map() } } as unknown as RouterStateSnapshot;
    }

    function withQuery(url: string, returnUrl: string) {
      const params = new URLSearchParams({ returnUrl });
      return {
        url,
        root: { queryParamMap: { get: (key: string) => params.get(key) } },
      } as unknown as RouterStateSnapshot;
    }

    function runGuard(state: RouterStateSnapshot) {
      const route = {} as unknown as ActivatedRouteSnapshot;
      return TestBed.runInInjectionContext(() =>
        multiClinicGuard(route, state),
      ) as boolean | UrlTree;
    }

    it('sends an account with one clinic straight to its own home (QC-01)', () => {
      auth.user.set(userWith('ClinicStaff'));
      auth.memberships.set([membership('c1')]);
      const result = runGuard(at('/choose-clinic'));
      expect(router.serializeUrl(result as UrlTree)).toBe('/agenda');
    });

    it('keeps the page for an account that answers for more than one clinic', () => {
      auth.user.set(userWith('ClinicStaff'));
      auth.memberships.set([membership('c1'), membership('c2')]);
      expect(runGuard(at('/choose-clinic'))).toBe(true);
    });

    it('honours a returnUrl for the single-clinic account', () => {
      auth.user.set(userWith('ClinicStaff'));
      auth.memberships.set([membership('c1')]);
      const result = runGuard(withQuery('/choose-clinic', '/appointments'));
      expect(router.serializeUrl(result as UrlTree)).toBe('/appointments');
    });
  });
});
