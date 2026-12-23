import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { ClinicApi } from '../../core/api/clinic.api';
import { ClinicLink, ClinicLinkApi } from '../../core/api/clinic-link.api';
import { FeaturesService } from '../../core/config/features.service';
import { errorCode } from '../../core/http/error-codes';
import { ToastService } from '../../core/http/toast.service';
import { escapeHtml } from '../patients/prescription-print';

/**
 * The clinic's printed link and its QR (F2.2): the link to copy, the code to download, and a sheet to print with the
 * clinic's name on it. Read-only: the link is the platform's, built from the deployment's own domain.
 */
@Component({
  selector: 'app-clinic-link-card',
  imports: [MatButton, MatIcon, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (features.isOn('clinicQrCode')) {
      <section class="panel box">
        <h2>{{ 'qr.title' | translate }}</h2>
        <p class="muted">{{ 'qr.hint' | translate }}</p>
        @if (link(); as value) {
          <p class="qr-link" dir="ltr"><code>{{ value.url }}</code></p>
          <div class="qr-actions">
            <button mat-stroked-button type="button" (click)="copy()">
              <mat-icon>content_copy</mat-icon>{{ 'qr.copy' | translate }}
            </button>
            <button mat-stroked-button type="button" (click)="download()" [disabled]="busy()">
              <mat-icon>download</mat-icon>{{ 'qr.download' | translate }}
            </button>
            <button mat-stroked-button type="button" (click)="print()" [disabled]="busy()">
              <mat-icon>print</mat-icon>{{ 'qr.print' | translate }}
            </button>
          </div>
        } @else if (refused()) {
          <p class="muted">{{ 'qr.domainMissing' | translate }}</p>
        }
      </section>
    }
  `,
  styles: `
    .box {
      padding: 24px;
      margin-block-end: 16px;
    }
    h2 {
      margin: 0 0 8px;
      font: var(--mat-sys-title-medium);
    }
    .qr-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
  `,
})
export class ClinicLinkCard implements OnInit {
  protected readonly features = inject(FeaturesService);
  private readonly api = inject(ClinicLinkApi);
  private readonly clinics = inject(ClinicApi);
  private readonly toast = inject(ToastService);
  private readonly translate = inject(TranslateService);

  protected readonly link = signal<ClinicLink | null>(null);
  protected readonly refused = signal(false);
  protected readonly busy = signal(false);

  ngOnInit(): void {
    if (!this.features.isOn('clinicQrCode')) return;
    this.api.link().subscribe({
      next: (link) => this.link.set(link),
      // 409 WEBSITE_DOMAIN_NOT_SET: the deployment has no real domain yet, so there is nothing to print. Any other
      // failure (a 403, a 500) is not that, and the toast says what it is.
      error: (error) => {
        if (errorCode(error) === 'WEBSITE_DOMAIN_NOT_SET') {
          this.refused.set(true);
          return;
        }
        this.toast.error(error);
      },
    });
  }

  protected async copy(): Promise<void> {
    const url = this.link()?.url;
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      this.toast.success('qr.copied');
    } catch {
      // A browser that refuses the clipboard still shows the link in the card, which is what the desk copies by hand.
    }
  }

  protected download(): void {
    const link = this.link();
    if (!link) return;
    this.busy.set(true);
    this.api.qrPng().subscribe({
      next: (blob) => {
        this.busy.set(false);
        const href = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = href;
        anchor.download = `clinic-${link.slug}.png`;
        anchor.click();
        URL.revokeObjectURL(href);
      },
      error: () => this.busy.set(false),
    });
  }

  /** A self-contained A4 sheet: the clinic's name, the code and the link, in the language the dashboard is reading. */
  protected print(): void {
    const link = this.link();
    if (!link) return;
    this.busy.set(true);
    this.api.qrPng().subscribe({
      next: (blob) => {
        const reader = new FileReader();
        reader.onload = () => {
          this.busy.set(false);
          this.clinics.get().subscribe({
            next: (clinic) => this.openSheet(String(reader.result), clinic.nameAr, clinic.nameEn, link.url),
            error: () => this.openSheet(String(reader.result), '', '', link.url),
          });
        };
        reader.readAsDataURL(blob);
      },
      error: () => this.busy.set(false),
    });
  }

  private openSheet(image: string, nameAr: string, nameEn: string, url: string): void {
    const lang = this.translate.getCurrentLang() || 'ar';
    const dir = lang === 'ar' ? 'rtl' : 'ltr';
    const name = lang === 'ar' ? nameAr : nameEn;
    const title = this.translate.instant('qr.printTitle');
    const sheet = `<!doctype html>
<html lang="${escapeHtml(lang)}" dir="${dir}">
<head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>
body{font-family:system-ui,sans-serif;margin:0;display:grid;place-items:center;min-height:100vh;text-align:center}
main{padding:24px}
h1{font-size:22px;margin:0 0 16px}
img{width:320px;height:320px}
p{font-size:13px;color:#444;word-break:break-all}
</style></head>
<body><main>
<h1>${escapeHtml(name || title)}</h1>
<img src="${image}" alt="${escapeHtml(title)}">
<p dir="ltr">${escapeHtml(url)}</p>
</main>
<script>window.onload=()=>window.print();</script>
</body></html>`;
    const win = window.open('', '_blank');
    if (!win) return;
    win.document.write(sheet);
    win.document.close();
  }
}
