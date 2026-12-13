import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { apiUrl } from '../config/api-url';
import { paramsOf, toPageFromHeader } from './paging';
import { PageResult } from './phase2.models';
import {
  CreateExpense,
  Expense,
  ExpenseCategory,
  ExpenseReceipt,
  ExpensesQuery,
  MoneyOut,
} from './expenses.models';

/**
 * clinicFinance: what the clinic spent and what left it. Clinic admin only, behind the clinic's own finance switch;
 * the backend enforces both, so reception and a doctor never read this.
 */
@Injectable({ providedIn: 'root' })
export class ExpensesApi {
  private readonly http = inject(HttpClient);

  /** The clinic's expenses, newest first; the total is in the X-Total-Count header. */
  list(query: ExpensesQuery, page = 1, pageSize = 20): Observable<PageResult<Expense>> {
    return this.http
      .get<Expense[]>(apiUrl('/dashboard/expenses'), {
        params: paramsOf({
          from: query.from,
          to: query.to,
          categoryId: query.categoryId,
          status: query.status,
          page,
          pageSize,
        }),
        observe: 'response',
      })
      .pipe(
        map((res) => toPageFromHeader(res.body, res.headers.get('X-Total-Count'), page, pageSize)),
      );
  }

  categories(): Observable<ExpenseCategory[]> {
    return this.http.get<ExpenseCategory[]>(apiUrl('/dashboard/expenses/categories'));
  }

  moneyOut(from: string, to: string): Observable<MoneyOut> {
    return this.http.get<MoneyOut>(apiUrl('/dashboard/expenses/money-out'), {
      params: paramsOf({ from, to }),
    });
  }

  create(body: CreateExpense): Observable<Expense> {
    return this.http.post<Expense>(apiUrl('/dashboard/expenses'), body);
  }

  /** Undoing an expense needs a reason; the backend writes it to the clinic audit. */
  void(id: string, reason: string): Observable<Expense> {
    return this.http.post<Expense>(apiUrl(`/dashboard/expenses/${id}/void`), { reason });
  }

  /** Attaches the receipt: pdf, jpg or png, at most 10 MB. A new one replaces the previous file. */
  uploadReceipt(id: string, file: File): Observable<ExpenseReceipt> {
    const body = new FormData();
    body.append('file', file);
    return this.http.put<ExpenseReceipt>(apiUrl(`/dashboard/expenses/${id}/receipt`), body);
  }

  /** Reads the receipt back; the bucket stays private, so this goes through the API with the bearer token. */
  downloadReceipt(id: string): Observable<Blob> {
    return this.http.get(apiUrl(`/dashboard/expenses/${id}/receipt`), { responseType: 'blob' });
  }

  createCategory(name: string): Observable<ExpenseCategory> {
    return this.http.post<ExpenseCategory>(apiUrl('/dashboard/expenses/categories'), { name });
  }
}
