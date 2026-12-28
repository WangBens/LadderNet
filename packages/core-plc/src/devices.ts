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
const MAX_M_GENERAL = 499;       // M0~M499（對齊 FX3G/FX3U 與課本 M100）
const MAX_S = 599;               // S0~S599（對齊 FX3G/FX3U 與第 2 題課本 ZRST S10 S500 / STL S300）
const MAX_T = 255;               // T0~T199 (100ms), T200~T245 (10ms), T246~T249 (1ms 積算), T250~T255 (100ms 積算)
const MAX_C = 63;
const MAX_D = 255;
const MAX_PRESET_K = 32767;
const MIN_SIGNED_K = -32768;

export interface TimerSpec {
  /** 計時器單位解析度（毫秒）：100ms / 10ms / 1ms */
  unitMs: 1 | 10 | 100;
  /** 是否為積算型計時器（T246~T255 斷電與離開 STL 皆不歸零，僅 RST/ZRST 清除） */
  retentive: boolean;
}

/**
 * 查詢三菱 FX3G/FX3U 計時器編號規格：
 * - T0–T199：100ms 通用型（斷電歸零）
 * - T200–T245：10ms 通用型（斷電歸零）
 * - T246–T249：1ms 積算型（斷電保持，僅 RST/ZRST 清除）
 * - T250–T255：100ms 積算型（斷電保持，僅 RST/ZRST 清除）
 */
export function getTimerSpec(timerIndex: number): TimerSpec {
  if (timerIndex >= 250 && timerIndex <= 255) {
    return { unitMs: 100, retentive: true };
  }
  if (timerIndex >= 246 && timerIndex <= 249) {
    return { unitMs: 1, retentive: true };
  }
  if (timerIndex >= 200 && timerIndex <= 245) {
    return { unitMs: 10, retentive: false };
  }
  return { unitMs: 100, retentive: false };
}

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

export type ParsedCmpSource =
  | { kind: 'CONST'; value: number; normalized: string }
  | { kind: 'DEVICE'; device: ParsedDevice; normalized: string };

/**
 * 解析並驗證 CMP（FNC 10）來源操作數：
 * 支援 16-bit 整數常數 K（-32768..32767，亦容許純數字）、計數器 C0–C63、計時器 T0–T255、資料暫存器 D0–D255。
 */
export function assertCmpSourceOperand(
  raw: string,
  rungIndex?: number,
): ParsedCmpSource {
  const upper = raw.trim().toUpperCase();
  const kMatch = /^K?(-?[0-9]+)$/.exec(upper);
  if (kMatch && kMatch[1] !== undefined) {
    const val = Number.parseInt(kMatch[1], 10);
    if (!Number.isSafeInteger(val) || val < MIN_SIGNED_K || val > MAX_PRESET_K) {
      throw new CompileError(
        `CMP 常數來源 ${upper} 超出 16-bit 整數範圍（${MIN_SIGNED_K}..${MAX_PRESET_K}）`,
        rungIndex,
      );
    }
    return { kind: 'CONST', value: val, normalized: `K${val}` };
  }

  const parsed = parseDeviceAddress(upper);
  if (
    parsed !== null &&
    (parsed.family === 'C' || parsed.family === 'T' || parsed.family === 'D')
  ) {
    return { kind: 'DEVICE', device: parsed, normalized: parsed.normalized };
  }

  throw new InvalidAddressError(
    raw,
    `CMP 來源操作數無效：${raw}（僅支援常數 K、計數器 C0–C63、計時器 T0–T255 或暫存器 D0–D255）`,
    rungIndex,
  );
}

/**
 * 展開並驗證 CMP（FNC 10）之連續 3 個結果輸出位元（D 為 >、D+1 為 ==、D+2 為 <）。
 */
export function expandCmpDestinations(
  destRaw: string,
  rungIndex?: number,
): [ParsedDevice, ParsedDevice, ParsedDevice] {
  const base = assertWritableCoilOperand(
    destRaw.trim().toUpperCase(),
    ['M', 'Y', 'S'],
    'CMP',
    rungIndex,
  );
  const maxVal =
    base.family === 'M'
      ? MAX_M_GENERAL
      : base.family === 'S'
        ? MAX_S
        : MAX_OCTAL_IO_VALUE;

  if (base.value + 2 > maxVal) {
    throw new CompileError(
      `CMP 目標起始元件 ${base.normalized} 需連續佔用 3 點（D / D+1 / D+2），超出上限`,
      rungIndex,
    );
  }

  const makeDev = (offset: number): ParsedDevice => {
    const v = base.value + offset;
    const normalized =
      base.family === 'Y' ? `Y${v.toString(8)}` : `${base.family}${v}`;
    return {
      family: base.family,
      value: v,
      normalized,
      isSpecial: false,
    };
  };

  return [makeDev(0), makeDev(1), makeDev(2)];
}
