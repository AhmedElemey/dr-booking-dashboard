import { listSeparator } from './language.service';

describe('listSeparator', () => {
  it('uses the Arabic comma in Arabic and a plain comma in English', () => {
    expect(listSeparator('ar')).toBe('، ');
    expect(listSeparator('en')).toBe(', ');
  });

  it('keeps a space after the comma in both languages', () => {
    expect(['Sunday', 'Monday'].join(listSeparator('en'))).toBe('Sunday, Monday');
    expect(['الأحد', 'الاثنين'].join(listSeparator('ar'))).toBe('الأحد، الاثنين');
  });
});
