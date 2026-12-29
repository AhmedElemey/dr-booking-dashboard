import { HttpClient, HttpContext, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { apiUrl } from '../config/api-url';
import { SKIP_ERROR_TOAST } from '../http/http-context';
import {
  BulkSlotsRequest,
  BulkSlotsResult,
  CreateDoctorRequest,
  CreateSlotRequest,
  DeleteSlotsResult,
  Doctor,
  DoctorVerificationState,
  Service,
  ServiceRequest,
  Slot,
  SlotQuery,
  Specialty,
  UpdateDoctorRequest,
} from './models';

@Injectable({ providedIn: 'root' })
export class DoctorsApi {
  private readonly http = inject(HttpClient);

  private base(doctorId: string): string {
    return apiUrl(`/dashboard/doctors/${doctorId}`);
  }

  /** Takes the doctor's clinic access away; the doctor row, its records and its past visits stay. */
  removeFromClinic(userId: string): Observable<void> {
    return this.http.delete<void>(apiUrl(`/dashboard/team/${userId}`));
  }

  list(): Observable<Doctor[]> {
    return this.http.get<Doctor[]>(apiUrl('/dashboard/doctors'));
  }

  /** Adds a doctor to the signed-in admin's own clinic. A new doctor comes back unpublished. */
  create(body: CreateDoctorRequest): Observable<Doctor> {
    return this.http.post<Doctor>(apiUrl('/dashboard/doctors'), body);
  }

  get(id: string): Observable<Doctor> {
    return this.http.get<Doctor>(this.base(id));
  }

  update(id: string, body: UpdateDoctorRequest): Observable<Doctor> {
    return this.http.put<Doctor>(this.base(id), body);
  }

  uploadPhoto(id: string, file: File): Observable<{ photoUrl: string }> {
    const form = new FormData();
    form.append('file', file);
    return this.http.put<{ photoUrl: string }>(`${this.base(id)}/photo`, form);
  }

  /** The doctor's papers as this clinic sees them, and whether the badge is right now. */
  verification(id: string): Observable<DoctorVerificationState> {
    return this.http.get<DoctorVerificationState>(`${this.base(id)}/verification`);
  }

  /** The syndicate number and a photo of the card: a submission that waits for the console. */
  submitVerification(id: string, syndicateNumber: string, file: File): Observable<DoctorVerificationState> {
    const form = new FormData();
    form.append('syndicateNumber', syndicateNumber);
    form.append('file', file);
    return this.http.put<DoctorVerificationState>(`${this.base(id)}/verification`, form);
  }

  /** The card photo itself, fetched with the session: there is no public URL for it. */
  verificationCard(id: string): Observable<Blob> {
    return this.http.get(`${this.base(id)}/verification/card`, { responseType: 'blob' });
  }

  /** Removes the photo: the API clears the row and deletes the file from storage, and answers with null. */
  deletePhoto(id: string): Observable<{ photoUrl: string | null }> {
    return this.http.delete<{ photoUrl: string | null }>(`${this.base(id)}/photo`);
  }

  specialties(): Observable<Specialty[]> {
    return this.http.get<Specialty[]>(apiUrl('/specialties'));
  }

  // ---- services ----

  services(doctorId: string): Observable<Service[]> {
    return this.http.get<Service[]>(`${this.base(doctorId)}/services`);
  }

  createService(doctorId: string, body: ServiceRequest): Observable<Service> {
    return this.http.post<Service>(`${this.base(doctorId)}/services`, body);
  }

  updateService(doctorId: string, serviceId: string, body: ServiceRequest): Observable<Service> {
    return this.http.put<Service>(`${this.base(doctorId)}/services/${serviceId}`, body);
  }

  deleteService(doctorId: string, serviceId: string): Observable<void> {
    return this.http.delete<void>(`${this.base(doctorId)}/services/${serviceId}`);
  }

  // ---- slots ----

  /**
   * The doctor's slots in a window, and the days he is away inside it. The leave days come back in the `X-Leave-Dates`
   * response header (clinic-local `yyyy-MM-dd`, comma separated) because reception may not read the leaves themselves and
   * still has to know which days to grey out (the owner's decision, 29 Dec 2026), so the answer is read with its headers
   * rather than as a bare body.
   */
  slots(
    doctorId: string,
    query: SlotQuery,
    opts?: { skipErrorToast?: boolean },
  ): Observable<SlotCalendar> {
    let params = new HttpParams().set('from', query.from).set('to', query.to);
    if (query.status) params = params.set('status', query.status);
    const context = new HttpContext();
    if (opts?.skipErrorToast) context.set(SKIP_ERROR_TOAST, true);
    return this.http
      .get<Slot[]>(`${this.base(doctorId)}/slots`, { params, context, observe: 'response' })
      .pipe(map((response) => ({ slots: response.body ?? [], leaveDates: leaveDatesOf(response.headers) })));
  }

  createSlot(doctorId: string, body: CreateSlotRequest): Observable<Slot> {
    return this.http.post<Slot>(`${this.base(doctorId)}/slots`, body);
  }

  bulkCreateSlots(doctorId: string, body: BulkSlotsRequest): Observable<BulkSlotsResult> {
    return this.http.post<BulkSlotsResult>(`${this.base(doctorId)}/slots/bulk`, body);
  }

  blockSlot(doctorId: string, slotId: string): Observable<Slot> {
    return this.http.post<Slot>(`${this.base(doctorId)}/slots/${slotId}/block`, {});
  }

  unblockSlot(doctorId: string, slotId: string): Observable<Slot> {
    return this.http.post<Slot>(`${this.base(doctorId)}/slots/${slotId}/unblock`, {});
  }

  deleteSlot(doctorId: string, slotId: string): Observable<void> {
    return this.http.delete<void>(`${this.base(doctorId)}/slots/${slotId}`);
  }

  deleteSlotsInRange(doctorId: string, from: string, to: string): Observable<DeleteSlotsResult> {
    const params = new HttpParams().set('from', from).set('to', to);
    return this.http.delete<DeleteSlotsResult>(`${this.base(doctorId)}/slots`, { params });
  }
}

/** One answer from the slot calendar: the slots, and the days the doctor is away inside the same window. */
export interface SlotCalendar {
  slots: Slot[];
  /** Clinic-local `yyyy-MM-dd` days the doctor is on leave: dates only, never the reason. */
  leaveDates: string[];
}

/**
 * The leave days the API named in `X-Leave-Dates`. An absent header, or one with nothing usable in it, is no leave days
 * at all: a calendar that never heard of a leave draws exactly as it did before.
 */
export function leaveDatesOf(headers: HttpHeaders): string[] {
  const raw = headers.get('X-Leave-Dates');
  if (!raw) return [];
  return raw
    .split(',')
    .map((day) => day.trim())
    .filter((day) => /^\d{4}-\d{2}-\d{2}$/.test(day));
}
