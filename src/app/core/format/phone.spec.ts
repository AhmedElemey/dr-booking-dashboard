import { displayPhone, isolatePhone, isPhoneText } from './phone';

describe('displayPhone', () => {
  it('shows an Egyptian mobile in the +20 form however it was stored or typed', () => {
    expect(displayPhone('+201012345678')).toBe('+201012345678');
    expect(displayPhone('01012345678')).toBe('+201012345678');
    expect(displayPhone('201012345678')).toBe('+201012345678');
    expect(displayPhone('001012345678')).toBe('+201012345678');
    expect(displayPhone('010 1234 5678')).toBe('+201012345678');
    expect(displayPhone('+20 101 234 5678')).toBe('+201012345678');
    expect(displayPhone('٠١٠١٢٣٤٥٦٧٨')).toBe('+201012345678');
  });

  it('leaves a number it cannot place alone rather than guessing a country for it', () => {
    expect(displayPhone('+442071838750')).toBe('+442071838750');
    expect(displayPhone('0223456789')).toBe('0223456789');
  });

  it('is empty for nothing, so a missing number renders as nothing', () => {
    expect(displayPhone(null)).toBe('');
    expect(displayPhone(undefined)).toBe('');
    expect(displayPhone('   ')).toBe('');
  });

  it('tells a number from a name, so a printer can give it its own direction', () => {
    expect(isPhoneText('+201012345678')).toBe(true);
    expect(isPhoneText('01012345678')).toBe(true);
    expect(isPhoneText('+20 101 234 5678')).toBe(true);
    expect(isPhoneText('Ahmed Mostafa')).toBe(false);
    expect(isPhoneText('Nour 2')).toBe(false);
    expect(isPhoneText('')).toBe(false);
    expect(isPhoneText(null)).toBe(false);
  });

  it('isolates a number that has to sit inside a sentence', () => {
    // U+2066 LEFT-TO-RIGHT ISOLATE around the number, U+2069 POP DIRECTIONAL ISOLATE after it.
    expect(isolatePhone('01012345678')).toBe('\u2066+201012345678\u2069');
    expect(isolatePhone('+201012345678')).toBe('\u2066+201012345678\u2069');
    expect(isolatePhone(null)).toBe('');
    expect(isolatePhone('')).toBe('');
  });
});
