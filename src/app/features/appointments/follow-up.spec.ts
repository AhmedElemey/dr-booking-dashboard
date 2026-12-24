import { ComponentFixture } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import en from '../../../../public/i18n/en.json';
import { API_ROOT } from '../../core/config/api-url';
import { setupPage } from '../../../testing/phase2';
import { FollowUpPicker } from '../../shared/follow-up-picker';
import { AppointmentDrawer } from './appointment-drawer';

const appointment = (extra: object = {}) => ({
  id: 'a1',
  status: 'InProgress',
  slotId: 's1',
  startsAt: '2026-11-20T08:00:00Z',
  endsAt: '2026-11-20T08:30:00Z',
  startsAtLocal: '2026-11-20T10:00:00+02:00',
  timezone: 'Africa/Cairo',
  doctor: { id: 'd1', name: 'Dr X' },
  patient: { id: 'p1', fullName: 'Ali Hassan', phone: '+201000000001' },
  service: null,
  patientNote: null,
  cancelledBy: null,
  cancelReason: null,
  followUpDays: null,
  followUpOn: null,
  ...extra,
});

async function open(features: string[], extra: object = {}) {
  const h = setupPage(AppointmentDrawer, { features, dialogResults: [true] });
  h.fixture.componentRef.setInput('appointmentId', 'a1');
  h.fixture.detectChanges();
  h.backend.expectOne(`${API_ROOT}/dashboard/appointments/a1`).flush(appointment(extra));
  await h.settle();
  return h;
}

const byText = (el: HTMLElement, text: string) =>
  [...el.querySelectorAll('button')].find((b) => b.textContent!.includes(text))!;

const picker = (fixture: ComponentFixture<unknown>) =>
  fixture.debugElement.query(By.directive(FollowUpPicker)).componentInstance as FollowUpPicker;

describe('F4.2 the follow-up picker when closing a visit', () => {
  it('posts the days the desk picked, in the same call that closes the visit', async () => {
    const h = await open(['followUpVisits']);

    byText(h.el, en.drawer.complete).click();
    h.fixture.detectChanges();

    // "1 week, 2 weeks, 1 month" are the choices the desk sees; 2 weeks is 14 days on the wire.
    picker(h.fixture).choice.setValue('14');
    byText(h.el, en.followUp.confirm).click();

    const req = h.backend.expectOne(`${API_ROOT}/dashboard/appointments/a1/complete`);
    expect(req.request.body).toEqual({ followUpDays: 14 });
    req.flush(appointment({ status: 'Completed', followUpDays: 14, followUpOn: '2026-12-04' }));
    await h.settle();
  });

  it('closes the visit with no body when the desk leaves "no follow-up" alone', async () => {
    const h = await open(['followUpVisits']);

    byText(h.el, en.drawer.complete).click();
    h.fixture.detectChanges();
    byText(h.el, en.followUp.confirm).click();

    const req = h.backend.expectOne(`${API_ROOT}/dashboard/appointments/a1/complete`);
    expect(req.request.body).toEqual({});
    req.flush(appointment({ status: 'Completed' }));
    await h.settle();
  });

  it.each([null, 0, 366, 400, 7.5])(
    'keeps the visit open and says why when the custom number is %s',
    async (days) => {
      const h = await open(['followUpVisits']);

      byText(h.el, en.drawer.complete).click();
      h.fixture.detectChanges();
      picker(h.fixture).choice.setValue('custom');
      picker(h.fixture).customDays.setValue(days);
      byText(h.el, en.followUp.confirm).click();
      await h.settle();

      h.backend.expectNone(`${API_ROOT}/dashboard/appointments/a1/complete`);
      expect(h.snackOpen).not.toHaveBeenCalled();
      expect(h.el.querySelector('mat-error')?.textContent).toContain('from 1 to 365.');
      // The step is still there to correct, with the visit as it was.
      expect(h.el.querySelector('[data-testid="follow-up-days"]')).not.toBeNull();
    },
  );

  it('posts a custom number inside the range', async () => {
    const h = await open(['followUpVisits']);

    byText(h.el, en.drawer.complete).click();
    h.fixture.detectChanges();
    picker(h.fixture).choice.setValue('custom');
    picker(h.fixture).customDays.setValue(7);
    byText(h.el, en.followUp.confirm).click();

    const req = h.backend.expectOne(`${API_ROOT}/dashboard/appointments/a1/complete`);
    expect(req.request.body).toEqual({ followUpDays: 7 });
    req.flush(appointment({ status: 'Completed', followUpDays: 7, followUpOn: '2026-11-27' }));
    await h.settle();
  });

  it('does not show the picker while the switch is off, and closes the visit the old way', async () => {
    const h = await open([]);

    byText(h.el, en.drawer.complete).click();
    await h.settle();

    // The old flow asks the confirm dialog and posts with no body; there is no picker step.
    expect(h.el.textContent).not.toContain(en.followUp.title);
    const req = h.backend.expectOne(`${API_ROOT}/dashboard/appointments/a1/complete`);
    expect(req.request.body).toEqual({});
    req.flush(appointment({ status: 'Completed' }));
    await h.settle();
  });

  it('never offers the picker on a cancelled visit', async () => {
    const h = await open(['followUpVisits'], { status: 'Cancelled' });
    const buttons = [...h.el.querySelectorAll('button')].map((b) => b.textContent ?? '');
    expect(buttons.join('|')).not.toContain(en.drawer.complete);
  });

  it('never offers the picker on a no-show visit', async () => {
    const h = await open(['followUpVisits'], { status: 'NoShow' });
    const buttons = [...h.el.querySelectorAll('button')].map((b) => b.textContent ?? '');
    expect(buttons.join('|')).not.toContain(en.drawer.complete);
  });

  it('shows the follow-up on a visit that has one', async () => {
    const h = await open(['followUpVisits'], {
      status: 'Completed',
      followUpDays: 14,
      followUpOn: '2026-12-04',
    });
    expect(h.el.textContent).toContain('Fri 4 Dec 2026');
    expect(h.el.textContent).toContain('14 days');
    expect(h.el.textContent).not.toContain('2026-12-04');
  });

  it('shows no follow-up line on a visit that has none', async () => {
    const h = await open(['followUpVisits'], { status: 'Completed' });
    expect(h.el.textContent).not.toContain(en.followUp.label);
  });
});
