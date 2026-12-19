import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { apiUrl } from '../config/api-url';
import { Clinic, UpdateClinicRequest } from './models';

@Injectable({ providedIn: 'root' })
export class ClinicApi {
  private readonly http = inject(HttpClient);

  get(): Observable<Clinic> {
    return this.http.get<Clinic>(apiUrl('/dashboard/clinic'));
  }

  update(body: UpdateClinicRequest): Observable<Clinic> {
    return this.http.put<Clinic>(apiUrl('/dashboard/clinic'), body);
  }

  /** The dental switches this clinic owns, with the value in force for it. Clinic admin only. */
  dentalFeatures(): Observable<ClinicFeature[]> {
    return this.http.get<ClinicFeature[]>(apiUrl('/dashboard/clinic/features'));
  }

  /** Open or close the clinic's own dental switches; the API keeps an audit row for each change. */
  setDentalFeatures(features: Record<string, boolean>): Observable<ClinicFeature[]> {
    return this.http.put<ClinicFeature[]>(apiUrl('/dashboard/clinic/features'), { features });
  }
}

/** One switch the clinic owns: the dental parts it opens and closes for itself. */
export interface ClinicFeature {
  key: string;
  enabled: boolean;
  /** True when the platform set this switch for the clinic: the clinic reads it but cannot change it. */
  pinned: boolean;
}
