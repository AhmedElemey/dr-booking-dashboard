import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { apiUrl } from '../config/api-url';
import { DashboardAppointment } from './models';
import { ClinicDoctorLeave, CreateDoctorLeaveRequest, DoctorLeave } from './leaves.models';

/** doctorLeave: a doctor's days away, the bookings a leave runs into, and the clinic-wide list. */
@Injectable({ providedIn: 'root' })
export class LeavesApi {
  private readonly http = inject(HttpClient);

  private base(doctorId: string): string {
    return apiUrl(`/dashboard/doctors/${doctorId}/leaves`);
  }

  list(doctorId: string, from?: string, to?: string): Observable<DoctorLeave[]> {
    let params = new HttpParams();
    if (from) params = params.set('from', from);
    if (to) params = params.set('to', to);
    return this.http.get<DoctorLeave[]>(this.base(doctorId), { params });
  }

  create(doctorId: string, body: CreateDoctorLeaveRequest): Observable<DoctorLeave> {
    return this.http.post<DoctorLeave>(this.base(doctorId), {
      fromDate: body.fromDate,
      toDate: body.toDate,
      reason: body.reason?.trim() ? body.reason.trim() : null,
    });
  }

  cancel(doctorId: string, leaveId: string, note?: string): Observable<DoctorLeave> {
    return this.http.post<DoctorLeave>(`${this.base(doctorId)}/${leaveId}/cancel`, {
      note: note?.trim() ? note.trim() : null,
    });
  }

  /** The doctor's confirmed and pending bookings inside the leave; they are left untouched. */
  conflicts(doctorId: string, leaveId: string): Observable<DashboardAppointment[]> {
    return this.http.get<DashboardAppointment[]>(`${this.base(doctorId)}/${leaveId}/conflicts`);
  }

  /** Every doctor's leaves of the clinic (the clinic admin only). */
  clinicList(from?: string, to?: string, doctorId?: string): Observable<ClinicDoctorLeave[]> {
    let params = new HttpParams();
    if (from) params = params.set('from', from);
    if (to) params = params.set('to', to);
    if (doctorId) params = params.set('doctorId', doctorId);
    return this.http.get<ClinicDoctorLeave[]>(apiUrl('/dashboard/doctor-leaves'), { params });
  }
}
