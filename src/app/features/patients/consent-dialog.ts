import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatOption, MatSelect } from '@angular/material/select';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { EMPTY, catchError, from, map, of, switchMap, throwError } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { ClinicApi } from '../../core/api/clinic.api';
import { PatientsApi } from '../../core/api/patients.api';
import { PatientAppointment } from '../../core/api/phase2.models';
import { AuthService } from '../../core/auth/auth.service';
import { BRAND } from '../../core/config/brand';
import { LanguageService } from '../../core/i18n/language.service';
import { ToastService } from '../../core/http/toast.service';
import { ClinicTime } from '../../core/time/clinic-time.service';
import {
  CONSENT_TEMPLATES,
  ConsentTemplateId,
  GENERAL_CONSENT_TEMPLATES,
  renderConsentPng,
} from './consent-form';

export interface ConsentDialogData {
  userId: string;
  familyMemberId: string | null;
  patientName: string;
  /** The account holder who signs for a child; null when the patient signs. */
  guardianName: string | null;
  /** The patient's appointments, for choosing the doctor named on the form. */
  appointments: PatientAppointment[];
}

/** A consent form the patient signs on screen. Saved as a private PNG attachment on the record. */
@Component({
  selector: 'app-consent-dialog',
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButton,
    MatFormField,
    MatLabel,
    MatInput,
    MatSelect,
    MatOption,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ 'consent.title' | translate }}</h2>
    <mat-dialog-content>
      <form [formGroup]="form" class="form">
        @if (templates().length) {
          <mat-form-field appearance="outline">
            <mat-label>{{ 'consent.template' | translate }}</mat-label>
            <mat-select formControlName="template" (selectionChange)="pick($event.value)">
              @for (t of templates(); track t) {
                <mat-option [value]="t">{{
                  'consent.templates.' + t + '.label' | translate
                }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
        }
        <mat-form-field appearance="outline">
          <mat-label>{{ 'consent.appointment' | translate }}</mat-label>
          <mat-select formControlName="appointmentId">
            <mat-option value="">{{ 'consent.noAppointment' | translate }}</mat-option>
            @for (a of data.appointments; track a.id) {
              <mat-option [value]="a.id"
                >{{ clinicTime.date(a.startsAt, a.timezone) }} - {{ a.doctor.name }}</mat-option
              >
            }
          </mat-select>
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>{{ 'consent.text' | translate }}</mat-label>
          <textarea matInput rows="7" dir="auto" formControlName="text"></textarea>
        </mat-form-field>
      </form>
      <div class="sign-label">{{ 'consent.signHere' | translate }}</div>
      <canvas
        #pad
        class="pad"
        width="520"
        height="200"
        (pointerdown)="down($event)"
        (pointermove)="move($event)"
        (pointerup)="up()"
        (pointerleave)="up()"
      ></canvas>
      <button mat-button type="button" (click)="clear()">{{ 'consent.clear' | translate }}</button>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | translate }}</button>
      <button
        mat-flat-button
        type="button"
        [disabled]="saving() || form.invalid || !signed() || !clinicKnown()"
        (click)="save()"
      >
        {{ 'consent.save' | translate }}
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    .form {
      display: grid;
      gap: 4px;
      min-inline-size: min(560px, 80vw);
    }
    .sign-label {
      font: var(--mat-sys-label-large);
      margin-block: 4px;
    }
    .pad {
      display: block;
      inline-size: 100%;
      max-inline-size: 520px;
      block-size: 200px;
      border: 1px dashed var(--mat-sys-outline);
      border-radius: 8px;
      background: #fff;
      touch-action: none;
      cursor: crosshair;
    }
  `,
})
export class ConsentDialog {
  protected readonly data = inject<ConsentDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<ConsentDialog, boolean>);
  private readonly fb = inject(FormBuilder);
  private readonly api = inject(PatientsApi);
  private readonly translate = inject(TranslateService);
  private readonly language = inject(LanguageService);
  protected readonly clinicTime = inject(ClinicTime);
  private readonly toast = inject(ToastService);
  private readonly clinicApi = inject(ClinicApi);

  constructor() {
    // Which forms this clinic signs is a property of the clinic: the dental ones are for a dental branch only.
    this.clinicApi
      .get()
      .pipe(
        catchError(() => of(null)),
        takeUntilDestroyed(),
      )
      .subscribe((clinic) => {
        this.isDental.set(clinic?.isDental === true);
        this.clinicKnown.set(true);
        // The clinic's own form opens filled in, but only if the doctor has not written anything yet: the clinic
        // answer arrives after the form was built. A dental clinic gets its general dental form, any other clinic
        // the general examination-and-treatment one.
        if (!this.form.controls.text.dirty) {
          const pick: ConsentTemplateId = this.isDental() ? 'general' : 'generalExam';
          this.form.controls.template.setValue(pick);
          this.form.controls.text.setValue(this.templateText(pick));
        }
      });
  }
  private readonly auth = inject(AuthService);

  /** The dental consent forms are for a dental clinic: another specialty gets the free-text form only. */
  protected readonly templates = computed(() =>
    this.isDental() ? CONSENT_TEMPLATES : GENERAL_CONSENT_TEMPLATES,
  );
  private readonly isDental = signal(false);
  /** The save waits for the clinic's answer: a consent signed before it arrives could carry the wrong form's name. */
  protected readonly clinicKnown = signal(false);
  protected readonly saving = signal(false);
  protected readonly signed = signal(false);
  private readonly pad = viewChild.required<ElementRef<HTMLCanvasElement>>('pad');
  private drawing = false;

  protected readonly form = this.fb.nonNullable.group({
    // Empty until the clinic says which forms it signs: a non-dental clinic gets the free-text form, whose saved
    // title is the plain «إقرار موافقة» rather than the name of a dental form.
    template: [null as ConsentTemplateId | null],
    text: ['', Validators.required],
    appointmentId: [this.todaysAppointmentId()],
  });

  /** Today's appointment (not cancelled), so the doctor on the form is the one seeing the patient. */
  private todaysAppointmentId(): string {
    const today = this.clinicTime.today();
    const match = this.data.appointments.find(
      (a) =>
        a.status !== 'Cancelled' &&
        a.status !== 'NoShow' &&
        this.clinicTime.dateKey(a.startsAt, a.timezone) === today,
    );
    return match?.id ?? '';
  }

  private templateText(id: ConsentTemplateId): string {
    return this.translate.instant(`consent.templates.${id}.text`);
  }

  protected pick(id: ConsentTemplateId): void {
    this.form.controls.text.setValue(this.templateText(id));
  }

  private point(e: PointerEvent): { x: number; y: number } {
    const canvas = this.pad().nativeElement;
    const r = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * canvas.width,
      y: ((e.clientY - r.top) / r.height) * canvas.height,
    };
  }

  protected down(e: PointerEvent): void {
    const ctx = this.pad().nativeElement.getContext('2d');
    if (!ctx) return;
    this.drawing = true;
    this.pad().nativeElement.setPointerCapture(e.pointerId);
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#111';
    const p = this.point(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + 0.1, p.y);
    ctx.stroke();
    this.signed.set(true);
  }

  protected move(e: PointerEvent): void {
    if (!this.drawing) return;
    const ctx = this.pad().nativeElement.getContext('2d');
    if (!ctx) return;
    const p = this.point(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }

  protected up(): void {
    this.drawing = false;
  }

  protected clear(): void {
    const canvas = this.pad().nativeElement;
    canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
    this.signed.set(false);
  }

  protected save(): void {
    if (this.saving() || this.form.invalid || !this.signed() || !this.clinicKnown()) return;
    const t = (key: string) => this.translate.instant(key);
    const v = this.form.getRawValue();
    const title = v.template ? t(`consent.templates.${v.template}.name`) : t('consent.title');
    this.saving.set(true);
    const lang = this.language.language();
    const now = new Date().toISOString();
    const user = this.auth.user();
    const guardian = this.data.guardianName;
    const appointment = this.data.appointments.find((a) => a.id === v.appointmentId);
    const doctorName = appointment?.doctor.name ?? (user?.role === 'Doctor' ? user.fullName : null);
    this.clinicApi
      .get()
      .pipe(
        map((clinic) => (lang === 'ar' ? clinic.nameAr : clinic.nameEn) || BRAND.name[lang]),
        catchError(() => of(BRAND.name[lang])),
        switchMap((clinicName) =>
          from(
            renderConsentPng({
              title,
              text: v.text.trim(),
              patientName: this.data.patientName,
              dateText: this.clinicTime.dateLong(now),
              timeText: this.clinicTime.time(now),
              clinicName,
              doctorName,
              guardianName: guardian,
              rtl: lang === 'ar',
              labels: {
                patient: t('consent.patient'),
                date: t('consent.date'),
                time: t('consent.time'),
                doctor: t('consent.doctor'),
                guardian: t('consent.guardian'),
                signature: t(guardian ? 'consent.guardianSignature' : 'consent.signature'),
              },
              signature: this.pad().nativeElement,
            }),
          ),
        ),
        catchError(() => {
          this.saving.set(false);
          this.toast.failure('consent.failed');
          return EMPTY;
        }),
        map((blob) => new File([blob], 'consent.png', { type: 'image/png' })),
        switchMap((file) =>
          this.api
            .createRecord(this.data.userId, {
              kind: 'Consent',
              title: `${t('consent.recordPrefix')}: ${title}`,
              body: null,
              visibleToPatient: false,
              appointmentId: appointment?.id ?? null,
              familyMemberId: this.data.familyMemberId,
            })
            .pipe(
              switchMap((entry) =>
                this.api.uploadAttachment(entry.id, file).pipe(
                  // The entry exists before the image does. If the upload fails, remove the empty
                  // entry so the record is not left with a consent that has no signed form.
                  catchError((error: unknown) =>
                    this.api.deleteRecord(entry.id).pipe(
                      catchError(() => of(null)),
                      switchMap(() => throwError(() => error)),
                    ),
                  ),
                ),
              ),
            ),
        ),
      )
      .subscribe({
        next: () => this.ref.close(true),
        error: () => this.saving.set(false),
      });
  }
}
