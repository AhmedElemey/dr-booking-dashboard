import en from '../../../../public/i18n/en.json';
import { setupPage } from '../../../testing/phase2';
import { API_ROOT } from '../../core/config/api-url';
import { Agenda } from './agenda';

const visit = (extra: object = {}) => ({
  id: 'v1',
  doctorId: 'd1',
  doctorName: 'Dr. Sara',
  patientUserId: 'p1',
  patientName: 'Ali Hassan',
  patientPhone: '+201001234567',
  dueBackOn: '2026-11-14',
  followUpDays: 14,
  daysFromToday: 0,
  serviceId: null,
  serviceName: null,
  familyMember: null,
  ...extra,
});

async function open(features: string[], dueBack: object[]) {
  const h = setupPage(Agenda, { features, lang: 'en', role: 'ClinicStaff' });
  h.fixture.detectChanges();
  await new Promise((r) => setTimeout(r, 0));
  h.fixture.detectChanges();
  h.backend.expectOne(`${API_ROOT}/dashboard/doctors`).flush([]);
  h.backend.expectOne(`${API_ROOT}/dashboard/appointments/deletion-notices`).flush([]);
  h.backend
    .expectOne((r) => r.url === `${API_ROOT}/dashboard/appointments`)
    .flush({
      items: [],
      page: 1,
      pageSize: 100,
      totalCount: 0,
    });
  const due = h.backend.expectOne(`${API_ROOT}/dashboard/visits/due-back`);
  due.flush(dueBack);
  await h.settle();
  return h;
}

describe('F4.3 the patients due back, on the agenda', () => {
  it('lists a patient who is due back today, with the date and a way to book', async () => {
    const h = await open(['followUpVisits'], [visit()]);

    expect(h.el.textContent).toContain('Ali Hassan');
    expect(h.el.textContent).toContain(en.dueBack.today);
    const book = h.el.querySelector('[data-testid="due-back-book"]') as HTMLAnchorElement;
    expect(book).not.toBeNull();
    // The booking page opens with the doctor and the patient already named.
    expect(book.getAttribute('href')).toContain('doctorId=d1');
    expect(book.getAttribute('href')).toContain('phone=%2B201001234567');
  });

  it('says how late a missed follow-up is', async () => {
    const h = await open(
      ['followUpVisits'],
      [visit({ daysFromToday: -3, dueBackOn: '2026-11-11' })],
    );

    expect(h.el.textContent).toContain('3 days late');
    expect(h.el.querySelector('[data-testid="due-back-date"]')?.textContent).toContain('Wed 11 Nov 2026');
    // A real space between the two, so the name does not run into the number.
    expect(h.el.querySelector('.due-back li')?.textContent).toMatch(/Ali Hassan\s+\S*01001234567/);
  });

  it('asks for nothing and shows nothing while the switch is off', async () => {
    const h = setupPage(Agenda, { features: [], lang: 'en', role: 'ClinicStaff' });
    h.fixture.detectChanges();
    await new Promise((r) => setTimeout(r, 0));
    h.fixture.detectChanges();
    h.backend.expectOne(`${API_ROOT}/dashboard/doctors`).flush([]);
    h.backend.expectOne(`${API_ROOT}/dashboard/appointments/deletion-notices`).flush([]);
    h.backend
      .expectOne((r) => r.url === `${API_ROOT}/dashboard/appointments`)
      .flush({
        items: [],
        page: 1,
        pageSize: 100,
        totalCount: 0,
      });
    await h.settle();

    h.backend.expectNone(`${API_ROOT}/dashboard/visits/due-back`);
    expect(h.el.textContent).not.toContain(en.dueBack.title);
  });
});
