import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatOption, MatSelect } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, filter, of, switchMap } from 'rxjs';

import { ClinicApi } from '../../core/api/clinic.api';
import { PatientBlockState, PatientBlocksApi } from '../../core/api/patient-blocks.api';
import { PatientsApi } from '../../core/api/patients.api';
import { PatientDetail, RecordAccessRow, RecordEntry } from '../../core/api/phase2.models';
import { AuthService } from '../../core/auth/auth.service';
import { BRAND } from '../../core/config/brand';
import { FeaturesService } from '../../core/config/features.service';
import { ToastService } from '../../core/http/toast.service';
import { saveBlob } from '../../core/util/download';
import { ClinicTime } from '../../core/time/clinic-time.service';
import { ConfirmDialog } from '../../shared/confirm-dialog';
import { PhonePipe } from '../../shared/phone.pipe';
import { StatusChip } from '../../shared/status-chip';
import { DentalChart } from './dental-chart';
import { TreatmentPlans } from './treatment-plans';
import { LanguageService } from '../../core/i18n/language.service';
import { prescriptionHtml, printPrescription, recordSubjectName } from './prescription-print';
import { ConsentDialog } from './consent-dialog';
import { RecordDialog } from './record-dialog';
import { XrayGallery } from './xray-gallery';

const EXTENSIONS: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
};

/** A download name from the record title and the blob's type, e.g. `Panoramic X-ray.pdf`. */
export function attachmentFileName(entry: RecordEntry, blob: Blob): string {
  const base = entry.title.replace(/[\\/:*?"<>|\s]+/g, ' ').trim() || 'attachment';
  const ext = EXTENSIONS[blob.type];
  return ext ? `${base}.${ext}` : base;
}

export const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

const KIND_ICONS: Record<string, string> = {
  Note: 'sticky_note_2',
  Xray: 'radiology',
  VoiceNote: 'mic',
  Diagnosis: 'diagnosis',
  Prescription: 'medication',
  Attachment: 'attach_file',
  Consent: 'draw',
};

const ACCESS_ICONS: Record<string, string> = {
  Viewed: 'visibility',
  Created: 'add',
  Updated: 'edit',
  Deleted: 'delete_outline',
  Uploaded: 'upload',
  Replaced: 'swap_horiz',
  Downloaded: 'download',
};

/** patientRecords: medical info, appointment timeline and record entries of one patient. */
@Component({
  selector: 'app-patient-record',
  imports: [
    PhonePipe,
    ReactiveFormsModule,
    RouterLink,
    MatButton,
    MatIconButton,
    MatFormField,
    MatLabel,
    MatInput,
    MatSelect,
    MatOption,
    MatIcon,
    MatProgressBar,
    TranslatePipe,
    StatusChip,
    DentalChart,
    XrayGallery,
    TreatmentPlans,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <div class="page-title">
        <a mat-icon-button routerLink="/patients" [attr.aria-label]="'common.back' | translate">
          <mat-icon class="mirror">arrow_back</mat-icon>
        </a>
        <h1>
          @if (detail()?.patient?.fullName) {
            <span dir="auto">{{ detail()?.patient?.fullName }}</span>
          } @else if (detail()?.patient?.phone) {
            <span class="ltr-text">{{ detail()?.patient?.phone | phone }}</span>
          } @else {
            {{ 'patients.record' | translate }}
          }
          @if (detail(); as d) {
            {{ ' ' }}<span class="phone ltr-text muted">{{ d.patient.phone | phone }}</span>
          }
          @if (detail()?.noShowAlert) {
            <span class="chip bad" [title]="noShowHint()">{{
              'patients.noShowAlert' | translate: { count: detail()?.noShowInWindow ?? 0 }
            }}</span>
          }
          @if (detail()?.noShowCount; as noShows) {
            @if (noShows > 0) {
              <span class="chip warn">{{
                'patients.noShowCount' | translate: { count: noShows }
              }}</span>
            }
          }
        </h1>
        @if ((detail()?.familyMembers ?? []).length > 0) {
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ 'records.recordOf' | translate }}</mat-label>
            <mat-select [value]="memberId()" (selectionChange)="memberId.set($event.value)">
              <mat-option value="">{{ 'records.theAccountHolder' | translate }}</mat-option>
              @for (m of detail()?.familyMembers ?? []; track m.id) {
                <mat-option [value]="m.id"
                  ><span dir="auto">{{ m.fullName }}</span> ({{
                    'family.relation.' + m.relation | translate
                  }})</mat-option
                >
              }
            </mat-select>
          </mat-form-field>
        }
      </div>

      @if (loading()) {
        <mat-progress-bar mode="indeterminate" />
      }

      @if (detail(); as d) {
        @if (patientBlockOn() && (isClinicAdmin() || patientBlockForCurrentPatient()?.blocked)) {
          <section class="panel box patient-block-panel" aria-labelledby="patient-block-h">
            <div class="row between">
              <h2 id="patient-block-h">{{ 'blocks.title' | translate }}</h2>
              @if (patientBlockLoadingForCurrentPatient()) {
                <mat-progress-bar mode="indeterminate" />
              }
            </div>
            @if (patientBlockLoadFailedForCurrentPatient()) {
              <div role="alert">
                <p>{{ 'blocks.stateLoadFailed' | translate }}</p>
                <button mat-button type="button" (click)="retryPatientBlockLoad()">
                  {{ 'blocks.retry' | translate }}
                </button>
              </div>
            } @else if (patientBlockLoadedForCurrentPatient()) {
              @if (patientBlockForCurrentPatient()?.blocked) {
                <p><span class="chip bad">{{ 'patients.blocked' | translate }}</span></p>
                @if (isClinicAdmin()) {
                  @if (patientBlockForCurrentPatient()?.reason; as reason) {
                    <p><strong>{{ 'blocks.reason' | translate }}:</strong> <span dir="auto">{{ reason }}</span></p>
                  }
                  @if (patientBlockForCurrentPatient()?.source; as source) {
                    <p><strong>{{ 'blocks.sourceLabel' | translate }}:</strong> {{ ('blocks.source.' + source) | translate }}</p>
                  }
                  @if (patientBlockForCurrentPatient()?.blockedByName; as name) {
                    <p><strong>{{ 'blocks.blockedBy' | translate }}:</strong> <span dir="auto">{{ name }}</span>
                      @if (patientBlockForCurrentPatient()?.blockedAt; as at) {
                        <span class="muted"> · {{ clinicTime.date(at) }} · {{ clinicTime.time(at) }}</span>
                      }
                    </p>
                  } @else if (patientBlockForCurrentPatient()?.blockedAt; as at) {
                    <p><strong>{{ 'blocks.blockedBy' | translate }}:</strong> {{ 'blocks.byAutomatic' | translate }}
                      <span class="muted"> · {{ clinicTime.date(at) }} · {{ clinicTime.time(at) }}</span>
                    </p>
                  }
                  @if (upcomingCountForCurrentPatient() !== null) {
                    <p class="muted">{{ 'blocks.upcomingCount' | translate: { count: upcomingCountForCurrentPatient() } }}</p>
                    @if ((upcomingCountForCurrentPatient() ?? 0) > 0) {
                      <button mat-button type="button" [disabled]="blockBusy()" (click)="askPatientCancelUpcoming()">
                        {{ 'blocks.cancelUpcoming' | translate }}
                      </button>
                    }
                  } @else if (upcomingLoadFailedForCurrentPatient()) {
                    <div role="alert">
                      <p>{{ 'blocks.upcomingLoadFailed' | translate }}</p>
                      <button mat-button type="button" (click)="retryPatientBlockLoad()">
                        {{ 'blocks.retry' | translate }}
                      </button>
                    </div>
                  } @else {
                    <mat-progress-bar mode="indeterminate" />
                  }
                  <div class="row">
                    <button mat-button type="button" [disabled]="blockBusy()" (click)="askPatientUnblock()">
                      {{ 'blocks.unblock' | translate }}
                    </button>
                  </div>
                }
              } @else if (isClinicAdmin()) {
                <p class="muted">{{ 'blocks.notBlocked' | translate }}</p>
                <button mat-flat-button type="button" [disabled]="blockBusy()" (click)="askPatientBlock()">
                  {{ 'blocks.block' | translate }}
                </button>
              }
            }
          </section>
        }
        @if (isDental()) {
          <app-dental-chart [userId]="id()" [memberId]="memberId() || null" />
          @if (plansEnabled()) {
            <app-treatment-plans [userId]="id()" [memberId]="memberId() || null" />
          }
        }
        <app-xray-gallery
          [userId]="id()"
          [memberId]="memberId() || null"
          [entries]="d.records"
          (uploaded)="onXrayUploaded()"
        />
        <div class="layout">
          <section class="panel box" aria-labelledby="medical-h">
            <h2 id="medical-h">{{ 'records.medicalInfo' | translate }}</h2>
            <form [formGroup]="medical" (ngSubmit)="saveMedical()">
              <mat-form-field appearance="outline">
                <mat-label>{{ 'records.bloodType' | translate }}</mat-label>
                <mat-select formControlName="bloodType">
                  <mat-option value="">-</mat-option>
                  @for (b of bloodTypes; track b) {
                    <mat-option [value]="b">{{ b }}</mat-option>
                  }
                </mat-select>
              </mat-form-field>
              <mat-form-field appearance="outline">
                <mat-label>{{ 'records.allergies' | translate }}</mat-label>
                <textarea matInput rows="2" formControlName="allergies" maxlength="1000"></textarea>
              </mat-form-field>
              <mat-form-field appearance="outline">
                <mat-label>{{ 'records.chronic' | translate }}</mat-label>
                <textarea
                  matInput
                  rows="2"
                  formControlName="chronicConditions"
                  maxlength="1000"
                ></textarea>
              </mat-form-field>
              <mat-form-field appearance="outline">
                <mat-label>{{ 'records.medications' | translate }}</mat-label>
                <textarea
                  matInput
                  rows="2"
                  formControlName="medications"
                  maxlength="1000"
                ></textarea>
              </mat-form-field>
              <div class="row">
                @if (d.medicalInfo?.updatedAt; as updated) {
                  <span class="muted small">
                    {{ 'records.updatedAt' | translate: { date: clinicTime.date(updated) } }}
                  </span>
                }
                <span class="grow"></span>
                <button mat-flat-button type="submit" [disabled]="savingMedical()">
                  {{ 'common.save' | translate }}
                </button>
              </div>
            </form>

            <h2 id="timeline-h">{{ 'records.timeline' | translate }}</h2>
            @if (d.appointments.length === 0) {
              <p class="muted">{{ 'records.noAppointments' | translate }}</p>
            } @else {
              <ol class="timeline" aria-labelledby="timeline-h">
                @for (a of d.appointments; track a.id) {
                  <li>
                    <span class="when">{{ clinicTime.date(a.startsAt, a.timezone) }}</span>
                    <span class="what">
                      <span dir="auto">{{ a.doctor.name }}</span>
                      @if (a.service) {
                        <span class="muted"
                          >{{ ' - ' }}<span dir="auto">{{ a.service.name }}</span></span
                        >
                      }
                      @if (a.familyMember; as m) {
                        <span class="muted"
                          >(<span dir="auto">{{ m.fullName }}</span
                          >)</span
                        >
                      }
                    </span>
                    <app-status-chip [status]="a.status" />
                  </li>
                }
              </ol>
            }
          </section>

          <section class="panel box" aria-labelledby="entries-h">
            <div class="row between">
              <h2 id="entries-h">{{ 'records.entries' | translate }}</h2>
              @if (canWrite()) {
                <span class="row-actions">
                  <button mat-stroked-button type="button" (click)="openConsent()">
                    <mat-icon>draw</mat-icon>{{ 'consent.new' | translate }}
                  </button>
                  <button mat-flat-button type="button" (click)="open()">
                    <mat-icon>add</mat-icon>{{ 'records.add' | translate }}
                  </button>
                </span>
              }
            </div>
            @if (d.records.length === 0) {
              <p class="muted">{{ 'records.empty' | translate }}</p>
            }
            @for (r of d.records; track r.id) {
              <article class="entry">
                <mat-icon class="kind" aria-hidden="true">{{ icon(r) }}</mat-icon>
                <div class="content">
                  <div class="entry-head">
                    <strong dir="auto">{{ r.title }}</strong>
                    <span class="pill info">{{ 'records.kinds.' + r.kind | translate }}</span>
                    @if (isLocked(r)) {
                      <span class="pill" [attr.title]="'errors.RECORD_LOCKED' | translate">{{
                        'consent.locked' | translate
                      }}</span>
                    }
                    @if (r.signedByGuardian) {
                      <span class="pill">{{ 'consent.signedByGuardian' | translate }}</span>
                    }
                    <span
                      class="pill"
                      [class.ok]="r.visibleToPatient"
                      [attr.title]="'records.visibleToPatient' | translate"
                    >
                      <mat-icon class="mini" aria-hidden="true">{{
                        r.visibleToPatient ? 'visibility' : 'visibility_off'
                      }}</mat-icon>
                      {{ (r.visibleToPatient ? 'records.visible' : 'records.private') | translate }}
                    </span>
                  </div>
                  @if (r.body) {
                    <p class="body" dir="auto">{{ r.body }}</p>
                  }
                  @if (r.attachmentUrl && r.kind === 'VoiceNote') {
                    @if (voices()[r.id]) {
                      <audio class="voice" controls [src]="voices()[r.id]"></audio>
                    } @else {
                      <button
                        mat-button
                        type="button"
                        class="attachment"
                        [disabled]="voiceLoading() === r.id"
                        (click)="playVoice(r)"
                      >
                        <mat-icon aria-hidden="true">play_circle</mat-icon
                        >{{ 'records.voice.play' | translate }}
                      </button>
                    }
                  } @else if (r.attachmentUrl) {
                    <button
                      mat-button
                      type="button"
                      class="attachment"
                      [disabled]="downloadingId() === r.id"
                      (click)="openAttachment(r)"
                    >
                      <mat-icon aria-hidden="true">attach_file</mat-icon
                      >{{ 'records.openAttachment' | translate }}
                    </button>
                  }
                  @if (r.kind === 'Prescription') {
                    <button mat-button type="button" class="print" (click)="print(r)">
                      <mat-icon aria-hidden="true">print</mat-icon
                      >{{ 'records.printPrescription' | translate }}
                    </button>
                  }
                  <div class="muted small">
                    {{ clinicTime.date(r.createdAt) }}
                    @if (r.authorName || r.doctorName) {
                      · <span dir="auto">{{ r.authorName || r.doctorName }}</span>
                    }
                  </div>
                </div>
                @if (canEdit(r)) {
                  <span class="row-actions">
                    <button
                      mat-icon-button
                      type="button"
                      [attr.aria-label]="'common.edit' | translate"
                      (click)="open(r)"
                    >
                      <mat-icon>edit</mat-icon>
                    </button>
                    <button
                      mat-icon-button
                      type="button"
                      [attr.aria-label]="'common.delete' | translate"
                      (click)="remove(r)"
                    >
                      <mat-icon>delete_outline</mat-icon>
                    </button>
                  </span>
                }
              </article>
            }
          </section>

          @if (isClinicAdmin()) {
            <section class="panel box" aria-labelledby="access-h">
              <div class="row between">
                <h2 id="access-h">{{ 'records.access.title' | translate }}</h2>
                @if (accessTotal() > 0) {
                  <span class="muted small">{{
                    'records.access.showing'
                      | translate: { shown: accessLog().length, total: accessTotal() }
                  }}</span>
                }
              </div>
              <p class="muted">{{ 'records.access.hint' | translate }}</p>
              @if (accessLog().length === 0) {
                <p class="muted">{{ 'records.access.empty' | translate }}</p>
              }
              <ol class="access">
                @for (a of accessLog(); track a.id) {
                  <li>
                    <mat-icon class="kind" aria-hidden="true">{{ accessIcon(a) }}</mat-icon>
                    <span class="what">
                      <strong>{{ 'records.access.actions.' + a.action | translate }}</strong>
                      {{ resourceLabel(a) }}
                      @if (a.actorName) {
                        <span dir="auto">· {{ a.actorName }}</span>
                      }
                    </span>
                    <span class="muted small">
                      {{ clinicTime.date(a.createdAt) }} · {{ clinicTime.time(a.createdAt) }}
                    </span>
                  </li>
                }
              </ol>
              @if (accessLog().length < accessTotal()) {
                <button
                  mat-button
                  type="button"
                  [disabled]="accessLoading()"
                  (click)="loadMoreAccess()"
                >
                  <mat-icon aria-hidden="true">expand_more</mat-icon
                  >{{ 'records.access.loadMore' | translate }}
                </button>
              }
            </section>
          }
        </div>
      }
    </div>
  `,
  styles: `
    .phone {
      font: var(--mat-sys-body-large);
      // Both sides: the number reads left to right, so on an Arabic page its own "start" is the side away from the name.
      margin-inline: 8px;
    }
    .chip {
      display: inline-block;
      padding-block: 2px;
      padding-inline: 10px;
      border-radius: 999px;
      font-size: 13px;
      font-weight: 500;
      margin-inline-start: 8px;
    }
    .chip.warn {
      background: var(--ml-noshow-bg);
      color: var(--ml-noshow);
    }
    .chip.bad {
      background: var(--ml-cancelled-bg, #fde7e7);
      color: var(--ml-cancelled, #b3261e);
    }
    .layout {
      display: grid;
      grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
      gap: 16px;
      align-items: start;
    }
    @media (max-width: 1000px) {
      .layout {
        grid-template-columns: 1fr;
      }
    }
    .box {
      padding: 20px;
      overflow: visible;
    }
    h2 {
      margin: 0 0 12px;
      font: var(--mat-sys-title-medium);
    }
    form mat-form-field {
      inline-size: 100%;
    }
    .row {
      display: flex;
      align-items: center;
      gap: 8px;
      &.between {
        justify-content: space-between;
      }
    }
    .grow {
      flex: 1;
    }
    .access {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    .access li {
      display: flex;
      align-items: center;
      gap: 10px;
      padding-block: 6px;
      border-block-end: 1px solid var(--mat-sys-outline-variant);
    }
    .access li:last-child {
      border-block-end: none;
    }
    .access .what {
      flex: 1;
    }
    .small {
      font-size: 12px;
    }
    .timeline {
      list-style: none;
      margin: 0;
      padding: 0;
      li {
        display: grid;
        grid-template-columns: 150px 1fr auto;
        gap: 8px;
        align-items: center;
        padding-block: 8px;
        border-block-end: 1px solid var(--mat-sys-outline-variant);
      }
      .when {
        font-variant-numeric: tabular-nums;
        color: var(--mat-sys-on-surface-variant);
      }
    }
    .entry {
      display: flex;
      gap: 12px;
      padding-block: 12px;
      border-block-start: 1px solid var(--mat-sys-outline-variant);
      .content {
        flex: 1;
        min-inline-size: 0;
      }
      .kind {
        color: var(--mat-sys-primary);
      }
    }
    .entry-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }
    .mini {
      font-size: 14px;
      inline-size: 14px;
      block-size: 14px;
      vertical-align: -2px;
    }
    .body {
      margin: 6px 0;
      white-space: pre-wrap;
    }
    .voice {
      display: block;
      inline-size: min(320px, 100%);
      margin-block-end: 4px;
    }
    .attachment,
    .print {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      margin-block-end: 4px;
    }
  `,
})
export class PatientRecord {
  private readonly api = inject(PatientsApi);
  private readonly blocksApi = inject(PatientBlocksApi);
  private readonly fb = inject(FormBuilder);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthService);
  protected readonly clinicTime = inject(ClinicTime);
  private readonly translate = inject(TranslateService);
  private readonly language = inject(LanguageService);
  private readonly clinicApi = inject(ClinicApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly features = inject(FeaturesService);

  /** Route parameter `:id` (the patient's user id). */
  readonly id = input.required<string>();

  protected readonly bloodTypes = BLOOD_TYPES;
  protected readonly detail = signal<PatientDetail | null>(null);

  /** The no-shows the clinic's count is made of, one per line, as the badge's tooltip. */
  protected noShowHint(): string {
    return (this.detail()?.noShowsInWindow ?? [])
      .map((one) => [one.date, one.doctorName, one.reason ?? ''].filter(Boolean).join(' - '))
      .join('\n');
  }
  protected readonly loading = signal(true);
  protected readonly savingMedical = signal(false);
  /** '' = the account holder; otherwise a family member id. */
  protected readonly memberId = signal('');
  protected readonly downloadingId = signal<string | null>(null);
  /** A voice note's audio, fetched with the bearer token and played from a local object URL. */
  protected readonly voices = signal<Record<string, string>>({});
  protected readonly voiceLoading = signal<string | null>(null);
  /** Clinic names for the printed prescription; loaded once so printing stays synchronous. */
  private readonly clinicNames = signal<{ ar: string; en: string } | null>(null);
  /** The chart is a dental feature: it shows only in a clinic whose doctors work in a dental branch. */
  protected readonly isDental = signal(false);
  /** item 10: the plan and its installments are a switch of the clinic's own, off by default. */
  protected readonly plansEnabled = computed(() => this.features.features().dentalPlans === true);
  /** Writing the record is the doctor's work (backend #134); admin and reception read it and write nothing. */
  protected readonly canWrite = computed(() => this.auth.role() === 'Doctor');
  /** The access log is for a clinic admin only: the backend refuses everyone else. */
  protected readonly isClinicAdmin = computed(() => this.auth.user()?.isClinicAdmin === true);
  protected readonly patientBlockOn = computed(() => this.features.isOn('patientBlock'));
  protected readonly patientBlock = signal<PatientBlockState | null>(null);
  protected readonly patientBlockLoaded = signal(false);
  protected readonly patientBlockLoading = signal(false);
  protected readonly patientBlockLoadFailed = signal(false);
  protected readonly upcomingCount = signal<number | null>(null);
  protected readonly upcomingLoadFailed = signal(false);
  private readonly blockDataPatientId = signal<string | null>(null);
  private readonly blockLoadRetry = signal(0);
  protected readonly patientBlockForCurrentPatient = computed(() =>
    this.blockDataPatientId() === this.id() ? this.patientBlock() : null,
  );
  protected readonly patientBlockLoadedForCurrentPatient = computed(
    () => this.blockDataPatientId() === this.id() && this.patientBlockLoaded(),
  );
  protected readonly patientBlockLoadingForCurrentPatient = computed(
    () => this.blockDataPatientId() === this.id() && this.patientBlockLoading(),
  );
  protected readonly patientBlockLoadFailedForCurrentPatient = computed(
    () => this.blockDataPatientId() === this.id() && this.patientBlockLoadFailed(),
  );
  protected readonly upcomingCountForCurrentPatient = computed(
    () => (this.blockDataPatientId() === this.id() ? this.upcomingCount() : null),
  );
  protected readonly upcomingLoadFailedForCurrentPatient = computed(
    () => this.blockDataPatientId() === this.id() && this.upcomingLoadFailed(),
  );
  protected readonly blockBusy = signal(false);
  protected readonly accessLog = signal<RecordAccessRow[]>([]);
  protected readonly accessTotal = signal(0);
  protected readonly accessLoading = signal(false);
  private accessPage = 0;

  protected readonly medical = this.fb.nonNullable.group({
    bloodType: [''],
    allergies: [''],
    chronicConditions: [''],
    medications: [''],
  });

  constructor() {
    this.destroyRef.onDestroy(() => this.revokeVoices());
    this.clinicApi
      .get()
      .pipe(
        catchError(() => of(null)),
        takeUntilDestroyed(),
      )
      .subscribe((clinic) => {
        if (clinic) {
          this.clinicNames.set({ ar: clinic.nameAr, en: clinic.nameEn });
          this.isDental.set(clinic.isDental === true);
        }
      });
    effect(() => {
      this.load(this.id(), this.memberId());
    });
    effect((onCleanup) => {
      const patientId = this.id();
      const enabled = this.patientBlockOn();
      const admin = this.isClinicAdmin();
      this.blockLoadRetry();
      this.blockDataPatientId.set(patientId);
      this.patientBlock.set(null);
      this.upcomingCount.set(null);
      this.patientBlockLoaded.set(false);
      this.patientBlockLoadFailed.set(false);
      this.upcomingLoadFailed.set(false);
      this.patientBlockLoading.set(false);
      if (!enabled) return;

      this.patientBlockLoading.set(true);
      const stateSubscription = this.blocksApi.state(patientId).subscribe({
        next: (state) => {
          this.patientBlock.set(state);
          this.patientBlockLoaded.set(true);
          this.patientBlockLoading.set(false);
        },
        error: () => {
          this.patientBlockLoading.set(false);
          this.patientBlockLoadFailed.set(true);
        },
      });
      const listSubscription = admin
        ? this.blocksApi.list().subscribe({
            next: (rows) => {
              this.upcomingCount.set(rows.find((row) => row.patientUserId === patientId)?.upcomingCount ?? 0);
            },
            error: () => {
              this.upcomingLoadFailed.set(true);
            },
          })
        : null;
      onCleanup(() => {
        stateSubscription.unsubscribe();
        listSubscription?.unsubscribe();
      });
    });
  }

  private load(id: string, member: string): void {
    this.loading.set(true);
    this.api.get(id, member || null).subscribe({
      next: (detail) => {
        this.detail.set(detail);
        this.medical.reset({
          bloodType: detail.medicalInfo?.bloodType ?? '',
          allergies: detail.medicalInfo?.allergies ?? '',
          chronicConditions: detail.medicalInfo?.chronicConditions ?? '',
          medications: detail.medicalInfo?.medications ?? '',
        });
        this.loading.set(false);
        this.resetAccess();
      },
      error: () => {
        this.loading.set(false);
        this.resetAccess();
      },
    });
  }

  /** The trail belongs to the record on screen, so it starts again whenever the record (or member) changes. */
  private resetAccess(): void {
    this.accessLog.set([]);
    this.accessTotal.set(0);
    this.accessPage = 0;
    if (this.isClinicAdmin()) this.loadAccess();
  }

  private loadAccess(): void {
    if (this.accessLoading()) return;
    const page = this.accessPage + 1;
    this.accessLoading.set(true);
    this.api.accessLog(this.id(), page).subscribe({
      next: (result) => {
        this.accessLog.update((rows) => [...rows, ...result.items]);
        this.accessTotal.set(result.totalCount);
        this.accessPage = page;
        this.accessLoading.set(false);
      },
      error: () => this.accessLoading.set(false),
    });
  }

  protected loadMoreAccess(): void {
    this.loadAccess();
  }

  protected retryPatientBlockLoad(): void {
    this.blockLoadRetry.update((retry) => retry + 1);
  }

  protected askPatientBlock(): void {
    const patient = this.detail()?.patient;
    if (!patient || this.blockBusy()) return;
    this.dialog
      .open(ConfirmDialog, {
        data: {
          titleKey: 'blocks.blockTitle',
          messageKey: 'blocks.blockMessage',
          messageParams: { name: patient.fullName || patient.phone },
          confirmKey: 'blocks.block',
          reason: { labelKey: 'blocks.blockReason', required: true, maxLength: 500 },
        },
      })
      .afterClosed()
      .pipe(filter((value): value is string => typeof value === 'string' && value.trim().length > 0))
      .subscribe((reason) => {
        this.blockBusy.set(true);
        this.blocksApi.block(this.id(), reason.trim()).subscribe({
          next: (blocked) => {
            this.patientBlock.set({
              blocked: true,
              reason: blocked.reason,
              source: blocked.source,
              blockedByUserId: blocked.blockedByUserId,
              blockedByName: blocked.blockedByName,
              blockedAt: blocked.blockedAt,
            });
            this.patientBlockLoaded.set(true);
            this.upcomingCount.set(blocked.upcomingCount);
            this.upcomingLoadFailed.set(false);
            this.blockBusy.set(false);
            this.toast.success('blocks.blocked');
            if (blocked.upcomingCount > 0) this.askCancelInFile(blocked.upcomingCount);
          },
          error: (error) => {
            this.blockBusy.set(false);
            this.toast.error(error);
          },
        });
      });
  }

  protected askPatientUnblock(): void {
    if (this.blockBusy()) return;
    this.dialog
      .open(ConfirmDialog, {
        data: {
          titleKey: 'blocks.unblockTitle',
          messageKey: 'blocks.unblockMessage',
          messageParams: { name: this.detail()?.patient.fullName || this.detail()?.patient.phone },
          confirmKey: 'blocks.unblock',
          reason: { labelKey: 'blocks.unblockNote', required: false, maxLength: 300 },
        },
      })
      .afterClosed()
      .pipe(filter((value): value is string => typeof value === 'string'))
      .subscribe((note) => {
        this.blockBusy.set(true);
        this.blocksApi.unblock(this.id(), note.trim() || null).subscribe({
          next: (state) => {
            this.patientBlock.set(state);
            this.upcomingCount.set(0);
            this.upcomingLoadFailed.set(false);
            this.blockBusy.set(false);
            this.toast.success('blocks.unblocked');
          },
          error: (error) => {
            this.blockBusy.set(false);
            this.toast.error(error);
          },
        });
      });
  }

  protected askPatientCancelUpcoming(): void {
    this.askCancelInFile(this.upcomingCount() ?? 0);
  }

  private askCancelInFile(count: number): void {
    if (count <= 0 || this.blockBusy()) return;
    this.dialog
      .open(ConfirmDialog, {
        data: {
          titleKey: 'blocks.cancelUpcomingTitle',
          messageKey: 'blocks.cancelUpcomingMessage',
          messageParams: { count },
          confirmKey: 'blocks.cancelUpcoming',
          cancelKey: 'blocks.keepBookings',
          focusCancel: true,
          reason: { labelKey: 'blocks.cancelUpcomingReason', required: false, maxLength: 500 },
        },
      })
      .afterClosed()
      .pipe(filter((value): value is string => typeof value === 'string'))
      .subscribe((reason) => {
        this.blockBusy.set(true);
        this.blocksApi.cancelUpcoming(this.id(), reason.trim() || null).subscribe({
          next: ({ cancelled }) => {
            this.upcomingCount.set(Math.max(0, count - cancelled));
            this.blockBusy.set(false);
            this.toast.success(cancelled > 0 ? 'blocks.cancelUpcomingDone' : 'blocks.cancelUpcomingNone', {
              count: cancelled,
            });
          },
          error: (error) => {
            this.blockBusy.set(false);
            this.toast.error(error);
          },
        });
      });
  }

  protected accessIcon(row: RecordAccessRow): string {
    return ACCESS_ICONS[row.action] ?? 'history';
  }

  /**
   * What the row is about, in the console's language. A resource the API records before this build has a key for would
   * otherwise print as `records.access.resources.TreatmentPlan` in the middle of a sentence, so an unknown one falls
   * back to a general wording instead of its own key.
   */
  protected resourceLabel(row: RecordAccessRow): string {
    const key = `records.access.resources.${row.resource}`;
    const text = this.translate.instant(key);
    return text === key ? this.translate.instant('records.access.resources.unknown') : text;
  }

  private reload(): void {
    this.load(this.id(), this.memberId());
  }

  /** An x-ray landed: the entry list and the gallery are the same record, so both reload together. */
  protected onXrayUploaded(): void {
    this.reload();
  }

  protected icon(entry: RecordEntry): string {
    return KIND_ICONS[entry.kind] ?? 'description';
  }

  /** A signed consent is locked on the server: it cannot be edited, replaced or deleted. */
  protected isLocked(entry: RecordEntry): boolean {
    return entry.kind === 'Consent' && !!entry.attachmentUrl;
  }

  /** Writing an entry is the doctor's, and only on the entries he wrote: the API refuses a doctor another doctor's
   *  entry and refuses reception and the clinic admin every one of them, so the pencil and the bin stay away from an
   *  entry they would be refused on. */
  protected canEdit(entry: RecordEntry): boolean {
    if (this.isLocked(entry)) return false;
    return this.canWrite() && entry.authorUserId === this.auth.user()?.id;
  }

  /** The account holder, when the record is about a child family member (they sign for the child). */
  protected guardianName(): string | null {
    const member = this.detail()?.familyMembers.find((f) => f.id === this.memberId());
    return member?.relation === 'Child' ? this.subjectName(null) : null;
  }

  /** The attachment sits behind the API's authorization, so fetch it with the token as a blob. */
  protected openAttachment(entry: RecordEntry): void {
    if (!entry.attachmentUrl || this.downloadingId()) return;
    this.downloadingId.set(entry.id);
    this.api.fetchAttachment(entry.attachmentUrl).subscribe({
      next: (blob) => {
        this.downloadingId.set(null);
        saveBlob(blob, attachmentFileName(entry, blob));
      },
      error: () => this.downloadingId.set(null),
    });
  }

  /** The note is behind the API's authorization too, so it is fetched as a blob and played locally. */
  protected playVoice(entry: RecordEntry): void {
    if (!entry.attachmentUrl || this.voiceLoading()) return;
    this.voiceLoading.set(entry.id);
    this.api.fetchAttachment(entry.attachmentUrl).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        this.voices.update((map) => ({ ...map, [entry.id]: url }));
        this.voiceLoading.set(null);
      },
      error: () => this.voiceLoading.set(null),
    });
  }

  /** The name on printed documents: the family member the record is about, else the account holder. */
  protected subjectName(familyMemberId: string | null): string {
    const d = this.detail();
    return recordSubjectName(d?.patient, d?.familyMembers ?? [], familyMemberId);
  }

  private revokeVoices(): void {
    for (const url of Object.values(this.voices())) URL.revokeObjectURL(url);
    this.voices.set({});
  }

  private clinicName(): string {
    const names = this.clinicNames();
    const lang = this.language.language();
    return (names && (lang === 'ar' ? names.ar : names.en)) || BRAND.name[lang];
  }

  /** Opens a printable page for a prescription entry. */
  protected print(entry: RecordEntry): void {
    const t = (key: string) => this.translate.instant(key);
    const html = prescriptionHtml(
      entry,
      this.subjectName(entry.familyMemberId ?? (this.memberId() || null)),
      this.clinicTime.dateLong(entry.createdAt),
      this.language.language(),
      {
        title: t('records.prescriptionTitle'),
        patient: t('records.printPatient'),
        doctor: t('records.printDoctor'),
        date: t('records.printDate'),
        signature: t('records.printSignature'),
      },
      this.clinicName(),
    );
    if (!printPrescription(html)) this.toast.error(t('records.printBlocked'));
  }

  protected saveMedical(): void {
    if (this.savingMedical()) return;
    const v = this.medical.getRawValue();
    this.savingMedical.set(true);
    this.api
      .saveMedicalInfo(
        this.id(),
        {
          bloodType: v.bloodType || null,
          allergies: v.allergies.trim() || null,
          chronicConditions: v.chronicConditions.trim() || null,
          medications: v.medications.trim() || null,
        },
        this.memberId() || null,
      )
      .subscribe({
        next: () => {
          this.savingMedical.set(false);
          this.toast.success('records.medicalSaved');
          this.reload();
        },
        error: () => this.savingMedical.set(false),
      });
  }

  protected open(entry?: RecordEntry): void {
    this.dialog
      .open(RecordDialog, {
        data: {
          userId: this.id(),
          familyMemberId: this.memberId() || null,
          entry,
          appointments: this.detail()?.appointments ?? [],
        },
        maxWidth: '96vw',
      })
      .afterClosed()
      .pipe(filter((saved) => saved === true))
      .subscribe(() => {
        this.toast.success('records.saved');
        this.reload();
      });
  }

  protected openConsent(): void {
    this.dialog
      .open(ConsentDialog, {
        data: {
          userId: this.id(),
          familyMemberId: this.memberId() || null,
          patientName: this.subjectName(this.memberId() || null),
          guardianName: this.guardianName(),
          appointments: this.detail()?.appointments ?? [],
        },
        maxWidth: '96vw',
      })
      .afterClosed()
      .pipe(filter((saved) => saved === true))
      .subscribe(() => {
        this.toast.success('consent.saved');
        this.reload();
      });
  }

  protected remove(entry: RecordEntry): void {
    this.dialog
      .open(ConfirmDialog, {
        data: {
          titleKey: 'records.deleteTitle',
          messageKey: 'records.deleteMessage',
          messageParams: { name: entry.title },
          confirmKey: 'common.delete',
          destructive: true,
        },
      })
      .afterClosed()
      .pipe(
        filter((ok) => ok === true),
        switchMap(() => this.api.deleteRecord(entry.id)),
      )
      .subscribe(() => {
        this.toast.success('records.deleted');
        this.reload();
      });
  }
}
