import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { apiUrl } from '../config/api-url';
import { paramsOf } from './paging';

/** What the system expected in the drawer on one clinic-local day, and the lines that make it up. */
export interface CashCloseFigures {
  businessDate: string;
  cashPaymentsEgp: number;
  planCashEgp: number;
  cashRefundsEgp: number;
  expectedCashEgp: number;
  instaPayEgp: number;
  walletEgp: number;
  moneyOutEgp: number;
}

/** One close of a day: what was counted, the difference, and who closed it. */
export interface CashCloseRecord {
  id: string;
  businessDate: string;
  expectedCashEgp: number;
  countedCashEgp: number;
  differenceEgp: number;
  cashPaymentsEgp: number;
  planCashEgp: number;
  cashRefundsEgp: number;
  instaPayEgp: number;
  walletEgp: number;
  moneyOutEgp: number;
  note: string | null;
  closedByUserId: string;
  closedByName: string | null;
  closedAt: string;
  superseded: boolean;
  supersededAt: string | null;
  reopenReason: string | null;
  /** Money recorded for the day after it was closed: information, it does not move the stored figures. */
  changedAfterCloseEgp: number;
}

export interface CashCloseDay {
  businessDate: string;
  figures: CashCloseFigures;
  /** The live close of the day, or null while the day is still open. */
  close: CashCloseRecord | null;
  /** Every close of the day, superseded ones included, newest first. */
  history: CashCloseRecord[];
}

export interface CashCloseInput {
  businessDate?: string | null;
  countedCashEgp: number;
  note?: string | null;
}

/**
 * F7.2: the day's cash box. The switch `cashClose` turns it on for a deployment and the clinic's matrix decides who
 * counts the drawer (`finance.cashClose`); the backend enforces both, so a hidden screen is never the rule.
 */
@Injectable({ providedIn: 'root' })
export class CashCloseApi {
  private readonly http = inject(HttpClient);

  /** One day: the expected figures, the live close if there is one, and the day's own history. */
  day(date?: string | null): Observable<CashCloseDay> {
    return this.http.get<CashCloseDay>(apiUrl('/dashboard/finance/cash-close'), {
      params: paramsOf({ date }),
    });
  }

  /** Closes the day. A day that already has a live close answers 409 INVALID_TRANSITION. */
  close(body: CashCloseInput): Observable<CashCloseRecord> {
    return this.http.post<CashCloseRecord>(apiUrl('/dashboard/finance/cash-close'), body);
  }

  /** The clinic's closes, newest day first. The server caps the range at a year. */
  history(from?: string | null, to?: string | null): Observable<CashCloseRecord[]> {
    return this.http.get<CashCloseRecord[]>(apiUrl('/dashboard/finance/cash-close/history'), {
      params: paramsOf({ from, to }),
    });
  }

  /** The clinic admin's undo: the reason is kept on the superseded row and in the clinic audit. */
  reopen(id: string, reason: string): Observable<CashCloseRecord> {
    return this.http.post<CashCloseRecord>(apiUrl(`/dashboard/finance/cash-close/${id}/reopen`), {
      reason,
    });
  }
}
