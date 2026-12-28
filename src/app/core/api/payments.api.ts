import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { apiUrl } from '../config/api-url';
import { toPage, paramsOf } from './paging';
import { DashboardAppointment } from './models';
import {
  DashboardPayment,
  DashboardPlanPayment,
  MaybePaged,
  PageResult,
  PatientBalance,
  PaymentMethod,
  PaymentsQuery,
} from './phase2.models';
import { PaymentReceipt } from '../../features/payments/payment-receipt';

/** Cash payments at the desk: `/dashboard/payments`, mark-paid and refund. The online checkout is the patient's own. */
@Injectable({ providedIn: 'root' })
export class PaymentsApi {
  private readonly http = inject(HttpClient);

  list(query: PaymentsQuery): Observable<PageResult<DashboardPayment>> {
    return this.http
      .get<MaybePaged<DashboardPayment>>(apiUrl('/dashboard/payments'), {
        params: paramsOf({ ...query }),
      })
      .pipe(map((raw) => toPage(raw)));
  }

  /** Treatment-plan payments share the Payments screen's date and doctor filters. */
  planPayments(
    query: Pick<PaymentsQuery, 'from' | 'to' | 'doctorId'>,
  ): Observable<DashboardPlanPayment[]> {
    return this.http.get<DashboardPlanPayment[]>(apiUrl('/dashboard/payments/plan'), {
      params: paramsOf({ ...query }),
    });
  }

  /** Money recorded at the desk: cash when nothing is sent, else the method and the transfer number it came with. */
  markPaid(
    appointmentId: string,
    body: { method?: PaymentMethod; transactionRef?: string } = {},
  ): Observable<DashboardAppointment> {
    return this.http.post<DashboardAppointment>(
      apiUrl(`/dashboard/appointments/${appointmentId}/mark-paid`),
      body,
    );
  }

  /** Correct which way a recorded payment came in. Clinic admin only; the API keeps an audit row. */
  changeMethod(
    paymentId: string,
    body: { method: PaymentMethod; transactionRef?: string; reason?: string },
  ): Observable<DashboardPayment> {
    return this.http.post<DashboardPayment>(apiUrl(`/dashboard/payments/${paymentId}/method`), body);
  }

  /** What each patient owes, biggest debt first. */
  balances(query: { search?: string; onlyOwing?: boolean } = {}): Observable<PatientBalance[]> {
    return this.http.get<PatientBalance[]>(apiUrl('/dashboard/patients/balances'), {
      params: paramsOf({ ...query }),
    });
  }

  /**
   * Part of a desk payment going back: an amount up to what is left on the payment and what was paid for the visit, with
   * the reason the clinic admin gives. The payment stays Paid until the parts add up to the whole.
   */
  partialRefund(
    paymentId: string,
    body: { amountEgp: number; reason: string; appointmentId?: string | null },
  ): Observable<DashboardPayment | null> {
    return this.http.post<DashboardPayment | null>(
      apiUrl(`/dashboard/payments/${paymentId}/partial-refund`),
      body,
    );
  }

  /**
   * What the printed receipt shows for one payment, in both languages: a desk payment or a treatment-plan payment by its
   * id. The remaining line is the balance this caller already sees on the payments screen, and is null when it is hidden.
   */
  receipt(paymentId: string): Observable<PaymentReceipt> {
    return this.http.get<PaymentReceipt>(apiUrl(`/dashboard/payments/${paymentId}/receipt`));
  }

  /** Cash refunds are logged with the person and the reason the desk gives (his rule), so the reason is required. */
  refund(paymentId: string, reason: string): Observable<DashboardPayment | null> {
    return this.http.post<DashboardPayment | null>(
      apiUrl(`/dashboard/payments/${paymentId}/refund`),
      { reason },
    );
  }
}
