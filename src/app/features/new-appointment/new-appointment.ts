import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { MatButton } from '@angular/material/button';
import { MatError, MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatOption, MatSelect } from '@angular/material/select';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { debounceTime, distinctUntilChanged } from 'rxjs';

import { AppointmentsApi } from '../../core/api/appointments.api';
import { DoctorsApi } from '../../core/api/doctors.api';
import { PatientsApi } from '../../core/api/patients.api';
import {
  AppointmentMode,
  DashboardAppointment,
  Doctor,
  Service,
  Slot,
} from '../../core/api/models';
import { FeaturesService } from '../../core/config/features.service';
import { LanguageService } from '../../core/i18n/language.service';
import { localized } from '../../core/i18n/localized';
import { addDays } from '../../core/time/clinic-time';
import { ClinicTime } from '../../core/time/clinic-time.service';
import { isolatePhone } from '../../core/format/phone';
import { Clock } from '../../core/time/clock';
import { futureSlots } from '../../core/time/future-slots';
import { egyptPhoneValidator, normalizeEgyptPhone } from '../../core/validators/phone';
import { SlotPicker } from '../../shared/slot-picker';
import { PhonePipe } from '../../shared/phone.pipe';

const LOOKAHEAD_DAYS = 14;

/** Phone-in booking: staff or doctor books an open slot on behalf of a patient. */
@Component({
  selector: 'app-new-appointment',
  imports: [
    PhonePipe,
    ReactiveFormsModule,
    RouterLink,
    MatButton,
    MatFormField,
    MatLabel,
    MatHint,
    MatError,
    MatInput,
    MatSelect,
    MatOption,
    MatIcon,
    MatButtonToggleGroup,
    MatButtonToggle,
    TranslatePipe,
    SlotPicker,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './new-appointment.html',
  styleUrl: './new-appointment.scss',
})
export class NewAppointment {
  private readonly fb = inject(FormBuilder);
  private readonly appointmentsApi = inject(AppointmentsApi);
  private readonly doctorsApi = inject(DoctorsApi);
  private readonly patientsApi = inject(PatientsApi);
  private readonly languages = inject(LanguageService);
  private readonly clock = inject(Clock);
  protected readonly features = inject(FeaturesService);
  protected readonly clinicTime = inject(ClinicTime);
  /** A number inside a translated sentence has no element to isolate it, so it carries its own isolate characters. */
  protected readonly isolatePhone = isolatePhone;

  protected readonly doctors = signal<Doctor[]>([]);
  protected readonly services = signal<Service[]>([]);
  protected readonly openSlots = signal<Slot[]>([]);
  /** The days this doctor is away in the same window: the picker never offers his times on them. */
  protected readonly leaveDates = signal<string[]>([]);
  protected readonly selectedSlot = signal<Slot | null>(null);
  protected readonly slotsLoaded = signal(false);
  protected readonly saving = signal(false);
  protected readonly created = signal<DashboardAppointment | null>(null);
  protected readonly slotMissing = signal(false);
  /**
   * The phone already belongs to a patient. The API keeps that record and its name, so the desk
   * has to see whose number it is before saving instead of finding out on the confirmation.
   */
  protected readonly existingPatient = signal<{
    fullName: string | null;
    phone: string;
    noShowInWindow: number | null;
  } | null>(null);

  private readonly route = inject(ActivatedRoute);

  protected readonly form = this.fb.nonNullable.group({
    doctorId: ['', Validators.required],
    serviceId: [''],
    patientPhone: ['', [Validators.required, egyptPhoneValidator]],
    patientName: ['', [Validators.required, Validators.maxLength(120)]],
    patientNote: ['', Validators.maxLength(500)],
    mode: ['InPerson' as AppointmentMode],
  });

  constructor() {
    // Only a published doctor can be booked, so an unpublished one is not
    // offered here at all: picking it filled the calendar with an empty day and
    // no reason for it (QA QC-02).
    this.form.controls.patientPhone.valueChanges
      .pipe(debounceTime(400), distinctUntilChanged(), takeUntilDestroyed())
      .subscribe((phone) => this.lookUpPatient(phone));
    this.doctorsApi.list().subscribe((doctors) => {
      const published = doctors.filter((d) => d.isPublished);
      this.doctors.set(published);
      // A screen that knows who to book — the patients due back, for one — opens this page with the doctor and the
      // patient already named, so the desk does not look either of them up again (F4.3).
      const wanted = this.route.snapshot.queryParamMap.get('doctorId');
      const preselected = wanted ? published.find((d) => d.id === wanted) : undefined;
      if (preselected) this.chooseDoctor(preselected.id);
      else if (published.length === 1) this.chooseDoctor(published[0].id);

      const phone = this.route.snapshot.queryParamMap.get('phone');
      if (phone) this.form.controls.patientPhone.setValue(phone);
    });
  }

  private lookUpPatient(phone: string): void {
    const normalized = normalizeEgyptPhone(phone);
    // The patients list is part of patientRecords: while the switch is off the API refuses the search, and the refusal
    // would show an error over a booking that works.
    if (!normalized || !this.features.isOn('patientRecords')) {
      this.existingPatient.set(null);
      return;
    }
    this.patientsApi.list(normalized).subscribe({
      next: (page) => {
        // The list is a search, so match the number itself rather than the first row.
        const match = page.items.find((p) => normalizeEgyptPhone(p.phone) === normalized);
        // A record with no saved name has nothing to tell the desk, so the hint stays away.
        const name = match?.fullName?.trim();
        this.existingPatient.set(
          name
            ? {
                fullName: name,
                phone: normalized,
                noShowInWindow: match?.noShowAlert ? (match.noShowInWindow ?? 0) : null,
              }
            : null,
        );
      },
      error: () => this.existingPatient.set(null),
    });
  }

  /** Video is offered only when the feature is on and the chosen doctor has it enabled. */
  protected offersVideo(): boolean {
    const id = this.form.controls.doctorId.value;
    return (
      this.features.isOn('videoConsultation') &&
      this.doctors().some((d) => d.id === id && d.offersVideo === true)
    );
  }

  protected doctorName(doctor: Doctor): string {
    return localized(this.languages.language(), doctor.nameAr, doctor.nameEn);
  }

  protected serviceName(service: Service): string {
    return localized(this.languages.language(), service.nameAr, service.nameEn);
  }

  protected chooseDoctor(doctorId: string): void {
    this.form.controls.doctorId.setValue(doctorId);
    this.form.controls.serviceId.setValue('');
    this.form.controls.mode.setValue('InPerson');
    this.selectedSlot.set(null);
    this.slotMissing.set(false);
    this.services.set([]);
    this.openSlots.set([]);
    this.slotsLoaded.set(false);
    this.loadSlots(doctorId);
    this.doctorsApi
      .services(doctorId)
      .subscribe((services) => this.services.set(services.filter((s) => s.isActive)));
  }

  private loadSlots(doctorId: string): void {
    const today = this.clinicTime.today();
    this.doctorsApi
      .slots(doctorId, { from: today, to: addDays(today, LOOKAHEAD_DAYS - 1), status: 'Open' })
      .subscribe(({ slots, leaveDates }) => {
        // Like the public site, hide slots whose start time has already passed, and never offer a day the doctor is away.
        this.leaveDates.set(leaveDates);
        this.openSlots.set(futureSlots(slots, this.clock.now()));
        this.slotsLoaded.set(true);
      });
  }

  protected selectSlot(slot: Slot): void {
    this.selectedSlot.set(slot);
    this.slotMissing.set(false);
  }

  protected submit(): void {
    const slot = this.selectedSlot();
    this.slotMissing.set(!slot);
    if (this.form.invalid || !slot || this.saving()) {
      this.form.markAllAsTouched();
      return;
    }
    const value = this.form.getRawValue();
    this.saving.set(true);
    this.appointmentsApi
      .create({
        slotId: slot.id,
        serviceId: value.serviceId || null,
        patientPhone: normalizeEgyptPhone(value.patientPhone)!,
        patientName: value.patientName.trim(),
        patientNote: value.patientNote.trim() || null,
        // Only sent when the doctor offers video, so a switched-off feature never sees the field.
        ...(this.offersVideo() ? { mode: value.mode } : {}),
      })
      .subscribe({
        next: (appointment) => {
          this.saving.set(false);
          this.created.set(appointment);
        },
        error: () => {
          this.saving.set(false);
          // Most likely SLOT_TAKEN / SLOT_UNAVAILABLE: refresh what is really open.
          this.selectedSlot.set(null);
          this.loadSlots(value.doctorId);
        },
      });
  }

  protected another(): void {
    const doctorId = this.form.controls.doctorId.value;
    this.created.set(null);
    this.form.reset({ doctorId });
    this.selectedSlot.set(null);
    this.chooseDoctor(doctorId);
  }
}
