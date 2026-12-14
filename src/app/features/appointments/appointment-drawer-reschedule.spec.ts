import en from '../../../../public/i18n/en.json';
import { answer, setupPage, texts } from '../../../testing/phase2';
import { DashboardAppointment } from '../../core/api/models';
import { AppointmentDrawer } from './appointment-drawer';

/**
 * D-08: the reschedule picker listed the slots that had already gone today (10:30 and 12:00 at
 * 17:02), and picking one failed with "this slot's time has passed". The clock here is fixed at
 * 10:00 clinic time on 14 November 2026, and the visit itself started at 08:00 that morning.
 */
describe('AppointmentDrawer reschedule slots', () => {
  const appointment = (): DashboardAppointment => ({
    id: 'a1',
    status: 'Confirmed',
    slotId: 's1',
    startsAt: '2026-11-14T06:00:00Z', // 08:00 in Cairo, already started
    endsAt: '2026-11-14T06:30:00Z',
    timezone: 'Africa/Cairo',
    doctor: { id: 'd1', name: 'Dr. Sara' },
    patient: { id: 'p1', fullName: 'Ahmed', phone: '+201001234567' },
    service: null,
  });

  const slot = (id: string, startsAt: string, endsAt: string) => ({
    id,
    startsAt,
    endsAt,
    status: 'Open',
  });

  async function openReschedule(slots: object[]) {
    const h = setupPage(AppointmentDrawer, { role: 'ClinicStaff' });
    h.fixture.componentRef.setInput('appointmentId', 'a1');
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/appointments/a1', appointment());
    await h.settle();

    [...h.el.querySelectorAll<HTMLButtonElement>('.actions button')]
      .find((b) => b.textContent!.includes(en.drawer.reschedule))!
      .click();
    h.fixture.detectChanges();

    h.backend.expectOne((r) => r.url.includes('/dashboard/doctors/d1/slots')).flush(slots);
    await h.settle();
    return h;
  }

  it('offers only the slots that are still ahead, not the ones that have gone today', async () => {
    const h = await openReschedule([
      // 09:00 and 09:30 in Cairo: both already gone at 10:00.
      slot('s-past-1', '2026-11-14T07:00:00Z', '2026-11-14T07:30:00Z'),
      slot('s-past-2', '2026-11-14T07:30:00Z', '2026-11-14T08:00:00Z'),
      // 11:00 the next morning: still bookable.
      slot('s-next', '2026-11-15T09:00:00Z', '2026-11-15T09:30:00Z'),
    ]);

    expect(texts(h.el, '.times button')).toEqual(['11:00']);
    expect(h.el.textContent).not.toContain('09:00');
    expect(h.el.textContent).not.toContain('09:30');
    // Only the day that still has a slot keeps a tab.
    expect(texts(h.el, '.days .day')).toHaveLength(1);
  });

  it('keeps a later slot on the same day and drops the morning that has gone', async () => {
    const h = await openReschedule([
      slot('s-morning', '2026-11-14T06:30:00Z', '2026-11-14T07:00:00Z'), // 08:30 Cairo, gone
      slot('s-evening', '2026-11-14T15:00:00Z', '2026-11-14T15:30:00Z'), // 17:00 Cairo
    ]);

    expect(texts(h.el, '.times button')).toEqual(['17:00']);
  });

  it('says there is nothing to move to when every open slot has gone', async () => {
    const h = await openReschedule([
      slot('s-past-1', '2026-11-14T06:00:00Z', '2026-11-14T06:30:00Z'),
      slot('s-past-2', '2026-11-14T06:30:00Z', '2026-11-14T07:00:00Z'),
    ]);

    expect(h.el.querySelector('.times')).toBeNull();
    expect(h.el.textContent).toContain(en.slotPicker.none);
  });
});
