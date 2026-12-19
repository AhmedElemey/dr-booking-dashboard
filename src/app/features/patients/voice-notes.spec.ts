import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';

import { setupPage } from '../../../testing/phase2';
import { RecordDialog } from './record-dialog';
import { MAX_VOICE_BYTES, VoiceRecorder, clock, voiceFile } from './voice-recorder';

/**
 * item 4: a voice note recorded at the chair. The doctor talks instead of typing, and the note lands in the patient's
 * record like any other entry.
 */
describe('voice notes', () => {
  it('counts a recording the way a recorder does', () => {
    expect(clock(0)).toBe('0:00');
    expect(clock(9)).toBe('0:09');
    expect(clock(65)).toBe('1:05');
    expect(clock(120)).toBe('2:00');
  });

  it('names the clip and keeps a type the API accepts, even with the codec suffix the browser adds', () => {
    const file = voiceFile(new Blob(['x'], { type: 'audio/webm;codecs=opus' }));
    expect(file.name).toBe('voice-note.webm');
    expect(file.type).toBe('audio/webm');
    const m4a = voiceFile(new Blob(['x'], { type: 'audio/mp4' }));
    expect(m4a.name).toBe('voice-note.m4a');
  });

  function recorder() {
    const h = setupPage(VoiceRecorder);
    h.fixture.detectChanges();
    return h;
  }

  const emit = (h: ReturnType<typeof recorder>, file: File) =>
    (h.fixture.componentInstance as unknown as { onFile: (e: Event) => void }).onFile({
      target: { files: [file], value: 'picked' },
    } as unknown as Event);

  it('hands over an audio file the doctor already has', () => {
    const h = recorder();
    const file = new File(['x'], 'note.mp3', { type: 'audio/mpeg' });
    emit(h, file);
    h.fixture.detectChanges();
    expect(h.el.querySelector('audio')).not.toBeNull();
  });

  it('refuses a file that is not audio instead of uploading it', () => {
    const h = recorder();
    emit(h, new File(['x'], 'scan.pdf', { type: 'application/pdf' }));
    h.fixture.detectChanges();
    expect(h.snackOpen).toHaveBeenCalled();
    expect(h.el.querySelector('audio')).toBeNull();
  });

  it('refuses a clip over the API limit', () => {
    const h = recorder();
    const big = new File([new Uint8Array(MAX_VOICE_BYTES + 1)], 'long.mp3', { type: 'audio/mpeg' });
    emit(h, big);
    expect(h.snackOpen).toHaveBeenCalled();
  });

  describe('in the record dialog', () => {
    function dialog() {
      return setupPage(RecordDialog, {
        role: 'Doctor',
        providers: [
          { provide: MatDialogRef, useValue: { close: () => undefined } },
          {
            provide: MAT_DIALOG_DATA,
            useValue: { userId: 'p1', familyMemberId: null, appointments: [] },
          },
        ],
      });
    }

    it('gives the recorder the place of the file picker once the kind is a voice note', () => {
      const h = dialog();
      const select = h.fixture.componentInstance as unknown as {
        form: { controls: { kind: { setValue: (v: string) => void } } };
        onKind: (k: string) => void;
      };
      select.form.controls.kind.setValue('VoiceNote');
      select.onKind('VoiceNote');
      h.fixture.detectChanges();
      expect(h.el.querySelector('app-voice-recorder')).not.toBeNull();
      // The PDF/JPG picker is gone; the recorder brings its own audio picker instead.
      expect(h.el.querySelector('input[accept*="application/pdf"]')).toBeNull();
    });

    it('will not save a voice note with nothing recorded', () => {
      const h = dialog();
      const c = h.fixture.componentInstance as unknown as {
        form: { controls: { kind: { setValue: (v: string) => void } } };
        onKind: (k: string) => void;
        save: () => void;
      };
      c.form.controls.kind.setValue('VoiceNote');
      c.onKind('VoiceNote');
      c.save();
      h.fixture.detectChanges();
      expect(h.snackOpen).toHaveBeenCalled();
      // Nothing was posted: the dialog waits for the clip.
      expect(h.backend.match(() => true).length).toBe(0);
    });
  });
});
