import { BreakpointObserver } from '@angular/cdk/layout';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { setupPage } from '../../../testing/phase2';
import { AuthService } from '../auth/auth.service';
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

  // An account with no name yet is known by its number, and that number reads like every other one in the dashboard.
  it('shows a locally typed number in the top bar as +20, isolated LTR', async () => {
    const harness = setupPage(Shell, { role: 'ClinicStaff', providers: [screen(false)] });
    TestBed.inject(AuthService).user.update((u) => ({
      ...u!,
      fullName: null,
      phone: '01012345678',
    }));
    await harness.settle();

    const name = harness.el.querySelector<HTMLElement>('.user-name')!;
    expect(name.textContent!.trim()).toBe('+201012345678');
    expect(name.classList).toContain('ltr-text');
  });
});

describe('Shell toolbar overflow on a phone-width screen', () => {
  // At 390 px the row was wider than the screen, so the leftmost control (the account button) was
  // clipped to a sliver. The toolbar now clips its own row and the title shrinks first.
  const phone = {
    provide: BreakpointObserver,
    useValue: {
      observe: (query: string) => of({ matches: true, breakpoints: { [query]: true } }),
      isMatched: () => true,
    },
  };

  it('clips its own row and keeps the account button and the language toggle', async () => {
    const harness = setupPage(Shell, { role: 'ClinicStaff', providers: [phone] });
    await harness.settle();
    const toolbar = harness.el.querySelector('mat-toolbar')!;
    expect(getComputedStyle(toolbar).overflow).toBe('hidden');
    expect(harness.el.querySelector('.user-button')).not.toBeNull();
    expect(harness.el.querySelector('app-language-toggle button')).not.toBeNull();
  });
});
