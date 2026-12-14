import en from '../../../../public/i18n/en.json';
import { answer, setupPage } from '../../../testing/phase2';
import { DashboardAppointment, Role } from '../../core/api/models';
import { AppointmentDrawer } from './appointment-drawer';

/**
 * D-03: a doctor could not check a patient in or start the visit from the appointment dialog; only
 * the clinic had those two steps, on the queue screen. The clock here is fixed at 10:00 clinic time
 * on 14 November 2026.
 */
describe('AppointmentDrawer doctor check-in and start', () => {
  const appointment = (over: Partial<DashboardAppointment> = {}): DashboardAppointment => ({
    id: 'a1',
    status: 'Confirmed',
    slotId: 's1',
    startsAt: '2026-11-14T06:00:00Z', // 08:00 in Cairo, today
    endsAt: '2026-11-14T06:30:00Z',
    timezone: 'Africa/Cairo',
    doctor: { id: 'd1', name: 'Dr. Sara' },
    patient: { id: 'p1', fullName: 'Ahmed', phone: '+201001234567' },
    service: null,
    ...over,
  });

  async function open(role: Role, features: string[], over: Partial<DashboardAppointment> = {}) {
    const h = setupPage(AppointmentDrawer, { role, features });
    h.fixture.componentRef.setInput('appointmentId', 'a1');
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/appointments/a1', appointment(over));
    await h.settle();
    const button = (label: string) =>
      [...h.el.querySelectorAll<HTMLButtonElement>('.actions button')].find((b) =>
        b.textContent!.includes(label),
      );
    return { ...h, button };
  }

  it('lets the doctor check the patient in, then start the visit', async () => {
    const h = await open('Doctor', ['liveQueue']);

    const checkIn = h.button(en.queue.checkIn);
    expect(checkIn).toBeTruthy();
    // The doctor's own actions are untouched: the dialog still offers the rest of them.
    expect(h.button(en.drawer.reschedule)).toBeTruthy();
    expect(h.button(en.drawer.complete)).toBeTruthy();

    checkIn!.click();
    h.fixture.detectChanges();
    answer(h.backend, 'POST', '/dashboard/appointments/a1/check-in', appointment());
    answer(h.backend, 'GET', '/dashboard/appointments/a1', appointment({ status: 'CheckedIn' }));
    await h.settle();

    const start = h.button(en.queue.start);
    expect(start).toBeTruthy();
    expect(h.button(en.queue.checkIn)).toBeUndefined();

    start!.click();
    h.fixture.detectChanges();
    const req = h.backend.expectOne(
      (r) => r.method === 'POST' && r.url.endsWith('/dashboard/appointments/a1/start'),
    );
    req.flush(appointment({ status: 'InProgress' }));
    answer(h.backend, 'GET', '/dashboard/appointments/a1', appointment({ status: 'InProgress' }));
    await h.settle();

    expect(h.button(en.queue.start)).toBeUndefined();
    expect(h.button(en.drawer.complete)).toBeTruthy();
  });

  it('offers no check-in before the day of the visit', async () => {
    const h = await open('Doctor', ['liveQueue'], {
      startsAt: '2026-11-16T06:00:00Z',
      endsAt: '2026-11-16T06:30:00Z',
    });

    expect(h.button(en.queue.checkIn)).toBeUndefined();
    expect(h.button(en.drawer.reschedule)).toBeTruthy();
  });

  it('offers start only once the patient is checked in', async () => {
    const h = await open('Doctor', ['liveQueue']);

    expect(h.button(en.queue.start)).toBeUndefined();
    expect(h.button(en.queue.checkIn)).toBeTruthy();
  });

  it('leaves the two steps to the queue for clinic staff', async () => {
    const h = await open('ClinicStaff', ['liveQueue']);

    expect(h.button(en.queue.checkIn)).toBeUndefined();
    expect(h.button(en.queue.start)).toBeUndefined();
    expect(h.button(en.drawer.complete)).toBeTruthy();
  });

  it('shows neither step while liveQueue is switched off', async () => {
    const h = await open('Doctor', []);

    expect(h.button(en.queue.checkIn)).toBeUndefined();
    expect(h.button(en.queue.start)).toBeUndefined();
  });
});
