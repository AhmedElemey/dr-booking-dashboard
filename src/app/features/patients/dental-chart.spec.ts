import { ToothEntry } from '../../core/api/phase2.models';
import { ADULT_LOWER, ADULT_UPPER, CHILD_LOWER, CHILD_UPPER, STATUS_COLORS, currentByTooth, toothPaint } from './dental-chart';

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
