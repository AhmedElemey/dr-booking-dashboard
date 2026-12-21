import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { apiUrl } from '../config/api-url';

/**
 * Who put the patient on the clinic's list: the clinic itself (Manual), or the clinic's own no-show rule when the count reached
 * the limit and the automatic block is on.
 */
export type PatientBlockSource = 'Manual' | 'AutoNoShow';

/**
 * Whether one patient is blocked at this clinic, and why. The reason is the clinic admin's to read: the API leaves it
 * out for everyone else.
 */
export interface PatientBlockState {
  blocked: boolean;
  reason: string | null;
  source: PatientBlockSource | null;
  blockedByUserId: string | null;
  blockedByName: string | null;
  blockedAt: string | null;
}

/** The clinic's patient blocks, read from the drawer and the patient file. */
@Injectable({ providedIn: 'root' })
export class PatientBlocksApi {
  private readonly http = inject(HttpClient);

  /**
   * One patient's block at this clinic. The endpoint needs the patientBlock switch on, and answers an error for a
   * patient this clinic does not know, so callers read a failure as "no block to show".
   */
  state(patientUserId: string): Observable<PatientBlockState> {
    return this.http.get<PatientBlockState>(apiUrl(`/dashboard/patient-blocks/${patientUserId}`));
  }
}
