import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { apiUrl } from '../config/api-url';
import { paramsOf } from './paging';
import {
  AttendanceEntry,
  AttendanceQuery,
  StaffAttendance,
  WorkSchedule,
  WorkScheduleRequest,
} from './attendance.models';

/**
 * teamManagement: the clinic's attendance. The dashboard side is the clinic admin's; the me/ side is the person's own
 * record, found through the account they sign in with. Both are enforced by the backend.
 */
@Injectable({ providedIn: 'root' })
export class AttendanceApi {
  private readonly http = inject(HttpClient);

  // ---- the clinic admin's side ----

  report(query: AttendanceQuery): Observable<StaffAttendance[]> {
    return this.http.get<StaffAttendance[]>(apiUrl('/dashboard/attendance'), {
      params: paramsOf({ from: query.from, to: query.to, staffMemberId: query.staffMemberId }),
    });
  }

  /** `at` is the correction instant, already in UTC with a trailing Z, and needs a reason. */
  checkIn(
    staffMemberId: string,
    note?: string | null,
    at?: string | null,
    reason?: string | null,
  ): Observable<AttendanceEntry> {
    return this.http.post<AttendanceEntry>(apiUrl('/dashboard/attendance/check-in'), {
      staffMemberId,
      note,
      at,
      reason,
    });
  }

  checkOut(
    staffMemberId: string,
    at?: string | null,
    reason?: string | null,
  ): Observable<AttendanceEntry> {
    return this.http.post<AttendanceEntry>(apiUrl('/dashboard/attendance/check-out'), {
      staffMemberId,
      at,
      reason,
    });
  }

  schedule(staffMemberId: string): Observable<WorkSchedule> {
    return this.http.get<WorkSchedule>(apiUrl(`/dashboard/attendance/schedule/${staffMemberId}`));
  }

  setSchedule(staffMemberId: string, body: WorkScheduleRequest): Observable<WorkSchedule> {
    return this.http.put<WorkSchedule>(
      apiUrl(`/dashboard/attendance/schedule/${staffMemberId}`),
      body,
    );
  }

  // ---- the person's own side ----

  mine(query: AttendanceQuery): Observable<StaffAttendance> {
    return this.http.get<StaffAttendance>(apiUrl('/me/attendance'), {
      params: paramsOf({ from: query.from, to: query.to }),
    });
  }

  checkInMine(note?: string | null): Observable<AttendanceEntry> {
    return this.http.post<AttendanceEntry>(apiUrl('/me/attendance/check-in'), { note });
  }

  checkOutMine(): Observable<AttendanceEntry> {
    return this.http.post<AttendanceEntry>(apiUrl('/me/attendance/check-out'), {});
  }
}
