import ar from '../../../../public/i18n/ar.json';
import en from '../../../../public/i18n/en.json';
import { flatten } from '../../../testing/test-providers';

describe('translation files', () => {
  it('have exactly the same keys in Arabic and English', () => {
    const arKeys = flatten(ar).sort();
    const enKeys = flatten(en).sort();
    expect(arKeys).toEqual(enKeys);
  });

  it('have no empty strings', () => {
    const empty = (obj: object): string[] =>
      Object.entries(obj).flatMap(([k, v]) =>
        typeof v === 'object' ? empty(v).map((p) => `${k}.${p}`) : v === '' ? [k] : [],
      );
    expect(empty(ar)).toEqual([]);
    expect(empty(en)).toEqual([]);
  });

  it('use the same interpolation placeholders in both languages', () => {
    const placeholders = (s: string) => [...s.matchAll(/{{\s*(\w+)\s*}}/g)].map((m) => m[1]).sort();
    const arFlat = Object.fromEntries(flatten(ar).map((k) => [k, k]));
    const get = (obj: object, path: string) =>
      path.split('.').reduce<unknown>((o, p) => (o as Record<string, unknown>)[p], obj) as string;
    for (const key of Object.keys(arFlat)) {
      expect(placeholders(get(ar, key)), key).toEqual(placeholders(get(en, key)));
    }
  });

  it('write every number in Western digits, and Monday one way', () => {
    expect(JSON.stringify(ar)).not.toMatch(/[٠-٩۰-۹]/);
    expect(JSON.stringify(ar)).not.toContain('الإثنين');
  });

  // The keys this round added, by name: a missing one reads as the raw key on screen.
  it('has the keys this round added', () => {
    const flat = Object.fromEntries(flatten(ar).map((k) => [k, k]));
    expect(flat['plans.empty']).toBe('plans.empty');
    expect(flat['common.unauthorized']).toBe('common.unauthorized');
    const value = (obj: object, path: string) =>
      path.split('.').reduce<unknown>((o, p) => (o as Record<string, unknown>)[p], obj) as string;
    expect(value(ar, 'common.unauthorized')).toBe('غير مصرح');
    expect(value(en, 'common.unauthorized')).toBe('Not authorized');
    expect(value(ar, 'plans.empty').trim()).not.toBe('');
    expect(value(ar, 'features.names.patientBlock')).toBe('حظر المرضى');
    expect(value(en, 'features.names.patientBlock')).toBe('Patient blocking');
    expect(value(ar, 'errors.PATIENT_ALREADY_BLOCKED')).toBeTruthy();
    expect(value(en, 'errors.PATIENT_ALREADY_BLOCKED')).toBeTruthy();
    expect(value(ar, 'blocks.cancelUpcomingReason')).toBe('سبب الإلغاء (اختياري، يراه المريض)');
    expect(value(en, 'blocks.cancelUpcomingReason')).toBe('Reason (optional, the patient sees it)');
  });

  it('calls the payroll screen «المرتبات»', () => {
    const value = (obj: object, path: string) =>
      path.split('.').reduce<unknown>((o, p) => (o as Record<string, unknown>)[p], obj) as string;
    expect(value(ar, 'nav.payroll')).toBe('المرتبات');
    expect(value(en, 'nav.payroll')).toBe('Payroll');
  });
});
