import { answer, internals, setupPage, texts } from '../../../testing/phase2';
import { PrescriptionTemplate } from '../../core/api/prescription-templates.models';
import { PrescriptionTemplates } from './prescription-templates';

/**
 * F3.3: the doctor's own templates. The list is what the server gave him, the lines read in the order he saved them, and
 * a delete asks first because nothing else holds a copy of the wording.
 */
describe('Prescription templates', () => {
  const row = (over: Partial<PrescriptionTemplate> = {}): PrescriptionTemplate => ({
    id: 'tpl-1',
    name: 'Chest infection',
    items: [
      { drug: 'Augmentin 1g', dose: '1 tablet', frequency: 'twice a day', duration: '7 days', instructions: 'after food' },
      { drug: 'Panadol', dose: '500 mg', frequency: 'every 8 hours', duration: null, instructions: null },
    ],
    createdAt: '2026-12-20T09:00:00Z',
    updatedAt: '2026-12-20T09:00:00Z',
    ...over,
  });

  async function open(rows: PrescriptionTemplate[] = [row()], dialogResults: unknown[] = []) {
    const h = setupPage(PrescriptionTemplates, {
      role: 'Doctor',
      features: ['prescriptionTemplates'],
      dialogResults,
    });
    h.fixture.detectChanges();
    answer(h.backend, 'GET', '/dashboard/prescription-templates', rows);
    await h.settle();
    return h;
  }

  it('reads each template with its lines in the order he saved them', async () => {
    const h = await open();
    const cells = texts(h.el, 'tbody tr td');
    expect(cells[0]).toContain('Chest infection');
    const lines = texts(h.el, 'tbody tr td ul li');
    expect(lines[0]).toContain('Augmentin 1g');
    expect(lines[0]).toContain('7 days');
    expect(lines[1]).toContain('Panadol');
  });

  it('says so plainly when the doctor has no templates yet', async () => {
    const h = await open([]);
    expect(h.el.textContent).toContain('No templates yet');
  });

  it('asks before it deletes, and a refused ask deletes nothing', async () => {
    const h = await open([row()], [false]);
    (h.el.querySelector('tbody tr td.row-actions button:last-of-type') as HTMLButtonElement).click();
    await h.settle();
    expect(h.dialogOpen).toHaveBeenCalled();
    h.backend.expectNone((r) => r.method === 'DELETE');
  });

  it('sends the name and the trimmed lines when he saves a new template', async () => {
    const h = await open([]);
    (h.el.querySelector('.page-title button') as HTMLButtonElement).click();
    await h.settle();

    const c = internals(h.fixture);
    c['form'].controls.name.setValue('  Sore throat  ');
    c['lines'].at(0).controls.drug.setValue('  Amoxil 500  ');
    c['lines'].at(0).controls.frequency.setValue('  three times a day  ');
    h.fixture.detectChanges();
    (h.el.querySelector('form button[type="submit"]') as HTMLButtonElement).click();

    const req = h.backend.expectOne(
      (r) => r.method === 'POST' && r.url.endsWith('/dashboard/prescription-templates'),
    );
    expect(req.request.body).toEqual({
      name: 'Sore throat',
      items: [
        {
          drug: 'Amoxil 500',
          dose: null,
          frequency: 'three times a day',
          duration: null,
          instructions: null,
        },
      ],
    });
    req.flush(row({ id: 'tpl-2', name: 'Sore throat' }));
    answer(h.backend, 'GET', '/dashboard/prescription-templates', [row({ id: 'tpl-2', name: 'Sore throat' })]);
    await h.settle();
  });

  it('will not save a template with no drug on its line', async () => {
    const h = await open([]);
    (h.el.querySelector('.page-title button') as HTMLButtonElement).click();
    await h.settle();

    const c = internals(h.fixture);
    c['form'].controls.name.setValue('Empty');
    (h.el.querySelector('form button[type="submit"]') as HTMLButtonElement).click();
    await h.settle();

    h.backend.expectNone((r) => r.method === 'POST');
  });
});
