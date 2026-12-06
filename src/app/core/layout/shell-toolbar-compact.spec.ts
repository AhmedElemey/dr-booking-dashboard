import { BreakpointObserver } from '@angular/cdk/layout';
import { of } from 'rxjs';

import { setupPage } from '../../../testing/phase2';
import { Shell } from './shell';

describe('Shell toolbar on a phone-width screen', () => {
  /** A breakpoint observer that answers every query the same way. */
  const screen = (phone: boolean) => ({
    provide: BreakpointObserver,
    useValue: {
      observe: (query: string) => of({ matches: phone, breakpoints: { [query]: phone } }),
      isMatched: () => phone,
    },
  });

  const render = async (phone: boolean) => {
    const harness = setupPage(Shell, { role: 'ClinicStaff', providers: [screen(phone)] });
    await harness.settle();
    return harness;
  };

  it('drops the account name and the language word so the icons fit', async () => {
    const { el } = await render(true);
    expect(el.querySelector('.user-name')).toBeNull();
    const toggle = el.querySelector('app-language-toggle button')!;
    // Only the ligature text of the icon is left; the word is gone.
    expect(toggle.textContent!.trim()).toBe('translate');
    expect(toggle.getAttribute('aria-label')).toBeTruthy();
  });

  it('keeps both labels on a wide screen', async () => {
    const { el } = await render(false);
    expect(el.querySelector('.user-name')!.textContent).toContain('Test User');
    expect(el.querySelector('app-language-toggle button')!.textContent).toContain('العربية');
  });
});
