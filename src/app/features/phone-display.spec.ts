import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';
import { of } from 'rxjs';

import { answer, flushDoctors, internals, pendingGet, setupPage } from '../../testing/phase2';
import { AdminUser, Clinic } from '../core/api/models';
import { MessagesApi } from '../core/api/messages.api';
import { OutboundMessage } from '../core/api/phase2.models';
import { AuthService } from '../core/auth/auth.service';
import { API_ROOT } from '../core/config/api-url';
import { AdminClinics } from './admin/admin-clinics';
import { Account } from './auth/account';
import { Holidays } from './holidays/holidays';
import { Messages } from './messages/messages';
import { PatientRecord } from './patients/patient-record';
import { Patients } from './patients/patients';
import { Queue } from './queue/queue';
import { RecallPreviewDialog } from './recall/recall';
import { Team } from './team/team';
import { WaitingList } from './waiting-list/waiting-list';

/**
 * A phone number is written one way in the dashboard wherever it appears: the +20 form, in a run of its own that keeps
 * its direction inside an Arabic page. The desk types a number locally (`01012345678`) and the API stores and returns
 * `+201012345678`, so the screens have to agree on the value as well as the direction. Every screen that shows a
 * number is checked here, so a new one that forgets is a failing test rather than a number that reads backwards.
 */
const TYPED = '01012345678';
const SHOWN = '+201012345678';
/** Finds a whole number in a line of text, so `+201012345678` is not read as a bare `01012345678`. */
const PHONE_IN_TEXT = /\+?201012345678|01012345678/g;

/** The element that shows the number, which must be the +20 form and carry its own direction. */
function expectPhone(node: HTMLElement | null, where: string): void {
  expect(node, `no phone element on ${where}`).not.toBeNull();
  expect(node!.textContent!.replace(/\s+/g, ' ').trim()).toBe(SHOWN);
  expect(node!.classList, `${where} does not isolate the number`).toContain('ltr-text');
}

describe('phone numbers across the dashboard', () => {
  it('patients list', async () => {
    const h = setupPage(Patients, { role: 'ClinicStaff' });
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/patients', [
      {
        id: 'p1',
        fullName: 'Ahmed Mostafa',
        phone: TYPED,
        lastVisitAt: null,
        appointmentsCount: 0,
        noShowCount: 0,
      },
    ]);
    await h.settle();
    await h.settle();
    expectPhone(h.el.querySelector<HTMLElement>('td[data-label="Phone"] span'), 'the patients list');
  });

  it('waiting list', async () => {
    const h = setupPage(WaitingList);
    h.fixture.detectChanges();
    flushDoctors(h.backend);
    pendingGet(h.backend, '/dashboard/waiting-list').flush([
      {
        id: 'w1',
        patient: { id: 'p', fullName: 'Ali', phone: TYPED },
        doctor: { id: 'd', name: 'Dr X' },
        date: '2026-11-20',
        status: 'Waiting',
        createdAt: '2026-11-10T10:00:00Z',
      },
    ]);
    await h.settle();
    expectPhone(h.el.querySelector<HTMLElement>('td[data-label="Phone"] span'), 'the waiting list');
  });

  it('today queue', async () => {
    const h = setupPage(Queue);
    h.fixture.detectChanges();
    flushDoctors(h.backend);
    pendingGet(h.backend, '/dashboard/appointments/queue').flush([
      {
        position: 1,
        appointment: {
          id: 'a1',
          status: 'CheckedIn',
          slotId: 's-a1',
          startsAt: '2026-11-14T10:00:00Z',
          endsAt: '2026-11-14T10:30:00Z',
          timezone: 'Africa/Cairo',
          doctor: { id: 'd1', name: 'Dr. Amr Hassan' },
          patient: { id: 'pt-a1', fullName: 'Mona', phone: TYPED },
          checkedInAt: '2026-11-14T09:50:00Z',
          startedAt: null,
        },
      },
    ]);
    await h.settle();
    expectPhone(h.el.querySelector<HTMLElement>('td[data-label="Phone"] span'), 'the queue');
  });

  it('team list', async () => {
    const h = setupPage(Team, { role: 'ClinicStaff' });
    h.fixture.detectChanges();
    h.backend
      .match((r) => r.method === 'GET' && r.url.startsWith(`${API_ROOT}/dashboard/staff`))
      .forEach((r) =>
        r.flush(
          [
            {
              id: 'st-1',
              fullName: 'Nour Hassan',
              jobTitle: 'Assistant',
              phone: TYPED,
              monthlySalaryEgp: 4000,
              hiredOn: '2026-01-05',
              endedOn: null,
              status: 'Active',
              membershipId: 'mb-1',
              notes: null,
              createdAt: '2026-01-05T09:00:00Z',
              updatedAt: '2026-01-05T09:00:00Z',
            },
          ],
          { headers: { 'X-Total-Count': '1' } },
        ),
      );
    await h.settle();
    expectPhone(h.el.querySelector<HTMLElement>('td[data-label="Phone"] span'), 'the team list');
  });

  it('messages log', async () => {
    const message: OutboundMessage = {
      id: 'm1',
      channel: 'Sms',
      to: TYPED,
      kind: 'appointment.received',
      body: 'Your booking was received',
      status: 'Sent',
      createdAt: '2026-11-14T09:30:00Z',
    };
    const h = setupPage(Messages, {
      providers: [
        {
          provide: MessagesApi,
          useValue: {
            list: () => of({ items: [message], totalCount: 1, page: 1, pageSize: 20 }),
          },
        },
      ],
    });
    await h.settle();
    expectPhone(h.el.querySelector<HTMLElement>('td[data-label="To"] span'), 'the messages log');
  });

  it('the signed-in account', async () => {
    const h = setupPage(Account, { role: 'ClinicStaff' });
    TestBed.inject(AuthService).user.update((u) => ({ ...u!, phone: TYPED }));
    await h.settle();
    expectPhone(h.el.querySelector<HTMLElement>('dd span.ltr-text'), 'the account page');
  });

  it('the appointments booked on a new holiday', async () => {
    const h = setupPage(Holidays, { role: 'ClinicStaff' });
    h.fixture.detectChanges();
    h.backend.expectOne((r) => r.url.endsWith('/dashboard/holidays')).flush([]);
    await h.settle();

    internals(h.fixture)['form'].setValue({ date: '2026-12-30', nameAr: 'ا', nameEn: 'A' });
    internals(h.fixture)['add']();
    answer(h.backend, 'POST', '/dashboard/holidays', {
      id: 'h3',
      clinicId: 'c1',
      date: '2026-12-30',
      nameAr: 'ا',
      nameEn: 'A',
      source: 'Manual',
    });
    h.backend.expectOne((r) => r.method === 'GET' && r.url.endsWith('/dashboard/holidays')).flush([]);
    answer(h.backend, 'GET', '/dashboard/holidays/h3/conflicts', [
      {
        id: 'a1',
        startsAt: '2026-12-30T08:00:00Z',
        timezone: 'Africa/Cairo',
        // A patient the clinic never saved a name for: the row falls back to the number.
        patient: { fullName: null, phone: TYPED },
        doctor: { name: 'Dr X' },
      },
    ]);
    await h.settle();

    const item = h.el.querySelector<HTMLElement>('.warning-box li');
    // The +20 form contains the typed digits, so compare whole numbers rather than substrings.
    expect(item!.textContent!.match(PHONE_IN_TEXT)).toEqual([SHOWN]);
    const phone = [...item!.querySelectorAll<HTMLElement>('.ltr-text')].pop();
    expect(phone!.textContent!.trim()).toBe(SHOWN);
  });

  it('the clinics and accounts a platform admin creates', async () => {
    const clinic: Clinic = {
      id: 'c1',
      nameAr: 'عيادة',
      nameEn: 'Clinic',
      addressAr: '',
      addressEn: '',
      city: 'Cairo',
      phone: TYPED,
      timezone: 'Africa/Cairo',
      isActive: true,
      showPrices: true,
    };
    const created: AdminUser = {
      id: 'u9',
      phone: TYPED,
      fullName: 'New Staff',
      role: 'ClinicStaff',
      isActive: true,
    };
    const h = setupPage(AdminClinics, {
      role: 'ClinicStaff',
      isClinicAdmin: true,
      dialogResults: [created],
    });
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/admin/clinics', {
      items: [clinic],
      page: 1,
      pageSize: 20,
      totalCount: 1,
    });
    await h.settle();

    expectPhone(h.el.querySelector<HTMLElement>('tbody tr td:nth-child(3) span'), 'the clinics list');

    internals(h.fixture)['addUser'](clinic);
    h.fixture.detectChanges();
    expectPhone(h.el.querySelector<HTMLElement>('.users li .ltr-text'), 'the created accounts list');
  });

  it('a patient record with no name', async () => {
    const h = setupPage(PatientRecord, { role: 'ClinicStaff', isClinicAdmin: false });
    h.fixture.componentRef.setInput('id', 'p1');
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/patients/p1', {
      patient: { id: 'p1', fullName: null, phone: TYPED },
      noShowCount: 0,
      familyMembers: [],
      medicalInfo: null,
      appointments: [],
      records: [],
    });
    await h.settle();

    const heading = h.el.querySelector('h1')!;
    // The name is gone from the heading and only the number is left, in the +20 form, in both places it shows.
    expect([...new Set(heading.textContent!.match(PHONE_IN_TEXT) ?? [])]).toEqual([SHOWN]);
    expectPhone(h.el.querySelector<HTMLElement>('h1 span.ltr-text'), 'the patient record heading');
  });

  it('the audience sample of a recall campaign', async () => {
    const h = setupPage(RecallPreviewDialog, {
      providers: [{ provide: MAT_DIALOG_DATA, useValue: { id: 'c1', name: 'Campaign' } }],
    });
    h.fixture.detectChanges();
    h.backend
      .expectOne(
        (r) => r.method === 'POST' && r.url === `${API_ROOT}/dashboard/recall-campaigns/c1/preview`,
      )
      .flush({ audienceCount: 3, sample: [{ name: 'Ali', phone: TYPED, lastVisitAt: null }] });
    await h.settle();
    expectPhone(h.el.querySelector<HTMLElement>('td[data-label="Phone"] span'), 'the recall sample');
  });
});
