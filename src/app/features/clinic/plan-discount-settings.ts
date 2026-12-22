import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatError, MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { TranslatePipe } from '@ngx-translate/core';

import { ClinicApi } from '../../core/api/clinic.api';
import { ToastService } from '../../core/http/toast.service';

/**
 * The clinic's cap on treatment-plan discounts (F8, Dec 22, 2026): the most an admin may take off a plan, in percent.
 * 20 until the admin changes it, and never more than the platform's 50. The clinic admin's own screen, behind the
 * treatmentPlanDiscount switch.
 */
@Component({
  selector: 'app-plan-discount-settings',
  imports: [FormsModule, MatButton, MatFormField, MatLabel, MatError, MatInput, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel box">
      <h2>{{ 'clinic.planDiscountTitle' | translate }}</h2>
      <p class="muted">{{ 'clinic.planDiscountHint' | translate }}</p>
      <mat-form-field appearance="outline">
        <mat-label>{{ 'clinic.planDiscountMax' | translate }}</mat-label>
        <input
          matInput
          type="number"
          min="0"
          [max]="platformMax()"
          [ngModel]="maxPercent()"
          (ngModelChange)="maxPercent.set($event === '' || $event === null ? null : +$event)"
        />
        @if (invalid()) {
          <mat-error>{{ 'clinic.planDiscountRange' | translate }}</mat-error>
        }
      </mat-form-field>
      <div class="row">
        <button mat-flat-button type="button" [disabled]="saving() || invalid() || maxPercent() === null" (click)="save()">
          {{ 'common.save' | translate }}
        </button>
      </div>
    </section>
  `,
  styles: `
    .row {
      display: flex;
      justify-content: flex-end;
    }
  `,
})
export class PlanDiscountSettings {
  private readonly api = inject(ClinicApi);
  private readonly toast = inject(ToastService);

  protected readonly maxPercent = signal<number | null>(null);
  protected readonly platformMax = signal(50);
  protected readonly saving = signal(false);
  protected readonly invalid = () =>
    this.maxPercent() !== null && (this.maxPercent()! < 0 || this.maxPercent()! > this.platformMax());

  constructor() {
    this.api.planDiscountCap().subscribe((cap) => {
      this.maxPercent.set(cap.maxPercent);
      this.platformMax.set(cap.platformMaxPercent);
    });
  }

  protected save(): void {
    const value = this.maxPercent();
    if (value === null || this.invalid() || this.saving()) return;
    this.saving.set(true);
    this.api.savePlanDiscountCap(value).subscribe({
      next: (cap) => {
        this.saving.set(false);
        this.maxPercent.set(cap.maxPercent);
        this.toast.success('clinic.planDiscountSaved');
      },
      error: () => this.saving.set(false),
    });
  }
}
