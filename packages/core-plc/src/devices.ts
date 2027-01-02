import { CompileError, InvalidAddressError } from './types.js';

export type DeviceFamily = 'X' | 'Y' | 'M' | 'S' | 'T' | 'C' | 'D' | 'Z';

export interface ParsedDevice {
  family: DeviceFamily;
  /** 數值索引：X/Y 為八進位對應之整數值（0..31）；M/S/T/C/D/Z 為十進位整數 */
  value: number;
  /** 正規化字串：例如 X000 -> X0、Y010 -> Y10、M00 -> M0 */
  normalized: string;
  /** 是否為系統特殊軟元件（M8000+, D8340/D8341/D8350/D8351） */
  isSpecial: boolean;
}

const OCTAL_IO_PATTERN = /^([XY])([0-7]+)$/;
const DECIMAL_DEV_PATTERN = /^([MSTCDZ])([0-9]+)$/;

const MAX_OCTAL_IO_VALUE = 0o37; // X0~X37, Y0~Y37
export const MAX_M_GENERAL = 1023; // M0~M499 一般區 + M500~M1023 FX3U 停電保持區
export const LATCHED_M_START = 500;
const MAX_S = 599;                 // S0~S499 一般區 + S500~S599 FX3U 停電保持區
export const LATCHED_S_START = 500;
const MAX_T = 255;                 // T0~T199 (100ms), T200~T245 (10ms), T246~T249 (1ms 積算), T250~T255 (100ms 積算)
export const MAX_C = 199;          // C0~C99 一般區 + C100~C199 FX3U 停電保持區（16-bit）
export const LATCHED_C_START = 100;
export const MAX_D_GENERAL = 599; // D0~D199 一般區 + D200~D511 停電保持區 + D512~D599 擴充區
export const LATCHED_D_START = 200;
export const LATCHED_D_END = 511;
export const MAX_Z_GENERAL = 7;   // Z0~Z7（變址暫存器）
const MAX_PRESET_K = 32767;
const MIN_SIGNED_K = -32768;
const MAX_SIGNED_32 = 2147483647;
const MIN_SIGNED_32 = -2147483648;
const MAX_HEX_16 = 0xffff;
const MAX_HEX_32 = 0xffffffff;

export const HSC_COUNTERS = new Set<number>([253]);

export const SPECIAL_RELAYS = new Set<number>([
  8000,
  8002,
  8003,
  8011,
  8012,
  8013,
  8014,
  // Phase 5.1：定位完成脈衝與雙軸監控／極限／停止特殊繼電器
  8029,
  8340,
  8343,
  8344,
  8349,
  8350,
  8353,
  8354,
  8359,
  // Phase 6.1：FX3U 通訊參數設定驅動旗標
  8411,
  // Phase 8.1：FX3U 全部實體輸出禁止（ON 時階段 3 強制所有 Y 回傳 false）
  8034,
]);

/** 允許使用者階梯圖寫入（OUT / SET / RST）之特殊繼電器（軸一／軸二正逆轉極限、脈波停止與 M8034 全部輸出禁止） */
export const WRITABLE_SPECIAL_RELAYS = new Set<number>([
  8034,
  8343,
  8344,
  8349,
  8353,
  8354,
  8359,
]);

/** 允許使用者階梯圖 16-bit 寫入之特殊通訊暫存器（CH1 D8400/D8401、CH2 D8420/D8421） */
export const WRITABLE_SPECIAL_DATA_REGISTERS = new Set<number>([
  8400,
  8401,
  8420,
  8421,
]);

/** 特殊資料暫存器：RTC (D8013–D8019)、雙軸位置 (D8340/D8341, D8350/D8351)、CH1/CH2 通訊 (D8400/D8401, D8420/D8421) */
export const SPECIAL_DATA_REGISTERS = new Set<number>([
  8013,
  8014,
  8015,
  8016,
  8017,
  8018,
  8019,
  8340,
  8341,
  8350,
  8351,
  8400,
  8401,
  8420,
  8421,
]);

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

/** 16 位元二補數正規化（-32768..32767） */
export function toInt16(value: number): number {
  return (Math.trunc(value) << 16) >> 16;
}

/** 32 位元二補數正規化（-2147483648..2147483647） */
export function toInt32(value: number): number {
  return Math.trunc(value) | 0;
}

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
 * 解析並驗證所有三菱 FX 軟元件位址（X/Y 採八進位；M/S/T/C/D/Z 採十進位）。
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
  const family = decMatch[1] as 'M' | 'S' | 'T' | 'C' | 'D' | 'Z';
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
      return value <= MAX_C || HSC_COUNTERS.has(value)
        ? { family: 'C', value, normalized: `C${value}`, isSpecial: false }
        : null;
    case 'D':
      if (value <= MAX_D_GENERAL) {
        return { family: 'D', value, normalized: `D${value}`, isSpecial: false };
      }
      if (SPECIAL_DATA_REGISTERS.has(value)) {
        return { family: 'D', value, normalized: `D${value}`, isSpecial: true };
      }
      return null;
    case 'Z':
      return value <= MAX_Z_GENERAL
        ? { family: 'Z', value, normalized: `Z${value}`, isSpecial: false }
        : null;
  }
}

export function assertReadableBitOperand(raw: string, rungIndex?: number): ParsedDevice {
  const parsed = parseDeviceAddress(raw);
  if (parsed === null || parsed.family === 'D' || parsed.family === 'Z') {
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
  if (parsed === null || !allowedFamilies.includes(parsed.family)) {
    throw new InvalidAddressError(
      raw,
      `指令 ${opName} 不支援寫入軟元件位址：${raw}`,
      rungIndex,
    );
  }
  if (parsed.isSpecial) {
    const allowedSpecialM =
      parsed.family === 'M' &&
      WRITABLE_SPECIAL_RELAYS.has(parsed.value) &&
      (opName === 'OUT' || opName === 'SET' || opName === 'RST');
    const allowedSpecialD =
      parsed.family === 'D' &&
      (parsed.value === 8340 ||
        parsed.value === 8350 ||
        WRITABLE_SPECIAL_DATA_REGISTERS.has(parsed.value)) &&
      opName === 'RST';
    if (!allowedSpecialM && !allowedSpecialD) {
      throw new InvalidAddressError(
        raw,
        `指令 ${opName} 不可寫入唯讀系統特殊軟元件：${raw}`,
        rungIndex,
      );
    }
  }
  return parsed;
}

export function assertValidPreset(
  preset: number,
  opName: 'TMR' | 'CNT',
  rungIndex?: number,
  counterIndex?: number,
): number {
  const maxVal =
    opName === 'CNT' && counterIndex !== undefined && HSC_COUNTERS.has(counterIndex)
      ? MAX_SIGNED_32
      : MAX_PRESET_K;
  if (!Number.isInteger(preset) || preset < 0 || preset > maxVal) {
    throw new CompileError(
      `指令 ${opName} 的常數設定值 K 無效：${String(preset)}（必須為 0~${maxVal} 之整數）`,
      rungIndex,
    );
  }
  return preset;
}

export function assertTimerPresetOperand(
  raw: string,
  rungIndex?: number,
): ParsedDevice {
  const parsed = parseDeviceAddress(raw.trim().toUpperCase());
  if (
    parsed === null ||
    parsed.isSpecial ||
    (parsed.family !== 'D' && parsed.family !== 'Z')
  ) {
    throw new InvalidAddressError(
      raw,
      `計時器動態設定值僅支援一般資料暫存器 D0–D${MAX_D_GENERAL} 或變址暫存器 Z0–Z${MAX_Z_GENERAL}：${raw}`,
      rungIndex,
    );
  }
  return parsed;
}

export function expandZrstRange(
  startRaw: string,
  endRaw: string,
  rungIndex?: number,
): ParsedDevice[] {
  const allowed: ReadonlyArray<DeviceFamily> = ['Y', 'M', 'S', 'T', 'C', 'D', 'Z'];
  const start = assertWritableCoilOperand(startRaw, allowed, 'ZRST', rungIndex);
  const end = assertWritableCoilOperand(endRaw, allowed, 'ZRST', rungIndex);

  if (start.isSpecial || end.isSpecial) {
    throw new CompileError('ZRST 不可包含系統特殊軟元件', rungIndex);
  }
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
  if (
    start.family === 'C' &&
    (HSC_COUNTERS.has(start.value) || HSC_COUNTERS.has(end.value)) &&
    start.value !== end.value
  ) {
    throw new CompileError(
      `ZRST 不可跨越一般計數器與高速計數器區間：${start.normalized}..${end.normalized}`,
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
 * 解析並驗證 16/32 位元數值來源操作數（CMP / 接點比較 / MOV / 四則運算 / 定位 / ADPRW）：
 * 支援十進位常數 K（含負數）、十六進位常數 H（H0..HFFFF / HFFFFFFFF）、D0–D599、
 * D8013–D8019 (RTC)、D8340/D8350、D8400/D8401/D8420/D8421、Z0–Z7、C0–C199/C253、T0–T255。
 */
export function assertWordSourceOperand(
  raw: string,
  is32Bit = false,
  opName = 'WORD',
  rungIndex?: number,
): ParsedCmpSource {
  const upper = raw.trim().toUpperCase();

  // Phase 6.1：支援三菱十六進位常數 H0..HFFFF（32 位元至 HFFFFFFFF）
  const hMatch = /^H([0-9A-F]+)$/.exec(upper);
  if (hMatch && hMatch[1] !== undefined) {
    const rawHexVal = Number.parseInt(hMatch[1], 16);
    const maxHex = is32Bit ? MAX_HEX_32 : MAX_HEX_16;
    if (!Number.isSafeInteger(rawHexVal) || rawHexVal < 0 || rawHexVal > maxHex) {
      throw new CompileError(
        `${opName} 十六進位常數 ${upper} 超出 ${is32Bit ? '32' : '16'}-bit 範圍（H0..H${maxHex.toString(16).toUpperCase()}）`,
        rungIndex,
      );
    }
    const strippedHex = hMatch[1].replace(/^0+/, '') || '0';
    return {
      kind: 'CONST',
      value: is32Bit ? toInt32(rawHexVal) : toInt16(rawHexVal),
      normalized: `H${strippedHex}`,
    };
  }

  const kMatch = /^K?(-?[0-9]+)$/.exec(upper);
  if (kMatch && kMatch[1] !== undefined) {
    const val = Number.parseInt(kMatch[1], 10);
    const minVal = is32Bit ? MIN_SIGNED_32 : MIN_SIGNED_K;
    const maxVal = is32Bit ? MAX_SIGNED_32 : MAX_PRESET_K;
    if (!Number.isSafeInteger(val) || val < minVal || val > maxVal) {
      throw new CompileError(
        `${opName} 常數來源 ${upper} 超出 ${is32Bit ? '32' : '16'}-bit 整數範圍（${minVal}..${maxVal}）`,
        rungIndex,
      );
    }
    return { kind: 'CONST', value: val, normalized: `K${val}` };
  }

  const parsed = parseDeviceAddress(upper);
  if (
    parsed !== null &&
    (parsed.family === 'C' ||
      parsed.family === 'T' ||
      parsed.family === 'D' ||
      parsed.family === 'Z')
  ) {
    if (is32Bit && parsed.family === 'D') {
      if (!parsed.isSpecial && parsed.value + 1 > MAX_D_GENERAL) {
        throw new CompileError(
          `${opName} 32 位元來源 ${parsed.normalized} 超出 D 暫存器範圍（上限 D${MAX_D_GENERAL}）`,
          rungIndex,
        );
      }
      if (parsed.isSpecial && parsed.value !== 8340 && parsed.value !== 8350) {
        throw new CompileError(
          `${opName} 32 位元特殊暫存器來源僅支援 D8340 或 D8350：${parsed.normalized}`,
          rungIndex,
        );
      }
    }
    return { kind: 'DEVICE', device: parsed, normalized: parsed.normalized };
  }

  throw new InvalidAddressError(
    raw,
    `${opName} 來源操作數無效：${raw}（支援常數 K、十六進位 H、D0–D${MAX_D_GENERAL}、D8013–D8019、D8340/D8350、D8400/D8420、Z0–Z${MAX_Z_GENERAL}、C0–C${MAX_C}/C253 或 T0–T255）`,
    rungIndex,
  );
}

/**
 * 解析並驗證 16/32 位元寫入目標暫存器（MOV / 四則運算 / INC / DEC）：
 * wordsNeeded：1=16-bit、2=32-bit（DMOV/DADD/DSUB/MUL/DIV）、4=DDIV（商 2 word + 餘數 2 word）或 DMUL（64-bit 4 word）。
 */
export function assertWordDestOperand(
  raw: string,
  wordsNeeded: 1 | 2 | 4,
  opName: string,
  rungIndex?: number,
): ParsedDevice {
  const upper = raw.trim().toUpperCase();
  const parsed = parseDeviceAddress(upper);
  if (parsed === null || (parsed.family !== 'D' && parsed.family !== 'Z')) {
    throw new InvalidAddressError(
      raw,
      `指令 ${opName} 目標操作數無效：${raw}（僅支援 D0–D${MAX_D_GENERAL}${wordsNeeded === 1 ? ` 或 Z0–Z${MAX_Z_GENERAL}` : ''}）`,
      rungIndex,
    );
  }
  if (parsed.family === 'Z') {
    if (wordsNeeded > 1) {
      throw new CompileError(
        `指令 ${opName} 寫入 ${wordsNeeded} 個字組，不支援 16 位元變址暫存器 ${parsed.normalized}`,
        rungIndex,
      );
    }
    return parsed;
  }
  if (parsed.isSpecial) {
    if (wordsNeeded === 2 && (parsed.value === 8340 || parsed.value === 8350)) {
      return parsed;
    }
    if (wordsNeeded === 1 && WRITABLE_SPECIAL_DATA_REGISTERS.has(parsed.value)) {
      return parsed;
    }
    throw new CompileError(
      `指令 ${opName} 不支援寫入唯讀特殊暫存器 ${parsed.normalized}`,
      rungIndex,
    );
  }
  if (parsed.value + wordsNeeded - 1 > MAX_D_GENERAL) {
    throw new CompileError(
      `指令 ${opName} 目標 ${parsed.normalized}（需佔用連續 ${wordsNeeded} 個暫存器）超出 D${MAX_D_GENERAL} 上限`,
      rungIndex,
    );
  }
  return parsed;
}

/**
 * Phase 6.1：驗證 DSW（FNC 72）之 4 點連續八進位起始輸入（X）或選位輸出（Y）。
 */
export function assertDswBlockOperand(
  raw: string,
  family: 'X' | 'Y',
  rungIndex?: number,
): ParsedDevice {
  const upper = raw.trim().toUpperCase();
  const parsed = parseDeviceAddress(upper);
  if (parsed === null || parsed.family !== family) {
    throw new InvalidAddressError(
      raw,
      `指令 DSW ${family === 'X' ? '資料輸入起始位址 S' : '選位輸出起始位址 D1'} 須為合法八進位 ${family}0–${family}34：${raw}`,
      rungIndex,
    );
  }
  if (parsed.value + 3 > MAX_OCTAL_IO_VALUE) {
    throw new CompileError(
      `指令 DSW 起始位址 ${parsed.normalized} 需連續佔用 4 點，超出 ${family}37 上限`,
      rungIndex,
    );
  }
  return parsed;
}

/**
 * 解析定位指令（DDRVI / DDRVA / DZRN）脈波輸出軸別：
 * - Y0 → 軸一（方向輸出通常為 Y4）
 * - Y1 → 軸二（方向輸出通常為 Y5）
 */
export function resolvePositioningAxis(
  pulseOutRaw: string,
  opName: 'DDRVI' | 'DDRVA' | 'DZRN',
  rungIndex?: number,
): { axis: 1 | 2; device: ParsedDevice } {
  const parsed = assertWritableCoilOperand(
    pulseOutRaw.trim().toUpperCase(),
    ['Y'],
    opName,
    rungIndex,
  );
  if (parsed.normalized === 'Y0') {
    return { axis: 1, device: parsed };
  }
  if (parsed.normalized === 'Y1') {
    return { axis: 2, device: parsed };
  }
  throw new InvalidAddressError(
    pulseOutRaw,
    `指令 ${opName} 脈波輸出點僅支援 Y0（軸一）或 Y1（軸二），收到：${pulseOutRaw}`,
    rungIndex,
  );
}

/**
 * 解析並驗證 CMP（FNC 10）來源操作數（相容既有 API，支援 D0–D599 / Z0–Z7 / C / T / K）。
 */
export function assertCmpSourceOperand(
  raw: string,
  rungIndex?: number,
): ParsedCmpSource {
  return assertWordSourceOperand(raw, false, 'CMP', rungIndex);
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
      `CMP 輸出目標 ${base.normalized} 需佔用連續 3 點（${base.family}${base.value}..${base.value + 2}），超出合法上限`,
      rungIndex,
    );
  }

  const makeDev = (offset: number): ParsedDevice => {
    const val = base.value + offset;
    const normalized =
      base.family === 'Y' ? `Y${val.toString(8)}` : `${base.family}${val}`;
    return { family: base.family, value: val, normalized, isSpecial: false };
  };

  return [makeDev(0), makeDev(1), makeDev(2)];
}
