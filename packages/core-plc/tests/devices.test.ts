import { describe, expect, it } from 'vitest';
import {
  isValidOctalAddress,
  normalizeOctalAddress,
  parseDeviceAddress,
} from '../src/devices.js';

describe('core-plc device addressing & octal validation', () => {
  it('validates and normalizes octal X/Y addresses consistently with core-wiring', () => {
    expect(isValidOctalAddress('X0')).toBe(true);
    expect(isValidOctalAddress('X7')).toBe(true);
    expect(isValidOctalAddress('X10')).toBe(true);
    expect(isValidOctalAddress('Y17')).toBe(true);
    expect(normalizeOctalAddress('X000')).toBe('X0');
    expect(normalizeOctalAddress('X010')).toBe('X10');
    expect(normalizeOctalAddress('Y037')).toBe('Y37');

    for (const bad of ['X8', 'X9', 'X18', 'Y8', 'Y9', 'Y18', 'Y29', 'X40', 'Y40']) {
      expect(isValidOctalAddress(bad)).toBe(false);
      expect(parseDeviceAddress(bad)).toBeNull();
    }
  });

  it('parses decimal internal devices and special relays within spec bounds', () => {
    expect(parseDeviceAddress('M0')).toEqual({
      family: 'M',
      value: 0,
      normalized: 'M0',
      isSpecial: false,
    });
    expect(parseDeviceAddress('M499')?.normalized).toBe('M499');
    expect(parseDeviceAddress('M900')?.normalized).toBe('M900');
    expect(parseDeviceAddress('M1023')?.normalized).toBe('M1023');
    expect(parseDeviceAddress('M1024')).toBeNull();
    expect(parseDeviceAddress('M8000')?.isSpecial).toBe(true);
    expect(parseDeviceAddress('M8003')?.isSpecial).toBe(true);
    expect(parseDeviceAddress('M8013')?.isSpecial).toBe(true);
    expect(parseDeviceAddress('M8411')?.isSpecial).toBe(true);
    expect(parseDeviceAddress('M8001')).toBeNull();

    expect(parseDeviceAddress('S100')?.normalized).toBe('S100');
    expect(parseDeviceAddress('S599')?.normalized).toBe('S599');
    expect(parseDeviceAddress('S600')).toBeNull();
    expect(parseDeviceAddress('T255')?.normalized).toBe('T255');
    expect(parseDeviceAddress('T256')).toBeNull();
    expect(parseDeviceAddress('C100')?.normalized).toBe('C100');
    expect(parseDeviceAddress('C199')?.normalized).toBe('C199');
    expect(parseDeviceAddress('C200')).toBeNull();
    expect(parseDeviceAddress('C253')?.normalized).toBe('C253');
    expect(parseDeviceAddress('D599')?.normalized).toBe('D599');
    expect(parseDeviceAddress('D600')).toBeNull();
    expect(parseDeviceAddress('D8350')?.isSpecial).toBe(true);
    expect(parseDeviceAddress('Z7')?.normalized).toBe('Z7');
    expect(parseDeviceAddress('Z8')).toBeNull();
  });
});
