import { CONSENT_TEMPLATES, wrapLines } from './consent-form';

describe('consent form', () => {
  const measure = (s: string) => s.length * 10;

  it('wraps words to the width and keeps paragraphs', () => {
    expect(wrapLines('aaa bbb ccc', 70, measure)).toEqual(['aaa bbb', 'ccc']);
    expect(wrapLines('one\n\ntwo', 500, measure)).toEqual(['one', '', 'two']);
  });

  it('keeps a word longer than the width on its own line', () => {
    expect(wrapLines('aaaaaaaaaa b', 30, measure)).toEqual(['aaaaaaaaaa', 'b']);
  });

  it('has a template id per consent kind', () => {
    expect(CONSENT_TEMPLATES).toEqual(['general', 'extraction', 'anesthesia']);
  });
});
