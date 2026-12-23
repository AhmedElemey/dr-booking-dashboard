import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { apiUrl } from '../config/api-url';

/** What the doctor's account page shows about his Google Calendar. There is no token here: the API never returns one. */
export interface CalendarStatus {
  /** False until the platform owner has set the Google OAuth client; connecting then answers 409. */
  configured: boolean;
  connected: boolean;
  syncEnabled: boolean;
  calendarId: string | null;
  connectedAt: string | null;
  lastSyncedAt: string | null;
  lastError: string | null;
}

export interface CalendarConnect {
  authorizationUrl: string;
  expiresAt: string;
}

/** F14: the doctor's own Google Calendar connection (doctorCalendarSync). Only a doctor's session may call these. */
@Injectable({ providedIn: 'root' })
export class CalendarApi {
  private readonly http = inject(HttpClient);
  private readonly base = apiUrl('/dashboard/calendar');

  status(): Observable<CalendarStatus> {
    return this.http.get<CalendarStatus>(this.base);
  }

  /** The Google address to send the doctor's browser to. */
  connect(): Observable<CalendarConnect> {
    return this.http.post<CalendarConnect>(`${this.base}/connect`, {});
  }

  disconnect(): Observable<void> {
    return this.http.delete<void>(this.base);
  }
}
