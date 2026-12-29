import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatError, MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

import { ClinicApi } from '../../core/api/clinic.api';
import { FeaturesService } from '../../core/config/features.service';
import { ToastService } from '../../core/http/toast.service';

/**
 * The clinic's no-show rule (Ahmed, Dec 21, 2026): how many no-shows inside the window put a patient on the red list, and
 * whether the rule blocks the account by itself when the count reaches the limit. The clinic admin's own screen; the
 * switch that turns the rule on is the console's, so this panel only appears while it is on. Reception reads the badge
 * the rule puts on a patient and never this.
 */
@Component({
  selector: 'app-no-show-settings',
  imports: [FormsModule, MatButton, MatFormField, MatLabel, MatError, MatInput, MatSlideToggle, RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel box">
      <h2>{{ 'clinic.noShowTitle' | translate }}</h2>
      <p class="muted">{{ 'clinic.noShowHint' | translate }}</p>

      <div class="rule-grid">
        <mat-form-field appearance="outline">
          <mat-label>{{ 'clinic.noShowLimit' | translate }}</mat-label>
          <input
            matInput
            type="number"
            min="1"
            max="20"
            [ngModel]="limit()"
            (ngModelChange)="limit.set($event === '' || $event === null ? null : +$event)"
          />
          @if (limitInvalid()) {
            <mat-error>{{ 'clinic.noShowLimitRange' | translate }}</mat-error>
          }
        </mat-form-field>

        <mat-form-field appearance="outline">
          <mat-label>{{ 'clinic.noShowWindow' | translate }}</mat-label>
          <input
            matInput
            type="number"
            min="1"
            max="24"
            [ngModel]="windowMonths()"
            (ngModelChange)="windowMonths.set($event === '' || $event === null ? null : +$event)"
          />
          @if (windowInvalid()) {
            <mat-error>{{ 'clinic.noShowWindowRange' | translate }}</mat-error>
          }
        </mat-form-field>
      </div>

      <mat-slide-toggle
        [ngModel]="autoBlock()"
        [disabled]="!patientBlockOn()"
        (ngModelChange)="autoBlock.set($event)"
      >
        {{ 'clinic.noShowAutoBlock' | translate }}
      </mat-slide-toggle>
      <p class="muted">
        @if (patientBlockOn()) {
          <a routerLink="/patient-blocks">{{ 'clinic.noShowAutoBlockHint' | translate }}</a>
        } @else {
          {{ 'clinic.noShowAutoBlockNeedsBlock' | translate }}
        }
      </p>

      <p class="muted over">
        {{ 'clinic.noShowOverLimit' | translate: { count: patientsOverLimit() } }}
      </p>

      <div class="row">
        <button mat-flat-button type="button" [disabled]="saving() || invalid()" (click)="save()">
          {{ 'common.save' | translate }}
        </button>
      </div>
    </section>
  `,
  styles: `
    .rule-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: 12px;
    }
    .over {
      margin: 12px 0;
    }
    .row {
      display: flex;
      justify-content: flex-end;
    }
  `,
})
export class NoShowSettings {
  private readonly api = inject(ClinicApi);
  private readonly toast = inject(ToastService);
  private readonly features = inject(FeaturesService);

  /**
   * The automatic block writes a patient block, and a block only stops a booking while the clinic's patientBlock switch
   * is on. With it off the rule writes nothing, so the control is shown and disabled rather than silently doing nothing
   * (Ahmed, Dec 21, 2026).
   */
  protected readonly patientBlockOn = computed(() => this.features.isOn('patientBlock'));

  protected readonly limit = signal<number | null>(null);
  protected readonly windowMonths = signal<number | null>(null);
  protected readonly autoBlock = signal(false);
  protected readonly patientsOverLimit = signal(0);
  protected readonly saving = signal(false);

  protected readonly limitInvalid = () =>
    this.limit() !== null && (!Number.isInteger(this.limit()) || this.limit()! < 1 || this.limit()! > 20);
  protected readonly windowInvalid = () =>
    this.windowMonths() !== null &&
    (!Number.isInteger(this.windowMonths()) || this.windowMonths()! < 1 || this.windowMonths()! > 24);
  protected readonly invalid = () =>
    this.limit() === null || this.windowMonths() === null || this.limitInvalid() || this.windowInvalid();

  constructor() {
    this.api.noShowPolicy().subscribe((policy) => {
      this.limit.set(policy.limit);
      this.windowMonths.set(policy.windowMonths);
      this.autoBlock.set(policy.autoBlock);
      this.patientsOverLimit.set(policy.patientsOverLimit);
    });
  }

  protected save(): void {
    const limit = this.limit();
    const windowMonths = this.windowMonths();
    if (limit === null || windowMonths === null || this.invalid() || this.saving()) {
      return;
    }

    this.saving.set(true);
    this.api.saveNoShowPolicy({ limit, windowMonths, autoBlock: this.autoBlock() }).subscribe({
      next: (policy) => {
        this.saving.set(false);
        this.limit.set(policy.limit);
        this.windowMonths.set(policy.windowMonths);
        this.autoBlock.set(policy.autoBlock);
        this.patientsOverLimit.set(policy.patientsOverLimit);
        this.toast.success('clinic.noShowSaved');
      },
      error: () => this.saving.set(false),
    });
  }
}
