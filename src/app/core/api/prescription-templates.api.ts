import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { apiUrl } from '../config/api-url';
import {
  PrescriptionTemplate,
  PrescriptionTemplateRequest,
} from './prescription-templates.models';

/**
 * F3.1's endpoints: the doctor's own prescription templates. Every row is (clinic, doctor) on the server, so the list is
 * already his; another doctor's id answers 404, never 403, and the server decides that, not this screen.
 */
@Injectable({ providedIn: 'root' })
export class PrescriptionTemplatesApi {
  private readonly http = inject(HttpClient);
  private readonly base = apiUrl('/dashboard/prescription-templates');

  list(): Observable<PrescriptionTemplate[]> {
    return this.http.get<PrescriptionTemplate[]>(this.base);
  }

  create(body: PrescriptionTemplateRequest): Observable<PrescriptionTemplate> {
    return this.http.post<PrescriptionTemplate>(this.base, body);
  }

  update(id: string, body: PrescriptionTemplateRequest): Observable<PrescriptionTemplate> {
    return this.http.put<PrescriptionTemplate>(`${this.base}/${id}`, body);
  }

  remove(id: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/${id}`);
  }
}
