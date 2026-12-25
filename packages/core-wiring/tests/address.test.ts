import { describe, expect, it } from 'vitest';
import { isValidOctalAddress, normalizeOctalAddress } from '../src/address.js';

describe('core-wiring octal address validation', () => {
  it('accepts valid Mitsubishi FX octal X/Y addresses and normalizes leading zeros', () => {
    const validCases: Array<[string, string]> = [
      ['X0', 'X0'],
      ['X7', 'X7'],
      ['X10', 'X10'],
      ['X17', 'X17'],
      ['X20', 'X20'],
      ['X37', 'X37'],
      ['Y0', 'Y0'],
      ['Y7', 'Y7'],
      ['Y10', 'Y10'],
      ['Y17', 'Y17'],
      ['Y37', 'Y37'],
      ['X000', 'X0'],
      ['X007', 'X7'],
      ['X010', 'X10'],
      ['Y000', 'Y0'],
      ['Y017', 'Y17'],
      ['Y037', 'Y37'],
    ];

    for (const [raw, expected] of validCases) {
      expect(isValidOctalAddress(raw)).toBe(true);
      expect(normalizeOctalAddress(raw)).toBe(expected);
    }
  });

  it('rejects illegal octal digits (8, 9), out-of-range, lowercase, or malformed addresses', () => {
    const invalidCases = [
      'X8',
      'X9',
      'X08',
      'X18',
      'X19',
      'X28',
      'X38',
      'X40',
      'Y8',
      'Y9',
      'Y18',
      'Y29',
      'Y40',
      'x0',
      'y0',
      'M0',
      'T0',
      'X',
      'Y',
      'X-1',
      '',
    ];

    for (const raw of invalidCases) {
      expect(isValidOctalAddress(raw)).toBe(false);
      expect(normalizeOctalAddress(raw)).toBeNull();
    }
  });

  it('enforces expected prefix when specified', () => {
    expect(isValidOctalAddress('X0', 'X')).toBe(true);
    expect(isValidOctalAddress('X0', 'Y')).toBe(false);
    expect(isValidOctalAddress('Y10', 'Y')).toBe(true);
    expect(isValidOctalAddress('Y10', 'X')).toBe(false);
  });
});
