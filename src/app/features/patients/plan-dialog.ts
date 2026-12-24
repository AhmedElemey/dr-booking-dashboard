import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormArray, FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatOption, MatSelect } from '@angular/material/select';
import { TranslatePipe } from '@ngx-translate/core';

import { ClinicProcedure, PlanStageRequest, TreatmentPlan } from '../../core/api/phase2.models';
import { PlansApi } from '../../core/api/plans.api';
import { FeaturesService } from '../../core/config/features.service';
import { errorCode, errorMessageKey, problemOf } from '../../core/http/error-codes';
import { LanguageService } from '../../core/i18n/language.service';
import { localized } from '../../core/i18n/localized';
import { egp } from '../../core/util/format';

export interface PlanDialogData {
  userId: string;
  /** Null for the account holder: the API takes an id or nothing, and refuses an empty string. */
  familyMemberId: string | null;
  /** The clinic's active treatments: a line can only be one of them, and the price comes from the list. */
  procedures: ClinicProcedure[];
  /** The teeth the chart already carries, so the doctor picks from what he has seen. */
  teeth: number[];
}

/** The plan as the server saved it. */
export type PlanDialogResult = TreatmentPlan;

interface LineValue {
  procedureId: string | null;
  tooth: number | null;
  quantity: number | null;
}

interface StageValue {
  title: string | null;
  items: LineValue[];
}

interface PlanFormValue {
  title: string | null;
  note: string | null;
  stages: StageValue[];
}

/**
 * item 10: build a plan from the chart — a title, then stages, each with the treatments and the teeth they are for. The
 * price of a line is the clinic's own price for that treatment; the server stores it with the line so the quote stays
 * what the patient was given.
 */
@Component({
  selector: 'app-plan-dialog',
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButton,
    MatIconButton,
    MatFormField,
    MatLabel,
    MatInput,
    MatSelect,
    MatOption,
    MatIcon,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ 'plans.addTitle' | translate }}</h2>
    <form [formGroup]="form" (ngSubmit)="save()" novalidate>
      <mat-dialog-content>
        <div class="dialog-form">
          <mat-form-field appearance="outline">
            <mat-label>{{ 'plans.planTitle' | translate }}</mat-label>
            <input matInput formControlName="title" maxlength="200" required />
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>{{ 'plans.note' | translate }}</mat-label>
            <textarea matInput rows="2" formControlName="note" maxlength="2000"></textarea>
          </mat-form-field>

          <div formArrayName="stages">
            @for (stage of stages.controls; track stage; let s = $index) {
              <fieldset [formGroupName]="s">
                <div class="stage-row">
                  <mat-form-field appearance="outline" subscriptSizing="dynamic">
                    <mat-label>{{ 'plans.stageTitle' | translate }}</mat-label>
                    <input matInput formControlName="title" maxlength="200" required />
                  </mat-form-field>
                  <button
                    mat-icon-button
                    type="button"
                    (click)="removeStage(s)"
                    [attr.aria-label]="'plans.removeStage' | translate"
                  >
                    <mat-icon>delete</mat-icon>
                  </button>
                </div>

                <div formArrayName="items">
                  @for (item of itemsOf(s).controls; track item; let i = $index) {
                    <div class="line-row" [formGroupName]="i">
                      <mat-form-field appearance="outline" subscriptSizing="dynamic">
                        <mat-label>{{ 'plans.treatment' | translate }}</mat-label>
                        <mat-select formControlName="procedureId" required>
                          @for (p of data.procedures; track p.id) {
                            <mat-option [value]="p.id">
                              {{ name(p.nameAr, p.nameEn) }} — {{ egp(p.priceEgp) }} {{ 'common.egp' | translate }}
                            </mat-option>
                          }
                        </mat-select>
                      </mat-form-field>
                      <mat-form-field appearance="outline" subscriptSizing="dynamic">
                        <mat-label>{{ 'plans.tooth' | translate }}</mat-label>
                        <mat-select formControlName="tooth">
                          <mat-option [value]="null">{{ 'plans.wholeMouth' | translate }}</mat-option>
                          @for (t of data.teeth; track t) {
                            <mat-option [value]="t">#{{ t }}</mat-option>
                          }
                        </mat-select>
                      </mat-form-field>
                      <mat-form-field appearance="outline" subscriptSizing="dynamic" class="qty">
                        <mat-label>{{ 'plans.quantity' | translate }}</mat-label>
                        <input matInput type="number" min="1" max="50" formControlName="quantity" />
                      </mat-form-field>
                      <span class="ltr-text line-total">{{ egp(lineTotal(s, i)) }} {{ 'common.egp' | translate }}</span>
                      <button
                        mat-icon-button
                        type="button"
                        (click)="removeLine(s, i)"
                        [attr.aria-label]="'plans.removeLine' | translate"
                      >
                        <mat-icon>close</mat-icon>
                      </button>
                    </div>
                  }
                </div>

                <button mat-stroked-button type="button" (click)="addLine(s)">
                  <mat-icon>add</mat-icon>{{ 'plans.addLine' | translate }}
                </button>
              </fieldset>
            }
          </div>

          <button mat-stroked-button type="button" (click)="addStage()">
            <mat-icon>add</mat-icon>{{ 'plans.addStage' | translate }}
          </button>

          <p class="total ltr-text">
            {{ 'plans.total' | translate }}: {{ egp(total()) }} {{ 'common.egp' | translate }}
          </p>
        </div>
      </mat-dialog-content>
      @if (refusal(); as r) {
        <p class="refusal" role="alert">{{ r.key | translate: { feature: r.featureKey | translate } }}</p>
      }
      <mat-dialog-actions align="end">
        <button mat-button type="button" [disabled]="saving()" (click)="ref.close()">{{ 'common.cancel' | translate }}</button>
        <button mat-flat-button type="submit" [disabled]="form.invalid || saving()">
          {{ 'common.save' | translate }}
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    .dialog-form {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    fieldset {
      border: 1px solid var(--mat-sys-outline-variant);
      border-radius: 8px;
      padding: 12px;
      margin: 0 0 8px;
    }
    .stage-row,
    .line-row {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    fieldset,
    [formArrayName='items'] {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    fieldset > button {
      align-self: flex-start;
    }
    .stage-row mat-form-field {
      flex: 1;
    }
    .line-row mat-form-field {
      flex: 1 1 150px;
    }
    .line-row .qty {
      flex: 0 0 90px;
      width: 90px;
    }
    .line-total {
      min-width: 90px;
      text-align: end;
    }
    .total {
      font-weight: 600;
    }
    .refusal {
      color: var(--mat-sys-error);
      margin: 0;
      padding: 8px 24px 0;
    }
  `,
})
export class PlanDialog {
  protected readonly data = inject<PlanDialogData>(MAT_DIALOG_DATA);
  protected readonly ref = inject<MatDialogRef<PlanDialog, PlanDialogResult>>(MatDialogRef);
  private readonly fb = inject(FormBuilder);
  private readonly lang = inject(LanguageService);
  private readonly plansApi = inject(PlansApi);
  private readonly features = inject(FeaturesService);

  protected readonly saving = signal(false);
  /** Why the server refused the last save, shown in the dialog so the doctor fixes it without typing the plan again. */
  protected readonly refusal = signal<{ key: string; featureKey: string } | null>(null);

  protected readonly egp = egp;
  protected readonly name = (ar: string, en: string) => localized(this.lang.language(), ar, en);

  protected readonly form = this.fb.group({
    title: ['', [Validators.required, Validators.maxLength(200)]],
    note: [''],
    stages: this.fb.array([this.newStage()]),
  });

  protected get stages(): FormArray<FormGroup> {
    return this.form.controls.stages as FormArray<FormGroup>;
  }

  protected itemsOf(stageIndex: number): FormArray<FormGroup> {
    return this.stages.at(stageIndex).get('items') as FormArray<FormGroup>;
  }

  // The form's own value, as a signal, so the running total follows every edit.
  private readonly value = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });

  protected readonly total = computed(() => {
    const value = this.value() as PlanFormValue;
    return (value.stages ?? []).reduce(
      (sum, stage) => sum + (stage.items ?? []).reduce((lineSum, line) => lineSum + this.priceOf(line), 0),
      0,
    );
  });

  private priceOf(line: LineValue): number {
    const procedure = this.data.procedures.find((p) => p.id === line.procedureId);
    return procedure ? procedure.priceEgp * (line.quantity ?? 1) : 0;
  }

  protected lineTotal(stageIndex: number, itemIndex: number): number {
    this.value();
    return this.priceOf(this.itemsOf(stageIndex).at(itemIndex).value as LineValue);
  }

  protected addStage(): void {
    this.stages.push(this.newStage());
  }

  protected removeStage(index: number): void {
    if (this.stages.length > 1) this.stages.removeAt(index);
  }

  protected addLine(stageIndex: number): void {
    this.itemsOf(stageIndex).push(this.newLine());
  }

  protected removeLine(stageIndex: number, itemIndex: number): void {
    this.itemsOf(stageIndex).removeAt(itemIndex);
  }

  protected save(): void {
    if (this.saving()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const value = this.form.getRawValue() as PlanFormValue;
    const stages: PlanStageRequest[] = (value.stages ?? [])
      .filter((stage) => !!stage.title?.trim())
      .map((stage, index) => ({
        title: stage.title!.trim(),
        sortOrder: index,
        items: (stage.items ?? [])
          .filter((line) => !!line.procedureId)
          .map((line) => ({
            procedureId: line.procedureId!,
            tooth: line.tooth ?? null,
            quantity: line.quantity ?? 1,
          })),
      }));
    this.saving.set(true);
    this.refusal.set(null);
    // A click outside while the answer is on its way would hide whether the plan was saved.
    this.ref.disableClose = true;
    this.plansApi
      .create(this.data.userId, {
        title: value.title!.trim(),
        note: value.note?.trim() || null,
        stages,
        familyMemberId: this.data.familyMemberId,
      })
      .subscribe({
        next: (plan) => this.ref.close(plan),
        error: (error: unknown) => {
          this.saving.set(false);
          this.ref.disableClose = false;
          const code = errorCode(error);
          const feature = problemOf(error)?.feature;
          if (code === 'FEATURE_DISABLED') this.features.reportDisabled(feature);
          this.refusal.set({ key: errorMessageKey(code), featureKey: `features.names.${feature ?? 'dentalPlans'}` });
        },
      });
  }

  private newStage(): FormGroup {
    return this.fb.group({
      title: ['', [Validators.required, Validators.maxLength(200)]],
      items: this.fb.array([this.newLine()]),
    });
  }

  private newLine(): FormGroup {
    return this.fb.group({
      procedureId: [this.data.procedures[0]?.id ?? null, Validators.required],
      tooth: [null as number | null],
      quantity: [1, [Validators.min(1), Validators.max(50)]],
    });
  }
}
