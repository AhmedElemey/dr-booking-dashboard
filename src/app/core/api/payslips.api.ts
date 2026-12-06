import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { apiUrl } from '../config/api-url';
import { paramsOf, toPageFromHeader } from './paging';
import { PageResult } from './phase2.models';
import {
  AddPayslipLine,
  CreatePayslip,
  MarkPayslipPaid,
  Payslip,
  PayslipQuery,
  PayslipSuggestion,
} from './payroll.models';

/**
 * teamManagement: the clinic's payroll. One payslip per person per month, recorded here and never paid from here; clinic
 * admin only, and the backend enforces both. Closing a month takes the advance instalment off the salary and caps it so
 * the net never goes below zero.
 */
@Injectable({ providedIn: 'root' })
export class PayslipsApi {
  private readonly http = inject(HttpClient);

  /** The clinic's payslips, newest month first; the total is in the X-Total-Count header. */
  list(query: PayslipQuery, page = 1, pageSize = 20): Observable<PageResult<Payslip>> {
    return this.http
      .get<Payslip[]>(apiUrl('/dashboard/payslips'), {
        params: paramsOf({
          staffMemberId: query.staffMemberId,
          status: query.status,
          year: query.year,
          month: query.month,
          page,
          pageSize,
        }),
        observe: 'response',
      })
      .pipe(
        map((res) => toPageFromHeader(res.body, res.headers.get('X-Total-Count'), page, pageSize)),
      );
  }

  /** One payslip with its lines and the instalments it took. */
  get(id: string): Observable<Payslip> {
    return this.http.get<Payslip>(apiUrl(`/dashboard/payslips/${id}`));
  }

  /** The month's attendance, as a suggestion before any deduction is entered. */
  suggestion(staffMemberId: string, year: number, month: number): Observable<PayslipSuggestion> {
    return this.http.get<PayslipSuggestion>(apiUrl('/dashboard/payslips/suggestion'), {
      params: paramsOf({ staffMemberId, year, month }),
    });
  }

  /** Opens the month's draft; the base is the salary in force at the end of that month. */
  create(body: CreatePayslip): Observable<Payslip> {
    return this.http.post<Payslip>(apiUrl('/dashboard/payslips'), body);
  }

  /** The note on a draft. */
  updateNotes(id: string, notes: string | null): Observable<Payslip> {
    return this.http.put<Payslip>(apiUrl(`/dashboard/payslips/${id}`), { notes });
  }

  addLine(id: string, body: AddPayslipLine): Observable<Payslip> {
    return this.http.post<Payslip>(apiUrl(`/dashboard/payslips/${id}/lines`), body);
  }

  cancelLine(id: string, lineId: string, reason: string): Observable<Payslip> {
    return this.http.post<Payslip>(apiUrl(`/dashboard/payslips/${id}/lines/${lineId}/cancel`), {
      reason,
    });
  }

  /**
   * Close the month: sum the lines and take the advance instalment. Left out, the month takes as much as it can carry;
   * given, it is the admin's own figure and never more than is still owed or the month can carry.
   */
  finalize(id: string, advanceInstalmentEgp: number | null): Observable<Payslip> {
    return this.http.post<Payslip>(apiUrl(`/dashboard/payslips/${id}/finalize`), {
      advanceInstalmentEgp,
    });
  }

  /** Record that the money left: the day and the way. Nothing is transferred, and no message is sent. */
  markPaid(id: string, body: MarkPayslipPaid): Observable<Payslip> {
    return this.http.post<Payslip>(apiUrl(`/dashboard/payslips/${id}/mark-paid`), body);
  }

  /** Undo a finalized month with a reason: the instalments stop counting and the payslip is a draft again. */
  reopen(id: string, reason: string): Observable<Payslip> {
    return this.http.post<Payslip>(apiUrl(`/dashboard/payslips/${id}/reopen`), { reason });
  }

  /**
   * The printable payslip, fetched with the bearer token so the private API stays private, and opened as a page the
   * browser prints or saves as a PDF. It is never sent anywhere.
   */
  print(id: string): Observable<Blob> {
    return this.http.get(apiUrl(`/dashboard/payslips/${id}/print`), { responseType: 'blob' });
  }
}
