import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { TranslatePipe } from '@ngx-translate/core';

export interface ConfirmDialogData {
  titleKey: string;
  messageKey: string;
  messageParams?: object;
  confirmKey?: string;
  /** The declining answer's own label, when "cancel" is not the honest word for it. */
  cancelKey?: string;
  destructive?: boolean;
  /**
   * Ask for a written reason before confirming (a cash refund is logged with the reason, so it is
   * required there). The dialog then closes with the reason text instead of `true`.
   */
  reason?: { labelKey: string; required?: boolean; maxLength?: number };
  /** Focus the non-destructive choice when confirming a destructive follow-up. */
  focusCancel?: boolean;
}

/** Generic yes/no dialog. Closes with `true` when confirmed, or with the typed reason when one is asked for. */
@Component({
  selector: 'app-confirm-dialog',
  imports: [MatDialogModule, MatButton, MatFormField, MatLabel, MatInput, FormsModule, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ data.titleKey | translate: data.messageParams }}</h2>
    <mat-dialog-content>
      {{ data.messageKey | translate: data.messageParams }}
      @if (data.reason; as reason) {
        <mat-form-field appearance="outline" class="reason">
          <mat-label>{{ reason.labelKey | translate }}</mat-label>
          <textarea
            matInput
            rows="3"
            [maxlength]="reason.maxLength ?? 500"
            [required]="reason.required !== false"
            [(ngModel)]="text"
          ></textarea>
        </mat-form-field>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      @if (data.focusCancel) {
        <button mat-button type="button" [mat-dialog-close]="false" cdkFocusInitial>
          {{ data.cancelKey ?? 'common.cancel' | translate }}
        </button>
      } @else {
        <button mat-button type="button" [mat-dialog-close]="false">
          {{ data.cancelKey ?? 'common.cancel' | translate }}
        </button>
      }
      @if (data.focusCancel) {
        <button
          mat-flat-button
          type="button"
          [class.destructive]="data.destructive"
          [disabled]="data.reason ? (data.reason.required !== false && !text().trim()) : false"
          (click)="confirm()"
        >
          {{ data.confirmKey ?? 'common.confirm' | translate }}
        </button>
      } @else {
        <button
          mat-flat-button
          type="button"
          [class.destructive]="data.destructive"
          [disabled]="data.reason ? (data.reason.required !== false && !text().trim()) : false"
          (click)="confirm()"
          cdkFocusInitial
        >
          {{ data.confirmKey ?? 'common.confirm' | translate }}
        </button>
      }
    </mat-dialog-actions>
  `,
  styles: `
    .destructive {
      --mat-button-filled-container-color: #b3261e;
      --mat-button-filled-label-text-color: #fff;
    }
    .reason {
      display: block;
      margin-top: 12px;
    }
  `,
})
export class ConfirmDialog {
  protected readonly data = inject<ConfirmDialogData>(MAT_DIALOG_DATA);
  protected readonly text = signal('');
  private readonly dialogRef = inject<MatDialogRef<ConfirmDialog, boolean | string>>(MatDialogRef);

  protected confirm(): void {
    this.dialogRef.close(this.data.reason ? this.text().trim() : true);
  }
}
