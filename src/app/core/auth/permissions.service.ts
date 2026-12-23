import { Injectable, inject, signal } from '@angular/core';
import { Observable, catchError, map, of, shareReplay, tap } from 'rxjs';

import { PermissionsApi } from '../api/permissions.api';

/**
 * The keys the API names. The catalog lives on the server; this list only spells the ones the dashboard asks about, so a
 * typo in a route or a menu item is a compile error rather than a page nobody can reach.
 */
export type PermissionKey =
  | 'patients.view'
  | 'medicalInfo.edit'
  | 'records.write'
  | 'accessLog.view'
  | 'chart.view'
  | 'chart.edit'
  | 'payments.view'
  | 'payments.record'
  | 'payments.refund'
  | 'expenses.view'
  | 'expenses.edit'
  // F7.2: counting the drawer is its own key, so the owner can hand it to reception without the admin flag.
  | 'finance.cashClose'
  | 'reports.bookings'
  | 'reports.revenue'
  | 'team.view'
  | 'team.edit'
  | 'procedures.view'
  | 'procedures.edit'
  | 'lab.view'
  | 'lab.edit'
  | 'inventory.view'
  | 'inventory.edit';

/**
 * What this member may do in this clinic, as the server answers it (`GET /dashboard/permissions/me`). The screen asks;
 * the server decides, so a hidden menu item is a convenience and never the rule.
 *
 * Before the first answer the set is unknown and everything is allowed: the defaults the server sends are exactly the
 * rules the dashboard ran on before custom permissions existed, so there is nothing to hide in the moment it loads.
 * If the call fails the set stays unknown for the same reason: a network blip must not empty the clinic's menu.
 */
@Injectable({ providedIn: 'root' })
export class PermissionsService {
  private readonly api = inject(PermissionsApi);

  /** `null` until the server has answered, or after a failure. */
  readonly keys = signal<ReadonlySet<string> | null>(null);

  private loading$: Observable<ReadonlySet<string> | null> | null = null;

  /** The keys once, shared: the menu and every guard ask the same request. */
  ensure(): Observable<ReadonlySet<string> | null> {
    const known = this.keys();
    if (known) {
      return of(known);
    }

    this.loading$ ??= this.api.mine().pipe(
      map((keys) => new Set(keys)),
      tap((keys) => this.keys.set(keys)),
      catchError(() => of(null)),
      shareReplay(1),
    );
    return this.loading$;
  }

  /** Whether the member holds `permission`. Unknown yet, or no key asked for, is yes. */
  can(permission?: PermissionKey): boolean {
    if (!permission) {
      return true;
    }

    const keys = this.keys();
    return keys === null ? true : keys.has(permission);
  }

  /** Signs a new session in on another clinic, or after a permission change: read the keys again. */
  reset(): void {
    this.keys.set(null);
    this.loading$ = null;
  }
}
