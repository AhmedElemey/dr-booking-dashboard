import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { apiUrl } from '../config/api-url';
import { paramsOf, toPageFromHeader } from './paging';
import { PageResult } from './phase2.models';
import {
  EndStaffRequest,
  LinkableMembership,
  SalaryHistoryEntry,
  StaffAuditEntry,
  StaffMember,
  StaffQuery,
  StaffRequest,
} from './team.models';

/** teamManagement: the clinic's staff records. Clinic admin only, enforced by the backend. */
@Injectable({ providedIn: 'root' })
export class TeamApi {
  private readonly http = inject(HttpClient);

  list(query: StaffQuery, page = 1, pageSize = 20): Observable<PageResult<StaffMember>> {
    return this.http
      .get<StaffMember[]>(apiUrl('/dashboard/staff'), {
        params: paramsOf({ status: query.status, q: query.q?.trim(), page, pageSize }),
        observe: 'response',
      })
      .pipe(
        map((res) => toPageFromHeader(res.body, res.headers.get('X-Total-Count'), page, pageSize)),
      );
  }

  create(body: StaffRequest): Observable<StaffMember> {
    return this.http.post<StaffMember>(apiUrl('/dashboard/staff'), body);
  }

  update(id: string, body: StaffRequest): Observable<StaffMember> {
    return this.http.put<StaffMember>(apiUrl(`/dashboard/staff/${id}`), body);
  }

  end(id: string, body: EndStaffRequest): Observable<StaffMember> {
    return this.http.post<StaffMember>(apiUrl(`/dashboard/staff/${id}/end`), body);
  }

  reactivate(id: string): Observable<StaffMember> {
    return this.http.post<StaffMember>(apiUrl(`/dashboard/staff/${id}/reactivate`), {});
  }

  link(id: string, membershipId: string): Observable<StaffMember> {
    return this.http.put<StaffMember>(apiUrl(`/dashboard/staff/${id}/link`), { membershipId });
  }

  unlink(id: string): Observable<StaffMember> {
    return this.http.delete<StaffMember>(apiUrl(`/dashboard/staff/${id}/link`));
  }

  /** Takes the person's login off the clinic. The staff record, its salary and its history stay. */
  removeMembership(id: string): Observable<void> {
    return this.http.delete<void>(apiUrl(`/dashboard/staff/${id}/membership`));
  }

  linkable(): Observable<LinkableMembership[]> {
    return this.http.get<LinkableMembership[]>(apiUrl('/dashboard/staff/linkable'));
  }

  salaryHistory(id: string): Observable<SalaryHistoryEntry[]> {
    return this.http.get<SalaryHistoryEntry[]>(apiUrl(`/dashboard/staff/${id}/salary-history`));
  }

  audit(id: string): Observable<StaffAuditEntry[]> {
    return this.http.get<StaffAuditEntry[]>(apiUrl(`/dashboard/staff/${id}/audit`));
  }
}
