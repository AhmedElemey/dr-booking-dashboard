import { applyDocumentTitle, listSeparator } from './language.service';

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

describe('applyDocumentTitle', () => {
  it('writes the translated title, and leaves the tab alone when the key is missing', () => {
    const doc = { title: 'old title' };
    applyDocumentTitle({ instant: () => 'لوحة تحكم دكتور بوكينج' } as never, doc);
    expect(doc.title).toBe('لوحة تحكم دكتور بوكينج');
    applyDocumentTitle({ instant: () => 'app.title' } as never, doc);
    expect(doc.title).toBe('لوحة تحكم دكتور بوكينج');
  });
});
