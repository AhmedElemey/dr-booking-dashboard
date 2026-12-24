import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { apiUrl } from '../config/api-url';
import { PlanMoney, PlanPaymentRequest } from './phase2.models';

/**
 * Item 10: the installments that pay for a treatment plan. Money is recorded at the desk against one named installment,
 * so a balance is always explained by its rows and nothing is typed in by hand.
 */
@Injectable({ providedIn: 'root' })
export class PlanInstallmentsApi {
  private readonly http = inject(HttpClient);

  private base(planId: string): string {
    return apiUrl(`/dashboard/treatment-plans/${planId}/installments`);
  }

  get(planId: string): Observable<PlanMoney> {
    return this.http.get<PlanMoney>(this.base(planId));
  }

  split(planId: string, body: { count: number; firstDueOn: string | null; everyDays?: number }): Observable<PlanMoney> {
    return this.http.post<PlanMoney>(`${this.base(planId)}/split`, body);
  }

  remove(planId: string, installmentId: string): Observable<PlanMoney> {
    return this.http.delete<PlanMoney>(`${this.base(planId)}/${installmentId}`);
  }

  pay(planId: string, installmentId: string, body: PlanPaymentRequest): Observable<PlanMoney> {
    return this.http.post<PlanMoney>(`${this.base(planId)}/${installmentId}/payments`, body);
  }

  /** Cancels a payment with a reason. The clinic admin only, and the row stays, marked cancelled. */
  cancelPayment(planId: string, installmentId: string, paymentId: string, reason: string): Observable<PlanMoney> {
    return this.http.post<PlanMoney>(`${this.base(planId)}/${installmentId}/payments/${paymentId}/cancel`, { reason });
  }
}
