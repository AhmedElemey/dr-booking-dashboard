import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { apiUrl } from '../config/api-url';

/** Who put the patient on the clinic's list. */
export type PatientBlockSource = 'Manual' | 'AutoNoShow';

/** One active block in this clinic, with the upcoming bookings left for the admin to decide about. */
export interface BlockedPatient {
  patientUserId: string;
  fullName: string | null;
  phone: string | null;
  reason: string;
  source: PatientBlockSource;
  blockedByUserId: string | null;
  blockedByName: string | null;
  blockedAt: string;
  upcomingCount: number;
}

/** Whether one patient is blocked at this clinic. The API withholds the reason from non-admins. */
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

  /** Admin-only list of current blocks. */
  list(): Observable<BlockedPatient[]> {
    return this.http.get<BlockedPatient[]>(apiUrl('/dashboard/patient-blocks'));
  }

  /** One patient's block at this clinic. A failure means there is no visible block to show. */
  state(patientUserId: string): Observable<PatientBlockState> {
    return this.http.get<PatientBlockState>(apiUrl(`/dashboard/patient-blocks/${patientUserId}`));
  }

  /** Block one of the clinic's patients. */
  block(patientUserId: string, reason: string): Observable<BlockedPatient> {
    return this.http.post<BlockedPatient>(apiUrl(`/dashboard/patient-blocks/${patientUserId}`), { reason });
  }

  /** Lift the block, with an optional note for the clinic audit trail. */
  unblock(patientUserId: string, note: string | null): Observable<PatientBlockState> {
    return this.http.post<PatientBlockState>(apiUrl(`/dashboard/patient-blocks/${patientUserId}/unblock`), { note });
  }

  /** Cancel upcoming bookings through the usual clinic cancellation flow. The optional reason is sent to the patient. */
  cancelUpcoming(patientUserId: string, reason: string | null): Observable<{ cancelled: number }> {
    return this.http.post<{ cancelled: number }>(
      apiUrl(`/dashboard/patient-blocks/${patientUserId}/cancel-upcoming`),
      { reason },
    );
  }
}
