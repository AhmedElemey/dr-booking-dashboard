import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { apiUrl } from '../config/api-url';
import { SKIP_AUTH, SKIP_ERROR_TOAST } from '../http/http-context';
import { AppLang, CurrentUser, OtpRequested, TokenResponse } from './models';

@Injectable({ providedIn: 'root' })
export class AuthApi {
  private readonly http = inject(HttpClient);

  private readonly anonymous = () =>
    new HttpContext().set(SKIP_AUTH, true).set(SKIP_ERROR_TOAST, true);

  /**
   * Sends the login code. The backend answers with no body, except on a host running with the dev-only reveal on, where
   * it returns the code in `devOtp` so a test phone can read it.
   */
  requestOtp(phone: string): Observable<OtpRequested | null> {
    return this.http.post<OtpRequested | null>(
      apiUrl('/auth/otp/request'),
      { phone },
      { context: this.anonymous() },
    );
  }

  verifyOtp(phone: string, code: string): Observable<TokenResponse> {
    return this.http.post<TokenResponse>(
      apiUrl('/auth/otp/verify'),
      { phone, code },
      { context: this.anonymous() },
    );
  }

  refresh(refreshToken: string): Observable<TokenResponse> {
    return this.http.post<TokenResponse>(
      apiUrl('/auth/refresh'),
      { refreshToken },
      { context: this.anonymous() },
    );
  }

  /** Signs in to one of the caller's clinics: the answer's token pair speaks for that clinic. */
  chooseClinic(clinicId: string): Observable<TokenResponse> {
    return this.http.post<TokenResponse>(apiUrl('/auth/clinic'), { clinicId });
  }

  logout(refreshToken: string | null): Observable<void> {
    return this.http.post<void>(
      apiUrl('/auth/logout'),
      { refreshToken },
      { context: new HttpContext().set(SKIP_ERROR_TOAST, true) },
    );
  }

  me(): Observable<CurrentUser> {
    return this.http.get<CurrentUser>(apiUrl('/me'), {
      context: new HttpContext().set(SKIP_ERROR_TOAST, true),
    });
  }

  updateMe(body: { fullName?: string; preferredLanguage?: AppLang }): Observable<CurrentUser> {
    return this.http.put<CurrentUser>(apiUrl('/me'), body, {
      context: new HttpContext().set(SKIP_ERROR_TOAST, true),
    });
  }
}
