import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { apiUrl } from '../config/api-url';
import { ClinicProcedure, ClinicProcedureRequest } from './phase2.models';

/**
 * Item 3 of the clinic requests: the clinic's own price list. One price per treatment for the whole clinic, so two
 * doctors in the same clinic quote the same price. The doctor reads it; only the clinic admin changes it, and the
 * server enforces that (403 for a doctor and for reception).
 */
@Injectable({ providedIn: 'root' })
export class ProceduresApi {
  private readonly http = inject(HttpClient);
  private readonly base = apiUrl('/dashboard/procedures');

  /** Every treatment the clinic priced, active or not, in the order the clinic reads it. */
  list(): Observable<ClinicProcedure[]> {
    return this.http.get<ClinicProcedure[]>(this.base);
  }

  create(body: ClinicProcedureRequest): Observable<ClinicProcedure> {
    return this.http.post<ClinicProcedure>(this.base, body);
  }

  update(id: string, body: ClinicProcedureRequest): Observable<ClinicProcedure> {
    return this.http.put<ClinicProcedure>(`${this.base}/${id}`, body);
  }
}
