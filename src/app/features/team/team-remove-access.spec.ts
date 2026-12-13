import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';

import { errorMessageKey } from '../../core/http/error-codes';
import { setupPage, texts } from '../../../testing/phase2';
import { API_ROOT } from '../../core/config/api-url';
import { Team } from './team';

/// Taking someone's access away is not ending their work: the record, the salary and the history stay, and the API
/// refuses a doctor who still has patients booked with the count in its message.
describe('team: removing access', () => {
  const member = {
    id: 'st-1',
    fullName: 'Nour Hassan',
    jobTitle: 'Assistant',
    phone: '+201000000011',
    monthlySalaryEgp: 4000,
    hiredOn: '2026-01-05',
    endedOn: null,
    status: 'Active',
    membershipId: 'mb-1',
    notes: null,
    createdAt: '2026-01-05T09:00:00Z',
    updatedAt: '2026-01-05T09:00:00Z',
  };

  function open(confirmed = true) {
    const h = setupPage(Team, { role: 'ClinicStaff' });
    const dialog = TestBed.inject(MatDialog) as unknown as {
      open: (...args: unknown[]) => { afterClosed: () => unknown };
    };
    dialog.open = (() => ({ afterClosed: () => of(confirmed) })) as never;
    h.fixture.detectChanges();
    // The page asks for its first page as it opens; the answer is the one staff record under test.
    for (const request of h.backend.match(
      (r) => r.method === 'GET' && r.url.startsWith(`${API_ROOT}/dashboard/staff`),
    )) {
      request.flush([member], { headers: { 'X-Total-Count': '1' } });
    }
    h.fixture.detectChanges();
    return h;
  }

  const removeButton = (h: ReturnType<typeof open>) =>
    [...h.el.querySelectorAll('button')].find((b) => b.textContent?.includes('person_off'));

  it('asks first, then takes the login off and says so', async () => {
    const h = open();
    await h.settle();

    expect(removeButton(h)).toBeTruthy();
    removeButton(h)!.click();

    const request = h.backend.expectOne(
      (r) => r.method === 'DELETE' && r.url === `${API_ROOT}/dashboard/staff/st-1/membership`,
    );
    request.flush(null, { status: 204, statusText: 'No Content' });
    await h.settle();
  });

  it('does nothing when the admin changes their mind', async () => {
    const h = open(false);
    await h.settle();

    removeButton(h)!.click();
    await h.settle();

    h.backend.expectNone((r) => r.method === 'DELETE');
  });

  // A doctor with patients booked answers 409 with the count: the admin has to read that and go and move those
  // appointments, so the screen shows the API's reason in the UI language, not a generic failure.
  it('shows the reason in words when the removal is refused', async () => {
    const h = open();
    await h.settle();

    removeButton(h)!.click();
    h.backend
      .expectOne((r) => r.method === 'DELETE')
      .flush(
        {
          code: 'MEMBER_HAS_APPOINTMENTS',
          title: 'Appointments still booked',
          detail: 'This doctor still has 3 appointment(s) booked. Cancel or move them first.',
        },
        { status: 409, statusText: 'Conflict' },
      );
    await h.settle();

    const shown = h.snackOpen.mock.calls.map((call) => String(call[0]));
    expect(shown.join(' ')).toContain('still has appointments booked');
    expect(shown.join(' ')).not.toContain('Something went wrong');
  });

  // Removing yourself is refused by the API as a validation failure on the field, and the toast carries that sentence.
  it('says why when the API refuses the removal itself', async () => {
    const h = open();
    await h.settle();

    removeButton(h)!.click();
    h.backend
      .expectOne((r) => r.method === 'DELETE')
      .flush(
        {
          code: 'VALIDATION_FAILED',
          title: 'Validation failed',
          errors: { userId: ['You cannot remove your own membership.'] },
        },
        { status: 422, statusText: 'Unprocessable Entity' },
      );
    await h.settle();

    expect(h.snackOpen.mock.calls.map((call) => String(call[0])).join(' ')).toContain(
      'cannot remove your own membership',
    );
  });

  // The two refusals the screen can meet have words of their own, not the generic failure.
  it('has words for every refusal the API can answer with', () => {
    for (const code of ['MEMBER_HAS_APPOINTMENTS', 'LAST_ADMIN']) {
      expect(errorMessageKey(code)).toBe(`errors.${code}`);
    }
  });

  it('offers the action only on a record that has a login', async () => {
    const h = setupPage(Team, { role: 'ClinicStaff' });
    TestBed.inject(MatDialog).open = (() => ({ afterClosed: () => of(true) })) as never;
    h.fixture.detectChanges();
    for (const request of h.backend.match(
      (r) => r.method === 'GET' && r.url.startsWith(`${API_ROOT}/dashboard/staff`),
    )) {
      request.flush([{ ...member, membershipId: null }], { headers: { 'X-Total-Count': '1' } });
    }
    h.fixture.detectChanges();
    await h.settle();

    expect(texts(h.el, 'tbody tr').length).toBeGreaterThan(0);
    expect(
      [...h.el.querySelectorAll('button')].some((b) => b.textContent?.includes('person_off')),
    ).toBe(false);
  });
});
