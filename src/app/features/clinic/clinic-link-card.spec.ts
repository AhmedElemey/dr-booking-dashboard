import { answer, setupPage } from '../../../testing/phase2';
import { SKIP_ERROR_TOAST } from '../../core/http/http-context';
import { ClinicLinkCard } from './clinic-link-card';

const link = { url: 'https://drbooking.test/c/noor', slug: 'noor' };

async function open(on: boolean) {
  const h = setupPage(ClinicLinkCard, { role: 'ClinicStaff' });
  h.features.features.update((f) => ({ ...f, clinicQrCode: on }));
  h.fixture.detectChanges();
  if (on) answer(h.backend, 'GET', '/dashboard/clinic/link', link);
  await h.settle();
  return h;
}

describe('the clinic link card', () => {
  it('shows the clinic its link when the switch is on', async () => {
    const h = await open(true);

    expect(h.el.textContent).toContain('https://drbooking.test/c/noor');
    expect(h.el.textContent).toContain('Download the QR');
  });

  it('is absent when the switch is off', async () => {
    const h = await open(false);

    expect(h.el.textContent).not.toContain('https://drbooking.test/c/noor');
    expect(h.el.textContent).not.toContain('Download the QR');
  });

  it('says the domain is not set instead of printing a dead link', async () => {
    const h = setupPage(ClinicLinkCard, { role: 'ClinicStaff' });
    h.features.features.update((f) => ({ ...f, clinicQrCode: true }));
    h.fixture.detectChanges();
    const req = h.backend.expectOne((r) => r.url.endsWith('/dashboard/clinic/link'));
    // The card has its own words for this, so the shared error toast must not add "something went wrong" to them.
    expect(req.request.context.get(SKIP_ERROR_TOAST)).toBe(true);
    req.flush({ code: 'WEBSITE_DOMAIN_NOT_SET' }, { status: 409, statusText: 'Conflict' });
    await h.settle();

    expect(h.el.textContent).toContain('not set for this deployment yet');
  });

  it('leaves any other failure to the toast instead of claiming the domain is missing', async () => {
    const h = setupPage(ClinicLinkCard, { role: 'ClinicStaff' });
    h.features.features.update((f) => ({ ...f, clinicQrCode: true }));
    h.fixture.detectChanges();
    h.backend
      .expectOne((r) => r.url.endsWith('/dashboard/clinic/link'))
      .flush({ code: 'INTERNAL_ERROR' }, { status: 500, statusText: 'Server Error' });
    await h.settle();

    expect(h.el.textContent).not.toContain('not set for this deployment yet');
    expect(h.snackOpen).toHaveBeenCalled();
  });

  it('copies the link to the clipboard', async () => {
    const h = await open(true);
    // jsdom has no clipboard, so the test provides the one the card writes to.
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

    await h.fixture.componentInstance['copy']();

    expect(writeText).toHaveBeenCalledWith('https://drbooking.test/c/noor');
  });
});
