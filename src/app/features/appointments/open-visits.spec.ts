import { flushDoctors, pendingGet, setupPage } from '../../../testing/phase2';
import { OpenVisit } from '../../core/api/phase2.models';
import { Agenda } from './agenda';

/**
 * The card at the top of the agenda (backend #288): the visits the clinic never closed, for reception and the clinic
 * admin. A plain doctor is refused by the API, so his agenda must not even ask, and an empty list draws no card
 * (Ahmed, Dec 22, 2026).
 */
describe('open visits on the agenda', () => {
  const visit = (over: Partial<OpenVisit> = {}): OpenVisit => ({
    id: 'v1',
    doctorId: 'd1',
    doctorName: 'Dr. Sara',
    patientUserId: 'p1',
    patientName: 'Hoda Ali',
    patientPhone: '+201000000009',
    startsAt: '2026-11-10T07:00:00Z',
    status: 'CheckedIn',
    serviceId: null,
    serviceName: null,
    ...over,
  });

  async function open(options: Parameters<typeof setupPage>[1] = { role: 'ClinicStaff' }) {
    const h = setupPage(Agenda, options);
    h.fixture.detectChanges();
    // The agenda's first reads ride a timer, so they are only in flight after one turn.
    await new Promise((r) => setTimeout(r, 0));
    h.fixture.detectChanges();
    flushDoctors(h.backend);
    pendingGet(h.backend, '/dashboard/appointments/deletion-notices').flush([]);
    return h;
  }

  it('keeps a real space before every dot and before the status chip (D4)', async () => {
    const h = await open();
    pendingGet(h.backend, '/dashboard/visits/open').flush([visit()]);
    pendingGet(h.backend, '/dashboard/appointments').flush({
      items: [],
      page: 1,
      pageSize: 100,
      totalCount: 0,
    });
    await h.settle();

    const row = h.el.querySelector('.open-visits li')!.textContent!;
    // The dot never sits against the phone or the name beside it, and the chip keeps its own space.
    expect(row).not.toMatch(/\S·/);
    expect(row).not.toMatch(/·\S/);
    expect(row).toMatch(/Dr\. Sara\s+\S/);
  });

  it('lists a visit that was left open and opens it in the drawer', async () => {
    const h = await open();
    pendingGet(h.backend, '/dashboard/visits/open').flush([
      visit(),
      visit({ id: 'v2', patientName: 'Omar Hassan', status: 'InProgress', doctorName: 'Dr. Amr' }),
    ]);
    pendingGet(h.backend, '/dashboard/appointments').flush({
      items: [],
      page: 1,
      pageSize: 100,
      totalCount: 0,
    });
    await h.settle();

    const card = h.el.querySelector('.open-visits')!;
    expect(card.textContent).toContain('Open visits from earlier days');
    expect(card.textContent).toContain('Hoda Ali');
    expect(card.textContent).toContain('Omar Hassan');
    expect(card.textContent).toContain('Dr. Amr');

    // Pressing one opens the visit, which is how reception closes it or records a no-show.
    (card.querySelectorAll('button')[0] as HTMLButtonElement).click();
    h.fixture.detectChanges();
    expect((h.fixture.componentInstance as unknown as { selectedId: () => string | null }).selectedId()).toBe('v1');
  });

  it('names the family member the visit was for, not the account it is booked under', async () => {
    const h = await open();
    pendingGet(h.backend, '/dashboard/visits/open').flush([
      visit({
        id: 'v1',
        patientName: 'Ahmed Elelemy',
        familyMember: { id: 'fm-1', fullName: 'Sara Elelemy', relation: 'Child' },
      }),
      visit({ id: 'v2', patientName: 'Omar Hassan', familyMember: null }),
    ]);
    pendingGet(h.backend, '/dashboard/appointments').flush({
      items: [],
      page: 1,
      pageSize: 100,
      totalCount: 0,
    });
    await h.settle();

    const rows = [...h.el.querySelectorAll('.open-visits li')].map((li) =>
      li.textContent!.replace(/\s+/g, ' ').trim(),
    );
    expect(rows[0]).toContain('Sara Elelemy');
    expect(rows[0]).not.toContain('Ahmed Elelemy');
    // The relation rides beside the name, in the dashboard's own words for it.
    expect(rows[0]).toContain('Child');
    // A visit the patient booked for himself still reads his own name.
    expect(rows[1]).toContain('Omar Hassan');
  });

  it('draws no card when nothing was left open', async () => {
    const h = await open();
    pendingGet(h.backend, '/dashboard/visits/open').flush([]);
    pendingGet(h.backend, '/dashboard/appointments').flush({
      items: [],
      page: 1,
      pageSize: 100,
      totalCount: 0,
    });
    await h.settle();
    expect(h.el.querySelector('.open-visits')).toBeNull();
  });

  it('does not ask for the list on a plain doctor’s agenda', async () => {
    const h = await open({ role: 'Doctor', isClinicAdmin: false, doctorId: 'd1' });
    pendingGet(h.backend, '/dashboard/appointments').flush({
      items: [],
      page: 1,
      pageSize: 100,
      totalCount: 0,
    });
    await h.settle();
    h.backend.expectNone((r) => r.url.endsWith('/dashboard/visits/open'));
    expect(h.el.querySelector('.open-visits')).toBeNull();
  });

  it('does ask for it on a doctor who owns the clinic', async () => {
    const h = await open({ role: 'Doctor', isClinicAdmin: true, doctorId: 'd1' });
    pendingGet(h.backend, '/dashboard/visits/open').flush([visit()]);
    pendingGet(h.backend, '/dashboard/appointments').flush({
      items: [],
      page: 1,
      pageSize: 100,
      totalCount: 0,
    });
    await h.settle();
    expect(h.el.querySelector('.open-visits')).not.toBeNull();
  });
});
