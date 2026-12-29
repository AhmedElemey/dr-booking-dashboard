import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';

import { provideTestTranslations } from '../../testing/test-providers';
import { ConfirmDialog, ConfirmDialogData } from './confirm-dialog';

const titleCases = [
  ['block', 'blocks.blockTitle', 'Block Amina from booking at this clinic'],
  ['unblock', 'blocks.unblockTitle', 'Lift the block on Amina'],
] as const;

function render(titleKey: string) {
  TestBed.configureTestingModule({
    imports: [ConfirmDialog],
    providers: [
      provideTestTranslations('en'),
      {
        provide: MAT_DIALOG_DATA,
        useValue: {
          titleKey,
          messageKey: 'blocks.blockMessage',
          messageParams: { name: 'Amina' },
        } satisfies ConfirmDialogData,
      },
      { provide: MatDialogRef, useValue: { close: vi.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(ConfirmDialog);
  fixture.detectChanges();
  return fixture;
}

describe('ConfirmDialog title interpolation', () => {
  it.each(titleCases)('renders the patient name in the %s title', async (_label, titleKey, expected) => {
    const fixture = render(titleKey);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[mat-dialog-title]')?.textContent.trim()).toBe(expected);
  });
});
