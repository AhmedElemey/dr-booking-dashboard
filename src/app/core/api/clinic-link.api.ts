import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { apiUrl } from '../config/api-url';

/** The clinic's public link: what it prints, and the slug the QR carries. */
export interface ClinicLink {
  url: string;
  slug: string;
}

@Injectable({ providedIn: 'root' })
export class ClinicLinkApi {
  private readonly http = inject(HttpClient);

  link(): Observable<ClinicLink> {
    return this.http.get<ClinicLink>(apiUrl('/dashboard/clinic/link'));
  }

  /** The same link drawn as a PNG. Read as a blob so the browser can save it and the print sheet can draw it. */
  qrPng(): Observable<Blob> {
    return this.http.get(apiUrl('/dashboard/clinic/link/qr.png'), { responseType: 'blob' });
  }
}
