import { TestBed } from '@angular/core/testing';

import { RecordAccessRow } from '../../core/api/phase2.models';
import { Role } from '../../core/api/models';
import { AuthService } from '../../core/auth/auth.service';
import { API_ROOT } from '../../core/config/api-url';
import { answer, internals, setupPage, texts } from '../../../testing/phase2';
import { PatientRecord } from './patient-record';

const LOG_URL = `${API_ROOT}/dashboard/patients/p1/access-log`;

const detail = {
  patient: { id: 'p1', fullName: 'Test Patient', phone: '+201000000088' },
  noShowCount: 0,
  familyMembers: [],
  medicalInfo: null,
  appointments: [],
  records: [],
};

const row = (n: number): RecordAccessRow => ({
  id: `a${n}`,
  resource: 'PatientRecord',
  resourceId: `r${n}`,
  actorUserId: 'u1',
  actorName: `Actor ${n}`,
  action: 'Viewed',
  createdAt: '2026-11-14T08:00:00Z',
});

const rows = (from: number, count: number) =>
  Array.from({ length: count }, (_, i) => row(from + i));

describe('patient record: access log panel', () => {
  function open(role: Role, isClinicAdmin: boolean, lang: 'ar' | 'en' = 'en') {
    const h = setupPage(PatientRecord, { role, lang });
    TestBed.inject(AuthService).user.update((u) => ({ ...u!, isClinicAdmin }));
    h.fixture.componentRef.setInput('id', 'p1');
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/patients/p1', detail);
    return h;
  }
  const logRequests = (h: ReturnType<typeof open>) =>
    h.backend.match((r) => r.method === 'GET' && r.url === LOG_URL);
  const panel = (h: ReturnType<typeof open>) => h.el.querySelector('#access-h');

  it('never asks for the log, nor shows the panel, for a clinic staff member who is not the admin', async () => {
    const h = open('ClinicStaff', false);
    await h.settle();
    expect(logRequests(h)).toHaveLength(0);
    expect(panel(h)).toBeNull();
  });

  it('never asks for the log, nor shows the panel, for a doctor', async () => {
    const h = open('Doctor', false);
    await h.settle();
    expect(logRequests(h)).toHaveLength(0);
    expect(panel(h)).toBeNull();
  });

  it('asks for the first page of 20 and lists the rows for the clinic admin', async () => {
    const h = open('ClinicStaff', true);
    const [req] = logRequests(h);
    expect(req.request.params.get('page')).toBe('1');
    expect(req.request.params.get('pageSize')).toBe('20');
    req.flush(rows(1, 2), { headers: { 'X-Total-Count': '2' } });
    await h.settle();
    expect(panel(h)).not.toBeNull();
    expect(texts(h.el, '.access li')).toHaveLength(2);
    expect(texts(h.el, '.access li')[0]).toContain('Actor 1');
    expect(h.el.textContent).not.toContain('Load more');
  });

  // The trail carries every resource the API records, and a treatment plan is one of them: without its key the row
  // read "Opened records.access.resources.TreatmentPlan" in the middle of a sentence, in both languages.
  it('names a treatment plan, and never prints a raw key for a resource it does not know', async () => {
    const h = open('ClinicStaff', true);
    const unknown = { ...row(2), resource: 'SomethingNew' } as unknown as RecordAccessRow;
    logRequests(h)[0].flush([{ ...row(1), resource: 'TreatmentPlan' }, unknown], {
      headers: { 'X-Total-Count': '2' },
    });
    await h.settle();

    const lines = texts(h.el, '.access li');
    expect(lines[0]).toContain('a treatment plan');
    expect(lines[0]).not.toContain('records.access.resources');
    // A resource this build has no key for reads as words, never as its key.
    expect(lines[1]).not.toContain('records.access.resources');
    expect(lines[1]).toContain('part of the record');
  });

  it('says so when there is nothing in the log yet', async () => {
    const h = open('ClinicStaff', true);
    logRequests(h)[0].flush([], { headers: { 'X-Total-Count': '0' } });
    await h.settle();
    expect(panel(h)).not.toBeNull();
    expect(texts(h.el, '.access li')).toHaveLength(0);
    expect(h.el.querySelector('.access')!.previousElementSibling!.textContent!.trim()).not.toBe('');
  });

  it('pages: load more asks for the next page, appends, and goes away when all rows are shown', async () => {
    const h = open('ClinicStaff', true);
    logRequests(h)[0].flush(rows(1, 20), { headers: { 'X-Total-Count': '25' } });
    await h.settle();
    expect(texts(h.el, '.access li')).toHaveLength(20);
    const more = [...h.el.querySelectorAll('button')].find((b) =>
      b.textContent!.includes('expand_more'),
    );
    expect(more).toBeTruthy();
    more!.click();
    const [next] = logRequests(h);
    expect(next.request.params.get('page')).toBe('2');
    next.flush(rows(21, 5), { headers: { 'X-Total-Count': '25' } });
    await h.settle();
    expect(texts(h.el, '.access li')).toHaveLength(25);
    expect(
      [...h.el.querySelectorAll('button')].some((b) => b.textContent!.includes('expand_more')),
    ).toBe(false);
  });

  it('does not ask for the next page while one is still on the way', async () => {
    const h = open('ClinicStaff', true);
    logRequests(h)[0].flush(rows(1, 20), { headers: { 'X-Total-Count': '45' } });
    await h.settle();
    internals(h.fixture)['loadMoreAccess']();
    internals(h.fixture)['loadMoreAccess']();
    const pending = logRequests(h);
    expect(pending).toHaveLength(1);
    expect(pending[0].request.params.get('page')).toBe('2');
  });

  it('starts the log again from page 1 when the family member changes', async () => {
    const h = open('ClinicStaff', true);
    logRequests(h)[0].flush(rows(1, 20), { headers: { 'X-Total-Count': '40' } });
    await h.settle();
    internals(h.fixture)['loadMoreAccess']();
    logRequests(h)[0].flush(rows(21, 20), { headers: { 'X-Total-Count': '40' } });
    await h.settle();
    expect(texts(h.el, '.access li')).toHaveLength(40);

    internals(h.fixture)['memberId'].set('f1');
    h.fixture.detectChanges();
    const detailReq = h.backend.expectOne(
      (r) => r.method === 'GET' && r.url === `${API_ROOT}/dashboard/patients/p1`,
    );
    expect(detailReq.request.params.get('familyMemberId')).toBe('f1');
    detailReq.flush(detail);
    const [again] = logRequests(h);
    expect(again.request.params.get('page')).toBe('1');
    again.flush(rows(100, 3), { headers: { 'X-Total-Count': '3' } });
    await h.settle();
    const shown = texts(h.el, '.access li');
    expect(shown).toHaveLength(3);
    expect(shown[0]).toContain('Actor 100');
  });

  it('keeps the page working when the log cannot be loaded, and lets the admin try again', async () => {
    const h = open('ClinicStaff', true);
    logRequests(h)[0].flush({ code: 'X' }, { status: 500, statusText: 'Server Error' });
    await h.settle();
    expect(h.el.querySelector('h2')).not.toBeNull();
    expect(texts(h.el, '.access li')).toHaveLength(0);
    internals(h.fixture)['loadMoreAccess']();
    expect(logRequests(h)).toHaveLength(1);
  });

  it('shows the panel in Arabic and in English with different words', async () => {
    const en = open('ClinicStaff', true, 'en');
    logRequests(en)[0].flush(rows(1, 1), { headers: { 'X-Total-Count': '1' } });
    await en.settle();
    const enTitle = panel(en)!.textContent!.trim();
    TestBed.resetTestingModule();
    const ar = open('ClinicStaff', true, 'ar');
    logRequests(ar)[0].flush(rows(1, 1), { headers: { 'X-Total-Count': '1' } });
    await ar.settle();
    const arTitle = panel(ar)!.textContent!.trim();
    expect(arTitle).toMatch(/[\u0600-\u06FF]/);
    expect(arTitle).not.toBe(enTitle);
    expect(ar.el.querySelector('.access li')!.textContent).toMatch(/[\u0600-\u06FF]/);
  });
});

// Backend #134: writing a record entry (a note, a diagnosis, a prescription, a consent, an attachment) is the doctor's.
// Reception and the clinic admin keep the read, so the record must still open for them with nothing to press. The
// patient's medical info is the exception the API kept for staff, so its save stays.
describe('patient record: who may write an entry', () => {
  const entry = {
    id: 'r1',
    kind: 'Note',
    title: 'First visit',
    body: 'Nothing to report',
    visibleToPatient: false,
    authorUserId: 'u-test',
    authorName: 'Test User',
    createdAt: '2026-11-14T08:00:00Z',
  };

  function open(role: Role, isClinicAdmin = false) {
    const h = setupPage(PatientRecord, { role });
    TestBed.inject(AuthService).user.update((u) => ({ ...u!, isClinicAdmin }));
    h.fixture.componentRef.setInput('id', 'p1');
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/patients/p1', { ...detail, records: [entry] });
    return h;
  }

  const entriesSection = (h: ReturnType<typeof open>) =>
    h.el.querySelector('section[aria-labelledby="entries-h"]') as HTMLElement;
  const newEntryActions = (h: ReturnType<typeof open>) =>
    [...entriesSection(h).querySelectorAll('.row.between > .row-actions button')].map((b) =>
      b.textContent!.trim(),
    );
  const entryActions = (h: ReturnType<typeof open>) =>
    [...entriesSection(h).querySelectorAll('article.entry .row-actions button')].map((b) =>
      b.textContent!.trim(),
    );
  const medicalSave = (h: ReturnType<typeof open>) =>
    h.el.querySelector('form button[type="submit"]');

  it('gives a doctor the entry actions, the entry buttons and the medical save', async () => {
    const h = open('Doctor');
    await h.settle();

    expect(newEntryActions(h)).toEqual(['drawConsent form', 'addAdd entry']);
    expect(entryActions(h)).toEqual(['edit', 'delete_outline']);
    expect(medicalSave(h)).not.toBeNull();
  });

  it("keeps the pencil off another doctor's entry, which the API refuses him", async () => {
    const other = setupPage(PatientRecord, { role: 'Doctor' });
    other.fixture.componentRef.setInput('id', 'p1');
    other.fixture.detectChanges();
    answer(other.backend, 'GET', '/dashboard/patients/p1', {
      ...detail,
      records: [{ ...entry, authorUserId: 'u-other', authorName: 'Other Doctor' }],
    });
    await other.settle();

    // He may still write a new entry, just not change a colleague's.
    expect(newEntryActions(other)).toEqual(['drawConsent form', 'addAdd entry']);
    expect(entryActions(other)).toEqual([]);
    expect(other.el.textContent).toContain('First visit');
  });

  it('gives reception and the clinic admin nothing to write an entry with, and still shows the record', async () => {
    for (const isClinicAdmin of [false, true]) {
      TestBed.resetTestingModule();
      const h = open('ClinicStaff', isClinicAdmin);
      await h.settle();

      expect(entriesSection(h).querySelector('.row.between > .row-actions')).toBeNull();
      // Her own older entry is no exception: the API refuses her the edit now.
      expect(entryActions(h)).toEqual([]);
      expect(h.el.textContent).toContain('Test Patient');
      expect(h.el.textContent).toContain('First visit');
      // The medical info write stayed open to staff on the API, so its save button stays.
      expect(medicalSave(h)).not.toBeNull();
    }
  });
});

describe('patient record: the chart belongs to dental clinics', () => {
  const clinic = (isDental: boolean) => ({
    id: 'c1',
    nameAr: 'عيادة',
    nameEn: 'Clinic',
    addressAr: 'شارع',
    addressEn: 'Street',
    city: 'Cairo',
    phone: '+20221111111',
    timezone: 'Africa/Cairo',
    isActive: true,
    showPrices: true,
    isDental,
  });

  function open() {
    const h = setupPage(PatientRecord, { role: 'Doctor', lang: 'en' });
    h.fixture.componentRef.setInput('id', 'p1');
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/patients/p1', detail);
    return h;
  }
  const chart = (h: ReturnType<typeof open>) => h.el.querySelector('app-dental-chart');

  it('shows the chart when one of the clinic doctors works in a dental branch', async () => {
    const h = open();
    answer(h.backend, 'GET', '/dashboard/clinic', clinic(true));
    await h.settle();
    expect(chart(h)).not.toBeNull();
  });

  it('hides the chart in a clinic of another specialty', async () => {
    const h = open();
    answer(h.backend, 'GET', '/dashboard/clinic', clinic(false));
    await h.settle();
    expect(chart(h)).toBeNull();
  });
});
