import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { apiUrl } from '../config/api-url';
import { Clinic, PlaceGovernorate, UpdateClinicRequest } from './models';

@Injectable({ providedIn: 'root' })
export class ClinicApi {
  private readonly http = inject(HttpClient);

  get(): Observable<Clinic> {
    return this.http.get<Clinic>(apiUrl('/dashboard/clinic'));
  }

  update(body: UpdateClinicRequest): Observable<Clinic> {
    return this.http.put<Clinic>(apiUrl('/dashboard/clinic'), body);
  }

  /**
   * The platform's place list, in the language the console session is reading: the governorates and the cities inside
   * them, so the owner picks the clinic's place from the same rows the console uses (item 13).
   */
  places(): Observable<PlaceGovernorate[]> {
    return this.http.get<PlaceGovernorate[]>(apiUrl('/places'));
  }
}
