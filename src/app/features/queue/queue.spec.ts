import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { provideFixedClock, provideTestTranslations } from '../../../testing/test-providers';
import { API_ROOT } from '../../core/config/api-url';
import { QUEUE_REFRESH_MS, Queue } from './queue';

const entry = (
  id: string,
  status: string,
  position: number,
  patient = 'Mona',
  doctorId = 'd1',
) => ({
  appointment: {
    id,
    status,
    slotId: `slot-${id}`,
    startsAt: '2026-11-24T10:00:00Z',
    endsAt: '2026-11-24T10:30:00Z',
    timezone: 'Africa/Cairo',
    doctor: { id: doctorId, name: 'Dr. Amr Hassan' },
    patient: { id: `pt-${id}`, fullName: patient, phone: '+201000000021' },
    checkedInAt: status === 'Confirmed' ? null : '2026-11-24T09:50:00Z',
    startedAt: status === 'InProgress' ? '2026-11-24T09:55:00Z' : null,
  },
  position,
});

describe('Queue', () => {
  const setup = async () => {
    TestBed.configureTestingModule({
      imports: [Queue],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTestTranslations('en'),
        provideFixedClock('2026-11-24T12:00:00'),
      ],
    });
    const backend = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Queue);
    fixture.detectChanges();
    backend.expectOne(`${API_ROOT}/dashboard/doctors`).flush([]);
    const req = backend.expectOne(`${API_ROOT}/dashboard/appointments/queue`);
    return { backend, fixture, req };
  };

  it("lists today's queue with positions and status chips", async () => {
    const { backend, fixture, req } = await setup();
    req.flush([entry('a1', 'InProgress', 1, 'Ali'), entry('a2', 'CheckedIn', 2, 'Mona')]);
    await fixture.whenStable();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Ali');
    expect(text).toContain('Mona');
    expect(text).toContain('With the doctor');
    expect(text).toContain('Checked in');
    backend.verify();
  });

  it('checks a patient in and reloads the queue', async () => {
    const { backend, fixture, req } = await setup();
    req.flush([entry('a1', 'Confirmed', 1)]);
    await fixture.whenStable();
    fixture.detectChanges();

    const button: HTMLButtonElement = fixture.nativeElement.querySelector('tbody button');
    expect(button.textContent).toContain('Check in');
    button.click();
    await fixture.whenStable();

    const action = backend.expectOne(`${API_ROOT}/dashboard/appointments/a1/check-in`);
    expect(action.request.method).toBe('POST');
    action.flush({ ...entry('a1', 'CheckedIn', 1).appointment, status: 'CheckedIn' });
    backend.expectOne(`${API_ROOT}/dashboard/appointments/queue`).flush([]);
    await fixture.whenStable();
    backend.verify();
  });

  it('starts a checked-in visit and completes a visit with the doctor', async () => {
    const { backend, fixture, req } = await setup();
    req.flush([entry('a1', 'CheckedIn', 1)]);
    await fixture.whenStable();
    fixture.detectChanges();

    const startButton: HTMLButtonElement = fixture.nativeElement.querySelector('tbody button');
    expect(startButton.textContent).toContain('Start');
    startButton.click();
    await fixture.whenStable();
    backend
      .expectOne(`${API_ROOT}/dashboard/appointments/a1/start`)
      .flush(entry('a1', 'InProgress', 1).appointment);
    backend
      .expectOne(`${API_ROOT}/dashboard/appointments/queue`)
      .flush([entry('a1', 'InProgress', 1)]);
    await fixture.whenStable();
    fixture.detectChanges();

    const completeButton: HTMLButtonElement = fixture.nativeElement.querySelector('tbody button');
    expect(completeButton.textContent).toContain('Complete');
    completeButton.click();
    await fixture.whenStable();
    backend
      .expectOne(`${API_ROOT}/dashboard/appointments/a1/complete`)
      .flush({ ...entry('a1', 'Completed', 1).appointment, status: 'Completed' });
    backend.expectOne(`${API_ROOT}/dashboard/appointments/queue`).flush([]);
    await fixture.whenStable();
    backend.verify();
  });

  it('marks a checked-in patient as did not attend', async () => {
    const { backend, fixture, req } = await setup();
    req.flush([entry('a1', 'CheckedIn', 1)]);
    await fixture.whenStable();
    fixture.detectChanges();

    const buttons: HTMLButtonElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('tbody button'),
    );
    const noShow = buttons.find((b) => b.textContent?.includes("Didn't attend"));
    expect(noShow).toBeTruthy();
    noShow?.click();
    await fixture.whenStable();

    const action = backend.expectOne(`${API_ROOT}/dashboard/appointments/a1/no-show`);
    expect(action.request.method).toBe('POST');
    action.flush({ ...entry('a1', 'NoShow', 1).appointment, status: 'NoShow' });
    backend.expectOne(`${API_ROOT}/dashboard/appointments/queue`).flush([]);
    await fixture.whenStable();
    backend.verify();
  });

  it('has no did-not-attend button for a visit with the doctor', async () => {
    const { backend, fixture, req } = await setup();
    req.flush([entry('a1', 'InProgress', 1)]);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).not.toContain("Didn't attend");
    backend.verify();
  });

  it('reloads the queue every 30 seconds without the refresh button', async () => {
    vi.useFakeTimers();
    try {
      const { backend, fixture, req } = await setup();
      req.flush([entry('a1', 'Confirmed', 1)]);

      await vi.advanceTimersByTimeAsync(QUEUE_REFRESH_MS);
      backend
        .expectOne(`${API_ROOT}/dashboard/appointments/queue`)
        .flush([entry('a1', 'Confirmed', 1), entry('a2', 'CheckedIn', 2, 'Sara')]);
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();

      expect(fixture.nativeElement.textContent).toContain('Sara');
      backend.verify();
    } finally {
      vi.useRealTimers();
    }
  });

  // QA: a patient's name is any length, and the queue is read at a glance. A name that wrapped down the row pushed
  // the rest of the queue off the screen, so the name takes one line with an ellipsis and keeps the whole name in
  // its tooltip.
  it('keeps a very long patient name on one line, with the full name in the tooltip', async () => {
    const longName =
      'Mohamed Abdelrahman El-Sayed Ibrahim Mostafa Hassan Ali Abdelaziz El-Sharkawy Ibrahim';
    const { fixture, req } = await setup();
    req.flush([entry('a1', 'CheckedIn', 1, longName)]);
    await fixture.whenStable();
    fixture.detectChanges();

    const name = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(
      'td[data-label="Patient"] .name',
    )!;
    expect(name.textContent!.trim()).toBe(longName);
    expect(name.getAttribute('title')).toBe(longName);
    expect(name.classList).toContain('name');
    // The test DOM does not lay out or apply the component's stylesheet, so the rule that caps the name is what is
    // asserted here; the browser check on the build measures the row height with a long name.
    const styles = (Queue as unknown as { ɵcmp: { styles: string[] } }).ɵcmp.styles.join('\n');
    expect(styles).toContain('.name');
    expect(styles).toContain('text-overflow: ellipsis');
    expect(styles).toContain('white-space: nowrap');
  });

  // QA: at 1280 with the sidebar open, the row actions sat behind the table's sideways scroll - the desk's next move
  // hidden. The cell is pinned to the inline end, the doctor's name cannot grow the table, and below 1400px the
  // buttons shrink to their icon with the word kept as the tooltip and the accessible name. The test DOM does not
  // lay out, so the rules and the wiring are asserted here; the browser measurement is in the PR description.
  it('keeps the row actions out of the table scroll, pinned at the inline end', async () => {
    const { fixture, req } = await setup();
    req.flush([entry('a1', 'CheckedIn', 1, 'Mona')]);
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const cell = el.querySelector<HTMLElement>('td.actions-cell')!;
    expect(cell).not.toBeNull();
    const buttons = [...cell.querySelectorAll('button')];
    expect(buttons.length).toBeGreaterThan(0);
    for (const button of buttons) {
      // The icon-only layout drops the word, so the button keeps it as its tooltip and its accessible name.
      const label = button.getAttribute('aria-label');
      expect(label).toBeTruthy();
      expect(button.getAttribute('title')).toBe(label);
      expect(button.querySelector('.label')).not.toBeNull();
    }
    // The heading of that column is pinned with it.
    expect(el.querySelector('th.actions-cell')).not.toBeNull();
    // The doctor's name is capped rather than allowed to widen the table, and the whole name stays in the tooltip.
    const doctor = el.querySelector<HTMLElement>('td.doctor span')!;
    expect(doctor.getAttribute('title')).toBe('Dr. Amr Hassan');
    // The times keep their whole value: the checked-in column is the one the pinned cell used to sit on.
    expect(el.querySelector('td.checked-in')!.textContent!.trim()).toMatch(/^\d{2}:\d{2}$/);
    expect(el.querySelector('td.time')!.textContent!.trim()).toMatch(/^\d{2}:\d{2}$/);

    const styles = (Queue as unknown as { ɵcmp: { styles: string[] } }).ɵcmp.styles.join('\n');
    expect(styles).toContain('position: sticky');
    expect(styles).toContain('inset-inline-end: 0');
    expect(styles).toContain('max-width: 1399px');
    expect(styles).toContain('max-inline-size: 18ch');
    // The compiler rewrites the selectors with its encapsulation attribute, so match the class, not the selector.
    expect(styles).toMatch(/\.time\[/);
    expect(styles).toMatch(/\.checked-in\[/);
    expect(styles).toContain('min-inline-size: 108px');
    expect(styles).toContain('text-overflow: ellipsis');
  });

  // QA: a name with no spaces has nothing to wrap at, so on a phone the card grew past twenty lines and pushed the
  // rest of the queue off the screen. Two lines and an ellipsis keep the row a row; the whole name stays in the tooltip.
  it('clamps a name with no spaces in the card layout', async () => {
    const longName = 'MohamedAbdelrahmanElSayedIbrahimMostafaHassanAliAbdelazizElSharkawyIbrahim';
    const { fixture, req } = await setup();
    req.flush([entry('a1', 'CheckedIn', 1, longName)]);
    await fixture.whenStable();
    fixture.detectChanges();

    const name = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('tbody .name')!;
    expect(name.textContent!.trim()).toBe(longName);
    expect(name.getAttribute('title')).toBe(longName);

    // The test DOM does not lay out, so the rule that caps the card layout is what is asserted here; the browser
    // measurement (two lines instead of eleven) is in the PR description.
    const styles = (Queue as unknown as { ɵcmp: { styles: string[] } }).ɵcmp.styles.join('\n');
    expect(styles).toContain('-webkit-line-clamp: 2');
    expect(styles).toContain('max-width: 700px');
  });
});
