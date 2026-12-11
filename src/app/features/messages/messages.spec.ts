import { of } from 'rxjs';

import { setupPage } from '../../../testing/phase2';
import { MessagesApi } from '../../core/api/messages.api';
import { OutboundMessage } from '../../core/api/phase2.models';
import { Messages } from './messages';

// The log is read by clinic staff: a provider state or an event key in English inside an Arabic page is a bug, and a
// raw ISO instant in the date column does not match the rest of the dashboard.
describe('Messages log labels', () => {
  const message = (over: Partial<OutboundMessage> = {}): OutboundMessage => ({
    id: 'm1',
    channel: 'Sms',
    to: '+201000000001',
    kind: 'appointment.received',
    body: 'Your booking was received',
    status: 'Sent',
    createdAt: '2026-11-14T09:30:00Z',
    ...over,
  });

  const render = (items: OutboundMessage[], lang: 'ar' | 'en') =>
    setupPage(Messages, {
      lang,
      providers: [
        {
          provide: MessagesApi,
          useValue: {
            list: () => of({ items, totalCount: items.length, page: 1, pageSize: 20 }),
          },
        },
      ],
    });

  it('names the provider state and the event key in Arabic', async () => {
    const h = render(
      [message({ status: 'NotConfigured' as OutboundMessage['status'] })],
      'ar',
    );
    await h.settle();

    expect(h.el.textContent).toContain('غير مُهيأ');
    expect(h.el.textContent).toContain('تم استلام الحجز');
    // No untranslated key and no raw event key anywhere on the page.
    expect(h.el.textContent).not.toContain('messages.status.');
    expect(h.el.textContent).not.toContain('messages.kinds.');
    expect(h.el.textContent).not.toContain('appointment.received');
  });

  it('shows the date the way the rest of the dashboard does', async () => {
    const h = render([message()], 'en');
    await h.settle();

    expect(h.el.textContent).not.toContain('2026-11-14T09:30:00Z');
    expect(h.el.textContent).toContain('Nov');
  });
});
