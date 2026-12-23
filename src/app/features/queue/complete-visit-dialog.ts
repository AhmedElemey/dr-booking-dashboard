import { ChangeDetectionStrategy, Component, inject, viewChild } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { TranslatePipe } from '@ngx-translate/core';

import { FollowUpPicker } from '../../shared/follow-up-picker';

export interface CompleteVisitResult {
  followUpDays: number | null;
}

/** Closing a visit from the queue while follow-ups are on: the drawer's picker, in a dialog. Closes empty on cancel. */
@Component({
  selector: 'app-complete-visit-dialog',
  imports: [MatDialogModule, MatButton, TranslatePipe, FollowUpPicker],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ 'followUp.title' | translate }}</h2>
    <mat-dialog-content><app-follow-up-picker /></mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" [mat-dialog-close]="undefined">
        {{ 'common.cancel' | translate }}
      </button>
      <button mat-flat-button type="button" (click)="confirm()" data-testid="follow-up-confirm">
        {{ 'followUp.confirm' | translate }}
      </button>
    </mat-dialog-actions>
  `,
})
export class CompleteVisitDialog {
  private readonly picker = viewChild.required(FollowUpPicker);
  private readonly dialogRef =
    inject<MatDialogRef<CompleteVisitDialog, CompleteVisitResult>>(MatDialogRef);

  protected confirm(): void {
    const answer = this.picker().submit();
    if (answer) this.dialogRef.close({ followUpDays: answer.days });
  }
}
