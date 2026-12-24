import ar from '../../../../public/i18n/ar.json';
import { countForm } from './counted';

describe('countForm', () => {
  it('follows the Arabic plural rules', () => {
    const forms = [0, 1, 2, 3, 10, 11, 99, 100, 103].map((n) => countForm('ar', n));
    expect(forms).toEqual([
      'other', 'one', 'two', 'few', 'few', 'many', 'many', 'other', 'few',
    ]);
  });

  it('counts days and slots the Arabic way', () => {
    const say = (noun: 'days' | 'slots', n: number) =>
      (ar.counted[noun] as Record<string, string>)[countForm('ar', n)].replace('{{count}}', String(n));
    expect([1, 2, 4, 24, 100].map((n) => say('days', n))).toEqual([
      'يوم واحد', 'يومين', '4 أيام', '24 يومًا', '100 يوم',
    ]);
    expect([1, 2, 4, 240].map((n) => say('slots', n))).toEqual([
      'فترة واحدة', 'فترتين', '4 فترات', '240 فترة',
    ]);
  });

  // The price list said "1 treatments": one form for every number. A treatment now carries both languages' forms.
  it('counts treatments the way each language says them', () => {
    const say = (n: number) =>
      (ar.counted['treatments'] as Record<string, string>)[countForm('ar', n)].replace('{{count}}', String(n));
    expect([1, 2, 4, 24, 100].map(say)).toEqual([
      'إجراء واحد', 'إجراءين', '4 إجراءات', '24 إجراءً', '100 إجراء',
    ]);
    expect([1, 2, 4].map((n) => countForm('en', n))).toEqual(['one', 'other', 'other']);
  });

  it('has two forms in English', () => {
    expect([0, 1, 2, 11].map((n) => countForm('en', n))).toEqual(['other', 'one', 'other', 'other']);
  });
});
