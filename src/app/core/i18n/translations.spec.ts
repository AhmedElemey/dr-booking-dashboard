import ar from '../../../../public/i18n/ar.json';
import en from '../../../../public/i18n/en.json';

/**
 * The dashboard's two translation files, checked for the keys the screens ask for by name. A key that
 * is only in one file, or missing from both, reads as the raw key on screen (Ahmed, Dec 22, 2026).
 */
describe('the translation files', () => {
  const files = { ar, en } as const;

  /** Every dotted key of a translation file. */
  function keys(value: unknown, prefix = ''): string[] {
    if (typeof value !== 'object' || value === null) return [prefix];
    return Object.entries(value as Record<string, unknown>).flatMap(([k, v]) =>
      keys(v, prefix ? `${prefix}.${k}` : k),
    );
  }

  it('carry the same keys in both languages', () => {
    const inAr = new Set(keys(ar));
    const inEn = new Set(keys(en));
    expect([...inAr].filter((k) => !inEn.has(k))).toEqual([]);
    expect([...inEn].filter((k) => !inAr.has(k))).toEqual([]);
  });

  it('has the keys this round added', () => {
    expect(files.ar.plans.empty.trim()).not.toBe('');
    expect(files.en.plans.empty.trim()).not.toBe('');
    expect(files.ar.common.unauthorized).toBe('غير مصرح');
    expect(files.en.common.unauthorized).toBe('Not authorized');
  });

  it('calls the payroll screen «المرتبات»', () => {
    expect(files.ar.nav.payroll).toBe('المرتبات');
    expect(files.en.nav.payroll).toBe('Payroll');
  });
});
