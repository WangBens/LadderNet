import { CompileError, InvalidAddressError } from './types.js';

export type DeviceFamily = 'X' | 'Y' | 'M' | 'S' | 'T' | 'C' | 'D';

export interface ParsedDevice {
  family: DeviceFamily;
  /** 數值索引：X/Y 為八進位對應之整數值（0..31）；M/S/T/C/D 為十進位整數 */
  value: number;
  /** 正規化字串：例如 X000 -> X0、Y010 -> Y10、M00 -> M0 */
  normalized: string;
  /** 是否為系統特殊輔助繼電器（M8000, M8002, M8011~M8014） */
  isSpecial: boolean;
}

const OCTAL_IO_PATTERN = /^([XY])([0-7]+)$/;
const DECIMAL_DEV_PATTERN = /^([MSTCD])([0-9]+)$/;

const MAX_OCTAL_IO_VALUE = 0o37; // X0~X37, Y0~Y37
const MAX_M_GENERAL = 255;
const MAX_S = 99;
const MAX_T = 63;
const MAX_C = 63;
const MAX_D = 255;
const MAX_PRESET_K = 32767;

export const SPECIAL_RELAYS = new Set<number>([
  8000,
  8002,
  8011,
  8012,
  8013,
  8014,
]);

/**
 * 驗證並正規化三菱 FX 八進位 I/O 位址（與 core-wiring 驗證規則完全一致）。
 * 支援前導零（X000 -> X0、X010 -> X10），嚴格拒絕 X8、X9、Y8、Y9、X40 等非法位址。
 */
export function normalizeOctalAddress(
  addr: string,
  expectedPrefix?: 'X' | 'Y',
): string | null {
  const match = OCTAL_IO_PATTERN.exec(addr);
  if (!match) {
    return null;
  }
  const prefix = match[1] as 'X' | 'Y';
  const rawDigits = match[2];
  if (rawDigits === undefined) {
    return null;
  }
  if (expectedPrefix !== undefined && prefix !== expectedPrefix) {
    return null;
  }
  const stripped = rawDigits.replace(/^0+/, '') || '0';
  const numericValue = Number.parseInt(stripped, 8);
  if (Number.isNaN(numericValue) || numericValue < 0 || numericValue > MAX_OCTAL_IO_VALUE) {
    return null;
  }
  return `${prefix}${stripped}`;
}

export function isValidOctalAddress(
  addr: string,
  expectedPrefix?: 'X' | 'Y',
): boolean {
  return normalizeOctalAddress(addr, expectedPrefix) !== null;
}

/**
 * 解析並驗證所有三菱 FX 軟元件位址（X/Y 採八進位；M/S/T/C/D 採十進位）。
 */
export function parseDeviceAddress(raw: string): ParsedDevice | null {
  if (raw.startsWith('X') || raw.startsWith('Y')) {
    const normalized = normalizeOctalAddress(raw);
    if (normalized === null) {
      return null;
    }
    const family = normalized[0] as 'X' | 'Y';
    const octalDigits = normalized.slice(1);
    return {
      family,
      value: Number.parseInt(octalDigits, 8),
      normalized,
      isSpecial: false,
    };
  }

  const decMatch = DECIMAL_DEV_PATTERN.exec(raw);
  if (!decMatch) {
    return null;
  }
  const family = decMatch[1] as 'M' | 'S' | 'T' | 'C' | 'D';
  const rawDigits = decMatch[2];
  if (rawDigits === undefined) {
    return null;
  }
  const value = Number.parseInt(rawDigits, 10);
  if (!Number.isSafeInteger(value) || value < 0) {
    return null;
  }

  switch (family) {
    case 'M': {
      if (value <= MAX_M_GENERAL) {
        return { family: 'M', value, normalized: `M${value}`, isSpecial: false };
      }
      if (SPECIAL_RELAYS.has(value)) {
        return { family: 'M', value, normalized: `M${value}`, isSpecial: true };
      }
      return null;
    }
    case 'S':
      return value <= MAX_S
        ? { family: 'S', value, normalized: `S${value}`, isSpecial: false }
        : null;
    case 'T':
      return value <= MAX_T
        ? { family: 'T', value, normalized: `T${value}`, isSpecial: false }
        : null;
    case 'C':
      return value <= MAX_C
        ? { family: 'C', value, normalized: `C${value}`, isSpecial: false }
        : null;
    case 'D':
      return value <= MAX_D
        ? { family: 'D', value, normalized: `D${value}`, isSpecial: false }
        : null;
  }
}

export function assertReadableBitOperand(raw: string, rungIndex?: number): ParsedDevice {
  const parsed = parseDeviceAddress(raw);
  if (parsed === null || parsed.family === 'D') {
    throw new InvalidAddressError(
      raw,
      `無效的位元讀取軟元件位址：${raw}（X/Y 須為八進位 X0~X37 / Y0~Y37，內部元件須為 M/S/T/C）`,
      rungIndex,
    );
  }
  return parsed;
}

export function assertWritableCoilOperand(
  raw: string,
  allowedFamilies: ReadonlyArray<DeviceFamily>,
  opName: string,
  rungIndex?: number,
): ParsedDevice {
  const parsed = parseDeviceAddress(raw);
  if (parsed === null || parsed.isSpecial || !allowedFamilies.includes(parsed.family)) {
    throw new InvalidAddressError(
      raw,
      `指令 ${opName} 不支援寫入軟元件位址：${raw}`,
      rungIndex,
    );
  }
  return parsed;
}

export function assertValidPreset(
  preset: number,
  opName: 'TMR' | 'CNT',
  rungIndex?: number,
): number {
  if (!Number.isInteger(preset) || preset < 0 || preset > MAX_PRESET_K) {
    throw new CompileError(
      `指令 ${opName} 的常數設定值 K 無效：${String(preset)}（必須為 0~${MAX_PRESET_K} 之整數）`,
      rungIndex,
    );
  }
  return preset;
}

export function expandZrstRange(
  startRaw: string,
  endRaw: string,
  rungIndex?: number,
): ParsedDevice[] {
  const allowed: ReadonlyArray<DeviceFamily> = ['Y', 'M', 'S', 'T', 'C', 'D'];
  const start = assertWritableCoilOperand(startRaw, allowed, 'ZRST', rungIndex);
  const end = assertWritableCoilOperand(endRaw, allowed, 'ZRST', rungIndex);

  if (start.family !== end.family) {
    throw new CompileError(
      `ZRST 起始元件 ${start.normalized} 與結束元件 ${end.normalized} 類型不一致`,
      rungIndex,
    );
  }
  if (start.value > end.value) {
    throw new CompileError(
      `ZRST 起始位址 ${start.normalized} 不可大於結束位址 ${end.normalized}`,
      rungIndex,
    );
  }

  const devices: ParsedDevice[] = [];
  for (let v = start.value; v <= end.value; v += 1) {
    const normalized =
      start.family === 'Y' ? `Y${v.toString(8)}` : `${start.family}${v}`;
    devices.push({
      family: start.family,
      value: v,
      normalized,
      isSpecial: false,
    });
  }
  return devices;
}
