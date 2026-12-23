import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { environment } from '../../../environments/environment';
import { apiUrl } from '../config/api-url';
import { SKIP_ERROR_TOAST } from '../http/http-context';
import { paramsOf, toPageFromHeader } from './paging';
import {
  MedicalInfo,
  PageResult,
  PatientDetail,
  PatientImportResult,
  PatientRow,
  RecordAccessRow,
  RecordEntry,
  RecordRequest,
  ToothEntry,
  ToothEntryRequest,
} from './phase2.models';

function form(file: File): FormData {
  const body = new FormData();
  body.append('file', file, file.name);
  return body;
}

/** The import screen words its own refusals, so the shared error toast stays out of them. */
const importOptions = () => ({ context: new HttpContext().set(SKIP_ERROR_TOAST, true) });

/** Rows per page of the record access log; the backend caps it at 100. */
export const ACCESS_LOG_PAGE_SIZE = 20;

/** patientRecords: patients list, patient record, entries and attachments. */
@Injectable({ providedIn: 'root' })
export class PatientsApi {
  private readonly http = inject(HttpClient);

  list(search: string, page = 1, doctorId?: string | null): Observable<PageResult<PatientRow>> {
    return this.http
      .get<PatientRow[]>(apiUrl('/dashboard/patients'), {
        params: paramsOf({ search: search.trim(), page, doctorId: doctorId ?? '' }),
        observe: 'response',
      })
      .pipe(map((res) => toPageFromHeader(res.body, res.headers.get('X-Total-Count'), page)));
  }

  /** F6.2: what each row of the file would do, nothing saved. */
  importPreview(file: File): Observable<PatientImportResult> {
    return this.http.post<PatientImportResult>(
      apiUrl('/dashboard/patients/import/preview'),
      form(file),
      importOptions(),
    );
  }

  /** F6.2: save the rows that will be added; the server works them out again from the file. */
  importSave(file: File): Observable<PatientImportResult> {
    return this.http.post<PatientImportResult>(
      apiUrl('/dashboard/patients/import'),
      form(file),
      importOptions(),
    );
  }

  /** F6.1: take one person off the clinic's own list. Only that row goes. */
  removeRoster(rosterId: string): Observable<void> {
    return this.http.delete<void>(apiUrl(`/dashboard/patients/roster/${rosterId}`));
  }

  get(userId: string, familyMemberId?: string | null): Observable<PatientDetail> {
    return this.http.get<PatientDetail>(apiUrl(`/dashboard/patients/${userId}`), {
      params: paramsOf({ familyMemberId }),
    });
  }

  saveMedicalInfo(
    userId: string,
    info: MedicalInfo,
    familyMemberId?: string | null,
  ): Observable<MedicalInfo> {
    return this.http.put<MedicalInfo>(apiUrl(`/dashboard/patients/${userId}/medical-info`), {
      ...info,
      familyMemberId: familyMemberId ?? null,
    });
  }

  /** The dental chart: every tooth entry of the patient (or family member), newest first. */
  chart(userId: string, familyMemberId?: string | null): Observable<ToothEntry[]> {
    return this.http
      .get<{ entries: ToothEntry[] }>(apiUrl(`/dashboard/patients/${userId}/chart`), {
        params: paramsOf({ familyMemberId }),
      })
      .pipe(map((res) => res.entries));
  }

  createToothEntry(userId: string, body: ToothEntryRequest): Observable<ToothEntry> {
    return this.http.post<ToothEntry>(apiUrl(`/dashboard/patients/${userId}/chart`), body);
  }

  updateToothEntry(id: string, body: ToothEntryRequest): Observable<ToothEntry> {
    return this.http.put<ToothEntry>(apiUrl(`/dashboard/chart/${id}`), body);
  }

  deleteToothEntry(id: string): Observable<void> {
    return this.http.delete<void>(apiUrl(`/dashboard/chart/${id}`));
  }

  createRecord(userId: string, body: RecordRequest): Observable<RecordEntry> {
    return this.http.post<RecordEntry>(apiUrl(`/dashboard/patients/${userId}/records`), body);
  }

  updateRecord(id: string, body: RecordRequest): Observable<RecordEntry> {
    return this.http.put<RecordEntry>(apiUrl(`/dashboard/records/${id}`), body);
  }

  deleteRecord(id: string): Observable<void> {
    return this.http.delete<void>(apiUrl(`/dashboard/records/${id}`));
  }

  /** Who opened or changed the patient's record, newest first. Clinic admins only. */
  accessLog(
    userId: string,
    page = 1,
    pageSize = ACCESS_LOG_PAGE_SIZE,
  ): Observable<PageResult<RecordAccessRow>> {
    return this.http
      .get<RecordAccessRow[]>(apiUrl(`/dashboard/patients/${userId}/access-log`), {
        params: paramsOf({ page, pageSize }),
        observe: 'response',
      })
      .pipe(
        map((res) => toPageFromHeader(res.body, res.headers.get('X-Total-Count'), page, pageSize)),
      );
  }

  uploadAttachment(id: string, file: File): Observable<{ attachmentUrl: string }> {
    const form = new FormData();
    form.append('file', file);
    return this.http.put<{ attachmentUrl: string }>(
      apiUrl(`/dashboard/records/${id}/attachment`),
      form,
    );
  }

  /**
   * Fetches a record attachment as a blob. The URL points at an authorized API path, so it
   * must be requested with the bearer token (the auth interceptor adds it) instead of linked.
   */
  fetchAttachment(url: string): Observable<Blob> {
    const target = /^https?:\/\//i.test(url) ? url : `${environment.apiBaseUrl}${url}`;
    return this.http.get(target, { responseType: 'blob' });
  }
}
