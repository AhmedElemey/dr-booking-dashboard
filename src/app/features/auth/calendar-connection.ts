import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, InjectionToken, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

import { CalendarApi, CalendarStatus } from '../../core/api/calendar.api';
import { ToastService } from '../../core/http/toast.service';
import { ConfirmDialog, ConfirmDialogData } from '../../shared/confirm-dialog';

/** How the page leaves for Google. A token so a test can watch it instead of navigating the test browser away. */
export const BROWSER_NAVIGATE = new InjectionToken<(url: string) => void>('BROWSER_NAVIGATE', {
  factory: () => (url: string) => window.location.assign(url),
});

const GOOGLE_AUTH_PREFIX = 'https://accounts.google.com/';

/** The `?calendar=` answers the backend sends the browser back with, and the message each one gets. */
const RETURN_MESSAGES: Record<string, { key: string; ok: boolean }> = {
  connected: { key: 'calendar.connectedNow', ok: true },
  denied: { key: 'calendar.denied', ok: false },
  no_refresh_token: { key: 'calendar.noRefreshToken', ok: false },
  missing_code: { key: 'calendar.failed', ok: false },
  error: { key: 'calendar.failed', ok: false },
};

/**
 * F14.4: the doctor connects or disconnects his own Google Calendar from his account page. The state and the last
 * error come from the API; connecting sends the browser to Google and the backend brings it back here with
 * `?calendar=<result>`. Shown only to a doctor, with the doctorCalendarSync switch on (the parent decides).
 */
@Component({
  selector: 'app-calendar-connection',
  imports: [DatePipe, MatButton, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2>{{ 'calendar.title' | translate }}</h2>
    <p class="muted">{{ 'calendar.hint' | translate }}</p>

    @if (returned(); as r) {
      <p class="notice" [class.bad]="!r.ok" role="status">{{ r.key | translate }}</p>
    }

    @if (status(); as s) {
      @if (!s.configured) {
        <p class="muted">{{ 'calendar.notConfigured' | translate }}</p>
      }
      <dl>
        <dt>{{ 'calendar.title' | translate }}</dt>
        <dd>{{ (s.connected ? 'calendar.connected' : 'calendar.notConnected') | translate }}</dd>
        @if (s.connected) {
          @if (s.connectedAt) {
            <dt>{{ 'calendar.connectedAt' | translate }}</dt>
            <dd>{{ s.connectedAt | date: 'medium' }}</dd>
          }
          <dt>{{ 'calendar.lastSynced' | translate }}</dt>
          <dd>
            {{
              s.lastSyncedAt ? (s.lastSyncedAt | date: 'medium') : ('calendar.never' | translate)
            }}
          </dd>
        }
        @if (s.lastError) {
          <dt>{{ 'calendar.lastError' | translate }}</dt>
          <dd class="error-text" data-test="last-error">{{ 'calendar.syncFailed' | translate }}</dd>
        }
      </dl>
      <div class="actions">
        <button
          mat-flat-button
          type="button"
          data-test="connect"
          [disabled]="busy() || !s.configured"
          (click)="connect()"
        >
          {{ (s.connected ? 'calendar.reconnect' : 'calendar.connect') | translate }}
        </button>
        @if (s.connected) {
          <button
            mat-stroked-button
            type="button"
            data-test="disconnect"
            [disabled]="busy()"
            (click)="disconnect()"
          >
            {{ 'calendar.disconnect' | translate }}
          </button>
        }
      </div>
    }
  `,
  styles: `
    .notice {
      padding: 8px 12px;
      border-radius: 8px;
      background: var(--mat-sys-secondary-container);
    }
    .notice.bad,
    .error-text {
      color: var(--mat-sys-error);
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
  `,
})
export class CalendarConnection {
  private readonly api = inject(CalendarApi);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(ToastService);
  private readonly navigate = inject(BROWSER_NAVIGATE);

  protected readonly status = signal<CalendarStatus | null>(null);
  protected readonly busy = signal(false);
  protected readonly returned = signal<{ key: string; ok: boolean } | null>(null);

  constructor() {
    const result = inject(ActivatedRoute).snapshot.queryParamMap.get('calendar');
    if (result) this.returned.set(RETURN_MESSAGES[result] ?? RETURN_MESSAGES['error']);
    this.load();
  }

  private load(): void {
    this.api.status().subscribe((s) => this.status.set(s));
  }

  protected connect(): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.api.connect().subscribe({
      next: (c) => {
        // Only ever leave for Google's own sign-in page.
        if (c.authorizationUrl.startsWith(GOOGLE_AUTH_PREFIX)) this.navigate(c.authorizationUrl);
        else this.busy.set(false);
      },
      error: () => this.busy.set(false),
    });
  }

  protected disconnect(): void {
    const data: ConfirmDialogData = {
      titleKey: 'calendar.disconnectTitle',
      messageKey: 'calendar.disconnectMessage',
      confirmKey: 'calendar.disconnect',
      destructive: true,
    };
    this.dialog
      .open(ConfirmDialog, { data, maxWidth: '96vw' })
      .afterClosed()
      .subscribe((confirmed?: boolean) => {
        if (!confirmed) return;
        this.busy.set(true);
        this.api.disconnect().subscribe({
          next: () => {
            this.busy.set(false);
            this.returned.set(null);
            this.toast.success('calendar.disconnected');
            this.load();
          },
          error: () => this.busy.set(false),
        });
      });
  }
}
