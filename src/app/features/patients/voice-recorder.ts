import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';

import { ToastService } from '../../core/http/toast.service';

/**
 * What the API accepts for a voice note (it sniffs the container, so the browser's codec suffix is dropped), and the
 * ceiling on one recording.
 */
export const VOICE_TYPES = ['audio/webm', 'audio/mp4', 'audio/mpeg', 'audio/ogg'];
export const MAX_VOICE_BYTES = 10 * 1024 * 1024;
/** Two minutes: a note dictated at the chair, not a lecture, and it keeps the file far below the API's limit. */
export const MAX_VOICE_SECONDS = 120;

/** The recording the browser produced, named so the upload has a real file name and type. */
export function voiceFile(blob: Blob): File {
  const type = VOICE_TYPES.find((t) => blob.type.startsWith(t)) ?? 'audio/webm';
  const ext = type === 'audio/mp4' ? 'm4a' : type.split('/')[1].split(';')[0];
  return new File([blob], `voice-note.${ext}`, { type });
}

/** `m:ss`, the way a recorder counts. */
export function clock(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * Item 4: records a voice note in the browser (the microphone through MediaRecorder) and hands the clip to the
 * dialog that uploads it, or takes an audio file the doctor already has.
 */
@Component({
  selector: 'app-voice-recorder',
  imports: [MatButton, MatIcon, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="recorder">
      @if (!hasClip()) {
        <button
          mat-flat-button
          type="button"
          [class.recording]="recording()"
          (click)="recording() ? stop() : start()"
        >
          <mat-icon>{{ recording() ? 'stop' : 'mic' }}</mat-icon>
          {{ (recording() ? 'records.voice.stop' : 'records.voice.start') | translate }}
        </button>
        @if (recording()) {
          <span class="time ltr-text" aria-live="polite">{{ elapsedLabel() }}</span>
          <span class="muted small">{{ 'records.voice.limit' | translate: { max: maxLabel() } }}</span>
        } @else {
          <input
            #audio
            type="file"
            hidden
            accept="audio/*"
            (change)="onFile($event)"
          />
          <button mat-stroked-button type="button" (click)="audio.click()">
            <mat-icon>audio_file</mat-icon>{{ 'records.voice.pick' | translate }}
          </button>
        }
      } @else {
        <audio class="player" controls [src]="url()"></audio>
        <button mat-button type="button" (click)="clear()">
          <mat-icon>delete_outline</mat-icon>{{ 'records.voice.clear' | translate }}
        </button>
      }
    </div>
  `,
  styles: `
    .recorder {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 12px;
    }
    .player {
      inline-size: min(320px, 100%);
    }
    .time {
      font: var(--mat-sys-title-medium);
      font-variant-numeric: tabular-nums;
    }
    .recording {
      background: var(--mat-sys-error);
      color: var(--mat-sys-on-error);
    }
    .small {
      font-size: 12px;
    }
  `,
})
export class VoiceRecorder implements OnDestroy {
  private readonly toast = inject(ToastService);

  /** The clip to upload, or null when the recording was cleared. */
  readonly clipRecorded = output<File | null>();

  protected readonly hasClip = signal(false);

  protected readonly recording = signal(false);
  protected readonly seconds = signal(0);
  private readonly blob = signal<File | null>(null);
  private readonly objectUrl = signal<string | null>(null);

  protected readonly url = computed(() => this.objectUrl());
  protected readonly elapsedLabel = computed(() => clock(this.seconds()));
  protected readonly maxLabel = computed(() => clock(MAX_VOICE_SECONDS));

  private recorder: MediaRecorder | null = null;
  private stream: MediaStream | null = null;
  private chunks: BlobPart[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;

  ngOnDestroy(): void {
    this.releaseStream();
    this.revoke();
  }

  protected async start(): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      this.toast.failure('records.voice.unsupported');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.stream = stream;
      const recorder = new MediaRecorder(stream);
      this.chunks = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) this.chunks.push(event.data);
      };
      recorder.onstop = () => {
        this.stopStream();
        this.take(new Blob(this.chunks, { type: recorder.mimeType || 'audio/webm' }));
      };
      recorder.start();
      this.recorder = recorder;
      this.recording.set(true);
      this.seconds.set(0);
      this.timer = setInterval(() => {
        this.seconds.update((s) => s + 1);
        // The recording stops itself at the ceiling: a forgotten recorder must not fill the bucket.
        if (this.seconds() >= MAX_VOICE_SECONDS) this.stop();
      }, 1000);
    } catch {
      // The browser refused the microphone: the doctor is told, and the file route stays open.
      this.toast.failure('records.voice.blocked');
    }
  }

  protected stop(): void {
    this.clearTimer();
    this.recording.set(false);
    this.recorder?.stop();
    this.recorder = null;
  }

  protected clear(): void {
    this.revoke();
    this.blob.set(null);
    this.hasClip.set(false);
    this.clipRecorded.emit(null);
  }

  protected onFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (!VOICE_TYPES.some((t) => file.type.startsWith(t)) || file.size > MAX_VOICE_BYTES) {
      this.toast.failure('records.voice.invalid');
      return;
    }
    this.take(file);
  }

  private take(blob: Blob): void {
    const file = blob instanceof File ? blob : voiceFile(blob);
    if (file.size === 0) {
      this.toast.failure('records.voice.empty');
      return;
    }
    if (file.size > MAX_VOICE_BYTES) {
      this.toast.failure('records.voice.invalid');
      return;
    }
    this.revoke();
    this.blob.set(file);
    this.objectUrl.set(URL.createObjectURL(file));
    this.hasClip.set(true);
    this.clipRecorded.emit(file);
  }

  private clearTimer(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** The microphone light goes off with the recording: every track of the stream is stopped. */
  private stopStream(): void {
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    this.recorder = null;
  }

  private releaseStream(): void {
    this.clearTimer();
    this.recording.set(false);
    this.stopStream();
  }

  private revoke(): void {
    const url = this.objectUrl();
    if (url) URL.revokeObjectURL(url);
    this.objectUrl.set(null);
  }
}
