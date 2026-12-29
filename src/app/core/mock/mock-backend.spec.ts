import { HttpErrorResponse, HttpParams, HttpRequest, HttpResponse } from '@angular/common/http';
import { DateTime } from 'luxon';
import { firstValueFrom } from 'rxjs';

import { API_ROOT } from '../config/api-url';
import { PHASE2_FEATURE_KEYS } from '../config/brand';
import { MockBackend } from './mock-backend';
import { DOCTOR_ID } from './mock-core';
import { MOCK_TZ } from './mock-data';

describe('mock backend (phase 2)', () => {
  let backend: MockBackend;

  async function call<T = any>( // eslint-disable-line @typescript-eslint/no-explicit-any
    method: string,
    path: string,
    body: unknown = null,
    role = 'staff',
  ): Promise<T> {
    const [route, query = ''] = path.split('?');
    const req = new HttpRequest(method, `${API_ROOT}${route}`, body, {
      params: new HttpParams({ fromString: query }),
    }).clone({ setHeaders: { Authorization: `Bearer mock-access-${role}` } });
    const res = (await firstValueFrom(backend.handle(req))) as HttpResponse<T>;
    return res.body as T;
  }

  /** A list endpoint answers with a bare array or a page; both are fine. */
  const rowsOf = <R>(body: R[] | { items: R[] }): R[] => (Array.isArray(body) ? body : body.items);

  const fail = async (promise: Promise<unknown>) => {
    try {
      await promise;
    } catch (e) {
      return e as HttpErrorResponse;
    }
    throw new Error('expected the call to fail');
  };

  beforeEach(() => {
    backend = new MockBackend();
  });

  it('refuses an id sent as an empty string, as the API does', async () => {
    const entry = { tooth: 36, condition: 'Caries' };
    const patients = rowsOf(await call<{ id: string }[]>('GET', '/dashboard/patients'));
    const path = `/dashboard/patients/${patients[0].id}/chart`;
    const refused = await fail(call('POST', path, { ...entry, familyMemberId: '' }));
    expect(refused.status).toBe(400);
    expect(refused.error.code).toBe('VALIDATION_FAILED');
    await call('POST', path, { ...entry, familyMemberId: null });
  });

  it('keeps one salary row per date and writes the audit trail', async () => {
    const today = DateTime.now().setZone(MOCK_TZ).toFormat('yyyy-MM-dd');
    const created = await call<{ id: string; monthlySalaryEgp: number; status: string }>(
      'POST',
      '/dashboard/staff',
      { fullName: 'Same Day', jobTitle: 'Assistant', monthlySalaryEgp: 5000 },
    );
    expect(created.monthlySalaryEgp).toBe(5000);

    // Two changes on the same day: the day keeps one row, carrying the salary it ended at.
    await call('PUT', `/dashboard/staff/${created.id}`, { monthlySalaryEgp: 5500 });
    await call('PUT', `/dashboard/staff/${created.id}`, { monthlySalaryEgp: 6000 });
    const history = await call<{ effectiveFrom: string; monthlySalaryEgp: number }[]>(
      'GET',
      `/dashboard/staff/${created.id}/salary-history`,
    );
    expect(history.length).toBe(1);
    expect(history[0].effectiveFrom).toBe(today);
    expect(history[0].monthlySalaryEgp).toBe(6000);

    const audit = await call<{ action: string }[]>('GET', `/dashboard/staff/${created.id}/audit`);
    expect(audit.filter((a) => a.action === 'updated').length).toBe(2);
  });

  it('lists the team, links an account once, ends work and reactivates', async () => {
    const rows = await call<{ id: string; status: string; membershipId: string | null }[]>(
      'GET',
      '/dashboard/staff',
    );
    expect(rows.length).toBeGreaterThanOrEqual(3);

    const linkable = await call<{ membershipId: string; role: string }[]>(
      'GET',
      '/dashboard/staff/linkable',
    );
    expect(linkable.length).toBeGreaterThan(0);
    expect(linkable.every((m) => m.role === 'Doctor' || m.role === 'ClinicStaff')).toBe(true);

    const free = rows.find((r) => !r.membershipId)!;
    const linked = await call<{ membershipId: string }>('PUT', `/dashboard/staff/${free.id}/link`, {
      membershipId: linkable[0].membershipId,
    });
    expect(linked.membershipId).toBe(linkable[0].membershipId);

    // The same account on a second record is refused.
    const other = rows.find((r) => r.id !== free.id && !r.membershipId)!;
    const taken = await fail(
      call('PUT', `/dashboard/staff/${other.id}/link`, {
        membershipId: linkable[0].membershipId,
      }),
    );
    expect(taken.status).toBe(409);

    const ended = await call<{ status: string; endedOn: string }>(
      'POST',
      `/dashboard/staff/${free.id}/end`,
      { endedOn: DateTime.now().setZone(MOCK_TZ).toFormat('yyyy-MM-dd'), reason: 'moved' },
    );
    expect(ended.status).toBe('Left');
    const left = await call<{ id: string }[]>('GET', '/dashboard/staff?status=Left');
    expect(left.some((r) => r.id === free.id)).toBe(true);

    const back = await call<{ status: string; endedOn: string | null }>(
      'POST',
      `/dashboard/staff/${free.id}/reactivate`,
    );
    expect(back.status).toBe('Active');
    expect(back.endedOn).toBeNull();
  });

  it('treats a null staff field as unchanged and an empty string as a clear', async () => {
    const rows = await call<{ id: string; phone: string | null }[]>('GET', '/dashboard/staff');
    const row = rows.find((r) => r.phone)!;

    const kept = await call<{ phone: string | null }>('PUT', `/dashboard/staff/${row.id}`, {
      phone: null,
      notes: null,
    });
    expect(kept.phone).toBe(row.phone);

    const cleared = await call<{ phone: string | null; notes: string | null }>(
      'PUT',
      `/dashboard/staff/${row.id}`,
      { phone: '', notes: '' },
    );
    expect(cleared.phone).toBeNull();
    expect(cleared.notes).toBeNull();
  });

  it('turns every phase 2 feature on', async () => {
    const { features } = await call<{ features: Record<string, boolean> }>('GET', '/features');
    for (const key of PHASE2_FEATURE_KEYS) expect(features[key]).toBe(true);
  });

  it('adds, lists, rejects duplicates of and deletes holidays', async () => {
    const created = await call('POST', '/dashboard/holidays', {
      date: '2031-03-14',
      nameAr: 'يوم العيادة',
      nameEn: 'Clinic day',
    });
    const duplicate = await fail(
      call('POST', '/dashboard/holidays', { date: '2031-03-14', nameAr: 'ا', nameEn: 'a' }),
    );
    expect(duplicate.status).toBe(400);
    const list = await call<{ id: string; date: string }[]>(
      'GET',
      '/dashboard/holidays?clinicId=x&year=2031',
    );
    expect(list.some((h) => h.id === created.id)).toBe(true);
    await call('DELETE', `/dashboard/holidays/${created.id}`);
    const after = await call<{ id: string }[]>('GET', '/dashboard/holidays?clinicId=x&year=2031');
    expect(after.some((h) => h.id === created.id)).toBe(false);
  });

  it('imports the Egyptian holidays and reports what it added', async () => {
    const result = await call<{ created: number; skipped: number }>(
      'POST',
      '/dashboard/holidays/import-egypt',
      { clinicId: 'x', year: 2027 },
    );
    expect(result.created).toBeGreaterThan(0);
    const again = await call<{ created: number; skipped: number }>(
      'POST',
      '/dashboard/holidays/import-egypt',
      { clinicId: 'x', year: 2027 },
    );
    expect(again.created).toBe(0);
    expect(again.skipped).toBeGreaterThan(0);
  });

  it('refunds a paid payment once', async () => {
    const rows = rowsOf(
      await call<{ id: string; status: string }[] | { items: { id: string; status: string }[] }>(
        'GET',
        '/dashboard/payments?from=2026-01-01&to=2026-12-31',
      ),
    );
    const paid = rows.find((p) => p.status === 'Paid');
    expect(paid).toBeTruthy();
    const refunded = await call<{ status: string }>(
      'POST',
      `/dashboard/payments/${paid!.id}/refund`,
    );
    expect(refunded.status).toBe('Refunded');
    const err = await fail(call('POST', `/dashboard/payments/${paid!.id}/refund`));
    expect(err.status).toBeGreaterThanOrEqual(400);
  });

  it('serves reports as JSON and as a CSV blob', async () => {
    const q = '?from=2026-10-01&to=2026-10-31&groupBy=Week';
    const bookings = await call('GET', `/dashboard/reports/bookings${q}`);
    expect(bookings).toBeTruthy();
    const csv = await call<Blob>('GET', `/dashboard/reports/revenue${q}&format=csv`);
    expect(csv instanceof Blob).toBe(true);
  });

  it('lists patients and filters by search', async () => {
    interface Row {
      fullName: string;
    }
    const rows = rowsOf(await call<Row[] | { items: Row[] }>('GET', '/dashboard/patients'));
    expect(rows.length).toBeGreaterThan(3);
    const first = rows[0].fullName.split(' ')[0];
    const found = rowsOf(
      await call<Row[] | { items: Row[] }>(
        'GET',
        `/dashboard/patients?search=${encodeURIComponent(first)}`,
      ),
    );
    expect(found.length).toBeGreaterThan(0);
  });

  it('hides a review and takes it back', async () => {
    const rows = rowsOf(
      await call<{ id: string }[] | { items: { id: string }[] }>('GET', '/dashboard/reviews'),
    );
    const id = rows[0].id;
    await call('POST', `/dashboard/reviews/${id}/hide`);
    await call('POST', `/dashboard/reviews/${id}/publish`);
  });

  it('returns patients as a bare array with X-Total-Count', async () => {
    const req = new HttpRequest('GET', `${API_ROOT}/dashboard/patients`).clone({
      setHeaders: { Authorization: 'Bearer mock-access-staff' },
    });
    const res = (await firstValueFrom(backend.handle(req))) as HttpResponse<unknown[]>;
    expect(Array.isArray(res.body)).toBe(true);
    expect(Number(res.headers.get('X-Total-Count'))).toBeGreaterThanOrEqual(res.body!.length);
  });

  it('sends the flat patientName on reviews', async () => {
    const rows = rowsOf(
      await call<{ patientName?: string }[] | { items: { patientName?: string }[] }>(
        'GET',
        '/dashboard/reviews',
      ),
    );
    expect(rows.every((r) => !!r.patientName)).toBe(true);
    expect(rows.some((r) => 'patient' in r)).toBe(false);
  });

  it('refuses refunds and review moderation to doctors, but lets them reply', async () => {
    const paid = rowsOf(
      await call<{ id: string; status: string }[]>(
        'GET',
        '/dashboard/payments?from=2026-01-01&to=2026-12-31',
      ),
    ).find((p) => p.status === 'Paid')!;
    expect(
      (await fail(call('POST', `/dashboard/payments/${paid.id}/refund`, null, 'doctor'))).status,
    ).toBe(403);
    const reviews = rowsOf(
      await call<{ id: string }[] | { items: { id: string }[] }>('GET', '/dashboard/reviews'),
    );
    expect(
      (await fail(call('POST', `/dashboard/reviews/${reviews[0].id}/hide`, null, 'doctor'))).status,
    ).toBe(403);
    await call('PUT', `/dashboard/reviews/${reviews[0].id}/reply`, { reply: 'Thanks' }, 'doctor');
  });

  it('validates templates like the API: 15-minute slot lengths and boundaries', async () => {
    const body = (slotMinutes: number, start = '09:00') => ({
      name: 'T',
      slotMinutes,
      rules: [{ dayOfWeek: 'Sunday', start, end: '14:00' }],
    });
    const bad = await fail(call('POST', '/dashboard/working-hours-templates', body(20)));
    expect(bad.status).toBe(400);
    expect(bad.error.errors.slotMinutes).toBeTruthy();
    const off = await fail(call('POST', '/dashboard/working-hours-templates', body(30, '09:10')));
    expect(off.error.errors['rules[0].start']).toBeTruthy();
    await call('POST', '/dashboard/working-hours-templates', body(45));
    // Doctors can list templates (to apply one) but not change them.
    await call('GET', '/dashboard/working-hours-templates', null, 'doctor');
    expect(
      (await fail(call('POST', '/dashboard/working-hours-templates', body(30), 'doctor'))).status,
    ).toBe(403);
  });

  it('reports a duplicate holiday as a field error', async () => {
    const holiday = { date: '2031-03-15', nameAr: 'ا', nameEn: 'a' };
    await call('POST', '/dashboard/holidays', holiday);
    const dup = await fail(call('POST', '/dashboard/holidays', holiday));
    expect(dup.error.errors.date).toEqual(['This date is already a holiday.']);
  });

  it('serves record attachments from an authorized API path and returns the upload url', async () => {
    const patients = rowsOf(await call<{ id: string }[]>('GET', '/dashboard/patients'));
    const detail = await call<{ records: { id: string; attachmentUrl?: string }[] }>(
      'GET',
      `/dashboard/patients/${patients.find((p) => p.id === 'pt-1')!.id}`,
    );
    const entry = detail.records.find((r) => r.attachmentUrl)!;
    expect(entry.attachmentUrl).toContain('/api/v1/dashboard/records/');
    const blob = await call<Blob>('GET', `/dashboard/records/${entry.id}/attachment`);
    expect(blob instanceof Blob).toBe(true);
    const up = await call<{ attachmentUrl: string }>(
      'PUT',
      `/dashboard/records/${entry.id}/attachment`,
      null,
    );
    expect(Object.keys(up)).toEqual(['attachmentUrl']);
  });

  it('locks a signed consent and marks a consent for a child as signed by the guardian', async () => {
    const consent = await call<{ id: string; signedByGuardian?: boolean }>(
      'POST',
      '/dashboard/patients/pt-1/records',
      { kind: 'Consent', title: 'Consent: general', visibleToPatient: false },
    );
    expect(consent.signedByGuardian).toBe(false);
    // Unsigned (no image yet): still removable, which the dialog relies on after a failed upload.
    const unsigned = await call<{ id: string }>('POST', '/dashboard/patients/pt-1/records', {
      kind: 'Consent',
      title: 'Consent: abandoned',
    });
    await call('DELETE', `/dashboard/records/${unsigned.id}`);
    await call('PUT', `/dashboard/records/${consent.id}/attachment`, null);
    for (const request of [
      call('PUT', `/dashboard/records/${consent.id}`, { title: 'Changed' }),
      call('DELETE', `/dashboard/records/${consent.id}`),
      call('PUT', `/dashboard/records/${consent.id}/attachment`, null),
    ]) {
      const error = await fail(request);
      expect(error.status).toBe(409);
    }
  });

  it('mark-paid answers with the appointment and the dto has no paymentId', async () => {
    const appts = rowsOf(
      await call<
        | { id: string; paymentStatus: string; totalEgp: number; status: string }[]
        | { items: { id: string; paymentStatus: string; totalEgp: number; status: string }[] }
      >('GET', '/dashboard/appointments?from=2026-01-01&to=2027-12-31'),
    );
    const unpaid = appts.find(
      (a) => a.paymentStatus === 'Unpaid' && a.status !== 'Cancelled' && a.totalEgp > 0,
    )!;
    const res = await call<Record<string, unknown>>(
      'POST',
      `/dashboard/appointments/${unpaid.id}/mark-paid`,
    );
    expect(res['paymentStatus']).toBe('Paid');
    expect('paymentId' in res).toBe(false);
  });

  it("liveQueue: today's queue is ordered with the doctor first, then checked-in, then upcoming", async () => {
    const queue = await call<{ appointment: { status: string }; position: number }[]>(
      'GET',
      '/dashboard/appointments/queue',
    );
    if (queue.length === 0) return; // Friday: the demo clinic has no visits today
    expect(queue.map((e) => e.position)).toEqual(queue.map((_, i) => i + 1));
    const rank = (s: string) => (s === 'InProgress' ? 0 : s === 'CheckedIn' ? 1 : 2);
    const ranks = queue.map((e) => rank(e.appointment.status));
    expect([...ranks].sort((a, b) => a - b)).toEqual(ranks);
  });

  it('liveQueue: check-in, start and complete move a visit through the day', async () => {
    const today = DateTime.now().setZone(MOCK_TZ).toISODate()!;
    const appts = rowsOf(
      await call<
        | { id: string; status: string; doctor: { id: string } }[]
        | { items: { id: string; status: string; doctor: { id: string } }[] }
      >('GET', `/dashboard/appointments?from=${today}&to=${today}&status=Confirmed`),
    );
    if (appts.length === 0) return; // Friday: the demo clinic has no visits today
    // A doctor who does not already have a patient with them.
    const queueNow = await call<{ appointment: { status: string; doctor: { id: string } } }[]>(
      'GET',
      '/dashboard/appointments/queue',
    );
    const busyDoctors = new Set(
      queueNow
        .filter((e) => e.appointment.status === 'InProgress')
        .map((e) => e.appointment.doctor.id),
    );
    const visit = appts.find((a) => !busyDoctors.has(a.doctor.id)) ?? appts[0];

    const checkedIn = await call<{ status: string; checkedInAt: string | null }>(
      'POST',
      `/dashboard/appointments/${visit.id}/check-in`,
    );
    expect(checkedIn.status).toBe('CheckedIn');
    expect(checkedIn.checkedInAt).toBeTruthy();

    const secondCheckIn = await fail(call('POST', `/dashboard/appointments/${visit.id}/check-in`));
    expect(secondCheckIn.status).toBe(409);

    const started = await call<{ status: string; startedAt: string | null }>(
      'POST',
      `/dashboard/appointments/${visit.id}/start`,
    );
    expect(started.status).toBe('InProgress');
    expect(started.startedAt).toBeTruthy();

    const completed = await call<{ status: string }>(
      'POST',
      `/dashboard/appointments/${visit.id}/complete`,
    );
    expect(completed.status).toBe('Completed');

    const queue = await call<{ appointment: { id: string } }[]>(
      'GET',
      '/dashboard/appointments/queue',
    );
    expect(queue.some((e) => e.appointment.id === visit.id)).toBe(false);
  });

  it('liveQueue: one patient per doctor at a time', async () => {
    const today = DateTime.now().setZone(MOCK_TZ).toISODate()!;
    const queue = await call<{ appointment: { status: string; doctor: { id: string } } }[]>(
      'GET',
      '/dashboard/appointments/queue',
    );
    const busyDoctors = new Set(
      queue
        .filter((e) => e.appointment.status === 'InProgress')
        .map((e) => e.appointment.doctor.id),
    );
    const appts = rowsOf(
      await call<
        | { id: string; status: string; doctor: { id: string } }[]
        | { items: { id: string; status: string; doctor: { id: string } }[] }
      >('GET', `/dashboard/appointments?from=${today}&to=${today}&status=Confirmed`),
    );
    const next = appts.find((a) => busyDoctors.has(a.doctor.id));
    if (!next) return; // no doctor with a visit in progress and another confirmed today
    await call('POST', `/dashboard/appointments/${next.id}/check-in`);
    const busy = await fail(call('POST', `/dashboard/appointments/${next.id}/start`));
    expect(busy.status).toBe(409);
  });

  it('names the days a doctor is away in X-Leave-Dates, and drops a cancelled leave', async () => {
    const today = DateTime.now().setZone(MOCK_TZ).startOf('day');
    const from = today.toFormat('yyyy-MM-dd');
    const to = today.plus({ days: 9 }).toFormat('yyyy-MM-dd');
    const req = new HttpRequest('GET', `${API_ROOT}/dashboard/doctors/${DOCTOR_ID}/slots`, null, {
      params: new HttpParams({ fromString: `from=${from}&to=${to}` }),
    }).clone({ setHeaders: { Authorization: 'Bearer mock-access-admin' } });
    const res = (await firstValueFrom(backend.handle(req))) as HttpResponse<unknown[]>;
    const header = res.headers.get('X-Leave-Dates') ?? '';
    // The seeded leave is the two days after tomorrow; the seeded cancelled leave is further out and must not appear.
    expect(header.split(',').filter(Boolean)).toEqual([
      today.plus({ days: 3 }).toFormat('yyyy-MM-dd'),
      today.plus({ days: 4 }).toFormat('yyyy-MM-dd'),
    ]);
  });

  it('answers no X-Leave-Dates header for a window with no leave in it', async () => {
    const today = DateTime.now().setZone(MOCK_TZ).startOf('day');
    const from = today.toFormat('yyyy-MM-dd');
    const req = new HttpRequest('GET', `${API_ROOT}/dashboard/doctors/${DOCTOR_ID}/slots`, null, {
      params: new HttpParams({ fromString: `from=${from}&to=${from}` }),
    }).clone({ setHeaders: { Authorization: 'Bearer mock-access-admin' } });
    const res = (await firstValueFrom(backend.handle(req))) as HttpResponse<unknown[]>;
    expect(res.headers.has('X-Leave-Dates')).toBe(false);
  });
});
