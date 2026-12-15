import { setupPage } from '../../../testing/phase2';
import { Reviews } from './reviews';

/**
 * #80: hiding and publishing a review is the clinic admin's, and the admin flag lives on the membership, so a
 * doctor who owns the clinic moderates too. A plain doctor keeps reply-only, which is what he had before.
 */
describe('review moderation permissions', () => {
  const canModerate = (role: 'Doctor' | 'ClinicStaff', isClinicAdmin: boolean) => {
    const h = setupPage(Reviews, { role, isClinicAdmin });
    return (h.fixture.componentInstance as unknown as { canModerate: () => boolean }).canModerate();
  };

  it('lets a doctor who owns the clinic moderate', () => {
    expect(canModerate('Doctor', true)).toBe(true);
  });

  it('keeps a plain doctor to replying', () => {
    expect(canModerate('Doctor', false)).toBe(false);
  });

  it('leaves the clinic admin moderating, as before', () => {
    expect(canModerate('ClinicStaff', true)).toBe(true);
  });

  it('keeps reception moderating: the rule is staff or admin, as before', () => {
    expect(canModerate('ClinicStaff', false)).toBe(true);
  });
});
