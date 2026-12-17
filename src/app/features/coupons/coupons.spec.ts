import { answer, flushDoctors, pendingGet, setupPage } from '../../../testing/phase2';
import { Coupons } from './coupons';

const coupon = (over: Record<string, unknown> = {}) => ({
  id: 'cp1',
  code: 'WELCOME15',
  titleAr: 'خصم ١٥٪ للمرضى الجدد',
  titleEn: '15% off for new patients',
  discountType: 'Percent',
  value: 15,
  validFrom: '2026-10-17T00:00:00Z',
  validTo: '2027-03-16T00:00:00Z',
  perPatientLimit: 1,
  redemptionsCount: 3,
  maxRedemptions: 200,
  isActive: true,
  isPublic: true,
  ...over,
});

async function open(list: unknown[], offers: unknown[] = []) {
  const h = setupPage(Coupons);
  h.fixture.detectChanges();
  flushDoctors(h.backend);
  pendingGet(h.backend, '/dashboard/coupons').flush(list as never);
  // The home state is a second read: the coupon list is answered first, then this one.
  h.backend.match((r) => r.method === 'GET' && r.url.endsWith('/dashboard/offers')).forEach((r) => r.flush(offers as never));
  await h.settle();
  return h;
}

describe('Coupons', () => {
  it('shows the validity range in a numeric cell', async () => {
    const h = await open([coupon()]);

    const row = h.el.querySelector<HTMLElement>('tbody tr')!;
    expect(row.textContent).toContain('WELCOME15');
    const validity = [...row.querySelectorAll<HTMLElement>('td.num')].find((td) =>
      (td.textContent ?? '').includes('2027'),
    )!;
    expect(validity).toBeTruthy();
    // The range renders as "17 Oct - 16 Mar 2027": the first date carries no year, so the range is what identifies it.
    expect(validity.textContent).toContain('-');
    expect(validity.textContent!.trim().length).toBeGreaterThan(10);
  });

  // QA: the global `.data-table .num` keeps a value on one line, and it outranks the card layout's wrap, so at 320px
  // the validity range (279px of text in a 260px cell) ran out of the card and was cut off on screen. Inside the phone
  // card the cell wraps like every other line. The test DOM does not lay out, so the shipped rule is what is checked
  // here; the browser measurement (content 279px -> 260px, no clipping) is in the PR.
  it('shows where a coupon stands with the home screen and the reason the console gave', async () => {
    const h = await open(
      [coupon(), coupon({ id: 'cp2', code: 'TURNEDDOWN' })],
      [
        { couponId: 'cp1', code: 'WELCOME15', homeState: 'Approved', decisionNote: null },
        { couponId: 'cp2', code: 'TURNEDDOWN', homeState: 'Hidden', decisionNote: 'The photo is too small to read.' },
      ],
    );

    expect(h.el.textContent).toContain('On the home screen');
    expect(h.el.textContent).toContain('Not on home');
    // The clinic reads the reason instead of guessing what to change.
    expect(h.el.textContent).toContain('The photo is too small to read.');
  });

  it('a refused coupon can be asked for again, and the ask is one request', async () => {
    const h = await open(
      [coupon({ id: 'cp2', code: 'TURNEDDOWN' })],
      [{ couponId: 'cp2', code: 'TURNEDDOWN', homeState: 'Hidden', decisionNote: 'Not this week.' }],
    );

    // The action is an icon button, so the label a screen reader reads is what identifies it.
    const ask = h.el.querySelector<HTMLButtonElement>('button[aria-label="Ask for the home screen"]');
    expect(ask).toBeDefined();
    ask!.click();

    answer(h.backend, 'POST', '/dashboard/offers/cp2/request-home', { couponId: 'cp2', homeState: 'Pending' });
    await h.settle();

    // The list refreshes so the row shows the new state rather than the old one.
    h.backend.match((r) => r.method === 'GET' && r.url.endsWith('/dashboard/offers')).forEach((r) =>
      r.flush([{ couponId: 'cp2', code: 'TURNEDDOWN', homeState: 'Pending', decisionNote: null }] as never),
    );
    await h.settle();

    expect(h.el.textContent).toContain('Waiting for review');
  });

  it('lets the numeric cells wrap inside the phone card', async () => {
    await open([coupon()]);

    const styles = (Coupons as unknown as { ɵcmp: { styles: string[] } }).ɵcmp.styles.join('\n');
    expect(styles).toContain('max-width: 700px');
    expect(styles).toMatch(/td\.num\[\s*\]?\s*\{|td\.num/);
    expect(styles).toContain('white-space: normal');
  });
});
