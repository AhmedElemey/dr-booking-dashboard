import { DatePipe } from '@angular/common';
import { Component, OnDestroy, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatProgressBar } from '@angular/material/progress-bar';
import { TranslatePipe } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';

import { DoctorsApi } from '../../core/api/doctors.api';
import { DoctorVerificationState } from '../../core/api/models';
import { ToastService } from '../../core/http/toast.service';

/** The syndicate card photo is a picture of a paper card taken by a phone, so it gets more room than a profile photo. */
export const MAX_CARD_BYTES = 5 * 1024 * 1024;
export const CARD_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/**
 * The doctor's papers: the syndicate number and a photo of his card, sent by the doctor himself or by the clinic admin,
 * and the console's answer. Reception has no tab: the API refuses it, and the screen does not offer it.
 */
@Component({
  selector: 'app-doctor-verification-tab',
  imports: [DatePipe, FormsModule, MatButton, MatFormField, MatHint, MatLabel, MatIcon, MatInput, MatProgressBar, TranslatePipe],
  template: `
    @if (loading()) {
      <mat-progress-bar mode="indeterminate" />
    } @else {
      <section class="panel box">
        <div class="row between">
          <p class="muted">{{ 'verification.intro' | translate }}</p>
          @if (state()?.verified) {
            <span class="badge verified">
              <mat-icon>verified</mat-icon>{{ 'verification.verified' | translate }}
            </span>
          }
        </div>

        @if (state(); as current) {
          <p class="status">
            {{ ('verification.state.' + current.status) | translate }}
            @if (current.submittedAt) {
              <span class="muted">· {{ current.submittedAt | date: 'medium' }}</span>
            }
          </p>

          @if (current.needsReview) {
            <p class="notice">{{ 'verification.needsReview' | translate }}</p>
          }

          @if (current.status === 'rejected' && current.rejectReason) {
            <p class="notice">{{ 'verification.reason' | translate: { reason: current.rejectReason } }}</p>
          }

          @if (current.cardFileName) {
            <div class="card">
              @if (cardUrl()) {
                <img [src]="cardUrl()" [alt]="'verification.cardAlt' | translate" />
              } @else {
                <button mat-button type="button" (click)="openCard()">
                  <mat-icon>image</mat-icon>{{ 'verification.openCard' | translate }}
                </button>
              }
            </div>
          }
        }

        @if (canSubmit()) {
          <div class="form">
            <mat-form-field appearance="outline">
              <mat-label>{{ 'verification.syndicateNumber' | translate }}</mat-label>
              <input
                matInput
                maxlength="30"
                [ngModel]="syndicateNumber()"
                (ngModelChange)="syndicateNumber.set($event)"
                name="syndicateNumber"
              />
              <mat-hint>{{ 'verification.syndicateHint' | translate }}</mat-hint>
            </mat-form-field>

            <div class="file">
              <input
                #cardInput
                type="file"
                accept="image/jpeg,image/png,image/webp"
                class="hidden-input"
                (change)="pick($event)"
              />
              <button mat-button type="button" (click)="cardInput.click()">
                <mat-icon>add_photo_alternate</mat-icon>{{ 'verification.pickCard' | translate }}
              </button>
              <span class="muted">{{ file()?.name ?? ('verification.noFile' | translate) }}</span>
            </div>

            <button mat-flat-button type="button" [disabled]="submitting()" (click)="submit()">
              <mat-icon>send</mat-icon>{{ 'verification.submit' | translate }}
            </button>
          </div>
          <p class="muted hint">{{ 'verification.submitHint' | translate }}</p>
        }
      </section>
    }
  `,
  styles: `
    .panel.box {
      padding: 16px;
    }

    .row {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .between {
      justify-content: space-between;
      flex-wrap: wrap;
    }

    .badge {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 10px;
      border-radius: 999px;
      font-size: 0.85rem;
      background: #dff3e4;
    }

    .status {
      margin: 8px 0;
      font-weight: 600;
    }

    .notice {
      margin: 0 0 8px;
      font-size: 0.9rem;
    }

    .form {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      gap: 12px;
      margin-top: 8px;
    }

    .file {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .hidden-input {
      display: none;
    }

    .card img {
      max-width: 100%;
      max-height: 360px;
      object-fit: contain;
      border-radius: 8px;
      border: 1px solid var(--mat-sys-outline-variant, #e0e0e0);
    }

    .hint {
      margin: 4px 0 0;
      font-size: 0.8rem;
    }
  `,
})
export class DoctorVerificationTab implements OnDestroy {
  private readonly api = inject(DoctorsApi);
  private readonly toast = inject(ToastService);

  readonly doctorId = input.required<string>();

  readonly state = signal<DoctorVerificationState | null>(null);
  readonly loading = signal(true);
  readonly submitting = signal(false);
  readonly syndicateNumber = signal('');
  readonly file = signal<File | null>(null);
  readonly cardUrl = signal<string | null>(null);

  constructor() {
    void this.load();
  }

  ngOnDestroy(): void {
    this.releaseCard();
  }

  /** A pending submission waits for the console: a second one is refused, so the form waits with it. */
  canSubmit(): boolean {
    return this.state()?.status !== 'pending';
  }

  pick(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    if (!file) {
      this.file.set(null);
      return;
    }

    if (!CARD_TYPES.includes(file.type)) {
      this.toast.error('verification.notAnImage');
      this.file.set(null);
      return;
    }

    if (file.size > MAX_CARD_BYTES) {
      this.toast.error('verification.tooBig');
      this.file.set(null);
      return;
    }

    this.file.set(file);
  }

  async openCard(): Promise<void> {
    this.releaseCard();
    try {
      const blob = await firstValueFrom(this.api.verificationCard(this.doctorId()));
      this.cardUrl.set(URL.createObjectURL(blob));
    } catch {
      this.toast.error('verification.cardUnavailable');
    }
  }

  async submit(): Promise<void> {
    const number = this.syndicateNumber().trim();
    const file = this.file();
    if (!number) {
      this.toast.error('verification.numberRequired');
      return;
    }

    if (!file) {
      this.toast.error('verification.fileRequired');
      return;
    }

    this.submitting.set(true);
    try {
      const state = await firstValueFrom(this.api.submitVerification(this.doctorId(), number, file));
      this.state.set(state);
      this.file.set(null);
      this.toast.success('verification.submitted');
    } catch {
      // The interceptor already told the page what went wrong.
    } finally {
      this.submitting.set(false);
    }
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    try {
      this.state.set(await firstValueFrom(this.api.verification(this.doctorId())));
      this.syndicateNumber.set(this.state()?.syndicateNumber ?? '');
    } catch {
      this.state.set(null);
    } finally {
      this.loading.set(false);
    }
  }

  private releaseCard(): void {
    const url = this.cardUrl();
    if (url) {
      URL.revokeObjectURL(url);
    }

    this.cardUrl.set(null);
  }
}
