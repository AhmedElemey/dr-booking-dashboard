import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

import { PatientsApi } from '../../core/api/patients.api';
import { PatientImportResult, PatientImportState } from '../../core/api/phase2.models';
import { errorCode } from '../../core/http/error-codes';
import { ToastService } from '../../core/http/toast.service';
import { Counted } from '../../core/i18n/counted';
import { PhonePipe } from '../../shared/phone.pipe';

/**
 * F6.3: import a patient list. Choose a file, read the preview (a state on every row), and only then confirm. The
 * confirm button does not exist until a preview of the file in hand has come back, and choosing another file throws the
 * old preview away, so what is saved is always the file the admin just looked at.
 *
 * The four states are the whole vocabulary: there is nothing here about whether a phone has an account on the platform.
 */
@Component({
  selector: 'app-patient-import',
  imports: [MatButton, MatIcon, MatProgressBar, PhonePipe, RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <div class="page-title">
        <h1>{{ 'patientImport.title' | translate }}</h1>
        <a mat-stroked-button routerLink="/patients">
          <mat-icon class="mirror">arrow_back</mat-icon>{{ 'patientImport.back' | translate }}
        </a>
      </div>
      <p class="muted intro">{{ 'patientImport.intro' | translate }}</p>

      <section class="panel box">
        <input
          #picker
          class="sr-only"
          type="file"
          accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          (change)="choose($event)"
        />
        <div class="row">
          <button mat-stroked-button type="button" (click)="picker.click()">
            <mat-icon>upload_file</mat-icon>{{ 'patientImport.choose' | translate }}
          </button>
          @if (file(); as f) {
            <span class="file-name ltr-text">{{ f.name }}</span>
          }
          <button
            mat-flat-button
            type="button"
            [disabled]="!file() || busy()"
            (click)="runPreview()"
          >
            {{ 'patientImport.preview' | translate }}
          </button>
        </div>
        <p class="muted hint">{{ 'patientImport.fileHint' | translate }}</p>
        @if (busy()) {
          <mat-progress-bar mode="indeterminate" />
        }
      </section>

      @if (preview(); as p) {
        <section class="panel box" aria-live="polite">
          <p class="summary">
            {{
              'patientImport.summary'
                | translate
                  : {
                      added: p.counts.willBeAdded,
                      duplicate: p.counts.duplicateInFile,
                      listed: p.counts.alreadyInYourList,
                      invalid: p.counts.invalid,
                    }
            }}
          </p>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th scope="col">{{ 'patientImport.col.row' | translate }}</th>
                  <th scope="col">{{ 'patientImport.col.name' | translate }}</th>
                  <th scope="col">{{ 'patientImport.col.phone' | translate }}</th>
                  <th scope="col">{{ 'patientImport.col.state' | translate }}</th>
                </tr>
              </thead>
              <tbody>
                @for (r of p.rows; track r.row) {
                  <tr [class]="'state-' + r.state">
                    <td class="num" [attr.data-label]="'patientImport.col.row' | translate">
                      {{ r.row }}
                    </td>
                    <td [attr.data-label]="'patientImport.col.name' | translate" dir="auto">
                      {{ r.name }}
                    </td>
                    <td [attr.data-label]="'patientImport.col.phone' | translate">
                      <span class="ltr-text">{{ r.phone | phone }}</span>
                    </td>
                    <td [attr.data-label]="'patientImport.col.state' | translate">
                      <span class="chip" [class.bad]="r.state === 'invalid'">{{
                        stateKey(r.state) | translate
                      }}</span>
                      @if (r.reason; as reason) {
                        <div class="reason muted">
                          {{ 'patientImport.reason.' + reason | translate }}
                        </div>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          @if (p.counts.willBeAdded > 0) {
            <div class="row actions">
              <button mat-flat-button type="button" [disabled]="busy()" (click)="save()">
                {{ 'patientImport.confirm'
                    | translate: { patients: counted.text('patients', p.counts.willBeAdded) } }}
              </button>
            </div>
          } @else {
            <p class="muted">{{ 'patientImport.nothingToAdd' | translate }}</p>
          }
        </section>
      }
    </div>
  `,
  styles: `
    .box {
      padding: 20px;
      margin-block-end: 16px;
    }
    .row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px;
    }
    .summary {
      font-weight: 500;
    }
    .hint,
    .intro {
      margin-block: 8px;
    }
    .actions {
      margin-block-start: 16px;
    }
    .reason {
      margin-block-start: 4px;
      font-size: 12px;
    }
    .chip {
      display: inline-block;
      padding-block: 2px;
      padding-inline: 8px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 500;
    }
    .chip.bad {
      background: var(--ml-cancelled-bg, #fde7e7);
      color: var(--ml-cancelled, #b3261e);
    }
  `,
})
export class PatientImport {
  private readonly api = inject(PatientsApi);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  protected readonly counted = inject(Counted);

  protected readonly file = signal<File | null>(null);
  protected readonly preview = signal<PatientImportResult | null>(null);
  protected readonly busy = signal(false);
  protected readonly canConfirm = computed(() => (this.preview()?.counts.willBeAdded ?? 0) > 0);

  protected choose(event: Event): void {
    const input = event.target as HTMLInputElement;
    // A new file means a new preview: the old one never stands in for it.
    this.preview.set(null);
    this.file.set(input.files?.item(0) ?? null);
  }

  protected stateKey(state: PatientImportState): string {
    return `patientImport.state.${state}`;
  }

  protected runPreview(): void {
    const file = this.file();
    if (!file || this.busy()) return;
    this.busy.set(true);
    this.api.importPreview(file).subscribe({
      next: (result) => {
        this.preview.set(result);
        this.busy.set(false);
      },
      error: (error) => {
        this.refuse(error);
        this.busy.set(false);
      },
    });
  }

  /**
   * VALIDATION_FAILED here is always about the file as a whole (empty, too big, too many rows, an old .xls), and the
   * API explains it in English only: one message in the page's language names every limit instead.
   */
  private refuse(error: unknown): void {
    if (errorCode(error) === 'VALIDATION_FAILED') this.toast.failure('patientImport.fileRefused');
    else this.toast.error(error);
  }

  protected save(): void {
    const file = this.file();
    // The button is only drawn while a preview of this very file stands, and the server works the rows out again.
    if (!file || !this.canConfirm() || this.busy()) return;
    this.busy.set(true);
    this.api.importSave(file).subscribe({
      next: (result) => {
        this.busy.set(false);
        this.toast.success('patientImport.savedToast', {
          patients: this.counted.text('patients', result.counts.willBeAdded),
        });
        void this.router.navigateByUrl('/patients');
      },
      error: (error) => {
        this.refuse(error);
        this.busy.set(false);
      },
    });
  }
}
