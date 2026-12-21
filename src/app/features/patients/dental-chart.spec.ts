import { Role } from '../../core/api/models';
import { ToothEntry } from '../../core/api/phase2.models';
import { API_ROOT } from '../../core/config/api-url';
import { answer, setupPage } from '../../../testing/phase2';
import {
  ADULT_LOWER,
  ADULT_UPPER,
  CHILD_LOWER,
  CHILD_UPPER,
  DentalChart,
  STATUS_COLORS,
  currentByTooth,
  toothPaint,
} from './dental-chart';

const entry = (id: string, tooth: number, condition: ToothEntry['condition']): ToothEntry => ({
  id,
  tooth,
  condition,
  surfaces: null,
  status: 'Done',
  note: null,
  createdAt: '2026-11-10T10:00:00Z',
});

describe('dental chart', () => {
  it('lays teeth out in FDI order, the patient right on the left of the screen', () => {
    expect(ADULT_UPPER).toEqual([18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28]);
    expect(ADULT_LOWER).toEqual([48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38]);
    expect(CHILD_UPPER).toEqual([55, 54, 53, 52, 51, 61, 62, 63, 64, 65]);
    expect(CHILD_LOWER).toEqual([85, 84, 83, 82, 81, 71, 72, 73, 74, 75]);
  });

  // Item 5 of the clinic requests: the chart is read for the plan's state, so the colour follows the plan.
  it('paints a tooth by its plan state, not by the treatment type', () => {
    const planned = toothPaint('Planned');
    const underWay = toothPaint('InProgress');
    const done = toothPaint('Done');

    // Planned is a pale tint inside a dashed outline, done is solid, and each keeps its own colour.
    expect(planned.fill).not.toBe(planned.stroke);
    expect(planned.dash).toBe('4 3');
    expect(done.fill).toBe(STATUS_COLORS.Done);
    expect(done.dash).toBeNull();
    expect(underWay.fill).not.toBe(underWay.stroke);
    expect(underWay.dash).toBeNull();
    expect(new Set([planned.stroke, underWay.stroke, done.stroke]).size).toBe(3);
  });

  it('uses the newest entry of a tooth as its current state', () => {
    const newest = entry('new', 46, 'Filling');
    const map = currentByTooth([newest, entry('old', 46, 'Caries'), entry('other', 11, 'Crown')]);
    expect(map.get(46)).toBe(newest);
    expect(map.get(11)?.condition).toBe('Crown');
    expect(map.has(12)).toBe(false);
  });
});

// Ahmed, Dec 21, 2026: writing the chart is chart.edit's, not the role's. The API hands that key to a doctor and to
// nobody else, so the add button, the pencil and the bin follow the permission and the entry's author, not the seat.
describe('dental chart: who is offered the write', () => {
  const onTooth = (id: string, author: string): ToothEntry => ({
    ...entry(id, 36, 'Caries'),
    status: 'Planned',
    authorUserId: author,
  });

  function open(role: Role, keys: string[], entries: ToothEntry[]) {
    const h = setupPage(DentalChart, { role });
    h.fixture.componentRef.setInput('userId', 'p1');
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/permissions/me', keys);
    h.backend
      .expectOne((r) => r.method === 'GET' && r.url === `${API_ROOT}/dashboard/patients/p1/chart`)
      .flush({ entries });
    h.fixture.detectChanges();
    return h;
  }

  /** Opens tooth 36, where the detail panel and its buttons live. */
  function pick(h: ReturnType<typeof open>) {
    const tooth = [...h.el.querySelectorAll('.tooth')].find((b) => b.textContent!.trim().startsWith('36'));
    expect(tooth).toBeTruthy();
    (tooth as HTMLElement).click();
    h.fixture.detectChanges();
  }

  const addButton = (h: ReturnType<typeof open>) => h.el.querySelector('.detail-head button');
  const rowActions = (h: ReturnType<typeof open>) => h.el.querySelectorAll('.row-actions button');

  it('gives a doctor who holds chart.edit the add button and the pencil and bin on his own entry', () => {
    const h = open('Doctor', ['patients.view', 'chart.view', 'chart.edit'], [onTooth('t1', 'u-test')]);
    pick(h);
    expect(addButton(h)).not.toBeNull();
    expect(rowActions(h)).toHaveLength(2);
  });

  it('gives reception nothing to write with, while it still reads the chart', () => {
    const h = open('ClinicStaff', ['patients.view', 'chart.view'], [onTooth('t1', 'u-doctor')]);
    pick(h);
    expect(addButton(h)).toBeNull();
    expect(rowActions(h)).toHaveLength(0);
    expect(h.el.querySelectorAll('.item')).toHaveLength(1);
  });

  it('gives the clinic admin nothing to write with either', () => {
    const h = open('ClinicStaff', ['patients.view', 'chart.view'], [onTooth('t1', 'u-doctor')]);
    pick(h);
    expect(addButton(h)).toBeNull();
    expect(rowActions(h)).toHaveLength(0);
  });

  it('keeps the pencil off an entry another doctor wrote, which the API refuses', () => {
    const h = open('Doctor', ['patients.view', 'chart.view', 'chart.edit'], [onTooth('t1', 'u-other')]);
    pick(h);
    expect(addButton(h)).not.toBeNull();
    expect(rowActions(h)).toHaveLength(0);
  });

  it('takes the add button away from a doctor whose chart.edit was taken back', () => {
    const h = open('Doctor', ['patients.view', 'chart.view'], [onTooth('t1', 'u-test')]);
    pick(h);
    expect(addButton(h)).toBeNull();
    expect(rowActions(h)).toHaveLength(0);
  });
});
