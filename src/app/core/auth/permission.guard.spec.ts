import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';

import { AuthService } from './auth.service';
import { permissionGuard } from './permission.guard';
import { PermissionsService } from './permissions.service';

describe('permissionGuard', () => {
  const run = async (permission: Parameters<typeof permissionGuard>[0], keys: string[] | null) => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    const auth = TestBed.inject(AuthService);
    auth.user.set({
      id: 'u',
      phone: '+20',
      fullName: 'U',
      role: 'ClinicStaff',
      preferredLanguage: 'en',
      clinicId: 'c1',
      isClinicAdmin: false,
    });
    const permissions = TestBed.inject(PermissionsService);
    // The answer the server gives, without a request.
    permissions.keys.set(keys === null ? null : new Set(keys));
    vi.spyOn(permissions, 'ensure').mockReturnValue(of(permissions.keys()));

    const result = await new Promise<boolean | UrlTree>((resolve) => {
      // The guard asks for its services with inject(), so it runs in the test's injection context.
      const out = TestBed.runInInjectionContext(() =>
        permissionGuard(permission)({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
      );
      if (out instanceof Object && 'subscribe' in out) {
        (out as never as { subscribe: (fn: (v: boolean | UrlTree) => void) => void }).subscribe(resolve);
      } else {
        resolve(out as boolean | UrlTree);
      }
    });
    return { result, router: TestBed.inject(Router) };
  };

  it('lets the member through when the matrix gives him the key', async () => {
    const { result } = await run('payments.view', ['payments.view', 'patients.view']);
    expect(result).toBe(true);
  });

  it('sends him home when the matrix refuses it', async () => {
    const { result, router } = await run('payments.view', ['patients.view']);
    expect(result).toBeInstanceOf(UrlTree);
    expect(router.serializeUrl(result as UrlTree)).toBe('/agenda');
  });

  // Before the server answers, or when the call fails, nothing is hidden: the defaults are the rules the clinic ran on.
  it('lets him through while the keys are still unknown', async () => {
    const { result } = await run('payments.view', null);
    expect(result).toBe(true);
  });

  // The doctor's own list (the owner's decision, 29 Dec 2026): the lab is his, the shelf is not, so the stock page is
  // closed to him by the key the server answers with and the lab page opens.
  it('closes the stock to a doctor and opens the lab orders', async () => {
    const doctorKeys = ['lab.view', 'lab.edit', 'patients.view', 'chart.view'];

    const stock = await run('inventory.view', doctorKeys);
    expect(stock.result).toBeInstanceOf(UrlTree);
    expect(stock.router.serializeUrl(stock.result as UrlTree)).toBe('/agenda');

    expect((await run('lab.view', doctorKeys)).result).toBe(true);
  });
});
