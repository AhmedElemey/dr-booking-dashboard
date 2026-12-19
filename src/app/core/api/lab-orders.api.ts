import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { apiUrl } from '../config/api-url';
import { paramsOf } from './paging';
import { LabOrder, LabOrderStatus, NewLabOrder } from './lab-orders.models';

/** labOrders: the work a clinic sends to a dental lab. Behind the clinic's switch; the backend enforces it. */
@Injectable({ providedIn: 'root' })
export class LabOrdersApi {
  private readonly http = inject(HttpClient);

  list(query: { status?: LabOrderStatus | ''; patientUserId?: string } = {}): Observable<LabOrder[]> {
    return this.http.get<LabOrder[]>(apiUrl('/dashboard/lab-orders'), { params: paramsOf({ ...query }) });
  }

  create(body: NewLabOrder): Observable<LabOrder> {
    return this.http.post<LabOrder>(apiUrl('/dashboard/lab-orders'), body);
  }

  setStatus(id: string, status: LabOrderStatus): Observable<LabOrder> {
    return this.http.post<LabOrder>(apiUrl(`/dashboard/lab-orders/${id}/status`), { status });
  }

  /** Clinic admin only: the order's cost lands in the clinic's expenses, once. */
  recordExpense(id: string): Observable<string> {
    return this.http.post<string>(apiUrl(`/dashboard/lab-orders/${id}/expense`), {});
  }
}
