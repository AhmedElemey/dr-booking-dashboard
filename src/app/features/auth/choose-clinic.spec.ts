import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { Membership } from '../../core/api/models';
import { AuthService } from '../../core/auth/auth.service';
import { API_ROOT } from '../../core/config/api-url';
import { applyBrand } from '../../core/config/brand';
import en from '../../../../public/i18n/en.json';
import { provideTestTranslations } from '../../../testing/test-providers';
import { ChooseClinic } from './choose-clinic';

const text = applyBrand(en, 'en');

const memberships: Membership[] = [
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
];

const staff = {
  id: 'u1',
  phone: '+201012345678',
  fullName: 'Mona',
  role: 'ClinicStaff' as const,
  preferredLanguage: 'ar' as const,
  clinicId: 'c1',
};

describe('ChooseClinic', () => {
  let backend: HttpTestingController;
  let auth: AuthService;
  let router: Router;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [ChooseClinic],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTestTranslations('en'),
      ],
    }).compileComponents();
    backend = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
    auth.accessToken.set('a');
    auth.user.set(staff);
    auth.memberships.set(memberships);
  });

  afterEach(() => backend.verify());

  async function setup() {
    const fixture = TestBed.createComponent(ChooseClinic);
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, buttons: [...el.querySelectorAll<HTMLButtonElement>('button.clinic')] };
  }

  it('lists every clinic the account works in, with the role held there', async () => {
    const { el, buttons } = await setup();
    expect(buttons).toHaveLength(2);
    expect(el.textContent).toContain('Bakly Clinic');
    expect(el.textContent).toContain('Sara Clinic');
    expect(el.textContent).toContain(text.roles.ClinicStaff);
    expect(el.textContent).toContain(text.roles.Doctor);
    expect(el.textContent).toContain(text.chooseClinic.current);
  });

  it('signs in to the chosen clinic and opens its home screen', async () => {
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    const { fixture, buttons } = await setup();

    buttons[1].click();
    fixture.detectChanges();

    const req = backend.expectOne(`${API_ROOT}/auth/clinic`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ clinicId: 'c2' });
    req.flush({
      accessToken: 'a2',
      refreshToken: 'r2',
      expiresIn: 900,
      isNewUser: false,
      user: { ...staff, role: 'Doctor', clinicId: 'c2', doctorId: 'd1' },
      memberships,
    });
    await fixture.whenStable();

    expect(auth.accessToken()).toBe('a2');
    expect(auth.user()?.clinicId).toBe('c2');
    expect(navigate).toHaveBeenCalledWith('/agenda');
  });

  it('shows the localized error and stays put when the clinic cannot be opened', async () => {
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    const { fixture, el, buttons } = await setup();

    buttons[1].click();
    fixture.detectChanges();
    backend
      .expectOne(`${API_ROOT}/auth/clinic`)
      .flush({ code: 'NOT_FOUND', status: 404 }, { status: 404, statusText: 'Not Found' });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.querySelector('[role=alert]')?.textContent).toContain(text.errors.NOT_FOUND);
    expect(navigate).not.toHaveBeenCalled();
    expect(auth.user()?.clinicId).toBe('c1');
  });
});
