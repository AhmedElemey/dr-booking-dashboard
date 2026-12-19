import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatOption, MatSelect } from '@angular/material/select';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { PatientsApi } from '../../core/api/patients.api';
import { ProceduresApi } from '../../core/api/procedures.api';
import {
  ClinicProcedure,
  TOOTH_CONDITIONS,
  ToothEntry,
  ToothEntryRequest,
  ToothStatus,
} from '../../core/api/phase2.models';
import { LanguageService } from '../../core/i18n/language.service';
import { localized } from '../../core/i18n/localized';
import { egp } from '../../core/util/format';

export const TOOTH_STATUSES: ToothStatus[] = ['Planned', 'InProgress', 'Done'];
export const SURFACES = ['M', 'O', 'D', 'B', 'L', 'I'];

export interface ToothDialogData {
  userId: string;
  familyMemberId: string | null;
  tooth: number;
  entry?: ToothEntry;
}

/** Add or edit a finding or treatment on one tooth. Closes with `true` once saved. */
@Component({
  selector: 'app-tooth-dialog',
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButton,
    MatFormField,
    MatLabel,
    MatHint,
    MatInput,
    MatSelect,
    MatOption,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>
      {{ (data.entry ? 'chart.editTitle' : 'chart.addTitle') | translate: { tooth: data.tooth } }}
    </h2>
    <form [formGroup]="form" (ngSubmit)="save()" novalidate>
      <mat-dialog-content>
        <div class="dialog-form">
          <div class="form-grid">
            <mat-form-field appearance="outline">
              <mat-label>{{ 'chart.condition' | translate }}</mat-label>
              <mat-select formControlName="condition">
                @for (c of conditions; track c) {
                  <mat-option [value]="c">{{ 'chart.conditions.' + c | translate }}</mat-option>
                }
              </mat-select>
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>{{ 'chart.status' | translate }}</mat-label>
              <mat-select formControlName="status">
                @for (s of statuses; track s) {
                  <mat-option [value]="s">{{ 'chart.statuses.' + s | translate }}</mat-option>
                }
              </mat-select>
            </mat-form-field>
          </div>
          <mat-form-field appearance="outline" class="procedure">
            <mat-label>{{ 'chart.procedure' | translate }}</mat-label>
            <mat-select formControlName="procedureId" (selectionChange)="pickedId.set($event.value)">
              <mat-option value="">{{ 'chart.noProcedure' | translate }}</mat-option>
              @for (p of procedures(); track p.id) {
                <mat-option [value]="p.id">{{ name(p) }} · {{ price(p) }}</mat-option>
              }
            </mat-select>
            @if (priceLabel(); as label) {
              <mat-hint>{{ label }}</mat-hint>
            }
          </mat-form-field>
          <fieldset class="surfaces">
            <legend>{{ 'chart.surfaces' | translate }}</legend>
            <div class="surface-row" dir="ltr">
              @for (s of surfaceList; track s) {
                <button
                  type="button"
                  class="surface"
                  [class.on]="surfaces().includes(s)"
                  [attr.aria-pressed]="surfaces().includes(s)"
                  [attr.title]="'chart.surfaceNames.' + s | translate"
                  (click)="toggle(s)"
                >
                  {{ s }}
                </button>
              }
            </div>
            <p class="hint muted">{{ 'chart.surfacesHint' | translate }}</p>
          </fieldset>
          <mat-form-field appearance="outline">
            <mat-label>{{ 'chart.note' | translate }}</mat-label>
            <textarea
              matInput
              rows="3"
              formControlName="note"
              maxlength="1000"
              dir="auto"
            ></textarea>
          </mat-form-field>
        </div>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>{{ 'common.cancel' | translate }}</button>
        <button mat-flat-button type="submit" [disabled]="saving()">
          {{ 'common.save' | translate }}
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    .surfaces {
      border: 0;
      margin: 0 0 12px;
      padding: 0;
    }
    legend {
      font: var(--mat-sys-label-large);
      margin-block-end: 8px;
    }
    .surface-row {
      display: flex;
      gap: 8px;
    }
    .surface {
      inline-size: 44px;
      block-size: 44px;
      border-radius: 12px;
      border: 1px solid var(--mat-sys-outline);
      background: transparent;
      color: var(--mat-sys-on-surface);
      font: var(--mat-sys-title-medium);
      cursor: pointer;
    }
    .surface.on {
      background: var(--mat-sys-primary);
      border-color: var(--mat-sys-primary);
      color: var(--mat-sys-on-primary);
    }
    .hint {
      margin: 6px 0 0;
      font-size: 12px;
    }
    .procedure {
      inline-size: 100%;
      margin-block-end: 12px;
    }
  `,
})
export class ToothDialog {
  protected readonly data = inject<ToothDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<ToothDialog, boolean>>(MatDialogRef);
  private readonly api = inject(PatientsApi);
  private readonly proceduresApi = inject(ProceduresApi);
  private readonly languages = inject(LanguageService);
  private readonly translate = inject(TranslateService);
  private readonly fb = inject(FormBuilder);

  /** The clinic's own price list: only what it still offers is offered on a tooth. */
  protected readonly procedures = signal<ClinicProcedure[]>([]);
  /** The line the doctor has picked in the dialog; the price label follows it. */
  protected readonly pickedId = signal(this.data.entry?.procedureId ?? '');

  protected readonly conditions = TOOTH_CONDITIONS;
  protected readonly statuses = TOOTH_STATUSES;
  protected readonly surfaceList = SURFACES;
  protected readonly saving = signal(false);
  protected readonly surfaces = signal<string[]>(this.data.entry?.surfaces?.split('') ?? []);

  protected readonly form = this.fb.nonNullable.group({
    condition: [this.data.entry?.condition ?? TOOTH_CONDITIONS[0]],
    status: [this.data.entry?.status ?? ('Planned' as ToothStatus)],
    note: [this.data.entry?.note ?? ''],
    procedureId: [this.data.entry?.procedureId ?? ''],
  });

  /**
   * The price the entry will carry. An entry already written keeps the price it was written with, even if the clinic
   * has moved the list since; a new pick shows today's price.
   */
  protected readonly priceLabel = computed(() => {
    const id = this.pickedId();
    if (!id) return '';
    const stored = this.data.entry?.procedureId === id ? this.data.entry?.priceEgp : null;
    const amount = stored ?? this.procedures().find((p) => p.id === id)?.priceEgp;
    return amount === undefined || amount === null
      ? ''
      : this.translate.instant('chart.priceHint', { amount: egp(amount) });
  });

  constructor() {
    this.proceduresApi.list().subscribe({
      next: (rows) => this.procedures.set(rows.filter((p) => p.isActive)),
      // A list that will not load leaves the picker empty; the finding can still be written.
      error: () => this.procedures.set([]),
    });
  }

  protected name(p: ClinicProcedure): string {
    return localized(this.languages.language(), p.nameAr, p.nameEn);
  }

  protected price(p: ClinicProcedure): string {
    return this.translate.instant('chart.priceHint', { amount: egp(p.priceEgp) });
  }

  protected toggle(surface: string): void {
    this.surfaces.update((list) =>
      list.includes(surface) ? list.filter((s) => s !== surface) : [...list, surface],
    );
  }

  protected save(): void {
    if (this.saving()) return;
    const v = this.form.getRawValue();
    const body: ToothEntryRequest = {
      tooth: this.data.tooth,
      surfaces: SURFACES.filter((s) => this.surfaces().includes(s)).join('') || null,
      condition: v.condition,
      status: v.status,
      note: v.note.trim() || null,
      familyMemberId: this.data.familyMemberId,
      procedureId: v.procedureId || null,
    };
    this.saving.set(true);
    const call = this.data.entry
      ? this.api.updateToothEntry(this.data.entry.id, body)
      : this.api.createToothEntry(this.data.userId, body);
    call.subscribe({
      next: () => this.ref.close(true),
      error: () => this.saving.set(false),
    });
  }
}
