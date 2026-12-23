import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { apiUrl } from '../config/api-url';
import { SKIP_ERROR_TOAST } from '../http/http-context';

/** The clinic's public link: what it prints, and the slug the QR carries. */
export interface ClinicLink {
  url: string;
  slug: string;
}

@Injectable({ providedIn: 'root' })
export class ClinicLinkApi {
  private readonly http = inject(HttpClient);

  /** A deployment with no domain yet refuses this, and the card says so itself: the caller shows any other failure. */
  link(): Observable<ClinicLink> {
    return this.http.get<ClinicLink>(apiUrl('/dashboard/clinic/link'), {
      context: new HttpContext().set(SKIP_ERROR_TOAST, true),
    });
  }

  /** The same link drawn as a PNG. Read as a blob so the browser can save it and the print sheet can draw it. */
  qrPng(): Observable<Blob> {
    return this.http.get(apiUrl('/dashboard/clinic/link/qr.png'), { responseType: 'blob' });
  }
}
