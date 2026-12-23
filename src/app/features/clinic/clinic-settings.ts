import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatError, MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatOption, MatSelect } from '@angular/material/select';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { ClinicApi, ClinicFeature } from '../../core/api/clinic.api';
import { Clinic, PlaceCity, PlaceGovernorate } from '../../core/api/models';
import { AuthService } from '../../core/auth/auth.service';
import { FeaturesService } from '../../core/config/features.service';
import { ToastService } from '../../core/http/toast.service';
import { ClinicTime } from '../../core/time/clinic-time.service';
import { ClinicLinkCard } from './clinic-link-card';
import { NoShowSettings } from './no-show-settings';
import { PlanDiscountSettings } from './plan-discount-settings';

/** Clinic info: editable by staff, read-only for doctors. */
@Component({
  selector: 'app-clinic-settings',
  imports: [
    ReactiveFormsModule,
    MatButton,
    MatFormField,
    MatLabel,
    MatHint,
    MatError,
    MatInput,
    MatOption,
    MatSelect,
    MatIcon,
    MatSlideToggle,
    TranslatePipe,
    NoShowSettings,
    PlanDiscountSettings,
    ClinicLinkCard,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page narrow">
      <div class="page-title">
        <h1>{{ 'clinic.title' | translate }}</h1>
      </div>

      <app-clinic-link-card />

      @if (!canEdit()) {
        <p class="readonly muted"><mat-icon>lock</mat-icon>{{ 'clinic.readOnly' | translate }}</p>
      }

      <form class="panel box" [formGroup]="form" (ngSubmit)="save()" novalidate>
        <div class="form-grid">
          <mat-form-field appearance="outline">
            <mat-label>{{ 'clinic.nameAr' | translate }}</mat-label>
            <input matInput formControlName="nameAr" dir="rtl" />
            @if (form.controls.nameAr.hasError('required')) {
              <mat-error>{{ 'validation.required' | translate }}</mat-error>
            }
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>{{ 'clinic.nameEn' | translate }}</mat-label>
            <input matInput formControlName="nameEn" dir="ltr" />
            @if (form.controls.nameEn.hasError('required')) {
              <mat-error>{{ 'validation.required' | translate }}</mat-error>
            }
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>{{ 'clinic.addressAr' | translate }}</mat-label>
            <input matInput formControlName="addressAr" dir="rtl" />
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>{{ 'clinic.addressEn' | translate }}</mat-label>
            <input matInput formControlName="addressEn" dir="ltr" />
          </mat-form-field>
          <!-- The place comes from the platform's own list, governorate then city, both required (item 13): the clinic
               sits in a row the console and the patient search both know. -->
          <mat-form-field appearance="outline">
            <mat-label>{{ 'clinic.governorate' | translate }}</mat-label>
            <mat-select formControlName="governorateId">
              @for (governorate of governorates(); track governorate.id) {
                <mat-option [value]="governorate.id">{{ governorate.name }}</mat-option>
              }
            </mat-select>
            @if (form.controls.governorateId.hasError('required')) {
              <mat-error>{{ 'validation.required' | translate }}</mat-error>
            }
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>{{ 'clinic.city' | translate }}</mat-label>
            <mat-select formControlName="cityId" [disabled]="!form.controls.governorateId.value || !canEdit()">
              @for (city of cities(); track city.id) {
                <mat-option [value]="city.id">{{ city.name }}</mat-option>
              }
            </mat-select>
            @if (form.controls.cityId.hasError('required')) {
              <mat-error>{{ 'validation.required' | translate }}</mat-error>
            }
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>{{ 'clinic.phone' | translate }}</mat-label>
            <input matInput type="tel" formControlName="phone" dir="ltr" />
            @if (form.controls.phone.hasError('required')) {
              <mat-error>{{ 'validation.required' | translate }}</mat-error>
            }
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>{{ 'clinic.latitude' | translate }}</mat-label>
            <input matInput type="number" step="any" formControlName="latitude" dir="ltr" />
            @if (form.controls.latitude.invalid) {
              <mat-error>{{ 'validation.latitude' | translate }}</mat-error>
            }
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>{{ 'clinic.longitude' | translate }}</mat-label>
            <input matInput type="number" step="any" formControlName="longitude" dir="ltr" />
            @if (form.controls.longitude.invalid) {
              <mat-error>{{ 'validation.longitude' | translate }}</mat-error>
            }
          </mat-form-field>
          <mat-form-field appearance="outline" class="full">
            <mat-label>{{ 'clinic.timezone' | translate }}</mat-label>
            <input matInput [value]="timezoneLabel()" readonly dir="auto" />
            <mat-hint>{{ 'clinic.timezoneHint' | translate }}</mat-hint>
          </mat-form-field>
          <mat-slide-toggle class="full" formControlName="showPrices">{{
            'clinic.showPrices' | translate
          }}</mat-slide-toggle>
          @if (!canEdit()) {
            <p class="full locked muted">
              <mat-icon>lock</mat-icon>{{ 'clinic.pricesReadOnly' | translate }}
            </p>
          }
          @if (!pricesAllowed()) {
            <p class="full locked muted">
              <mat-icon>lock</mat-icon>{{ 'clinic.pricesLocked' | translate }}
            </p>
          }
        </div>

        @if (canEdit()) {
          <div class="row">
            <button mat-flat-button type="submit" [disabled]="saving()">
              {{ 'common.save' | translate }}
            </button>
          </div>
        }
      </form>

      @if (isClinicAdmin()) {
        <section class="panel box dental">
          <h2>{{ 'clinic.dentalTitle' | translate }}</h2>
          <p class="muted">{{ 'clinic.dentalHint' | translate }}</p>
          @for (feature of dentalFeatures(); track feature.key) {
            <div class="dental-row">
              <span>{{ labelOf(feature.key) | translate }}</span>
              @if (feature.pinned) {
                <span class="muted pinned">{{ 'clinic.dentalPinned' | translate }}</span>
              }
              <mat-slide-toggle
                [checked]="feature.enabled"
                [disabled]="feature.pinned"
                (change)="toggleDental(feature, $event.checked)"
              >
              </mat-slide-toggle>
            </div>
          }
        </section>
      }

      @if (noShowRuleOn()) {
        <app-no-show-settings />
      }

      @if (planDiscountOn()) {
        <app-plan-discount-settings />
      }
    </div>
  `,
  styles: `
    .narrow {
      max-inline-size: 860px;
    }
    .box {
      padding: 24px;
    }
    .readonly,
    .locked {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .row {
      display: flex;
      justify-content: flex-end;
    }
  `,
})
export class ClinicSettings {
  private readonly api = inject(ClinicApi);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthService);
  private readonly clinicTime = inject(ClinicTime);
  private readonly translate = inject(TranslateService);
  private readonly features = inject(FeaturesService);

  /** Clinic staff edit the clinic's settings; a doctor who owns the clinic is its admin and edits them too (#80). */
  /** The dental switches are the clinic admin's, the same rule the API applies. */
  protected readonly isClinicAdmin = computed(() => this.auth.isClinicAdmin());

  protected readonly canEdit = computed(
    () => this.auth.role() === 'ClinicStaff' || this.auth.isClinicAdmin(),
  );
  /** Super admin's publicPrices feature for this clinic; when off, the clinic's own switch is locked. */
  protected readonly pricesAllowed = computed(() => this.features.features().publicPrices);
  protected readonly saving = signal(false);
  protected readonly timezone = signal('Africa/Cairo');

  /** The platform's place list, and whether it could be loaded at all. */
  private readonly places = signal<PlaceGovernorate[]>([]);
  protected readonly governorates = computed(() => this.places());
  protected readonly placesFailed = signal(false);

  /** The clinic this screen loaded, so the place selects can open on it once the list arrives. */
  private clinic?: Clinic;

  /** A friendly name for the clinic timezone; unknown zones show their IANA name. */
  protected timezoneLabel(): string {
    const key = `timezoneNames.${this.timezone()}`;
    const label = this.translate.instant(key);
    return label === key ? this.timezone() : label;
  }

  protected readonly form = this.fb.group({
    nameAr: ['', Validators.required],
    nameEn: ['', Validators.required],
    addressAr: [''],
    addressEn: [''],
    governorateId: ['', Validators.required],
    cityId: ['', Validators.required],
    phone: ['', Validators.required],
    showPrices: [true],
    latitude: [null as number | null, [Validators.min(-90), Validators.max(90)]],
    longitude: [null as number | null, [Validators.min(-180), Validators.max(180)]],
  });

  /** The dental parts this clinic opens and closes for itself: the chart today, the plan and its installments after. */
  protected readonly dentalFeatures = signal<ClinicFeature[]>([]);

  /** The no-show rule is the clinic admin's, and it only exists while the console has the switch on. */
  protected readonly noShowRuleOn = computed(
    () => this.isClinicAdmin() && this.features.isOn('noShowRule'),
  );

  /** The cap on plan discounts is the clinic admin's, and it only exists while the switch is on. */
  protected readonly planDiscountOn = computed(
    () => this.isClinicAdmin() && this.features.isOn('treatmentPlanDiscount'),
  );

  protected labelOf(key: string): string {
    return `clinic.dental.${key}`;
  }

  protected toggleDental(feature: ClinicFeature, enabled: boolean): void {
    this.api.setDentalFeatures({ [feature.key]: enabled }).subscribe({
      next: (rows) => this.dentalFeatures.set(rows),
      error: () => this.loadDental(),
    });
  }

  private loadDental(): void {
    if (!this.isClinicAdmin()) return;
    this.api.dentalFeatures().subscribe((rows) => this.dentalFeatures.set(rows));
  }

  constructor() {
    if (!this.canEdit()) this.form.disable();
    effect(() => {
      const control = this.form.controls.showPrices;
      if (!this.canEdit()) return;
      if (this.pricesAllowed()) control.enable({ emitEvent: false });
      else control.disable({ emitEvent: false });
    });
    // A different governorate drops a city that does not belong to it.
    this.form.controls.governorateId.valueChanges.subscribe(() => {
      if (!this.cities().some((city) => city.id === this.form.controls.cityId.value)) {
        this.form.controls.cityId.setValue('');
      }
    });
    this.api.places().subscribe({
      next: (places) => {
        this.places.set(places);
        this.preselectPlace();
      },
      // Without the list the two selects stay empty and the form cannot be saved: the API's message says why.
      error: () => this.placesFailed.set(true),
    });
    this.api.get().subscribe((clinic) => this.apply(clinic));
    this.loadDental();
  }

  /** The cities of the governorate the owner picked. */
  protected cities(): PlaceCity[] {
    return this.governorates().find((one) => one.id === this.form.controls.governorateId.value)?.cities ?? [];
  }

  /** Opens on the place the clinic already sits in, matched by name for a clinic placed before the list existed. */
  private preselectPlace(): void {
    const clinic = this.clinic;
    if (!clinic) return;
    const governorate =
      this.governorates().find((one) => one.id === clinic.governorateId) ??
      this.governorates().find((one) => one.name === clinic.region);
    const city = governorate?.cities.find((one) => one.id === clinic.cityId) ??
      governorate?.cities.find((one) => one.name === clinic.city);
    this.form.patchValue({ governorateId: governorate?.id ?? '', cityId: city?.id ?? '' }, { emitEvent: false });
  }

  private apply(clinic: Clinic): void {
    this.clinic = clinic;
    this.timezone.set(clinic.timezone);
    this.form.reset({
      nameAr: clinic.nameAr,
      nameEn: clinic.nameEn,
      addressAr: clinic.addressAr ?? '',
      addressEn: clinic.addressEn ?? '',
      governorateId: clinic.governorateId ?? '',
      cityId: clinic.cityId ?? '',
      phone: clinic.phone,
      showPrices: clinic.showPrices,
      latitude: clinic.latitude ?? null,
      longitude: clinic.longitude ?? null,
    });
    this.preselectPlace();
    // reset() hands every control back its value, and a doctor may only read this screen: without
    // this the prices switch came back looking live for a role that cannot save it (D-02).
    if (!this.canEdit()) this.form.disable();
  }

  protected save(): void {
    if (this.form.invalid || this.saving() || !this.canEdit()) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    this.saving.set(true);
    this.api
      .update({
        nameAr: v.nameAr!.trim(),
        nameEn: v.nameEn!.trim(),
        addressAr: v.addressAr!.trim(),
        addressEn: v.addressEn!.trim(),
        // The ids are what the server stores; the city's English name travels with them for the display copy.
        governorateId: v.governorateId || null,
        cityId: v.cityId || null,
        city: this.cities().find((city) => city.id === v.cityId)?.name ?? this.clinic?.city ?? '',
        phone: v.phone!.trim(),
        showPrices: v.showPrices ?? true,
        latitude: v.latitude === null || v.latitude === ('' as unknown) ? null : Number(v.latitude),
        longitude:
          v.longitude === null || v.longitude === ('' as unknown) ? null : Number(v.longitude),
      })
      .subscribe({
        next: (clinic) => {
          this.saving.set(false);
          this.apply(clinic);
          this.clinicTime.timezone.set(clinic.timezone);
          this.toast.success('clinic.saved');
        },
        error: () => this.saving.set(false),
      });
  }
}
