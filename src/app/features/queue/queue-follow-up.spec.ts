import { By } from '@angular/platform-browser';
import { TestBed } from '@angular/core/testing';
import { MatDialogRef } from '@angular/material/dialog';
import { vi } from 'vitest';

import { provideTestTranslations } from '../../../testing/test-providers';
import { answer, flushDoctors, setupPage } from '../../../testing/phase2';
import { FollowUpPicker } from '../../shared/follow-up-picker';
import { CompleteVisitDialog } from './complete-visit-dialog';
import { Queue } from './queue';

const entry = {
  appointment: {
    id: 'a1',
    status: 'InProgress',
    slotId: 's1',
    startsAt: '2026-11-14T08:00:00Z',
    endsAt: '2026-11-14T08:30:00Z',
    timezone: 'Africa/Cairo',
    doctor: { id: 'd1', name: 'Dr X' },
    patient: { id: 'p1', fullName: 'Ali Hassan', phone: '+201000000001' },
    checkedInAt: '2026-11-14T07:50:00Z',
    startedAt: '2026-11-14T08:00:00Z',
  },
  position: 1,
};

async function finish(features: string[], dialogResult?: unknown) {
  const h = setupPage(Queue, { features, dialogResults: [dialogResult] });
  h.fixture.detectChanges();
  flushDoctors(h.backend);
  answer(h.backend, 'GET', '/dashboard/appointments/queue', [entry]);
  await h.settle();
  [...h.el.querySelectorAll('button')].find((b) => b.textContent!.includes('Complete'))!.click();
  return h;
}

describe('closing a visit from the queue (F4)', () => {
  it('asks for the follow-up and sends the days with the close', async () => {
    const h = await finish(['followUpVisits'], { followUpDays: 14 });

    expect(h.dialogOpen).toHaveBeenCalledWith(CompleteVisitDialog, expect.anything());
    const req = answer(h.backend, 'POST', '/dashboard/appointments/a1/complete', {});
    expect(req.request.body).toEqual({ followUpDays: 14 });
  });

  it('leaves the visit open when the step is cancelled', async () => {
    const h = await finish(['followUpVisits'], undefined);

    expect(h.dialogOpen).toHaveBeenCalled();
    h.backend.expectNone((r) => r.method === 'POST');
  });

  it('closes the visit in one tap while the switch is off', async () => {
    const h = await finish([]);

    expect(h.dialogOpen).not.toHaveBeenCalled();
    const req = answer(h.backend, 'POST', '/dashboard/appointments/a1/complete', {});
    expect(req.request.body).toEqual({});
  });
});

describe('the queue follow-up dialog', () => {
  function open() {
    const close = vi.fn();
    TestBed.configureTestingModule({
      imports: [CompleteVisitDialog],
      providers: [provideTestTranslations('en'), { provide: MatDialogRef, useValue: { close } }],
    });
    const fixture = TestBed.createComponent(CompleteVisitDialog);
    fixture.detectChanges();
    const picker = fixture.debugElement.query(By.directive(FollowUpPicker))
      .componentInstance as FollowUpPicker;
    const confirm = () => {
      (
        fixture.nativeElement.querySelector('[data-testid="follow-up-confirm"]') as HTMLElement
      ).click();
      fixture.detectChanges();
    };
    return { close, fixture, picker, confirm };
  }

  it('answers with no follow-up by default', () => {
    const { close, confirm } = open();
    confirm();
    expect(close).toHaveBeenCalledWith({ followUpDays: null });
  });

  it('stays open with an error on a number the API refuses, then takes a valid one', () => {
    const { close, fixture, picker, confirm } = open();
    picker.choice.setValue('custom');
    picker.customDays.setValue(400);
    confirm();
    expect(close).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('mat-error')).not.toBeNull();

    picker.customDays.setValue(45);
    confirm();
    expect(close).toHaveBeenCalledWith({ followUpDays: 45 });
  });
});
