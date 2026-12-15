import { setupPage } from '../../../testing/phase2';
import { Attendance } from './attendance';

const report = [
  {
    staffMemberId: 's1',
    fullName: 'Sara Adel',
    lateMinutes: 12,
    minutesWorked: 480,
    absentDays: 1,
    days: [
      {
        workDate: '2026-11-03',
        scheduled: true,
        absent: false,
        lateMinutes: 12,
        minutesWorked: 480,
        entries: [],
      },
    ],
  },
];

/**
 * A phone turns this table into cards and the header row is not there, so each value needs its own label -
 * the same way the queue, the patients list and the rest of the dashboard label their cells.
 */
describe('Attendance', () => {
  const open = async () => {
    const h = setupPage(Attendance);
    h.fixture.detectChanges();
    h.backend
      .expectOne((r) => r.url.endsWith('/dashboard/attendance'))
      .flush(report, { headers: { 'X-Total-Count': '1' } });
    await h.settle();
    return h;
  };

  it('labels every value, so the phone layout still says what each number is', async () => {
    const h = await open();
    const cells = [...h.el.querySelectorAll('tbody td')].filter(
      (c) => !c.classList.contains('row-actions') && c.getAttribute('colspan') === null,
    );
    expect(cells.length).toBeGreaterThan(0);
    expect(cells.map((c) => (c.getAttribute('data-label') ?? '').trim())).not.toContain('');
  });

  it('labels the day rows of an expanded person too', async () => {
    const h = await open();
    const toggle = h.el.querySelector('tbody button') as HTMLButtonElement;
    toggle.click();
    await h.settle();
    const dayCells = [...h.el.querySelectorAll('table.nested tbody td')];
    expect(dayCells.length).toBeGreaterThan(0);
    expect(dayCells.map((c) => (c.getAttribute('data-label') ?? '').trim())).not.toContain('');
  });
});
