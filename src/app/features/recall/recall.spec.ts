import { flushDoctors, pendingGet, setupPage } from '../../../testing/phase2';
import { Recall } from './recall';

const campaign = (over: Record<string, unknown> = {}) => ({
  id: 'c1',
  name: 'Six-month check-up',
  messageAr: 'نورت العيادة',
  messageEn: 'See you soon',
  channel: 'WhatsApp',
  monthsSinceLastVisit: 6,
  mode: 'Recurring',
  isActive: true,
  lastRunAt: '2026-11-01T09:00:00Z',
  ...over,
});

async function open(list: unknown[]) {
  const h = setupPage(Recall);
  h.fixture.detectChanges();
  flushDoctors(h.backend);
  pendingGet(h.backend, '/dashboard/recall-campaigns').flush(list as never);
  await h.settle();
  return h;
}

describe('Recall', () => {
  it('gives each campaign row its five actions', async () => {
    const h = await open([campaign()]);

    const row = h.el.querySelector<HTMLElement>('tbody tr')!;
    expect(row.textContent).toContain('Six-month check-up');
    const actions = [...row.querySelectorAll<HTMLButtonElement>('td.end .row-actions button')];
    expect(actions.length).toBe(5);
    const labelled = actions
      .map((b) => b.getAttribute('aria-label'))
      .filter((label): label is string => !!label);
    // The three icon-only buttons carry their word as the accessible name.
    expect(labelled).toEqual(['Sends log', 'Edit', 'Delete']);
    const words = actions.map((b) => b.textContent!.replace(/\s+/g, ' ').trim());
    expect(words[0]).toContain('Preview audience');
    expect(words[1]).toContain('Send now');
  });

  // QA: on a phone every row becomes a card (styles.scss) and the five actions are wider than the card, so the
  // sends log, edit and delete buttons sat outside it (and, in Arabic, off the screen). They wrap onto a second line.
  it('wraps the row actions inside the phone card', async () => {
    await open([campaign()]);

    // The test DOM does not lay out, so the rule that keeps the actions in the card is what is asserted here; the
    // browser measurement (three buttons 87px outside the card before, all five inside it after) is in the PR.
    const styles = (Recall as unknown as { ɵcmp: { styles: string[] } }).ɵcmp.styles.join('\n');
    expect(styles).toContain('max-width: 700px');
    expect(styles).toContain('flex-wrap: wrap');
    expect(styles).toContain('inline-size: 100%');
    expect(styles).toMatch(/\.row-actions\[/);
  });
});
