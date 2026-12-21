import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatError, MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatOption, MatSelect } from '@angular/material/select';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { MatTab, MatTabGroup } from '@angular/material/tabs';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { filter, of, switchMap } from 'rxjs';

import { ClinicApi } from '../../core/api/clinic.api';
import { DoctorsApi } from '../../core/api/doctors.api';
import { InsuranceApi } from '../../core/api/insurance.api';
import { Doctor, Service, Specialty } from '../../core/api/models';
import { InsuranceProvider } from '../../core/api/phase2.models';
import { AuthService } from '../../core/auth/auth.service';
import { FeaturesService } from '../../core/config/features.service';
import { LanguageService } from '../../core/i18n/language.service';
import { localized } from '../../core/i18n/localized';
import { ToastService } from '../../core/http/toast.service';
import { ConfirmDialog } from '../../shared/confirm-dialog';
import { DoctorLeaves } from '../leaves/doctor-leaves';
import { DoctorVerificationTab } from './doctor-verification-tab';
import { ServiceDialog } from './service-dialog';

export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** Doctor profile editor (bio, specialty, fee, photo, publish toggle) with the services tab. */
@Component({
  selector: 'app-doctor-editor',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatButton,
    MatIconButton,
    MatFormField,
    MatLabel,
    MatHint,
    MatError,
    MatInput,
    MatSelect,
    MatOption,
    MatSlideToggle,
    MatIcon,
    MatTabGroup,
    MatTab,
    TranslatePipe,
    DoctorLeaves,
    DoctorVerificationTab,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './doctor-editor.html',
  styleUrl: './doctor-editor.scss',
})
export class DoctorEditor {
  private readonly api = inject(DoctorsApi);
  private readonly clinicApi = inject(ClinicApi);
  private readonly fb = inject(FormBuilder);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(ToastService);
  private readonly insuranceApi = inject(InsuranceApi);
  private readonly auth = inject(AuthService);
  protected readonly features = inject(FeaturesService);
  protected readonly languages = inject(LanguageService);
  protected readonly listSeparator = this.languages.listSeparator;

  /** Route parameter `:id`. */
  readonly id = input.required<string>();

  protected readonly doctor = signal<Doctor | null>(null);
  protected readonly specialties = signal<Specialty[]>([]);
  protected readonly services = signal<Service[]>([]);
  protected readonly saving = signal(false);
  /** insurance: all clinic providers (staff only) and the ids this doctor accepts. */
  protected readonly providers = signal<InsuranceProvider[]>([]);
  protected readonly acceptedIds = signal<string[]>([]);
  protected readonly canEditInsurance = computed(
    () => this.auth.role() === 'ClinicStaff' || this.auth.isClinicAdmin(),
  );
  /** Reception is clinic staff without the clinic-admin flag: it reads a doctor but changes nothing on him. */
  protected readonly isReception = computed(
    () => this.auth.role() === 'ClinicStaff' && this.auth.user()?.isClinicAdmin !== true,
  );
  /** A doctor may edit his own bio and specialty; the fee, the name, the years and the published flag are his clinic
   *  admin's, so those controls are read-only for him instead of answering a 403 after he fills them in. */
  protected readonly basicsLocked = computed(
    () => (this.auth.role() === 'Doctor' && !this.auth.isClinicAdmin()) || this.isReception(),
  );
  /** The clinic admin, as on every other admin-only screen. */
  protected readonly isClinicAdmin = computed(() => this.auth.user()?.isClinicAdmin === true);
  /** The doctor reads his own price list; the admin manages it; reception sees neither. */
  /** doctorLeave: the admin manages every doctor's leaves, a doctor his own, and reception sees no tab. */
  protected readonly canSeeLeaves = computed(
    () =>
      this.features.isOn('doctorLeave') &&
      (this.isClinicAdmin() || this.auth.role() === 'Doctor'),
  );

  protected readonly canSeeServices = computed(
    () => this.isClinicAdmin() || this.auth.role() === 'Doctor',
  );
  /** Only a clinic admin or the doctor himself can save the profile at all. */
  protected readonly canSaveProfile = computed(() => !this.isReception());
  protected readonly uploading = signal(false);
  /** The clinic's own price switch (`GET /dashboard/clinic`): false means the clinic admin hid all prices. */
  protected readonly clinicShowPrices = signal(true);
  /** True when the doctor's prices reach nobody, whichever of the two switches is off. */
  protected readonly clinicPricesHidden = computed(
    () => !this.clinicShowPrices() || !this.features.isOn('publicPrices'),
  );
  /** Which of the two switches is doing it: the clinic's own first, the platform's otherwise. */
  protected readonly clinicPricesHiddenByClinic = computed(() => !this.clinicShowPrices());

  protected readonly form = this.fb.nonNullable.group({
    nameAr: ['', Validators.required],
    nameEn: ['', Validators.required],
    specialtyId: ['', Validators.required],
    bioAr: [''],
    bioEn: [''],
    yearsExperience: [null as number | null, [Validators.min(0), Validators.max(70)]],
    consultationFeeEgp: [null as number | null, Validators.min(0)],
    isPublished: [false],
    showPrices: [true],
    offersVideo: [false],
  });

  constructor() {
    // Lock what the signed-in role cannot change. This runs on the form itself rather than only through the template,
    // because a control inside a feature flag is not rendered at all and would otherwise stay editable underneath.
    effect(() => {
      const locked = this.basicsLocked();
      const reception = this.isReception();
      const setLocked = (name: keyof typeof this.form.controls, lock: boolean) => {
        const control = this.form.controls[name];
        if (lock && control.enabled) control.disable({ emitEvent: false });
        if (!lock && control.disabled) control.enable({ emitEvent: false });
      };
      for (const name of [
        'nameAr',
        'nameEn',
        'yearsExperience',
        'consultationFeeEgp',
        'isPublished',
        'offersVideo',
      ] as const) {
        setLocked(name, locked);
      }
      for (const name of ['bioAr', 'bioEn', 'specialtyId'] as const) {
        setLocked(name, reception);
      }
      // The price switch is the doctor's own: he may hide his prices himself, the clinic admin may do it for him,
      // and reception may not touch it.
      setLocked('showPrices', reception);
    });

    // Names come localized from the API, so reload them when the language changes.
    effect(() => {
      this.languages.language();
      this.api.specialties().subscribe((s) => this.specialties.set(s));
    });
    effect(() => {
      if (this.features.isOn('insurance') && this.canEditInsurance()) {
        this.insuranceApi.list().subscribe((list) => this.providers.set(list));
      }
    });
    // The hint under the price switch names whoever turned prices off, so the clinic's own switch is read once.
    this.clinicApi.get().subscribe({
      next: (clinic) => this.clinicShowPrices.set(clinic.showPrices ?? true),
      error: () => this.clinicShowPrices.set(true),
    });
    effect(() => {
      const id = this.id();
      this.api.get(id).subscribe((doctor) => this.applyDoctor(doctor));
      this.loadServices(id);
    });
  }

  private applyDoctor(doctor: Doctor): void {
    this.doctor.set(doctor);
    this.form.reset({
      nameAr: doctor.nameAr,
      nameEn: doctor.nameEn,
      specialtyId: doctor.specialtyId,
      bioAr: doctor.bioAr ?? '',
      bioEn: doctor.bioEn ?? '',
      yearsExperience: doctor.yearsExperience ?? null,
      consultationFeeEgp: doctor.consultationFeeEgp ?? null,
      isPublished: doctor.isPublished,
      showPrices: doctor.showPrices ?? true,
      offersVideo: doctor.offersVideo ?? false,
    });
    this.acceptedIds.set((doctor.insuranceProviders ?? []).map((p) => p.id));
  }

  protected title(): string {
    const d = this.doctor();
    return d ? localized(this.languages.language(), d.nameAr, d.nameEn) : '';
  }

  protected specialtyName(s: Specialty): string {
    return s.name;
  }

  protected providerName(p: InsuranceProvider): string {
    return localized(this.languages.language(), p.nameAr, p.nameEn);
  }

  protected serviceName(s: Service): string {
    return localized(this.languages.language(), s.nameAr, s.nameEn);
  }

  // ---- profile ----

  protected save(): void {
    if (this.form.invalid || this.saving()) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    this.saving.set(true);
    this.api
      .update(this.id(), {
        nameAr: v.nameAr.trim(),
        nameEn: v.nameEn.trim(),
        specialtyId: v.specialtyId,
        bioAr: v.bioAr.trim() || null,
        bioEn: v.bioEn.trim() || null,
        yearsExperience: v.yearsExperience === null ? null : Number(v.yearsExperience),
        consultationFeeEgp: v.consultationFeeEgp === null ? null : Number(v.consultationFeeEgp),
        isPublished: v.isPublished,
        showPrices: v.showPrices,
        // Feature-only field: the backend ignores it when the feature is off, so do not send it.
        ...(this.features.isOn('videoConsultation') ? { offersVideo: v.offersVideo } : {}),
      })
      .pipe(
        switchMap((doctor) =>
          this.features.isOn('insurance') && this.canEditInsurance()
            ? this.insuranceApi
                .setDoctorProviders(this.id(), this.acceptedIds())
                .pipe(switchMap(() => this.api.get(this.id())))
            : of(doctor),
        ),
      )
      .subscribe({
        next: (doctor) => {
          this.saving.set(false);
          this.applyDoctor(doctor);
          this.toast.success('doctors.saved');
        },
        error: () => this.saving.set(false),
      });
  }

  protected onPhotoSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (!PHOTO_TYPES.includes(file.type) || file.size > MAX_PHOTO_BYTES) {
      this.toast.failure('doctors.photoInvalid');
      return;
    }
    this.uploading.set(true);
    this.api.uploadPhoto(this.id(), file).subscribe({
      next: ({ photoUrl }) => {
        this.uploading.set(false);
        this.doctor.update((d) => (d ? { ...d, photoUrl } : d));
        this.toast.success('doctors.photoSaved');
      },
      error: () => this.uploading.set(false),
    });
  }

  /** Removes the doctor's photo after a confirmation: the button is next to the upload and reception does not get it. */
  protected removePhoto(): void {
    this.dialog
      .open(ConfirmDialog, {
        data: {
          titleKey: 'doctors.removePhotoTitle',
          messageKey: 'doctors.removePhotoMessage',
          confirmKey: 'doctors.removePhoto',
          destructive: true,
        },
      })
      .afterClosed()
      .pipe(
        filter((ok) => ok === true),
        switchMap(() => this.api.deletePhoto(this.id())),
      )
      .subscribe(() => {
        this.doctor.update((d) => (d ? { ...d, photoUrl: null } : d));
        this.toast.success('doctors.photoRemoved');
      });
  }

  // ---- services ----

  private loadServices(doctorId: string): void {
    this.api.services(doctorId).subscribe((services) => this.services.set(services));
  }

  protected openService(service?: Service): void {
    this.dialog
      .open(ServiceDialog, { data: { doctorId: this.id(), service } })
      .afterClosed()
      .pipe(filter((saved): saved is Service => !!saved))
      .subscribe(() => {
        this.toast.success('services.saved');
        this.loadServices(this.id());
      });
  }

  protected deactivate(service: Service): void {
    this.dialog
      .open(ConfirmDialog, {
        data: {
          titleKey: 'services.deleteTitle',
          messageKey: 'services.deleteMessage',
          messageParams: { name: this.serviceName(service) },
          confirmKey: 'services.delete',
          destructive: true,
        },
      })
      .afterClosed()
      .pipe(
        filter((ok) => ok === true),
        switchMap(() => this.api.deleteService(this.id(), service.id)),
      )
      .subscribe(() => {
        this.toast.success('services.deleted');
        this.loadServices(this.id());
      });
  }
}
