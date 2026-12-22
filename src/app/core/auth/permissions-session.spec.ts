import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { CurrentUser, Role } from '../api/models';
import { API_ROOT } from '../config/api-url';
import { AuthService } from './auth.service';
import { PermissionsService } from './permissions.service';

/**
 * One tab, three sign-ins. The permission set is read once per session, so the set an earlier member
 * of staff had must not outlive their session: reception used to keep the admin's keys until the tab
 * was reloaded (Ahmed, Dec 22, 2026).
 */
describe('permissions across sign-ins in one tab', () => {
  let auth: AuthService;
  let permissions: PermissionsService;
  let backend: HttpTestingController;

  const user = (role: Role, name: string): CurrentUser => ({
    id: `u-${name}`,
    phone: '+201000000001',
    fullName: name,
    role,
    preferredLanguage: 'ar',
    clinicId: 'c1',
  });

  const signIn = async (role: Role, name: string, keys: string[]) => {
    auth.user.set(user(role, name));
    // Subscribe first, answer second: the request only exists once it is in flight.
    const set = firstValueFrom(permissions.ensure());
    backend.expectOne(`${API_ROOT}/dashboard/permissions/me`).flush(keys);
    return set;
  };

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
    permissions = TestBed.inject(PermissionsService);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it('gives each member of staff their own keys without a reload', async () => {
    const admin = await signIn('ClinicStaff', 'admin', ['team.edit', 'reports.revenue', 'records.write']);
    expect([...admin!]).toContain('team.edit');
    expect(permissions.can('team.edit')).toBe(true);

    auth.clearSession();
    // Nothing of the admin's session survives, so no guard can read it while reception signs in.
    expect(permissions.keys()).toBeNull();

    const reception = await signIn('ClinicStaff', 'reception', ['patients.view', 'reports.bookings']);
    expect(reception).toEqual(new Set(['patients.view', 'reports.bookings']));
    expect(permissions.can('team.edit')).toBe(false);
    expect(permissions.can('records.write')).toBe(false);

    auth.clearSession();
    const doctor = await signIn('Doctor', 'doctor', ['patients.view', 'records.write', 'chart.edit']);
    expect(doctor).toEqual(new Set(['patients.view', 'records.write', 'chart.edit']));
    expect(permissions.can('records.write')).toBe(true);
    expect(permissions.can('reports.revenue')).toBe(false);
  });

  it('asks the server again after a sign-out instead of reusing the answer it already has', async () => {
    await signIn('ClinicStaff', 'admin', ['team.edit']);
    auth.clearSession();

    // The request is the proof: with the old set still in place ensure() answers from memory.
    let asked = false;
    permissions.ensure().subscribe(() => (asked = true));
    backend.expectOne(`${API_ROOT}/dashboard/permissions/me`).flush(['patients.view']);
    expect(asked).toBe(true);
    expect(permissions.can('team.edit')).toBe(false);
  });
});
