import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { API_ROOT } from '../config/api-url';
import { PatientBlocksApi } from './patient-blocks.api';

describe('PatientBlocksApi', () => {
  let http: HttpTestingController;
  let api: PatientBlocksApi;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    api = TestBed.inject(PatientBlocksApi);
  });

  afterEach(() => http.verify());

  it('reads the current block list and state', () => {
    api.list().subscribe();
    http.expectOne(`${API_ROOT}/dashboard/patient-blocks`).flush([]);
    api.state('patient-1').subscribe();
    http.expectOne(`${API_ROOT}/dashboard/patient-blocks/patient-1`).flush({ blocked: false });
  });

  it('sends the required block reason', () => {
    api.block('patient-1', 'Repeated missed visits').subscribe();
    const request = http.expectOne(`${API_ROOT}/dashboard/patient-blocks/patient-1`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ reason: 'Repeated missed visits' });
    request.flush({ patientUserId: 'patient-1', reason: 'Repeated missed visits' });
  });

  it('sends the optional note and patient-visible cancellation reason', () => {
    api.unblock('patient-1', null).subscribe();
    const unblock = http.expectOne(`${API_ROOT}/dashboard/patient-blocks/patient-1/unblock`);
    expect(unblock.request.method).toBe('POST');
    expect(unblock.request.body).toEqual({ note: null });
    unblock.flush({ blocked: false });

    api.cancelUpcoming('patient-1', 'Clinic schedule changed').subscribe();
    const cancel = http.expectOne(`${API_ROOT}/dashboard/patient-blocks/patient-1/cancel-upcoming`);
    expect(cancel.request.method).toBe('POST');
    expect(cancel.request.body).toEqual({ reason: 'Clinic schedule changed' });
    cancel.flush({ cancelled: 2 });
  });
});
