import { countForm } from './counted';

describe('countForm', () => {
  it('follows the Arabic plural rules', () => {
    const forms = [0, 1, 2, 3, 10, 11, 99, 100, 103].map((n) => countForm('ar', n));
    expect(forms).toEqual([
      'other', 'one', 'two', 'few', 'few', 'many', 'many', 'other', 'few',
    ]);
  });

  it('has two forms in English', () => {
    expect([0, 1, 2, 11].map((n) => countForm('en', n))).toEqual(['other', 'one', 'other', 'other']);
  });
});
