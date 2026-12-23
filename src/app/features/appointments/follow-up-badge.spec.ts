import en from '../../../../public/i18n/en.json';
import { setupPage } from '../../../testing/phase2';
import { API_ROOT } from '../../core/config/api-url';
import { Agenda } from './agenda';

const row = (id: string, startsAt: string, extra: object = {}) => ({
  id,
  status: 'Completed',
  slotId: `s-${id}`,
  startsAt,
  endsAt: startsAt,
  timezone: 'Africa/Cairo',
  doctor: { id: 'd1', name: 'Dr. Sara' },
  patient: { id: 'p', fullName: `Patient ${id}`, phone: '+201001234567' },
  ...extra,
});

async function open(features: string[]) {
  const h = setupPage(Agenda, { features, lang: 'en' });
  h.fixture.detectChanges();
  await new Promise((r) => setTimeout(r, 0));
  h.fixture.detectChanges();
  h.backend.expectOne(`${API_ROOT}/dashboard/doctors`).flush([]);
  h.backend.expectOne(`${API_ROOT}/dashboard/appointments/deletion-notices`).flush([]);
  h.backend
    .expectOne((r) => r.url === `${API_ROOT}/dashboard/appointments`)
    .flush({
      items: [
        row('1', '2026-11-14T07:00:00Z', { followUpDays: 14, followUpOn: '2026-11-28' }),
        row('2', '2026-11-14T07:30:00Z'),
      ],
      page: 1,
      pageSize: 100,
      totalCount: 2,
    });
  await h.settle();
  return h;
}

describe('F4.2 the follow-up badge on the agenda', () => {
  it('marks the visit that has a follow-up, and only that one', async () => {
    const h = await open(['followUpVisits']);

    const badges = [...h.el.querySelectorAll('[data-testid="follow-up-badge"]')];
    expect(badges).toHaveLength(1);
    expect(badges[0].textContent).toContain(en.followUp.badge);
  });

  it('shows no badge while the switch is off, even when the visit carries a date', async () => {
    const h = await open([]);

    expect(h.el.querySelectorAll('[data-testid="follow-up-badge"]')).toHaveLength(0);
  });
});
