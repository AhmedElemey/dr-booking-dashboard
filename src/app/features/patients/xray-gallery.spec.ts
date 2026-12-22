import { TestBed } from '@angular/core/testing';

import { setupPage } from '../../../testing/phase2';
import { PermissionsService } from '../../core/auth/permissions.service';
import { RecordEntry } from '../../core/api/phase2.models';
import { MAX_XRAY_BYTES, XrayGallery, isDicom, xrayTitle } from './xray-gallery';

/**
 * item 6: the patient's x-rays in one place, uploaded from the record itself. JPG, PNG or PDF up to 10 MB; a DICOM
 * file is refused with a message that says so, because the clinic's films arrive as photos and scans.
 */
describe('x-ray gallery', () => {
  const entry = (over: Partial<RecordEntry> = {}): RecordEntry => ({
    id: 'rec-x1',
    kind: 'Xray',
    title: 'Panoramic',
    body: null,
    attachmentUrl: '/api/v1/dashboard/records/rec-x1/attachment',
    visibleToPatient: false,
    createdAt: '2026-12-01T10:00:00Z',
    ...over,
  });

  function open(entries: RecordEntry[] = []) {
    const h = setupPage(XrayGallery);
    h.fixture.componentRef.setInput('userId', 'p1');
    h.fixture.componentRef.setInput('memberId', null);
    h.fixture.componentRef.setInput('entries', entries);
    h.fixture.detectChanges();
    return h;
  }

  const pick = (h: ReturnType<typeof open>, files: File[]) =>
    (h.fixture.componentInstance as unknown as { onFiles: (e: Event) => void }).onFiles({
      target: { files, value: 'picked' },
    } as unknown as Event);

  it('takes the x-ray name from the file, without its extension', () => {
    expect(xrayTitle(new File(['x'], 'Panoramic 2026.png', { type: 'image/png' }))).toBe(
      'Panoramic 2026',
    );
  });

  it('knows a DICOM file by its type and by its name', () => {
    expect(isDicom(new File(['x'], 'scan.dcm', { type: '' }))).toBe(true);
    expect(isDicom(new File(['x'], 'scan', { type: 'application/dicom' }))).toBe(true);
    expect(isDicom(new File(['x'], 'scan.png', { type: 'image/png' }))).toBe(false);
  });

  it('shows only the record’s x-rays, each with its attachment', () => {
    const h = open([
      entry(),
      entry({ id: 'rec-note', kind: 'Note', title: 'Note' }),
      entry({ id: 'rec-empty', attachmentUrl: null }),
    ]);
    expect(h.el.querySelectorAll('.grid li').length).toBe(1);
  });

  it('offers the upload even before the patient has any x-ray', () => {
    const h = open([]);
    expect(h.el.querySelector('.dropzone')).not.toBeNull();
    expect(h.el.textContent).toContain('Upload an x-ray');
  });

  it('refuses a DICOM file and says why, without touching the API', () => {
    const h = open([]);
    pick(h, [new File(['x'], 'film.dcm', { type: '' })]);
    expect(h.snackOpen).toHaveBeenCalled();
    expect(h.backend.match(() => true).length).toBe(0);
  });

  it('refuses a file over the 10 MB ceiling', () => {
    const h = open([]);
    pick(h, [new File([new Uint8Array(MAX_XRAY_BYTES + 1)], 'big.png', { type: 'image/png' })]);
    expect(h.snackOpen).toHaveBeenCalled();
    expect(h.backend.match(() => true).length).toBe(0);
  });

  it('creates one entry per x-ray, then uploads its file', async () => {
    const h = open([]);
    pick(h, [new File(['x'], 'Panoramic.png', { type: 'image/png' })]);
    const created = h.backend.expectOne(
      (r) => r.method === 'POST' && r.url.endsWith('/dashboard/patients/p1/records'),
    );
    expect(created.request.body).toMatchObject({ kind: 'Xray', title: 'Panoramic' });
    created.flush(entry({ id: 'rec-new', title: 'Panoramic' }));
    const upload = h.backend.expectOne(
      (r) => r.method === 'PUT' && r.url.endsWith('/dashboard/records/rec-new/attachment'),
    );
    upload.flush({ attachmentUrl: '/api/v1/dashboard/records/rec-new/attachment' });
    await h.settle();
    // The toast is the confirmation; the page is told to reload so the entry list shows it too.
    expect(h.snackOpen).toHaveBeenCalled();
  });
  it('takes the upload and the drop zone away without records.write', () => {
    const h = open([]);
    TestBed.inject(PermissionsService).keys.set(new Set(['patients.view', 'chart.view']));
    h.fixture.detectChanges();
    expect(h.el.querySelector('.dropzone')).toBeNull();
    expect(h.el.textContent).not.toContain('Upload an x-ray');
    // The file input stays in the DOM but nothing can open it: no button and no drop zone.
    expect(h.el.querySelector('button')).toBeNull();
  });

  it('keeps the x-rays readable without records.write', () => {
    const h = open([entry(), entry({ id: 'rec-x2', title: 'Bitewing' })]);
    TestBed.inject(PermissionsService).keys.set(new Set(['patients.view']));
    h.fixture.detectChanges();
    expect(h.el.querySelectorAll('.grid li').length).toBe(2);
    expect(h.el.textContent).not.toContain('Upload an x-ray');
  });
});
