import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormArray, FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatError, MatFormField, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatProgressBar } from '@angular/material/progress-bar';
import { TranslatePipe } from '@ngx-translate/core';
import { filter, switchMap } from 'rxjs';

import { PrescriptionTemplatesApi } from '../../core/api/prescription-templates.api';
import {
  PrescriptionTemplate,
  PrescriptionTemplateRequest,
  prescriptionLineText,
} from '../../core/api/prescription-templates.models';
import { ToastService } from '../../core/http/toast.service';
import { ConfirmDialog } from '../../shared/confirm-dialog';

/** The server refuses more than 30 lines, so the screen stops there rather than letting a save fail. */
const MAX_LINES = 30;

type LineForm = FormGroup<{
  drug: FormControl<string>;
  dose: FormControl<string>;
  frequency: FormControl<string>;
  duration: FormControl<string>;
  instructions: FormControl<string>;
}>;

/**
 * F3.3: the doctor's own prescription templates. A template is a named list of drug lines he repeats, and one tap in the
 * prescription editor adds them; it holds no patient and no visit, so nothing here touches a medical record. The server
 * keeps the rows per (clinic, doctor) and behind `records.write`, which is doctor-only: the screen only ever shows what
 * the server already agreed to give it.
 */
@Component({
  selector: 'app-prescription-templates',
  imports: [
    ReactiveFormsModule,
    MatButton,
    MatIconButton,
    MatFormField,
    MatLabel,
    MatError,
    MatInput,
    MatIcon,
    MatProgressBar,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <div class="page-title">
        <h1>{{ 'templates.title' | translate }}</h1>
        @if (!editing()) {
          <button mat-flat-button type="button" (click)="startNew()">
            <mat-icon>add</mat-icon>{{ 'templates.add' | translate }}
          </button>
        }
      </div>

      <p class="muted intro">{{ 'templates.intro' | translate }}</p>

      @if (editing()) {
        <section class="panel form-panel">
          <h2 class="panel-title">
            {{ (editingId() ? 'templates.editTitle' : 'templates.newTitle') | translate }}
          </h2>
          <form [formGroup]="form" (ngSubmit)="save()" novalidate>
            <div class="form-grid">
              <mat-form-field appearance="outline" class="full">
                <mat-label>{{ 'templates.name' | translate }}</mat-label>
                <input matInput formControlName="name" maxlength="200" />
                @if (form.controls.name.hasError('required')) {
                  <mat-error>{{ 'validation.required' | translate }}</mat-error>
                }
              </mat-form-field>
            </div>

            <div class="lines" formArrayName="items">
              @for (line of lines.controls; track line; let i = $index) {
                <fieldset class="line" [formGroupName]="i">
                  <legend>{{ 'templates.line' | translate: { number: i + 1 } }}</legend>
                  <div class="form-grid">
                    <mat-form-field appearance="outline">
                      <mat-label>{{ 'templates.drug' | translate }}</mat-label>
                      <input matInput formControlName="drug" maxlength="200" />
                      @if (line.controls.drug.hasError('required')) {
                        <mat-error>{{ 'validation.required' | translate }}</mat-error>
                      }
                    </mat-form-field>
                    <mat-form-field appearance="outline">
                      <mat-label>{{ 'templates.dose' | translate }}</mat-label>
                      <input matInput formControlName="dose" maxlength="100" />
                    </mat-form-field>
                    <mat-form-field appearance="outline">
                      <mat-label>{{ 'templates.frequency' | translate }}</mat-label>
                      <input matInput formControlName="frequency" maxlength="100" />
                    </mat-form-field>
                    <mat-form-field appearance="outline">
                      <mat-label>{{ 'templates.duration' | translate }}</mat-label>
                      <input matInput formControlName="duration" maxlength="100" />
                    </mat-form-field>
                    <mat-form-field appearance="outline" class="full">
                      <mat-label>{{ 'templates.instructions' | translate }}</mat-label>
                      <input matInput formControlName="instructions" maxlength="500" />
                    </mat-form-field>
                  </div>
                  @if (lines.length > 1) {
                    <button mat-icon-button type="button" (click)="removeLine(i)">
                      <mat-icon>delete</mat-icon>
                      <span class="sr-only">{{ 'templates.removeLine' | translate }}</span>
                    </button>
                  }
                </fieldset>
              }
            </div>

            @if (lines.length < maxLines) {
              <button mat-stroked-button type="button" (click)="addLine()">
                <mat-icon>add</mat-icon>{{ 'templates.addLine' | translate }}
              </button>
            }

            <div class="actions">
              <button mat-button type="button" (click)="cancel()">{{ 'common.cancel' | translate }}</button>
              <button mat-flat-button type="submit" [disabled]="saving()">
                {{ 'common.save' | translate }}
              </button>
            </div>
          </form>
        </section>
      }

      <section class="panel">
        @if (loading()) {
          <mat-progress-bar mode="indeterminate" />
        }
        @if (!loading() && rows().length === 0) {
          <p class="empty-state">{{ 'templates.empty' | translate }}</p>
        } @else if (rows().length > 0) {
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th scope="col">{{ 'templates.name' | translate }}</th>
                  <th scope="col">{{ 'templates.lines' | translate }}</th>
                  <th scope="col"></th>
                </tr>
              </thead>
              <tbody>
                @for (row of rows(); track row.id) {
                  <tr>
                    <td>{{ row.name }}</td>
                    <td>
                      <ul class="line-list">
                        @for (item of row.items; track $index) {
                          <li>{{ line(item) }}</li>
                        }
                      </ul>
                    </td>
                    <td class="row-actions">
                      <button mat-icon-button type="button" (click)="startEdit(row)">
                        <mat-icon>edit</mat-icon>
                        <span class="sr-only">{{ 'common.edit' | translate }}</span>
                      </button>
                      <button mat-icon-button type="button" (click)="remove(row)">
                        <mat-icon>delete</mat-icon>
                        <span class="sr-only">{{ 'common.delete' | translate }}</span>
                      </button>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </section>
    </div>
  `,
  styles: `
    .panel-title {
      margin-block: 0 12px;
      font: var(--mat-sys-title-medium);
    }
    .form-panel {
      padding: 20px;
      margin-block-end: 16px;
    }
    .line {
      border: 1px solid var(--mat-sys-outline-variant);
      border-radius: 12px;
      padding: 12px;
      margin-block-end: 12px;
    }
    .line legend {
      padding-inline: 6px;
      font: var(--mat-sys-label-large);
    }
    .actions {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
      margin-block-start: 12px;
    }
    .line-list {
      margin: 0;
      padding-inline-start: 18px;
    }
    .row-actions {
      white-space: nowrap;
      text-align: end;
    }
  `,
})
export class PrescriptionTemplates {
  private readonly api = inject(PrescriptionTemplatesApi);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(ToastService);

  protected readonly maxLines = MAX_LINES;
  protected readonly rows = signal<PrescriptionTemplate[]>([]);
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly editing = signal(false);
  protected readonly editingId = signal<string | null>(null);

  protected readonly form = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    items: new FormArray<LineForm>([this.blankLine()]),
  });

  protected get lines(): FormArray<LineForm> {
    return this.form.controls.items;
  }

  constructor() {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.api.list().subscribe({
      next: (rows) => {
        this.rows.set(rows);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.toast.error(error);
      },
    });
  }

  protected startNew(): void {
    this.editingId.set(null);
    this.form.controls.name.setValue('');
    this.lines.clear();
    this.lines.push(this.blankLine());
    this.editing.set(true);
  }

  protected startEdit(row: PrescriptionTemplate): void {
    this.editingId.set(row.id);
    this.form.controls.name.setValue(row.name);
    this.lines.clear();
    for (const item of row.items) {
      this.lines.push(this.lineOf(item));
    }
    if (this.lines.length === 0) {
      this.lines.push(this.blankLine());
    }
    this.editing.set(true);
  }

  protected cancel(): void {
    this.editing.set(false);
    this.editingId.set(null);
  }

  protected addLine(): void {
    if (this.lines.length < MAX_LINES) {
      this.lines.push(this.blankLine());
    }
  }

  protected removeLine(index: number): void {
    this.lines.removeAt(index);
  }

  protected save(): void {
    if (this.form.invalid || this.saving()) {
      this.form.markAllAsTouched();
      return;
    }

    const body = this.request();
    this.saving.set(true);
    const id = this.editingId();
    const call = id ? this.api.update(id, body) : this.api.create(body);
    call.subscribe({
      next: () => {
        this.saving.set(false);
        this.editing.set(false);
        this.editingId.set(null);
        this.toast.success('templates.saved');
        this.load();
      },
      error: (error: unknown) => {
        this.saving.set(false);
        this.toast.error(error);
      },
    });
  }

  /** A delete asks first: the lines are the doctor's own wording and nothing else holds a copy of them. */
  protected remove(row: PrescriptionTemplate): void {
    this.dialog
      .open(ConfirmDialog, {
        data: {
          titleKey: 'templates.deleteTitle',
          messageKey: 'templates.deleteMessage',
          messageParams: { name: row.name },
          confirmKey: 'common.delete',
          destructive: true,
        },
      })
      .afterClosed()
      .pipe(
        filter((ok) => ok === true),
        switchMap(() => this.api.remove(row.id)),
      )
      .subscribe({
        next: () => {
          this.toast.success('templates.deleted');
          this.load();
        },
        error: (error: unknown) => this.toast.error(error),
      });
  }

  protected line(item: { drug: string; dose?: string | null; frequency?: string | null; duration?: string | null; instructions?: string | null }): string {
    return prescriptionLineText(item);
  }

  private request(): PrescriptionTemplateRequest {
    return {
      name: this.form.controls.name.value.trim(),
      items: this.lines.controls.map((line) => ({
        drug: line.controls.drug.value.trim(),
        dose: line.controls.dose.value.trim() || null,
        frequency: line.controls.frequency.value.trim() || null,
        duration: line.controls.duration.value.trim() || null,
        instructions: line.controls.instructions.value.trim() || null,
      })),
    };
  }

  private blankLine(): LineForm {
    return new FormGroup({
      drug: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
      dose: new FormControl('', { nonNullable: true }),
      frequency: new FormControl('', { nonNullable: true }),
      duration: new FormControl('', { nonNullable: true }),
      instructions: new FormControl('', { nonNullable: true }),
    });
  }

  private lineOf(item: {
    drug: string;
    dose?: string | null;
    frequency?: string | null;
    duration?: string | null;
    instructions?: string | null;
  }): LineForm {
    return new FormGroup({
      drug: new FormControl(item.drug, { nonNullable: true, validators: [Validators.required] }),
      dose: new FormControl(item.dose ?? '', { nonNullable: true }),
      frequency: new FormControl(item.frequency ?? '', { nonNullable: true }),
      duration: new FormControl(item.duration ?? '', { nonNullable: true }),
      instructions: new FormControl(item.instructions ?? '', { nonNullable: true }),
    });
  }
}
