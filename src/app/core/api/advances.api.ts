import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { apiUrl } from '../config/api-url';
import { paramsOf, toPageFromHeader } from './paging';
import { PageResult } from './phase2.models';
import { Advance, AdvanceBalance, AdvanceQuery, CreateAdvance } from './payroll.models';

/**
 * teamManagement: the clinic's advances. Clinic admin only, behind the staff records' switch; the backend enforces both,
 * so reception, a doctor and the person themselves never read this. An advance is not an expense: it is money out on the
 * day it was handed over.
 */
@Injectable({ providedIn: 'root' })
export class AdvancesApi {
  private readonly http = inject(HttpClient);

  /** The clinic's advances, newest first; the total is in the X-Total-Count header. */
  list(query: AdvanceQuery, page = 1, pageSize = 20): Observable<PageResult<Advance>> {
    return this.http
      .get<Advance[]>(apiUrl('/dashboard/advances'), {
        params: paramsOf({
          staffMemberId: query.staffMemberId,
          status: query.status,
          from: query.from,
          to: query.to,
          page,
          pageSize,
        }),
        observe: 'response',
      })
      .pipe(
        map((res) => toPageFromHeader(res.body, res.headers.get('X-Total-Count'), page, pageSize)),
      );
  }

  /** What is left of each person's advances; cancelled and fully paid ones do not appear. */
  balances(): Observable<AdvanceBalance[]> {
    return this.http.get<AdvanceBalance[]>(apiUrl('/dashboard/advances/balances'));
  }

  create(body: CreateAdvance): Observable<Advance> {
    return this.http.post<Advance>(apiUrl('/dashboard/advances'), body);
  }

  /** Undoing an advance needs a reason; the backend writes it to the clinic audit. */
  cancel(id: string, reason: string): Observable<Advance> {
    return this.http.post<Advance>(apiUrl(`/dashboard/advances/${id}/cancel`), { reason });
  }
}
