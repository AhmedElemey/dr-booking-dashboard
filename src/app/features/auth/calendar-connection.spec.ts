import { ActivatedRoute } from '@angular/router';

import { answer, setupPage } from '../../../testing/phase2';
import { API_ROOT } from '../../core/config/api-url';
import { BROWSER_NAVIGATE, CalendarConnection } from './calendar-connection';
import { Account } from './account';

const STATUS_OFF = {
  configured: true,
  connected: false,
  syncEnabled: false,
  calendarId: null,
  connectedAt: null,
  lastSyncedAt: null,
  lastError: null,
};

describe('Google Calendar connection (F14.4)', () => {
  function open(
    opts: { query?: string; navigate?: (u: string) => void; dialogResults?: unknown[] } = {},
  ) {
    const providers: unknown[] = [
      { provide: BROWSER_NAVIGATE, useValue: opts.navigate ?? (() => undefined) },
    ];
    if (opts.query) {
      providers.push({
        provide: ActivatedRoute,
        useValue: { snapshot: { queryParamMap: new Map([['calendar', opts.query]]) } },
      });
    }
    return setupPage(CalendarConnection, {
      role: 'Doctor',
      doctorId: 'd1',
      dialogResults: opts.dialogResults,
      providers: providers as never,
    });
  }

  it('offers to connect and sends the browser to the Google address', async () => {
    const navigate = vi.fn();
    const h = open({ navigate });
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/calendar', STATUS_OFF);
    await h.settle();
    expect(h.el.textContent).toContain('Not connected');
    expect(h.el.querySelector('[data-test="disconnect"]')).toBeNull();
    (h.el.querySelector('[data-test="connect"]') as HTMLButtonElement).click();
    const req = h.backend.expectOne(
      (r) => r.method === 'POST' && r.url === `${API_ROOT}/dashboard/calendar/connect`,
    );
    req.flush({
      authorizationUrl: 'https://accounts.google.com/o/oauth2/v2/auth?x=1',
      expiresAt: '2026-11-14T10:15:00Z',
    });
    expect(navigate).toHaveBeenCalledWith('https://accounts.google.com/o/oauth2/v2/auth?x=1');
  });

  it('shows the connected state, the last sync and the last error', async () => {
    const h = open();
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/calendar', {
      ...STATUS_OFF,
      connected: true,
      syncEnabled: true,
      connectedAt: '2026-11-10T08:00:00Z',
      lastSyncedAt: null,
      lastError: 'Google revoked access',
    });
    await h.settle();
    expect(h.el.textContent).toContain('Connected');
    expect(h.el.textContent).toContain('Not yet');
    expect(h.el.querySelector('[data-test="last-error"]')?.textContent).toContain(
      'The last sync failed',
    );
    expect(h.el.textContent).not.toContain('Google revoked access');
    expect(h.el.textContent).toContain('Reconnect');
  });

  it('disconnects after the doctor confirms, then reloads the state', async () => {
    const h = open();
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/calendar', {
      ...STATUS_OFF,
      connected: true,
      syncEnabled: true,
    });
    await h.settle();
    (h.el.querySelector('[data-test="disconnect"]') as HTMLButtonElement).click();
    const del = h.backend.expectOne(
      (r) => r.method === 'DELETE' && r.url === `${API_ROOT}/dashboard/calendar`,
    );
    del.flush(null, { status: 204, statusText: 'No Content' });
    answer(h.backend, 'GET', '/dashboard/calendar', STATUS_OFF);
    await h.settle();
    expect(h.dialogOpen).toHaveBeenCalled();
    expect(h.snackOpen).toHaveBeenCalled();
    expect(h.el.textContent).toContain('Not connected');
  });

  it('does nothing when the doctor declines the confirmation', async () => {
    const h = open({ dialogResults: [false] });
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/calendar', { ...STATUS_OFF, connected: true });
    await h.settle();
    (h.el.querySelector('[data-test="disconnect"]') as HTMLButtonElement).click();
    h.backend.expectNone((r) => r.method === 'DELETE');
  });

  it('disables connecting while the platform has no Google client', async () => {
    const h = open();
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/calendar', { ...STATUS_OFF, configured: false });
    await h.settle();
    expect((h.el.querySelector('[data-test="connect"]') as HTMLButtonElement).disabled).toBe(true);
    expect(h.el.textContent).toContain('not set up');
  });

  it('says so when Google sends the doctor back connected, and when he refused', async () => {
    const ok = open({ query: 'connected' });
    ok.fixture.detectChanges();
    answer(ok.backend, 'GET', '/dashboard/calendar', { ...STATUS_OFF, connected: true });
    await ok.settle();
    expect(ok.el.querySelector('[role="status"]')?.textContent).toContain('connected');
  });

  it('explains a refusal at Google', async () => {
    const h = open({ query: 'denied' });
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/calendar', STATUS_OFF);
    await h.settle();
    expect(h.el.querySelector('[role="status"]')?.textContent).toContain('did not grant');
  });
});

describe('Google redirect safety', () => {
  it('does not leave for an address that is not Google sign-in', async () => {
    const navigate = vi.fn();
    const h = setupPage(CalendarConnection, {
      role: 'Doctor',
      doctorId: 'd1',
      providers: [{ provide: BROWSER_NAVIGATE, useValue: navigate }],
    });
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/calendar', STATUS_OFF);
    await h.settle();
    (h.el.querySelector('[data-test="connect"]') as HTMLButtonElement).click();
    h.backend
      .expectOne((r) => r.method === 'POST' && r.url === `${API_ROOT}/dashboard/calendar/connect`)
      .flush({ authorizationUrl: 'https://evil.example/x', expiresAt: '2026-11-14T10:15:00Z' });
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe('Account page and the calendar card', () => {
  function account(role: 'Doctor' | 'ClinicStaff', on: boolean) {
    const h = setupPage(Account, { role, features: on ? ['doctorCalendarSync'] : [] });
    h.fixture.detectChanges();
    return h;
  }

  it('shows the card to a doctor with the switch on', () => {
    expect(account('Doctor', true).el.querySelector('app-calendar-connection')).not.toBeNull();
  });

  it('hides it with the switch off', () => {
    expect(account('Doctor', false).el.querySelector('app-calendar-connection')).toBeNull();
  });

  it('hides it from reception even with the switch on', () => {
    expect(account('ClinicStaff', true).el.querySelector('app-calendar-connection')).toBeNull();
  });
});
