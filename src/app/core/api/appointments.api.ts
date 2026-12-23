import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { apiUrl } from '../config/api-url';
import {
  AppointmentQuery,
  CreateAppointmentRequest,
  DashboardAppointment,
  DueBackVisit,
  NoShowReason,
  Paged,
} from './models';
import { DashboardQueueEntry, OpenVisit, VideoLink } from './phase2.models';

export interface AppointmentDeletionNotice {
  appointmentId: string;
  startsAt: string;
  createdAt: string;
  /** The doctor the cancelled visit was with, once the API sends it. */
  doctorName?: string | null;
}

@Injectable({ providedIn: 'root' })
export class AppointmentsApi {
  private readonly http = inject(HttpClient);

  list(query: AppointmentQuery): Observable<Paged<DashboardAppointment>> {
    let params = new HttpParams().set('from', query.from).set('to', query.to);
    if (query.doctorId) params = params.set('doctorId', query.doctorId);
    if (query.status) params = params.set('status', query.status);
    params = params.set('page', query.page ?? 1).set('pageSize', query.pageSize ?? 100);
    return this.http.get<Paged<DashboardAppointment>>(apiUrl('/dashboard/appointments'), {
      params,
    });
  }

  /**
   * followUpVisits: the patients due back — the next 30 days and up to 30 days overdue — who have no booking on or
   * after their due date yet. Reception and the clinic admin only, like the open-visits card.
   */
  dueBack(): Observable<DueBackVisit[]> {
    return this.http.get<DueBackVisit[]>(apiUrl('/dashboard/visits/due-back'));
  }

  /**
   * The visits the clinic left open from earlier days. Reception and the clinic admin only: the API answers a plain
   * doctor with 403, so only the screens that may ask call it.
   */
  openVisits(): Observable<OpenVisit[]> {
    return this.http.get<OpenVisit[]>(apiUrl('/dashboard/visits/open'));
  }

  deletionNotices(): Observable<AppointmentDeletionNotice[]> {
    return this.http.get<AppointmentDeletionNotice[]>(
      apiUrl('/dashboard/appointments/deletion-notices'),
    );
  }

  get(id: string): Observable<DashboardAppointment> {
    return this.http.get<DashboardAppointment>(apiUrl(`/dashboard/appointments/${id}`));
  }

  create(body: CreateAppointmentRequest): Observable<DashboardAppointment> {
    return this.http.post<DashboardAppointment>(apiUrl('/dashboard/appointments'), body);
  }

  reschedule(id: string, slotId: string): Observable<DashboardAppointment> {
    return this.http.post<DashboardAppointment>(
      apiUrl(`/dashboard/appointments/${id}/reschedule`),
      {
        slotId,
      },
    );
  }

  cancel(id: string, reason?: string): Observable<DashboardAppointment> {
    return this.http.post<DashboardAppointment>(apiUrl(`/dashboard/appointments/${id}/cancel`), {
      reason: reason || null,
    });
  }

  /** Approve a Pending booking (Pending to Confirmed); the patient is notified. */
  approve(id: string): Observable<DashboardAppointment> {
    return this.http.post<DashboardAppointment>(
      apiUrl(`/dashboard/appointments/${id}/approve`),
      {},
    );
  }

  /** Reject a Pending booking: cancelled by the clinic with an optional reason; the patient is notified. */
  reject(id: string, reason?: string): Observable<DashboardAppointment> {
    return this.http.post<DashboardAppointment>(apiUrl(`/dashboard/appointments/${id}/reject`), {
      reason: reason || null,
    });
  }

  /**
   * Close the visit. `followUpDays` is the doctor's follow-up, 1 to 365 days on
   * the clinic's calendar; leaving it out closes the visit exactly as before
   * (F4). A no-show never carries one.
   */
  complete(id: string, followUpDays?: number | null): Observable<DashboardAppointment> {
    return this.http.post<DashboardAppointment>(
      apiUrl(`/dashboard/appointments/${id}/complete`),
      followUpDays ? { followUpDays } : {},
    );
  }

  /** Q5: correct a mistaken Completed/NoShow within 24 hours. A correction refunds nothing. */
  correctStatus(
    id: string,
    toStatus: 'Completed' | 'NoShow',
    reason?: string,
  ): Observable<DashboardAppointment> {
    return this.http.post<DashboardAppointment>(
      apiUrl(`/dashboard/appointments/${id}/correct-status`),
      { toStatus, reason: reason || null },
    );
  }

  /** Close the visit as a no-show, with the desk's reason when it picks one. */
  noShow(
    id: string,
    reason?: NoShowReason | null,
    note?: string | null,
  ): Observable<DashboardAppointment> {
    return this.http.post<DashboardAppointment>(apiUrl(`/dashboard/appointments/${id}/no-show`), {
      reason: reason ?? null,
      note: note?.trim() ? note.trim() : null,
    });
  }

  /** videoConsultation: the host link; 409 VIDEO_NOT_OPEN outside the window. */
  video(id: string): Observable<VideoLink> {
    return this.http.get<VideoLink>(apiUrl(`/dashboard/appointments/${id}/video`));
  }

  /** liveQueue: today's queue, ordered: with the doctor, checked-in by arrival, then upcoming. */
  queue(doctorId?: string): Observable<DashboardQueueEntry[]> {
    let params = new HttpParams();
    if (doctorId) params = params.set('doctorId', doctorId);
    return this.http.get<DashboardQueueEntry[]>(apiUrl('/dashboard/appointments/queue'), {
      params,
    });
  }

  /** liveQueue: check a patient in on the day of their visit (Confirmed to CheckedIn). */
  checkIn(id: string): Observable<DashboardAppointment> {
    return this.http.post<DashboardAppointment>(
      apiUrl(`/dashboard/appointments/${id}/check-in`),
      {},
    );
  }

  /** liveQueue: start a checked-in visit (CheckedIn to InProgress). One patient per doctor. */
  start(id: string): Observable<DashboardAppointment> {
    return this.http.post<DashboardAppointment>(apiUrl(`/dashboard/appointments/${id}/start`), {});
  }
}
