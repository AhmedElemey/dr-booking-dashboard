import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs';

import { homeFor } from './guards';
import { AuthService } from './auth.service';
import { PermissionKey, PermissionsService } from './permissions.service';

/**
 * Makes a page unreachable to a member the clinic's matrix refuses (deep links included): waits for the first answer of
 * `GET /dashboard/permissions/me`, then lets the route through or sends him home. The server refuses the same call, so
 * this is the courtesy, not the rule.
 *
 * It runs whether or not `customPermissions` is switched on: with the switch off the server answers with the role
 * defaults, which are the rules the dashboard already ran on, so nothing changes for a clinic that never turns it on.
 */
export function permissionGuard(permission: PermissionKey): CanActivateFn {
  return () => {
    const permissions = inject(PermissionsService);
    const router = inject(Router);
    const auth = inject(AuthService);

    return permissions
      .ensure()
      .pipe(map(() => (permissions.can(permission) ? true : router.createUrlTree([homeFor(auth.role())]))));
  };
}
