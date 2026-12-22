import { TestBed } from '@angular/core/testing';

import { flushDoctors, internals, pendingGet, setupPage } from '../../testing/phase2';
import { AuthService } from '../core/auth/auth.service';
import { API_ROOT } from '../core/config/api-url';
import { PatientRecord, attachmentFileName } from './patients/patient-record';
import { MAX_REPORT_DAYS, Reports } from './reports/reports';

const bookings = {
  series: [{ period: '2026-11-10', booked: 5, completed: 3, cancelled: 1, noShow: 1 }],
  totals: { booked: 5, completed: 3, cancelled: 1, noShow: 1, cancellationRate: 0.2 },
  byDoctor: [],
  byService: [],
  bySource: [],
};
const revenue = {
  series: [{ period: '2026-11-10', collected: 900, refunded: 100 }],
  totals: { collected: 900, refunded: 100, net: 800, pending: 0 },
  byDoctor: [],
};

describe('Reports', () => {
  async function open({ clinicAdmin = true }: { clinicAdmin?: boolean } = {}) {
    const h = setupPage(Reports, { role: 'ClinicStaff' });
    if (clinicAdmin) {
      TestBed.inject(AuthService).user.update((u) =>
        u ? { ...u, isClinicAdmin: true } : u,
      );
    }
    h.fixture.detectChanges();
    flushDoctors(h.backend);
    const b = pendingGet(h.backend, '/dashboard/reports/bookings');
    expect(b.request.params.get('from')).toBe('2026-10-16');
    expect(b.request.params.get('to')).toBe('2026-11-14');
    expect(b.request.params.get('groupBy')).toBe('Day');
    b.flush(bookings);
    pendingGet(h.backend, '/dashboard/reports/revenue').flush(revenue);
    await h.settle();
    return h;
  }

  it('loads bookings and revenue for the last 30 days', async () => {
    const h = await open();
    expect(h.el.querySelector('app-bar-chart')).not.toBeNull();
    expect(h.el.textContent).toContain('20');
  });

  // The API keeps the revenue report for the clinic admin, so a reception user asking for it gets a
  // 403 - and a failed revenue call used to take the bookings report down with it.
  it('asks only for the bookings report when the account is not a clinic admin', async () => {
    const h = setupPage(Reports, { role: 'ClinicStaff' });
    h.fixture.detectChanges();
    flushDoctors(h.backend);
    pendingGet(h.backend, '/dashboard/reports/bookings').flush(bookings);
    await h.settle();

    h.backend.expectNone((r) => r.url.endsWith('/dashboard/reports/revenue'));
    expect(h.el.querySelector('#revenue-h')).toBeNull();
    expect(h.el.textContent).toContain('20');
    internals(h.fixture)['download']('revenue');
    h.backend.expectNone((r) => r.url.endsWith('/dashboard/reports/revenue'));
  });

  it('adds the plan instalments into the way the money came in, so the cards reach the collected figure', async () => {
    const withPlans = {
      series: [],
      totals: {
        expectedEgp: 0,
        collectedEgp: 2600,
        onlineEgp: 0,
        cashEgp: 1600,
        instaPayEgp: 0,
        walletEgp: 0,
        discountsEgp: 0,
        refundsEgp: 0,
        planCashEgp: 1000,
        planInstaPayEgp: 0,
        planWalletEgp: 0,
      },
      byDoctor: [],
    };
    const h = setupPage(Reports, { role: 'ClinicStaff', isClinicAdmin: true, lang: 'ar' });
    h.fixture.detectChanges();
    flushDoctors(h.backend);
    pendingGet(h.backend, '/dashboard/reports/bookings').flush(bookings);
    pendingGet(h.backend, '/dashboard/reports/revenue').flush(withPlans);
    await h.settle();

    const cards = [...h.el.querySelectorAll('.kpi')].map((k) => ({
      label: k.querySelector('.l')!.textContent!.trim(),
      value: k.querySelector('.v')!.textContent!.replace(/\s+/g, ' ').trim(),
      note: k.querySelector('.note')?.textContent?.replace(/\s+/g, ' ').trim() ?? null,
    }));
    const card = (label: string) => cards.find((c) => c.label === label)!;

    // Cash reads the visits' cash plus the plan cash, and the plan part is named under it.
    expect(card('نقدًا').value).toContain('2,600');
    expect(card('نقدًا').note).toContain('1,000');
    // The ways in add up to what was collected.
    const waysIn = ['إلكتروني', 'نقدًا', 'إنستاباي', 'محفظة'].map((l) => Number(card(l).value.replace(/[^0-9.]/g, '')));
    expect(waysIn.reduce((a, b) => a + b, 0)).toBe(2600);
  });

  it('names the money that belongs to no doctor, so the table still adds up', async () => {
    const withUnattributed = {
      series: [],
      totals: { expectedEgp: 0, collectedEgp: 900, onlineEgp: 0, cashEgp: 900, instaPayEgp: 0, walletEgp: 0, discountsEgp: 0, refundsEgp: 0 },
      byDoctor: [
        { doctorId: 'd1', name: 'Dr. Sara', expectedEgp: 0, collectedEgp: 200 },
        { doctorId: null, name: null, expectedEgp: 0, collectedEgp: 700 },
      ],
    };
    const h = setupPage(Reports, { role: 'ClinicStaff', isClinicAdmin: true, lang: 'ar' });
    h.fixture.detectChanges();
    flushDoctors(h.backend);
    pendingGet(h.backend, '/dashboard/reports/bookings').flush(bookings);
    pendingGet(h.backend, '/dashboard/reports/revenue').flush(withUnattributed);
    await h.settle();

    const rows = internals(h.fixture)['revenueByDoctor']() as { name: string; values: number[] }[];
    expect(rows.map((r) => r.name)).toEqual(['Dr. Sara', 'بدون طبيب']);
    expect(rows.reduce((sum, r) => sum + r.values[1], 0)).toBe(900);
  });

  it('reloads when the grouping changes', async () => {
    const h = await open();
    internals(h.fixture)['groupBy'].set('Week');
    h.fixture.detectChanges();
    expect(pendingGet(h.backend, '/dashboard/reports/bookings').request.params.get('groupBy')).toBe(
      'Week',
    );
    pendingGet(h.backend, '/dashboard/reports/revenue');
  });

  it('does not query an invalid or oversized range', async () => {
    const h = await open();
    internals(h.fixture)['from'].set('2026-12-01');
    h.fixture.detectChanges();
    h.backend.expectNone(() => true);
    expect(internals(h.fixture)['rangeValid']()).toBe(false);
    internals(h.fixture)['from'].set('2020-01-01');
    internals(h.fixture)['to'].set('2026-11-14');
    expect(MAX_REPORT_DAYS).toBe(366);
    expect(internals(h.fixture)['rangeValid']()).toBe(false);
  });

  it('downloads the CSV with the current filters', async () => {
    const create = vi.fn(() => 'blob:x');
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() });
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    const h = await open();
    internals(h.fixture)['download']('revenue');
    const req = h.backend.expectOne(
      (r) => r.url.endsWith('/dashboard/reports/revenue') && r.params.get('format') === 'csv',
    );
    expect(req.request.params.get('from')).toBe('2026-10-16');
    req.flush(new Blob(['a,b']));
    expect(create).toHaveBeenCalledWith(expect.any(Blob));
    expect(click).toHaveBeenCalled();
    click.mockRestore();
  });
});

describe('PatientRecord', () => {
  const detail = {
    patient: { id: 'u1', fullName: 'Hoda Ali', phone: '+201000000009' },
    familyMembers: [],
    medicalInfo: { bloodType: 'O+', allergies: 'Penicillin' },
    appointments: [],
    records: [
      {
        id: 'e1',
        kind: 'Note',
        title: 'Follow-up note',
        visibleToPatient: false,
        createdAt: '2026-11-01T10:00:00Z',
      },
      {
        id: 'e2',
        kind: 'Attachment',
        title: 'Panoramic X-ray',
        attachmentUrl: `${API_ROOT}/dashboard/records/e2/attachment`,
        visibleToPatient: false,
        createdAt: '2026-11-02T10:00:00Z',
      },
    ],
  };

  async function open() {
    const h = setupPage(PatientRecord);
    h.fixture.componentRef.setInput('id', 'u1');
    h.fixture.detectChanges();
    pendingGet(h.backend, '/dashboard/patients/u1').flush(detail);
    await h.settle();
    return h;
  }

  it('shows the medical info and the timeline', async () => {
    const h = await open();
    expect(h.el.textContent).toContain('Hoda Ali');
    expect(h.el.textContent).toContain('Follow-up note');
    expect(internals(h.fixture)['medical'].controls.allergies.value).toBe('Penicillin');
  });

  it('saves the medical info with empty fields as null', async () => {
    const h = await open();
    internals(h.fixture)['medical'].patchValue({ medications: '  ', allergies: ' Dust ' });
    internals(h.fixture)['saveMedical']();
    const req = h.backend.expectOne((r) => r.method === 'PUT' && r.url.endsWith('/medical-info'));
    expect(req.request.body).toEqual({
      bloodType: 'O+',
      allergies: 'Dust',
      chronicConditions: null,
      medications: null,
      familyMemberId: null,
    });
    req.flush({});
    pendingGet(h.backend, '/dashboard/patients/u1').flush(detail);
  });

  it('deletes an entry after confirmation', async () => {
    const h = await open();
    internals(h.fixture)['remove'](detail.records[0]);
    h.backend.expectOne((r) => r.method === 'DELETE' && r.url.endsWith('/records/e1')).flush(null);
    pendingGet(h.backend, '/dashboard/patients/u1').flush(detail);
  });

  it('fetches an attachment with the token as a blob instead of linking to it', async () => {
    const create = vi.fn(() => 'blob:x');
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() });
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    const h = await open();
    expect(h.el.querySelector('a.attachment')).toBeNull();
    (h.el.querySelector('button.attachment') as HTMLButtonElement).click();
    const req = h.backend.expectOne(`${API_ROOT}/dashboard/records/e2/attachment`);
    expect(req.request.responseType).toBe('blob');
    req.flush(new Blob(['%PDF'], { type: 'application/pdf' }));
    expect(create).toHaveBeenCalled();
    expect(click).toHaveBeenCalled();
    click.mockRestore();
  });

  it('names the download after the record and the file type', () => {
    const entry = { title: 'X/ray: front' } as never;
    expect(attachmentFileName(entry, new Blob([], { type: 'application/pdf' }))).toBe(
      'X ray front.pdf',
    );
    expect(attachmentFileName({ title: '' } as never, new Blob([]))).toBe('attachment');
  });
});
