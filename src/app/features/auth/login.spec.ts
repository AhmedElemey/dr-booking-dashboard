import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router, provideRouter } from '@angular/router';

import { applyBrand } from '../../core/config/brand';
import en from '../../../../public/i18n/en.json';
import { environment } from '../../../environments/environment';
import { provideTestTranslations } from '../../../testing/test-providers';
import { API_ROOT } from '../../core/config/api-url';
import { Login } from './login';

describe('Login', () => {
  let backend: HttpTestingController;
  let snackOpen: ReturnType<typeof vi.fn>;
  let snackDismiss: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    localStorage.clear();
    snackOpen = vi.fn();
    snackDismiss = vi.fn();
    await TestBed.configureTestingModule({
      imports: [Login],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTestTranslations('en'),
        { provide: MatSnackBar, useValue: { open: snackOpen, dismiss: snackDismiss } },
      ],
    }).compileComponents();
    backend = TestBed.inject(HttpTestingController);
  });

  async function setup() {
    const fixture = TestBed.createComponent(Login);
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const type = async (selector: string, value: string) => {
      const input = el.querySelector<HTMLInputElement>(selector)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const submit = async () => {
      el.querySelector('form')!.dispatchEvent(new Event('submit'));
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    return { fixture, el, type, submit };
  }

  it('blocks an invalid phone number and shows a validation message', async () => {
    const { el, type, submit } = await setup();
    await type('input[type=tel]', '12345');
    await submit();
    backend.expectNone(`${API_ROOT}/auth/otp/request`);
    expect(el.textContent).toContain(en.validation.egyptPhone);
  });

  it('sends the normalized E.164 number and moves to the code step', async () => {
    const { type, submit } = await setup();
    await type('input[type=tel]', '010 1234 5678');
    await submit();
    const req = backend.expectOne(`${API_ROOT}/auth/otp/request`);
    expect(req.request.body).toEqual({ phone: '+201012345678' });
    req.flush(null);
    await Promise.resolve();
    expect(req.request.method).toBe('POST');
  });

  it('shows the code in a toast when the backend hands it back (dev-only reveal)', async () => {
    const { fixture, el, type, submit } = await setup();
    await type('input[type=tel]', '010 1234 5678');
    await submit();
    backend.expectOne(`${API_ROOT}/auth/otp/request`).flush({ devOtp: '654321' });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(snackOpen).toHaveBeenCalledTimes(1);
    const [message, action, config] = snackOpen.mock.calls[0] as [
      string,
      string,
      { duration: number; panelClass: string },
    ];
    expect(message).toContain('654321');
    expect(message).toContain('(test mode)');
    // The action closes it, and the duration leaves time to read and type the code.
    expect(action).toBe(en.common.close);
    expect(config.duration).toBeGreaterThanOrEqual(20000);
    // The panel class is what styles.scss paints amber, so the reveal does not look like a success or a failure.
    expect(config.panelClass).toBe('toast-reveal');
    // Nothing is left in the form where the code used to sit.
    expect(el.querySelector('[role=status]')).toBeNull();
  });

  it('shows no code when the response carries none', async () => {
    const { fixture, el, type, submit } = await setup();
    await type('input[type=tel]', '010 1234 5678');
    await submit();
    backend.expectOne(`${API_ROOT}/auth/otp/request`).flush(null);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(snackOpen).not.toHaveBeenCalled();
    expect(el.querySelector('[role=status]')).toBeNull();
  });

  it('shows the localized error inline for a wrong code and does not navigate', async () => {
    const { fixture, el, type, submit } = await setup();
    await type('input[type=tel]', '01012345678');
    await submit();
    backend.expectOne(`${API_ROOT}/auth/otp/request`).flush(null);
    await fixture.whenStable();
    fixture.detectChanges();

    await type('input.code-input', '000000');
    await submit();
    backend
      .expectOne(`${API_ROOT}/auth/otp/verify`)
      .flush({ code: 'OTP_INVALID', status: 400 }, { status: 400, statusText: 'Bad Request' });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el.querySelector('[role=alert]')?.textContent).toContain(en.errors.OTP_INVALID);
  });

  it('refuses Patient accounts with a clear message', async () => {
    const { fixture, el, type, submit } = await setup();
    await type('input[type=tel]', '01012345678');
    await submit();
    backend.expectOne(`${API_ROOT}/auth/otp/request`).flush(null);
    await fixture.whenStable();
    fixture.detectChanges();

    await type('input.code-input', '123456');
    await submit();
    backend.expectOne(`${API_ROOT}/auth/otp/verify`).flush({
      accessToken: 'a',
      refreshToken: 'r',
      expiresIn: 900,
      user: {
        id: 'u',
        phone: '+201012345678',
        fullName: 'P',
        role: 'Patient',
        preferredLanguage: 'ar',
      },
    });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el.querySelector('[role=alert]')?.textContent).toContain(
      applyBrand(en, 'en').errors.ROLE_NOT_ALLOWED,
    );
    expect(localStorage.getItem('drbooking.refreshToken')).toBeNull();
  });


  it('sends an account with more than one clinic to the clinic picker before anything loads', async () => {
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const navigateByUrl = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    const { fixture, el, type, submit } = await setup();
    await type('input[type=tel]', '01012345678');
    await submit();
    backend.expectOne(`${API_ROOT}/auth/otp/request`).flush(null);
    await fixture.whenStable();
    fixture.detectChanges();

    await type('input.code-input', '123456');
    await submit();
    backend.expectOne(`${API_ROOT}/auth/otp/verify`).flush({
      accessToken: 'a',
      refreshToken: 'r',
      expiresIn: 900,
      user: {
        id: 'u',
        phone: '+201012345678',
        fullName: 'Mona',
        role: 'ClinicStaff',
        preferredLanguage: 'ar',
        clinicId: 'c1',
      },
      memberships: [
        {
          clinicId: 'c1',
          clinicNameAr: 'عيادة بكري',
          clinicNameEn: 'Bakly Clinic',
          role: 'ClinicStaff',
          isClinicAdmin: true,
        },
        {
          clinicId: 'c2',
          clinicNameAr: 'عيادة سارة',
          clinicNameEn: 'Sara Clinic',
          role: 'Doctor',
          doctorId: 'd1',
          isClinicAdmin: false,
        },
      ],
    });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(navigate).toHaveBeenCalledWith(['/choose-clinic'], { queryParams: {} });
    expect(navigateByUrl).not.toHaveBeenCalled();
    expect(el.querySelector('[role=alert]')).toBeNull();
  });

  it('clears the revealed code once the code is accepted', async () => {
    const router = TestBed.inject(Router);
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    const { fixture, type, submit } = await setup();
    await type('input[type=tel]', '01012345678');
    await submit();
    backend.expectOne(`${API_ROOT}/auth/otp/request`).flush({ devOtp: '654321' });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(snackDismiss).not.toHaveBeenCalled();

    await type('input.code-input', '654321');
    await submit();
    backend.expectOne(`${API_ROOT}/auth/otp/verify`).flush({
      accessToken: 'a',
      refreshToken: 'r',
      expiresIn: 900,
      user: {
        id: 'u',
        phone: '+201012345678',
        fullName: 'Mona',
        role: 'ClinicStaff',
        preferredLanguage: 'ar',
        clinicId: 'c1',
      },
    });
    await fixture.whenStable();
    fixture.detectChanges();
    // The code has been used, so the toast that showed it goes with it instead of hanging over the agenda.
    expect(snackDismiss).toHaveBeenCalledTimes(1);
  });

  it('leaves the toast alone when the code is refused', async () => {
    const { fixture, type, submit } = await setup();
    await type('input[type=tel]', '01012345678');
    await submit();
    backend.expectOne(`${API_ROOT}/auth/otp/request`).flush({ devOtp: '654321' });
    await fixture.whenStable();
    fixture.detectChanges();

    await type('input.code-input', '111111');
    await submit();
    backend
      .expectOne(`${API_ROOT}/auth/otp/verify`)
      .flush({ code: 'OTP_INVALID', status: 400 }, { status: 400, statusText: 'Bad Request' });
    await fixture.whenStable();
    fixture.detectChanges();
    // The code can still be typed again, so its reveal stays on screen.
    expect(snackDismiss).not.toHaveBeenCalled();
  });

  it('hides the demo banner by default and shows it only when hostedTest is on', async () => {
    const { fixture, el } = await setup();
    expect(el.querySelector('.demo-banner')).toBeNull();
    fixture.destroy();

    (environment as { hostedTest: boolean }).hostedTest = true;
    const fixture2 = TestBed.createComponent(Login);
    fixture2.detectChanges();
    await fixture2.whenStable();
    fixture2.detectChanges();
    expect((fixture2.nativeElement as HTMLElement).querySelector('.demo-banner')).not.toBeNull();
    fixture2.destroy();
    (environment as { hostedTest: boolean }).hostedTest = false;
  });
});
