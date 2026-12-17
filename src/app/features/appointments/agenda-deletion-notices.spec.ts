import { describe, expect, it } from 'vitest';

import { recentDeletionNotices } from './agenda';

const NOW = Date.parse('2026-12-17T12:00:00Z');
const day = (n: number) => new Date(NOW + n * 24 * 60 * 60 * 1000).toISOString();

describe('recentDeletionNotices', () => {
  it('keeps a visit still to come', () => {
    const kept = recentDeletionNotices([{ appointmentId: 'a1', startsAt: day(3), createdAt: day(0) }], NOW);
    expect(kept.map((n) => n.appointmentId)).toEqual(['a1']);
  });

  it('keeps one cancelled inside the last seven days', () => {
    const kept = recentDeletionNotices([{ appointmentId: 'a2', startsAt: day(-6), createdAt: day(0) }], NOW);
    expect(kept).toHaveLength(1);
  });

  it('drops one older than seven days', () => {
    const kept = recentDeletionNotices([{ appointmentId: 'a3', startsAt: day(-8), createdAt: day(0) }], NOW);
    expect(kept).toEqual([]);
  });

  it('shows a repeated notice once', () => {
    const notice = { appointmentId: 'a4', startsAt: day(-1), createdAt: day(0) };
    expect(recentDeletionNotices([notice, { ...notice }], NOW)).toHaveLength(1);
  });

  it('keeps two different visits at the same time apart', () => {
    const kept = recentDeletionNotices(
      [
        { appointmentId: 'a5', startsAt: day(-1), createdAt: day(0) },
        { appointmentId: 'a6', startsAt: day(-1), createdAt: day(0) },
      ],
      NOW,
    );
    expect(kept).toHaveLength(2);
  });
});
