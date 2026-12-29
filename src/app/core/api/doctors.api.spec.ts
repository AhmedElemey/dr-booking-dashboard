import { HttpHeaders, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { API_ROOT } from '../config/api-url';
import { DoctorsApi, leaveDatesOf } from './doctors.api';

describe('DoctorsApi slots and the leave days beside them', () => {
  let http: HttpTestingController;
  let api: DoctorsApi;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    api = TestBed.inject(DoctorsApi);
  });

  afterEach(() => http.verify());

  const request = () =>
    http.expectOne((r) => r.url === `${API_ROOT}/dashboard/doctors/d1/slots` && r.method === 'GET');

  it('reads the days away from X-Leave-Dates next to the slots', () => {
    let answer: { slots: unknown[]; leaveDates: string[] } | undefined;
    api.slots('d1', { from: '2026-12-29', to: '2027-01-04' }).subscribe((r) => (answer = r));
    request().flush([{ id: 's1' }], {
      headers: new HttpHeaders({ 'X-Leave-Dates': '2027-01-01, 2027-01-02' }),
    });
    expect(answer!.slots.length).toBe(1);
    expect(answer!.leaveDates).toEqual(['2027-01-01', '2027-01-02']);
  });

  it('answers no leave days when the header is absent', () => {
    let answer: { slots: unknown[]; leaveDates: string[] } | undefined;
    api.slots('d1', { from: '2026-12-29', to: '2027-01-04' }).subscribe((r) => (answer = r));
    request().flush([]);
    expect(answer).toEqual({ slots: [], leaveDates: [] });
  });

  it('ignores anything in the header that is not a date', () => {
    expect(leaveDatesOf(new HttpHeaders({ 'X-Leave-Dates': '2027-01-01, nope, 01/02/2027, ' }))).toEqual([
      '2027-01-01',
    ]);
  });
});
