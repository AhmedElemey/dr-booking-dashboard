import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { apiUrl } from '../config/api-url';
import { SKIP_ERROR_TOAST } from '../http/http-context';
import { paramsOf } from './paging';
import { LabOrder, LabOrderStatus, NewLabOrder } from './lab-orders.models';

/** labOrders: the work a clinic sends to a dental lab. Behind the clinic's switch; the backend enforces it. */
@Injectable({ providedIn: 'root' })
export class LabOrdersApi {
  private readonly http = inject(HttpClient);

  list(
    query: { status?: LabOrderStatus | ''; patientUserId?: string } = {},
    opts?: { skipErrorToast?: boolean },
  ): Observable<LabOrder[]> {
    return this.http.get<LabOrder[]>(apiUrl('/dashboard/lab-orders'), {
      params: paramsOf({ ...query }),
      context: contextOf(opts),
    });
  }

  create(body: NewLabOrder, opts?: { skipErrorToast?: boolean }): Observable<LabOrder> {
    return this.http.post<LabOrder>(apiUrl('/dashboard/lab-orders'), body, { context: contextOf(opts) });
  }

  setStatus(id: string, status: LabOrderStatus): Observable<LabOrder> {
    return this.http.post<LabOrder>(apiUrl(`/dashboard/lab-orders/${id}/status`), { status });
  }

  /** Clinic admin only: the order's cost lands in the clinic's expenses, once. */
  recordExpense(id: string): Observable<string> {
    return this.http.post<string>(apiUrl(`/dashboard/lab-orders/${id}/expense`), {});
  }
}

function contextOf(opts?: { skipErrorToast?: boolean }): HttpContext {
  const context = new HttpContext();
  if (opts?.skipErrorToast) context.set(SKIP_ERROR_TOAST, true);
  return context;
}
