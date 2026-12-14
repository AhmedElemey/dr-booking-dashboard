import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { CurrentUser, Membership } from '../api/models';
import { API_ROOT } from '../config/api-url';
import { AuthService, REFRESH_TOKEN_KEY, RoleNotAllowedError } from './auth.service';

const memberships: Membership[] = [
  {
    clinicId: 'c1',
    clinicNameAr: 'عيادة بكري',
    clinicNameEn: 'Bakly Clinic',
    role: 'ClinicStaff',
    isClinicAdmin: true,
  },
  {
    clinicId: 'c2',
    clinicNameAr: 'عيادة سارة',
    clinicNameEn: 'Sara Clinic',
    role: 'Doctor',
    doctorId: 'd1',
    isClinicAdmin: false,
  },
];

const staff: CurrentUser = {
  id: 'u1',
  phone: '+201012345678',
  fullName: 'Mona',
  role: 'ClinicStaff',
  preferredLanguage: 'ar',
  clinicId: 'c1',
};

describe('AuthService', () => {
  let auth: AuthService;
  let backend: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Router, useValue: { navigate: vi.fn().mockResolvedValue(true), url: '/' } },
      ],
    });
    auth = TestBed.inject(AuthService);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  /** The refresh waits on the cross-tab lock, so its requests land a task later. */
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));


  it('refreshes inside the cross-tab lock and uses the token stored when it gets it', async () => {
    localStorage.setItem(REFRESH_TOKEN_KEY, 'stale-token');
    const request = vi.fn((name: string, callback: () => Promise<string>) => {
      // Another tab rotated the pair while this one waited for the lock.
      localStorage.setItem(REFRESH_TOKEN_KEY, 'fresh-token');
      return callback();
    });
    Object.defineProperty(navigator, 'locks', {
      value: { request } as unknown as LockManager,
      configurable: true,
    });

    let emitted: string | undefined;
    auth.refreshAccessToken().subscribe((token) => (emitted = token));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(request).toHaveBeenCalledWith('drbooking-refresh', expect.any(Function));
    const req = backend.expectOne(`${API_ROOT}/auth/refresh`);
    expect(req.request.body).toEqual({ refreshToken: 'fresh-token' });
    req.flush({ accessToken: 'new-access', refreshToken: 'rotated' });
    await tick();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(emitted).toBe('new-access');
    expect(localStorage.getItem(REFRESH_TOKEN_KEY)).toBe('rotated');
    // Leave the browser as it was for the tests that follow.
    delete (navigator as unknown as { locks?: LockManager }).locks;
  });

  it('keeps the access token in memory and the refresh token in localStorage after login', () => {
    let user: CurrentUser | undefined;
    auth.verifyOtp('+201012345678', '123456').subscribe((u) => (user = u));
    const req = backend.expectOne(`${API_ROOT}/auth/otp/verify`);
    expect(req.request.body).toEqual({ phone: '+201012345678', code: '123456' });
    req.flush({
      accessToken: 'a',
      refreshToken: 'r',
      expiresIn: 900,
      isNewUser: false,
      user: staff,
    });

    expect(user).toEqual(staff);
    expect(auth.accessToken()).toBe('a');
    expect(localStorage.getItem(REFRESH_TOKEN_KEY)).toBe('r');
    expect(JSON.stringify(localStorage)).not.toContain('"a"');
    expect(auth.role()).toBe('ClinicStaff');
  });

  it('falls back to GET /me when the verify response has no user', () => {
    auth.verifyOtp('+201012345678', '123456').subscribe();
    backend
      .expectOne(`${API_ROOT}/auth/otp/verify`)
      .flush({ accessToken: 'a', refreshToken: 'r', expiresIn: 900 });
    backend.expectOne(`${API_ROOT}/me`).flush(staff);
    expect(auth.isAuthenticated()).toBe(true);
  });

  it('rejects Patient accounts and leaves no session behind', () => {
    let error: unknown;
    auth.verifyOtp('+201012345678', '123456').subscribe({ error: (e) => (error = e) });
    backend.expectOne(`${API_ROOT}/auth/otp/verify`).flush({
      accessToken: 'a',
      refreshToken: 'r',
      expiresIn: 900,
      user: { ...staff, role: 'Patient' },
    });
    expect(error).toBeInstanceOf(RoleNotAllowedError);
    expect(auth.isAuthenticated()).toBe(false);
    expect(auth.accessToken()).toBeNull();
    expect(localStorage.getItem(REFRESH_TOKEN_KEY)).toBeNull();
  });

  it('restores the session after a reload from the refresh token', async () => {
    localStorage.setItem(REFRESH_TOKEN_KEY, 'stored');
    let user: CurrentUser | null | undefined;
    auth.loadUser().subscribe((u) => (user = u));

    await tick();
    const refresh = backend.expectOne(`${API_ROOT}/auth/refresh`);
    expect(refresh.request.body).toEqual({ refreshToken: 'stored' });
    refresh.flush({ accessToken: 'a2', refreshToken: 'r2', expiresIn: 900 });
    await tick();
    await tick();
    backend.expectOne(`${API_ROOT}/me`).flush(staff);
    await tick();

    expect(user).toEqual(staff);
    expect(localStorage.getItem(REFRESH_TOKEN_KEY)).toBe('r2');
  });

  it('emits null without any request when nobody is signed in', () => {
    let user: CurrentUser | null | undefined;
    auth.loadUser().subscribe((u) => (user = u));
    expect(user).toBeNull();
    backend.expectNone(() => true);
  });

  it('clears the session if the stored refresh token is rejected', async () => {
    localStorage.setItem(REFRESH_TOKEN_KEY, 'dead');
    let user: CurrentUser | null | undefined;
    auth.loadUser().subscribe((u) => (user = u));
    backend
      .expectOne(`${API_ROOT}/auth/refresh`)
      .flush({ code: 'UNAUTHORIZED' }, { status: 401, statusText: 'x' });
      await tick();
    expect(user).toBeNull();
    expect(localStorage.getItem(REFRESH_TOKEN_KEY)).toBeNull();
  });

  it('logout revokes server-side and clears local state even if the call fails', () => {
    auth.accessToken.set('a');
    auth.user.set(staff);
    localStorage.setItem(REFRESH_TOKEN_KEY, 'r');
    auth.logout().subscribe();
    const logout = backend.expectOne(`${API_ROOT}/auth/logout`);
    expect(logout.request.body).toEqual({ refreshToken: 'r' });
    logout.flush(null, { status: 500, statusText: 'err' });
    expect(auth.isAuthenticated()).toBe(false);
    expect(localStorage.getItem(REFRESH_TOKEN_KEY)).toBeNull();
  });


  it('keeps the memberships the token answer carries and names the current clinic', () => {
    auth.verifyOtp('+201012345678', '123456').subscribe();
    backend.expectOne(`${API_ROOT}/auth/otp/verify`).flush({
      accessToken: 'a',
      refreshToken: 'r',
      expiresIn: 900,
      user: staff,
      memberships,
    });

    expect(auth.memberships()).toEqual(memberships);
    expect(auth.multipleClinics()).toBe(true);
    expect(auth.currentClinic()?.clinicNameEn).toBe('Bakly Clinic');
  });

  it('signs the session in to another clinic through POST /auth/clinic', () => {
    auth.accessToken.set('a');
    auth.user.set(staff);
    auth.memberships.set(memberships);

    let user: CurrentUser | undefined;
    auth.chooseClinic('c2').subscribe((u) => (user = u));

    const req = backend.expectOne(`${API_ROOT}/auth/clinic`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ clinicId: 'c2' });
    req.flush({
      accessToken: 'a2',
      refreshToken: 'r2',
      expiresIn: 900,
      user: { ...staff, role: 'Doctor', clinicId: 'c2', doctorId: 'd1' },
      memberships,
    });

    expect(user?.clinicId).toBe('c2');
    expect(auth.accessToken()).toBe('a2');
    expect(auth.refreshToken).toBe('r2');
    expect(auth.currentClinic()?.clinicNameEn).toBe('Sara Clinic');
  });

  it('reports a single-clinic account as needing no choice', () => {
    auth.verifyOtp('+201012345678', '123456').subscribe();
    backend.expectOne(`${API_ROOT}/auth/otp/verify`).flush({
      accessToken: 'a',
      refreshToken: 'r',
      expiresIn: 900,
      user: staff,
      memberships: [memberships[0]],
    });

    expect(auth.multipleClinics()).toBe(false);
    expect(auth.currentClinic()?.clinicId).toBe('c1');
  });

  it('forgets the memberships when the session is cleared', () => {
    auth.memberships.set(memberships);
    auth.clearSession();
    expect(auth.memberships()).toEqual([]);
  });

  it('still works when localStorage is unavailable', () => {
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(auth.refreshToken).toBeNull();
    spy.mockRestore();
  });
});
