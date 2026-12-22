import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { switchMap } from 'rxjs';

import { PatientsApi } from '../../core/api/patients.api';
import { PermissionsService } from '../../core/auth/permissions.service';
import { RecordEntry } from '../../core/api/phase2.models';
import { ToastService } from '../../core/http/toast.service';
import { ClinicTime } from '../../core/time/clinic-time.service';

/** What an x-ray may be: a photo of the film, a scan, or the PDF the imaging centre sent. DICOM is not taken. */
export const XRAY_TYPES = ['image/jpeg', 'image/png', 'application/pdf'];
export const MAX_XRAY_BYTES = 10 * 1024 * 1024;

/** A DICOM file is the one thing the clinic is told we do not take, by name as well as by type. */
export function isDicom(file: File): boolean {
  return file.type === 'application/dicom' || /\.dcm$/i.test(file.name);
}

/** The x-ray's name on the entry: the file name without its extension. */
export function xrayTitle(file: File): string {
  return file.name.replace(/\.[^.]+$/, '').trim() || file.name;
}

/**
 * Item 6: the patient's x-rays in one place, and a way to put one there without hunting for the "add entry" dialog.
 * JPG, PNG or PDF up to 10 MB; DICOM is refused with a message that says so.
 */
@Component({
  selector: 'app-xray-gallery',
  imports: [MatButton, MatIcon, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel box xrays" aria-labelledby="xray-h">
      <div class="row between">
        <h2 id="xray-h">{{ 'records.xray.title' | translate }}</h2>
        <input
          #picker
          type="file"
          hidden
          multiple
          accept="image/jpeg,image/png,application/pdf"
          (change)="onFiles($event)"
        />
        <!-- Writing a record entry is records.write, and an x-ray is one: without it the card only shows
             what is already there (Ahmed, Dec 22, 2026). -->
        @if (canWrite()) {
          <button mat-flat-button type="button" [disabled]="uploading()" (click)="picker.click()">
            <mat-icon>add_photo_alternate</mat-icon>{{ 'records.xray.upload' | translate }}
          </button>
        }
      </div>
      <p class="muted hint">{{ 'records.xray.hint' | translate }}</p>

      @if (uploading()) {
        <p class="muted">{{ 'records.xray.uploading' | translate }}</p>
      }

      @if (rows().length === 0) {
        @if (canWrite()) {
          <button class="dropzone" type="button" [disabled]="uploading()" (click)="picker.click()">
            <mat-icon>upload_file</mat-icon>
            <span>{{ 'records.xray.drop' | translate }}</span>
          </button>
        }
      } @else {
        <ul class="grid">
          @for (r of rows(); track r.id) {
            <li>
              <button class="tile" type="button" (click)="open(r)" [attr.title]="r.title">
                @if (thumbs()[r.id]; as src) {
                  <img [src]="src" [alt]="r.title" />
                } @else {
                  <span class="fallback">
                    <mat-icon>{{ pdfs().includes(r.id) ? 'picture_as_pdf' : 'radiology' }}</mat-icon>
                  </span>
                }
                <span class="caption" dir="auto">{{ r.title }}</span>
                <span class="when">{{ clinicTime.date(r.createdAt) }}</span>
              </button>
            </li>
          }
        </ul>
      }
    </section>
  `,
  styles: `
    .xrays {
      margin-block-end: 16px;
      // Same inside padding and clipping as the page's other panels (patient-record's .box rule is
      // scoped to that component, so it never reaches this one).
      padding: 20px;
      overflow: visible;
    }
    .row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    h2 {
      margin: 0;
      font: var(--mat-sys-title-medium);
    }
    .hint {
      margin: 4px 0 12px;
      font-size: 12px;
    }
    .dropzone {
      display: grid;
      justify-items: center;
      gap: 6px;
      inline-size: 100%;
      padding-block: 24px;
      border: 1px dashed var(--mat-sys-outline);
      border-radius: 12px;
      background: transparent;
      color: var(--mat-sys-on-surface-variant);
      cursor: pointer;
    }
    .grid {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
      gap: 12px;
    }
    .tile {
      display: grid;
      gap: 4px;
      inline-size: 100%;
      padding: 8px;
      border: 1px solid var(--mat-sys-outline-variant);
      border-radius: 12px;
      background: var(--mat-sys-surface-container-low);
      color: var(--mat-sys-on-surface);
      cursor: pointer;
      text-align: start;
    }
    .tile img,
    .fallback {
      inline-size: 100%;
      block-size: 96px;
      object-fit: cover;
      border-radius: 8px;
      background: var(--mat-sys-surface-container-high);
    }
    .fallback {
      display: grid;
      place-items: center;
    }
    .caption {
      font: var(--mat-sys-body-medium);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .when {
      font-size: 12px;
      color: var(--mat-sys-on-surface-variant);
    }
  `,
})
export class XrayGallery {
  private readonly api = inject(PatientsApi);
  private readonly permissions = inject(PermissionsService);
  private readonly toast = inject(ToastService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly clinicTime = inject(ClinicTime);

  readonly userId = input.required<string>();
  readonly memberId = input<string | null>(null);
  /** The record's entries; the x-rays among them are this panel's rows. */
  readonly entries = input<RecordEntry[]>([]);
  /** A new x-ray landed: the page reloads the record so the entry list and this grid agree. */
  readonly uploaded = output<void>();

  /** An x-ray is a record entry: without records.write the card is read-only, whatever the API would say. */
  protected readonly canWrite = computed(() => this.permissions.can('records.write'));

  protected readonly uploading = signal(false);
  /** Image thumbnails, fetched with the bearer token; a PDF keeps an icon instead. */
  protected readonly thumbs = signal<Record<string, string>>({});
  protected readonly pdfs = signal<string[]>([]);

  protected readonly rows = computed(() =>
    this.entries().filter((e) => e.kind === 'Xray' && !!e.attachmentUrl),
  );

  constructor() {
    effect(() => this.loadThumbs());
    this.destroyRef.onDestroy(() => {
      for (const url of Object.values(this.thumbs())) URL.revokeObjectURL(url);
    });
  }

  /** Each x-ray fetches its own pixels once: a JPG or PNG becomes a tile, a PDF keeps its icon. */
  private loadThumbs(): void {
    for (const row of this.rows()) {
      if (this.thumbs()[row.id] || this.pdfs().includes(row.id) || !row.attachmentUrl) continue;
      const url = row.attachmentUrl;
      this.api.fetchAttachment(url).subscribe({
        next: (blob) => {
          if (blob.type.startsWith('image/')) {
            this.thumbs.update((map) => ({ ...map, [row.id]: URL.createObjectURL(blob) }));
          } else {
            this.pdfs.update((ids) => [...ids, row.id]);
          }
        },
        // A tile that cannot be read still opens: the grid keeps the entry.
        error: () => this.pdfs.update((ids) => [...ids, row.id]),
      });
    }
  }

  protected onFiles(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (files.length === 0) return;
    for (const file of files) {
      if (isDicom(file)) {
        this.toast.failure('records.xray.dicom');
        return;
      }
      if (!XRAY_TYPES.includes(file.type) || file.size > MAX_XRAY_BYTES) {
        this.toast.failure('records.xray.invalid');
        return;
      }
    }
    this.upload(files);
  }

  /** One entry per x-ray, then its file: the record is the thing that carries the clinic's permissions. */
  private upload(files: File[]): void {
    this.uploading.set(true);
    const queue = [...files];
    const next = (): void => {
      const file = queue.shift();
      if (!file) {
        this.uploading.set(false);
        this.toast.success('records.xray.saved');
        this.uploaded.emit();
        return;
      }
      this.api
        .createRecord(this.userId(), {
          kind: 'Xray',
          title: xrayTitle(file),
          body: null,
          visibleToPatient: false,
          appointmentId: null,
          familyMemberId: this.memberId(),
        })
        .pipe(switchMap((entry) => this.api.uploadAttachment(entry.id, file)))
        .subscribe({
          next: () => next(),
          error: () => {
            this.uploading.set(false);
            this.toast.failure('records.xray.failed');
          },
        });
    };
    next();
  }

  protected open(entry: RecordEntry): void {
    if (!entry.attachmentUrl) return;
    this.api.fetchAttachment(entry.attachmentUrl).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const opened = window.open(url, '_blank');
        if (!opened) {
          const link = document.createElement('a');
          link.href = url;
          link.download = blob.type === 'application/pdf' ? `${entry.title}.pdf` : entry.title;
          link.click();
        }
        // The tab holds the URL; the blob stays alive long enough for it to render.
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      },
      error: () => this.toast.failure('records.xray.failed'),
    });
  }
}
