import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { apiUrl } from '../config/api-url';
import { MemberPermissions, PermissionMatrix, RolePermissions } from './permissions.models';

/** customPermissions: the clinic's own matrix. The clinic admin's, enforced by the backend. */
@Injectable({ providedIn: 'root' })
export class PermissionsApi {
  private readonly http = inject(HttpClient);

  matrix(): Observable<PermissionMatrix> {
    return this.http.get<PermissionMatrix>(apiUrl('/dashboard/permissions'));
  }

  /** The caller's own keys: what the dashboard may draw for him. */
  mine(): Observable<string[]> {
    return this.http.get<string[]>(apiUrl('/dashboard/permissions/me'));
  }

  /** A key sent back to its built-in default drops its row on the server. */
  setRole(role: string, permissions: Record<string, boolean>): Observable<RolePermissions> {
    return this.http.put<RolePermissions>(apiUrl(`/dashboard/permissions/roles/${role}`), { permissions });
  }

  /** A null value clears the member's row for that key and puts him back on his role. */
  setMember(userId: string, permissions: Record<string, boolean | null>): Observable<MemberPermissions> {
    return this.http.put<MemberPermissions>(apiUrl(`/dashboard/permissions/members/${userId}`), { permissions });
  }
}
