import { answer, internals, setupPage } from '../../../testing/phase2';
import { DoctorLeaves } from './doctor-leaves';

const leave = (id: string, fromDate: string, toDate: string, isActive = true) => ({
  id,
  doctorId: 'd1',
  fromDate,
  toDate,
  reason: 'إجازة',
  isActive,
  createdByUserId: 'u1',
  createdAt: '2026-11-01T09:00:00Z',
  cancelledByUserId: isActive ? null : 'u1',
  cancelledAt: isActive ? null : '2026-11-02T09:00:00Z',
  cancelNote: null,
});

describe('DoctorLeaves', () => {
  async function open() {
    const h = setupPage(DoctorLeaves, { features: ['doctorLeave'], role: 'ClinicStaff' });
    h.fixture.componentRef.setInput('doctorId', 'd1');
    h.fixture.detectChanges();
    h.backend
      .expectOne((r) => r.method === 'GET' && r.url.endsWith('/dashboard/doctors/d1/leaves'))
      .flush([leave('l1', '2026-12-20', '2026-12-22'), leave('l2', '2026-11-01', '2026-11-02', false)]);
    await h.settle();
    return h;
  }

  it('lists the leaves newest first, cancelled ones included', async () => {
    const { el } = await open();
    const rows = Array.from(el.querySelectorAll('tbody tr'));
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('Dec');
    expect(rows[1].textContent).toContain('Nov');
  });

  it('keeps the form from submitting while it is invalid', async () => {
    const h = await open();
    internals(h.fixture)['add']();
    h.backend.expectNone((r) => r.method === 'POST');
  });

  it('adds a leave and reloads the list', async () => {
    const h = await open();
    internals(h.fixture)['form'].setValue({
      fromDate: '2026-12-28',
      toDate: '2026-12-30',
      reason: ' سفر ',
    });
    internals(h.fixture)['add']();
    const post = h.backend.expectOne((r) => r.method === 'POST');
    expect(post.request.url).toContain('/dashboard/doctors/d1/leaves');
    expect(post.request.body).toMatchObject({
      fromDate: '2026-12-28',
      toDate: '2026-12-30',
      reason: 'سفر',
    });
    post.flush(leave('l3', '2026-12-28', '2026-12-30'));
    h.backend
      .expectOne((r) => r.method === 'GET' && r.url.endsWith('/dashboard/doctors/d1/leaves'))
      .flush([leave('l3', '2026-12-28', '2026-12-30')]);
    await h.settle();
    expect(h.snackOpen).toHaveBeenCalled();
  });

  it('cancels a leave after confirmation and keeps the row', async () => {
    const h = await open();
    internals(h.fixture)['cancel'](leave('l1', '2026-12-20', '2026-12-22'));
    answer(h.backend, 'POST', '/dashboard/doctors/d1/leaves/l1/cancel', leave('l1', '2026-12-20', '2026-12-22', false));
    h.backend
      .expectOne((r) => r.method === 'GET' && r.url.endsWith('/dashboard/doctors/d1/leaves'))
      .flush([leave('l1', '2026-12-20', '2026-12-22', false)]);
    await h.settle();
    expect(h.snackOpen).toHaveBeenCalled();
  });

  it('shows the bookings inside the leave and opens one in the appointment drawer', async () => {
    const h = await open();
    internals(h.fixture)['checkConflicts'](leave('l1', '2026-12-20', '2026-12-22'));
    answer(h.backend, 'GET', '/dashboard/doctors/d1/leaves/l1/conflicts', [
      {
        id: 'a1',
        status: 'Confirmed',
        startsAt: '2026-12-20T08:00:00Z',
        endsAt: '2026-12-20T08:30:00Z',
        timezone: 'Africa/Cairo',
        patient: { id: 'p1', fullName: 'Ali', phone: '+2010' },
        doctor: { id: 'd1', name: 'Dr X' },
      },
    ]);
    await h.settle();
    const warning = h.el.querySelector('.warning-box');
    expect(warning?.textContent).toContain('Ali');
    expect(warning?.textContent).toContain('1');

    internals(h.fixture)['openAppointment'].set('a1');
    h.fixture.detectChanges();
    h.backend
      .expectOne((r) => r.method === 'GET' && r.url.endsWith('/dashboard/appointments/a1'))
      .flush({
        id: 'a1',
        status: 'Confirmed',
        slotId: 's1',
        startsAt: '2026-12-20T08:00:00Z',
        endsAt: '2026-12-20T08:30:00Z',
        timezone: 'Africa/Cairo',
        patient: { id: 'p1', fullName: 'Ali', phone: '+2010' },
        doctor: { id: 'd1', name: 'Dr X' },
      });
    await h.settle();
  });
});
