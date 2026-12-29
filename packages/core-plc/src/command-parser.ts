import {
  assertCmpSourceOperand,
  assertTimerPresetOperand,
  assertWordDestOperand,
  assertWordSourceOperand,
  expandCmpDestinations,
  getTimerSpec,
  HSC_COUNTERS,
  isValidOctalAddress,
  MAX_D_GENERAL,
  MAX_Z_GENERAL,
  parseDeviceAddress,
  resolvePositioningAxis,
  WRITABLE_SPECIAL_RELAYS,
  type DeviceFamily,
  type ParsedDevice,
} from './devices.js';
import type { ContactCellNode, GridCellSymbol } from './grid-types.js';
import type { CmpOperator, MathOperator, OutputNode } from './types.js';

export type LadderCommandCategory =
  | 'CONTACT_SERIAL'
  | 'CONTACT_PARALLEL'
  | 'OUTPUT'
  | 'APP';

export interface LadderCommandCatalogEntry {
  keyword: string;
  insertText: string;
  category: LadderCommandCategory;
  symbol: string;
  syntax: string;
  example: string;
  description: string;
}

export type SerialContactMnemonic =
  | 'LD'
  | 'LDI'
  | 'AND'
  | 'ANI'
  | 'LDP'
  | 'LDF'
  | 'ANDP'
  | 'ANDF'
  | 'INV'
  | 'LD_CMP'
  | 'AND_CMP';

export type ParallelContactMnemonic = 'OR' | 'ORI' | 'ORP' | 'ORF' | 'OR_CMP';

export type OutputCommandMnemonic =
  | 'OUT'
  | 'TMR'
  | 'CNT'
  | 'SET'
  | 'RST'
  | 'PLS'
  | 'PLF'
  | 'ALTP'
  | 'ZRST'
  | 'CMP'
  | 'MOV'
  | 'MATH'
  | 'INC'
  | 'POS';

export type ParsedCommandPlacement =
  | {
      kind: 'CONTACT_SERIAL';
      mnemonic: SerialContactMnemonic;
      node: ContactCellNode;
    }
  | {
      kind: 'CONTACT_PARALLEL';
      mnemonic: ParallelContactMnemonic;
      node: ContactCellNode;
    }
  | {
      kind: 'OUTPUT';
      mnemonic: OutputCommandMnemonic;
      node: OutputNode;
    }
  | {
      kind: 'STL_HEADER';
      mnemonic: 'STL';
      operand: string;
    }
  | {
      kind: 'STL_RET';
      mnemonic: 'RET';
    };

export type LadderCommandErrorCode =
  | 'EMPTY_INPUT'
  | 'UNKNOWN_COMMAND'
  | 'MISSING_OPERAND'
  | 'TOO_MANY_OPERANDS'
  | 'INVALID_OCTAL_ADDRESS'
  | 'INVALID_ADDRESS'
  | 'READONLY_OR_UNSUPPORTED_TARGET'
  | 'INVALID_PRESET'
  | 'INVALID_RANGE';

export interface LadderCommandError {
  code: LadderCommandErrorCode;
  message: string;
  badToken?: string;
  suggestion?: string;
}

export type ParsedLadderCommandResult =
  | { ok: true; command: ParsedCommandPlacement; normalizedText: string }
  | { ok: false; error: LadderCommandError };

export interface CommandPreviewHint {
  kind: 'READY' | 'HINT';
  badge: string;
  text: string;
}

const MAX_PRESET_K = 32767;
const SHORTHAND_DEVICE_PREFIX_RE = /^[XYMTCSD][0-9]/;
const SHORTHAND_DEVICE_TOKEN_RE = /^[XYMTCSD][0-9]+$/;

/**
 * GX Works2 指令直打自動補全完整目錄（共 24 筆：接點、並聯接點、線圈與應用指令）。
 * 排序特意將 OUT / OUT T / OUT C 置於 OR 系列之前，使輸入 "o" 時優先呈現常用輸出與並聯清單。
 */
export const LADDER_COMMAND_CATALOG: ReadonlyArray<LadderCommandCatalogEntry> = [
  // 串聯／載入接點
  {
    keyword: 'LD',
    insertText: 'LD ',
    category: 'CONTACT_SERIAL',
    symbol: '┤ ├─',
    syntax: 'LD <軟元件>',
    example: 'LD X0',
    description: '常開接點載入',
  },
  {
    keyword: 'LDI',
    insertText: 'LDI ',
    category: 'CONTACT_SERIAL',
    symbol: '┤/├─',
    syntax: 'LDI <軟元件>',
    example: 'LDI X1',
    description: '常閉接點載入',
  },
  {
    keyword: 'LDP',
    insertText: 'LDP ',
    category: 'CONTACT_SERIAL',
    symbol: '┤↑├─',
    syntax: 'LDP <軟元件>',
    example: 'LDP X0',
    description: '上升沿脈波接點載入',
  },
  {
    keyword: 'LDF',
    insertText: 'LDF ',
    category: 'CONTACT_SERIAL',
    symbol: '┤↓├─',
    syntax: 'LDF <軟元件>',
    example: 'LDF X0',
    description: '下降沿脈波接點載入',
  },
  {
    keyword: 'AND',
    insertText: 'AND ',
    category: 'CONTACT_SERIAL',
    symbol: '┤ ├─',
    syntax: 'AND <軟元件>',
    example: 'AND M0',
    description: '常開接點串聯',
  },
  {
    keyword: 'ANI',
    insertText: 'ANI ',
    category: 'CONTACT_SERIAL',
    symbol: '┤/├─',
    syntax: 'ANI <軟元件>',
    example: 'ANI X1',
    description: '常閉接點串聯',
  },
  {
    keyword: 'ANDP',
    insertText: 'ANDP ',
    category: 'CONTACT_SERIAL',
    symbol: '┤↑├─',
    syntax: 'ANDP <軟元件>',
    example: 'ANDP M8012',
    description: '上升沿脈波接點串聯',
  },
  {
    keyword: 'ANDF',
    insertText: 'ANDF ',
    category: 'CONTACT_SERIAL',
    symbol: '┤↓├─',
    syntax: 'ANDF <軟元件>',
    example: 'ANDF M0',
    description: '下降沿脈波接點串聯',
  },
  {
    keyword: 'INV',
    insertText: 'INV',
    category: 'CONTACT_SERIAL',
    symbol: '─╱─',
    syntax: 'INV',
    example: 'INV',
    description: '運算結果邏輯反相',
  },

  // 輸出線圈與計時器／計數器（GX Works2 原生 OUT 語法優先）
  {
    keyword: 'OUT',
    insertText: 'OUT ',
    category: 'OUTPUT',
    symbol: '( )',
    syntax: 'OUT <Y/M/S>',
    example: 'OUT Y0',
    description: '輸出線圈（Y / M / S）',
  },
  {
    keyword: 'OUT T',
    insertText: 'OUT T',
    category: 'APP',
    symbol: '[TMR]',
    syntax: 'OUT T<n> K<val>',
    example: 'OUT T250 K50',
    description: '計時器（T0–199 通用100ms / T200–245 10ms / T246–255 積算型）',
  },
  {
    keyword: 'OUT C',
    insertText: 'OUT C',
    category: 'APP',
    symbol: '[CNT]',
    syntax: 'OUT C<n> K<val>',
    example: 'OUT C0 K3',
    description: '上升沿計數器（達設定值導通）',
  },

  // 並聯接點
  {
    keyword: 'OR',
    insertText: 'OR ',
    category: 'CONTACT_PARALLEL',
    symbol: '└┤ ├─┘',
    syntax: 'OR <軟元件>',
    example: 'OR Y0',
    description: '常開接點並聯分支',
  },
  {
    keyword: 'ORI',
    insertText: 'ORI ',
    category: 'CONTACT_PARALLEL',
    symbol: '└┤/├─┘',
    syntax: 'ORI <軟元件>',
    example: 'ORI M1',
    description: '常閉接點並聯分支',
  },
  {
    keyword: 'ORP',
    insertText: 'ORP ',
    category: 'CONTACT_PARALLEL',
    symbol: '└┤↑├─┘',
    syntax: 'ORP <軟元件>',
    example: 'ORP X2',
    description: '上升沿脈波接點並聯',
  },
  {
    keyword: 'ORF',
    insertText: 'ORF ',
    category: 'CONTACT_PARALLEL',
    symbol: '└┤↓├─┘',
    syntax: 'ORF <軟元件>',
    example: 'ORF X2',
    description: '下降沿脈波接點並聯',
  },

  // 應用指令與別名
  {
    keyword: 'SET',
    insertText: 'SET ',
    category: 'APP',
    symbol: '[SET]',
    syntax: 'SET <Y/M/S>',
    example: 'SET M10',
    description: '鎖定置位（保持 ON）',
  },
  {
    keyword: 'RST',
    insertText: 'RST ',
    category: 'APP',
    symbol: '[RST]',
    syntax: 'RST <Y/M/S/T/C/D>',
    example: 'RST C0',
    description: '復位清除（位元清 0 / T、C 歸零）',
  },
  {
    keyword: 'PLS',
    insertText: 'PLS ',
    category: 'APP',
    symbol: '[PLS]',
    syntax: 'PLS <Y/M>',
    example: 'PLS M10',
    description: '上升沿單掃描週期脈波輸出',
  },
  {
    keyword: 'PLF',
    insertText: 'PLF ',
    category: 'APP',
    symbol: '[PLF]',
    syntax: 'PLF <Y/M>',
    example: 'PLF M11',
    description: '下降沿單掃描週期脈波輸出',
  },
  {
    keyword: 'ALTP',
    insertText: 'ALTP ',
    category: 'APP',
    symbol: '[ALTP]',
    syntax: 'ALTP <Y/M/S>',
    example: 'ALTP M0',
    description: '上升沿交替反轉輸出（單鈕啟停）',
  },
  {
    keyword: 'ZRST',
    insertText: 'ZRST ',
    category: 'APP',
    symbol: '[ZRST]',
    syntax: 'ZRST <起始> <結束>',
    example: 'ZRST M0 M20',
    description: '區間批次復位清除',
  },
  {
    keyword: 'CMP',
    insertText: 'CMP ',
    category: 'APP',
    symbol: '[CMP]',
    syntax: 'CMP <S1> <S2> <D>',
    example: 'CMP K1 C0 M10',
    description: '數值比較（S1>S2→D、S1=S2→D+1、S1<S2→D+2）',
  },
  {
    keyword: 'TMR',
    insertText: 'TMR ',
    category: 'APP',
    symbol: '[TMR]',
    syntax: 'TMR T<n> K<val>',
    example: 'TMR T0 K50',
    description: '100ms 計時器（等同 OUT T）',
  },
  {
    keyword: 'CNT',
    insertText: 'CNT ',
    category: 'APP',
    symbol: '[CNT]',
    syntax: 'CNT C<n> K<val>',
    example: 'CNT C0 K3',
    description: '上升沿計數器（等同 OUT C）',
  },
  {
    keyword: 'STL',
    insertText: 'STL ',
    category: 'APP',
    symbol: '[STL]',
    syntax: 'STL S<0–599>',
    example: 'STL S0',
    description: '步進階梯圖狀態接點（開啟 Sx 步進區間，支援並行雙步進）',
  },
  {
    keyword: 'RET',
    insertText: 'RET',
    category: 'APP',
    symbol: '[RET]',
    syntax: 'RET',
    example: 'RET',
    description: '步進階梯圖結束（返回主母線）',
  },
  // Phase 5.1：16/32 位元接點比較、搬移、四則運算與雙軸定位指令
  {
    keyword: 'LD=',
    insertText: 'LD= ',
    category: 'CONTACT_SERIAL',
    symbol: '[ = ]',
    syntax: 'LD= <S1> <S2>',
    example: 'LD= Z0 K0',
    description: '16 位元相等比較接點（亦支援 LD<>/LD>/LD>=/LD</LD<= 及 32 位元 LDD*）',
  },
  {
    keyword: 'LDD<>',
    insertText: 'LDD<> ',
    category: 'CONTACT_SERIAL',
    symbol: '[ D<> ]',
    syntax: 'LDD<> <S1> <S2>',
    example: 'LDD<> D510 D520',
    description: '32 位元不等比較接點',
  },
  {
    keyword: 'MOV',
    insertText: 'MOV ',
    category: 'APP',
    symbol: '[MOV]',
    syntax: 'MOV <S> <D>',
    example: 'MOV K0 Z0',
    description: '16 位元資料搬移（亦支援 MOVP / DMOV / DMOVP）',
  },
  {
    keyword: 'DMOV',
    insertText: 'DMOV ',
    category: 'APP',
    symbol: '[DMOV]',
    syntax: 'DMOV <S> <D>',
    example: 'DMOV D510 D520',
    description: '32 位元資料搬移（成對 D/D+1）',
  },
  {
    keyword: 'MUL',
    insertText: 'MUL ',
    category: 'APP',
    symbol: '[MUL]',
    syntax: 'MUL <S1> <S2> <D>',
    example: 'MUL D121 K20 D12',
    description: '16×16→32 位元乘法（結果存入 D, D+1；亦支援 DMUL）',
  },
  {
    keyword: 'DDIV',
    insertText: 'DDIV ',
    category: 'APP',
    symbol: '[DDIV]',
    syntax: 'DDIV <S1> <S2> <D>',
    example: 'DDIV D8350 K20 D124',
    description: '32 位元除法（商存 D,D+1；餘數存 D+2,D+3）',
  },
  {
    keyword: 'DSUB',
    insertText: 'DSUB ',
    category: 'APP',
    symbol: '[DSUB]',
    syntax: 'DSUB <S1> <S2> <D>',
    example: 'DSUB D510 D520 D530',
    description: '32 位元減法（亦支援 ADD / SUB / DADD）',
  },
  {
    keyword: 'INCP',
    insertText: 'INCP ',
    category: 'APP',
    symbol: '[INCP]',
    syntax: 'INCP <D/Z>',
    example: 'INCP Z0',
    description: '上升沿遞增 +1（亦支援 INC / DEC / DECP）',
  },
  {
    keyword: 'DDRVA',
    insertText: 'DDRVA ',
    category: 'APP',
    symbol: '[DDRVA]',
    syntax: 'DDRVA <目標脈波> <頻率Hz> <Y0/Y1> <Y4/Y5>',
    example: 'DDRVA D12 D10 Y1 Y5',
    description: '32 位元絕對定位脈波輸出（FNC 159）',
  },
  {
    keyword: 'DDRVI',
    insertText: 'DDRVI ',
    category: 'APP',
    symbol: '[DDRVI]',
    syntax: 'DDRVI <相對脈波> <頻率Hz> <Y0/Y1> <Y4/Y5>',
    example: 'DDRVI D540 K50000 Y1 Y5',
    description: '32 位元相對定位脈波輸出（FNC 158）',
  },
  {
    keyword: 'DZRN',
    insertText: 'DZRN ',
    category: 'APP',
    symbol: '[DZRN]',
    syntax: 'DZRN <復歸Hz> <爬行Hz> <DOG> <Y0/Y1>',
    example: 'DZRN K5000 K333 X2 Y1',
    description: '32 位元兩段式原點復歸（FNC 156）',
  },
];

const F8_APP_KEYWORDS: ReadonlyArray<string> = [
  'SET',
  'RST',
  'OUT T',
  'OUT C',
  'PLS',
  'PLF',
  'ALTP',
  'ZRST',
  'CMP',
  'MOV',
  'DMOV',
  'MUL',
  'DDIV',
  'INCP',
  'DDRVA',
  'DDRVI',
  'DZRN',
];

/**
 * 針對含 8 或 9 之非法 X/Y 位址提供八進位換算建議（如 X8 -> X10、Y9 -> Y11）。
 */
export function suggestOctalCorrection(raw: string): string | null {
  const m = /^([XY])0*([0-9]+)$/.exec(raw.trim().toUpperCase());
  if (!m) return null;
  const prefix = m[1];
  const digits = m[2];
  if (!prefix || !digits) return null;
  if (digits.includes('8') || digits.includes('9')) {
    const dec = Number.parseInt(digits, 10);
    if (!Number.isNaN(dec) && dec >= 8 && dec <= 31) {
      return `${prefix}${dec.toString(8)}`;
    }
    return `${prefix}10`;
  }
  return null;
}

export interface FilterCommandOptions {
  /** F8 應用指令模式：輸入框空白時直接展示 8 個常用應用指令 */
  appOnlyWhenEmpty?: boolean;
}

/**
 * 依使用者即時鍵入文字篩選自動補全建議項目（大小寫不拘、容忍全形與多餘空白）。
 */
export function filterCommandSuggestions(
  rawInput: string,
  options?: FilterCommandOptions,
): LadderCommandCatalogEntry[] {
  const normalized = rawInput.replace(/\u3000/g, ' ').trimStart().toUpperCase();

  if (normalized.trim() === '') {
    if (options?.appOnlyWhenEmpty === true) {
      return F8_APP_KEYWORDS.map((kw) =>
        LADDER_COMMAND_CATALOG.find((e) => e.keyword === kw),
      ).filter((e): e is LadderCommandCatalogEntry => e !== undefined);
    }
    return [...LADDER_COMMAND_CATALOG];
  }

  const hasSpace = /\s/.test(normalized);
  const tokens = normalized.trim().split(/\s+/);
  const firstToken = tokens[0] ?? '';

  // 邊界防呆（Phase 2.8.5）：已鍵入「軟元件字首＋數字」（如 s0/t0/c0/x0/y0）時自動隱藏關鍵字補全，避免 Enter 誤搶補全
  if (SHORTHAND_DEVICE_PREFIX_RE.test(firstToken)) {
    return [];
  }

  if (!hasSpace) {
    return LADDER_COMMAND_CATALOG.filter((entry) => entry.keyword.startsWith(firstToken));
  }

  if (firstToken === 'OUT') {
    const secondToken = tokens[1] ?? '';
    if (secondToken === '') {
      return LADDER_COMMAND_CATALOG.filter(
        (e) => e.keyword === 'OUT' || e.keyword === 'OUT T' || e.keyword === 'OUT C',
      );
    }
    if (secondToken.startsWith('T')) {
      return LADDER_COMMAND_CATALOG.filter((e) => e.keyword === 'OUT T');
    }
    if (secondToken.startsWith('C')) {
      return LADDER_COMMAND_CATALOG.filter((e) => e.keyword === 'OUT C');
    }
    return LADDER_COMMAND_CATALOG.filter((e) => e.keyword === 'OUT');
  }

  return LADDER_COMMAND_CATALOG.filter((entry) => entry.keyword === firstToken);
}

type AddressValidation =
  | { ok: true; device: ParsedDevice }
  | { ok: false; error: LadderCommandError };

function validateOperandToken(rawToken: string): AddressValidation {
  const upper = rawToken.toUpperCase();

  if (/^[XY][0-9]+$/.test(upper)) {
    if (!isValidOctalAddress(upper)) {
      const suggestion = suggestOctalCorrection(upper);
      if (suggestion !== null) {
        return {
          ok: false,
          error: {
            code: 'INVALID_OCTAL_ADDRESS',
            message: `非法八進位位址 ${upper}（三菱 FX 的 X/Y 不可含 8 或 9，建議改為 ${suggestion}）`,
            badToken: rawToken,
            suggestion,
          },
        };
      }
      const prefix = upper[0] ?? 'X';
      return {
        ok: false,
        error: {
          code: 'INVALID_OCTAL_ADDRESS',
          message: `八進位位址 ${upper} 超出範圍（合法範圍：${prefix}0–${prefix}37）`,
          badToken: rawToken,
        },
      };
    }
  }

  const parsed = parseDeviceAddress(upper);
  if (parsed === null) {
    return {
      ok: false,
      error: {
        code: 'INVALID_ADDRESS',
        message: `無效的軟元件位址：${upper}（支援 X0–X37、Y0–Y37、M0–M499、T0–T255、C0–C63/C253、S0–S599、D0–D${MAX_D_GENERAL}、Z0–Z${MAX_Z_GENERAL}）`,
        badToken: rawToken,
      },
    };
  }

  return { ok: true, device: parsed };
}

function validateWritableDevice(
  device: ParsedDevice,
  rawToken: string,
  allowedFamilies: ReadonlyArray<DeviceFamily>,
  opName: string,
): LadderCommandError | null {
  if (device.family === 'X') {
    return {
      code: 'READONLY_OR_UNSUPPORTED_TARGET',
      message: `輸入元件 ${device.normalized} 為外部唯讀接點，不可作為 ${opName} 輸出目標`,
      badToken: rawToken,
    };
  }
  if (device.isSpecial) {
    const allowedSpecialM =
      device.family === 'M' &&
      WRITABLE_SPECIAL_RELAYS.has(device.value) &&
      (opName === 'OUT' || opName === 'SET' || opName === 'RST');
    if (!allowedSpecialM) {
      return {
        code: 'READONLY_OR_UNSUPPORTED_TARGET',
        message: `系統特殊繼電器 ${device.normalized} 為唯讀元件，不可作為 ${opName} 寫入目標`,
        badToken: rawToken,
      };
    }
  }
  if (!allowedFamilies.includes(device.family)) {
    return {
      code: 'READONLY_OR_UNSUPPORTED_TARGET',
      message: `指令 ${opName} 僅支援寫入 ${allowedFamilies.join(' / ')}，不可使用 ${device.normalized}`,
      badToken: rawToken,
    };
  }
  return null;
}

type PresetValidation =
  | { ok: true; preset: number }
  | { ok: false; error: LadderCommandError };

function parsePresetToken(
  rawToken: string,
  opName: 'TMR' | 'CNT',
  counterIndex?: number,
): PresetValidation {
  const upper = rawToken.toUpperCase();
  const maxVal =
    opName === 'CNT' && counterIndex !== undefined && HSC_COUNTERS.has(counterIndex)
      ? 2147483647
      : MAX_PRESET_K;
  const match = /^K?(-?[0-9]+)$/.exec(upper);
  if (!match || match[1] === undefined) {
    return {
      ok: false,
      error: {
        code: 'INVALID_PRESET',
        message: `指令 ${opName} 的設定值 ${upper} 格式無效（請輸入如 K50 或 50，範圍 0–${maxVal}）`,
        badToken: rawToken,
      },
    };
  }
  const value = Number.parseInt(match[1], 10);
  if (!Number.isSafeInteger(value) || value < 0 || value > maxVal) {
    return {
      ok: false,
      error: {
        code: 'INVALID_PRESET',
        message: `指令 ${opName} 的常數設定值 ${upper} 超出範圍（必須為 K0–K${maxVal} 之整數）`,
        badToken: rawToken,
      },
    };
  }
  return { ok: true, preset: value };
}

const SERIAL_CONTACT_TYPE_MAP: Record<
  Exclude<SerialContactMnemonic, 'INV' | 'LD_CMP' | 'AND_CMP'>,
  'CONTACT_NO' | 'CONTACT_NC' | 'CONTACT_PULSE_UP' | 'CONTACT_PULSE_DOWN'
> = {
  LD: 'CONTACT_NO',
  AND: 'CONTACT_NO',
  LDI: 'CONTACT_NC',
  ANI: 'CONTACT_NC',
  LDP: 'CONTACT_PULSE_UP',
  ANDP: 'CONTACT_PULSE_UP',
  LDF: 'CONTACT_PULSE_DOWN',
  ANDF: 'CONTACT_PULSE_DOWN',
};

const PARALLEL_CONTACT_TYPE_MAP: Record<
  Exclude<ParallelContactMnemonic, 'OR_CMP'>,
  'CONTACT_NO' | 'CONTACT_NC' | 'CONTACT_PULSE_UP' | 'CONTACT_PULSE_DOWN'
> = {
  OR: 'CONTACT_NO',
  ORI: 'CONTACT_NC',
  ORP: 'CONTACT_PULSE_UP',
  ORF: 'CONTACT_PULSE_DOWN',
};

const CONTACT_CMP_CMD_RE = /^(LD|AND|OR)?(D)?(=|<>|>=|<=|>|<)$/;
const MOV_CMD_RE = /^(D)?MOV(P)?$/;
const MATH_CMD_RE = /^(D)?(ADD|SUB|MUL|DIV)(P)?$/;
const INC_CMD_RE = /^(D)?(INC|DEC)(P)?$/;

/**
 * 解析三菱 GX Works2 鍵盤直打指令文字（大小寫不拘、容忍多餘空白與全形空白）。
 * 支援所有接點指令、並聯接點、INV、OUT/OUT T/OUT C、TMR/CNT、SET/RST/PLS/PLF/ALTP/ZRST。
 */
export function parseLadderCommand(rawInput: string): ParsedLadderCommandResult {
  const cleaned = rawInput.replace(/\u3000/g, ' ').trim();
  if (cleaned === '') {
    return {
      ok: false,
      error: {
        code: 'EMPTY_INPUT',
        message: '請輸入三菱階梯圖指令（例如 LD X0、OR Y0、OUT T0 K50）',
      },
    };
  }

  const rawTokens = cleaned.split(/\s+/);
  const rawCmd = rawTokens[0]!;
  const cmd = rawCmd.toUpperCase();

  // 1. INV（無操作數）
  if (cmd === 'INV') {
    if (rawTokens.length > 1) {
      return {
        ok: false,
        error: {
          code: 'TOO_MANY_OPERANDS',
          message: '指令 INV 不需要操作數，請直接輸入 INV',
          badToken: rawTokens[1]!,
        },
      };
    }
    return {
      ok: true,
      command: {
        kind: 'CONTACT_SERIAL',
        mnemonic: 'INV',
        node: { type: 'INV' },
      },
      normalizedText: 'INV',
    };
  }

  // 1b. STL / RET（三菱 FX 步進階梯圖指令）
  if (cmd === 'STL') {
    if (rawTokens.length < 2) {
      return {
        ok: false,
        error: {
          code: 'MISSING_OPERAND',
          message: '指令 STL 缺少步進狀態元件位址（僅支援 S0–S99，例：STL S0）',
        },
      };
    }
    if (rawTokens.length > 2) {
      return {
        ok: false,
        error: {
          code: 'TOO_MANY_OPERANDS',
          message: '指令 STL 僅接受 1 個步進狀態元件（例：STL S20）',
          badToken: rawTokens[2]!,
        },
      };
    }
    const rawOp = rawTokens[1]!;
    const addr = validateOperandToken(rawOp);
    if (!addr.ok) return addr;
    const writeErr = validateWritableDevice(addr.device, rawOp, ['S'], 'STL');
    if (writeErr !== null) return { ok: false, error: writeErr };
    return {
      ok: true,
      command: {
        kind: 'STL_HEADER',
        mnemonic: 'STL',
        operand: addr.device.normalized,
      },
      normalizedText: `STL ${addr.device.normalized}`,
    };
  }

  if (cmd === 'RET') {
    if (rawTokens.length > 1) {
      return {
        ok: false,
        error: {
          code: 'TOO_MANY_OPERANDS',
          message: '指令 RET 不需要操作數，請直接輸入 RET',
          badToken: rawTokens[1]!,
        },
      };
    }
    return {
      ok: true,
      command: {
        kind: 'STL_RET',
        mnemonic: 'RET',
      },
      normalizedText: 'RET',
    };
  }

  // 1c. Phase 5.1：16/32 位元接點比較（LD=/LD<>/LDD<>/AND=/OR=/= Z0 K0 等）
  const cmpContactMatch = CONTACT_CMP_CMD_RE.exec(cmd);
  if (cmpContactMatch !== null) {
    const modePrefix = (cmpContactMatch[1] ?? 'LD') as 'LD' | 'AND' | 'OR';
    const is32Bit = cmpContactMatch[2] === 'D';
    const cmpOp = cmpContactMatch[3] as CmpOperator;
    if (rawTokens.length < 3) {
      return {
        ok: false,
        error: {
          code: 'MISSING_OPERAND',
          message: `比較接點 ${cmd} 需要 2 個來源操作數（例：${cmd} Z0 K0）`,
        },
      };
    }
    if (rawTokens.length > 3) {
      return {
        ok: false,
        error: {
          code: 'TOO_MANY_OPERANDS',
          message: `比較接點 ${cmd} 僅接受 2 個來源操作數`,
          badToken: rawTokens[3]!,
        },
      };
    }
    try {
      const s1 = assertWordSourceOperand(rawTokens[1]!, is32Bit, cmd);
      const s2 = assertWordSourceOperand(rawTokens[2]!, is32Bit, cmd);
      const node: ContactCellNode = {
        type: 'CONTACT_CMP',
        op: cmpOp,
        s1: s1.normalized,
        s2: s2.normalized,
        ...(is32Bit ? { is32Bit: true } : {}),
      };
      const normalizedOp = `${modePrefix}${is32Bit ? 'D' : ''}${cmpOp}`;
      return {
        ok: true,
        command:
          modePrefix === 'OR'
            ? { kind: 'CONTACT_PARALLEL', mnemonic: 'OR_CMP', node }
            : {
                kind: 'CONTACT_SERIAL',
                mnemonic: modePrefix === 'AND' ? 'AND_CMP' : 'LD_CMP',
                node,
              },
        normalizedText: `${normalizedOp} ${s1.normalized} ${s2.normalized}`,
      };
    } catch (err) {
      return {
        ok: false,
        error: {
          code: 'INVALID_ADDRESS',
          message: err instanceof Error ? err.message : String(err),
          badToken: rawTokens[1]!,
        },
      };
    }
  }

  // 2. 串聯／載入接點（LD/LDI/AND/ANI/LDP/LDF/ANDP/ANDF）
  if (cmd in SERIAL_CONTACT_TYPE_MAP) {
    const mnemonic = cmd as Exclude<SerialContactMnemonic, 'INV' | 'LD_CMP' | 'AND_CMP'>;
    if (rawTokens.length < 2) {
      return {
        ok: false,
        error: {
          code: 'MISSING_OPERAND',
          message: `指令 ${mnemonic} 缺少軟元件位址（例：${mnemonic} X0）`,
        },
      };
    }
    if (rawTokens.length > 2) {
      return {
        ok: false,
        error: {
          code: 'TOO_MANY_OPERANDS',
          message: `指令 ${mnemonic} 僅接受 1 個軟元件操作數`,
          badToken: rawTokens[2]!,
        },
      };
    }
    const rawOp = rawTokens[1]!;
    const addr = validateOperandToken(rawOp);
    if (!addr.ok) return addr;
    if (addr.device.family === 'D') {
      return {
        ok: false,
        error: {
          code: 'READONLY_OR_UNSUPPORTED_TARGET',
          message: `資料暫存器 ${addr.device.normalized} 不可作為位元接點，請改用 X / Y / M / T / C / S`,
          badToken: rawOp,
        },
      };
    }
    return {
      ok: true,
      command: {
        kind: 'CONTACT_SERIAL',
        mnemonic,
        node: {
          type: SERIAL_CONTACT_TYPE_MAP[mnemonic],
          operand: addr.device.normalized,
        },
      },
      normalizedText: `${mnemonic} ${addr.device.normalized}`,
    };
  }

  // 3. 並聯接點（OR/ORI/ORP/ORF）
  if (cmd in PARALLEL_CONTACT_TYPE_MAP) {
    const mnemonic = cmd as Exclude<ParallelContactMnemonic, 'OR_CMP'>;
    if (rawTokens.length < 2) {
      return {
        ok: false,
        error: {
          code: 'MISSING_OPERAND',
          message: `指令 ${mnemonic} 缺少軟元件位址（例：${mnemonic} Y0）`,
        },
      };
    }
    if (rawTokens.length > 2) {
      return {
        ok: false,
        error: {
          code: 'TOO_MANY_OPERANDS',
          message: `指令 ${mnemonic} 僅接受 1 個軟元件操作數`,
          badToken: rawTokens[2]!,
        },
      };
    }
    const rawOp = rawTokens[1]!;
    const addr = validateOperandToken(rawOp);
    if (!addr.ok) return addr;
    if (addr.device.family === 'D') {
      return {
        ok: false,
        error: {
          code: 'READONLY_OR_UNSUPPORTED_TARGET',
          message: `資料暫存器 ${addr.device.normalized} 不可作為位元接點，請改用 X / Y / M / T / C / S`,
          badToken: rawOp,
        },
      };
    }
    return {
      ok: true,
      command: {
        kind: 'CONTACT_PARALLEL',
        mnemonic,
        node: {
          type: PARALLEL_CONTACT_TYPE_MAP[mnemonic],
          operand: addr.device.normalized,
        },
      },
      normalizedText: `${mnemonic} ${addr.device.normalized}`,
    };
  }

  // 4. OUT（智慧派發：OUT Y0/M1/S0 -> COIL_OUT；OUT T0 K50 -> COIL_TMR；OUT C0 K3 -> COIL_CNT）
  if (cmd === 'OUT') {
    if (rawTokens.length < 2) {
      return {
        ok: false,
        error: {
          code: 'MISSING_OPERAND',
          message: '指令 OUT 缺少目標軟元件（例：OUT Y0、OUT T0 K50、OUT C0 K3）',
        },
      };
    }
    const rawOp = rawTokens[1]!;
    const addr = validateOperandToken(rawOp);
    if (!addr.ok) return addr;

    if (addr.device.family === 'T') {
      if (rawTokens.length < 3) {
        return {
          ok: false,
          error: {
            code: 'MISSING_OPERAND',
            message: `計時器指令 OUT ${addr.device.normalized} 缺少時間設定值（例：OUT ${addr.device.normalized} K50）`,
          },
        };
      }
      if (rawTokens.length > 3) {
        return {
          ok: false,
          error: {
            code: 'TOO_MANY_OPERANDS',
            message: '計時器指令參數過多，標準格式為 OUT T0 K50',
            badToken: rawTokens[3]!,
          },
        };
      }
      if (/^[DZ][0-9]+$/i.test(rawTokens[2]!)) {
        try {
          const reg = assertTimerPresetOperand(rawTokens[2]!);
          return {
            ok: true,
            command: {
              kind: 'OUTPUT',
              mnemonic: 'TMR',
              node: {
                type: 'COIL_TMR',
                operand: addr.device.normalized,
                preset: 0,
                presetOperand: reg.normalized,
              },
            },
            normalizedText: `OUT ${addr.device.normalized} ${reg.normalized}`,
          };
        } catch (err) {
          return {
            ok: false,
            error: {
              code: 'INVALID_ADDRESS',
              message: err instanceof Error ? err.message : String(err),
              badToken: rawTokens[2]!,
            },
          };
        }
      }
      const preset = parsePresetToken(rawTokens[2]!, 'TMR');
      if (!preset.ok) return preset;
      return {
        ok: true,
        command: {
          kind: 'OUTPUT',
          mnemonic: 'TMR',
          node: {
            type: 'COIL_TMR',
            operand: addr.device.normalized,
            preset: preset.preset,
          },
        },
        normalizedText: `OUT ${addr.device.normalized} K${preset.preset}`,
      };
    }

    if (addr.device.family === 'C') {
      if (rawTokens.length < 3) {
        return {
          ok: false,
          error: {
            code: 'MISSING_OPERAND',
            message: `計數器指令 OUT ${addr.device.normalized} 缺少計數設定值（例：OUT ${addr.device.normalized} K3）`,
          },
        };
      }
      if (rawTokens.length > 3) {
        return {
          ok: false,
          error: {
            code: 'TOO_MANY_OPERANDS',
            message: '計數器指令參數過多，標準格式為 OUT C0 K3',
            badToken: rawTokens[3]!,
          },
        };
      }
      const preset = parsePresetToken(rawTokens[2]!, 'CNT', addr.device.value);
      if (!preset.ok) return preset;
      return {
        ok: true,
        command: {
          kind: 'OUTPUT',
          mnemonic: 'CNT',
          node: {
            type: 'COIL_CNT',
            operand: addr.device.normalized,
            preset: preset.preset,
          },
        },
        normalizedText: `OUT ${addr.device.normalized} K${preset.preset}`,
      };
    }

    const writeErr = validateWritableDevice(addr.device, rawOp, ['Y', 'M', 'S'], 'OUT');
    if (writeErr !== null) return { ok: false, error: writeErr };
    if (rawTokens.length > 2) {
      return {
        ok: false,
        error: {
          code: 'TOO_MANY_OPERANDS',
          message: `線圈指令 OUT ${addr.device.normalized} 不需要設定值（僅 OUT T / OUT C 支援常數 K）`,
          badToken: rawTokens[2]!,
        },
      };
    }
    return {
      ok: true,
      command: {
        kind: 'OUTPUT',
        mnemonic: 'OUT',
        node: { type: 'COIL_OUT', operand: addr.device.normalized },
      },
      normalizedText: `OUT ${addr.device.normalized}`,
    };
  }

  // 5. TMR / CNT 別名
  if (cmd === 'TMR' || cmd === 'CNT') {
    const isTmr = cmd === 'TMR';
    const expectedFamily: DeviceFamily = isTmr ? 'T' : 'C';
    const example = isTmr ? 'TMR T0 K50' : 'CNT C0 K3';

    if (rawTokens.length < 2) {
      return {
        ok: false,
        error: {
          code: 'MISSING_OPERAND',
          message: `指令 ${cmd} 缺少軟元件與設定值（例：${example}）`,
        },
      };
    }
    const rawOp = rawTokens[1]!;
    const addr = validateOperandToken(rawOp);
    if (!addr.ok) return addr;
    const writeErr = validateWritableDevice(addr.device, rawOp, [expectedFamily], cmd);
    if (writeErr !== null) return { ok: false, error: writeErr };

    if (rawTokens.length < 3) {
      return {
        ok: false,
        error: {
          code: 'MISSING_OPERAND',
          message: `指令 ${cmd} ${addr.device.normalized} 缺少常數設定值 K（例：${example}）`,
        },
      };
    }
    if (rawTokens.length > 3) {
      return {
        ok: false,
        error: {
          code: 'TOO_MANY_OPERANDS',
          message: `指令 ${cmd} 參數過多，標準格式為 ${example}`,
          badToken: rawTokens[3]!,
        },
      };
    }
    if (isTmr && /^[DZ][0-9]+$/i.test(rawTokens[2]!)) {
      try {
        const reg = assertTimerPresetOperand(rawTokens[2]!);
        return {
          ok: true,
          command: {
            kind: 'OUTPUT',
            mnemonic: 'TMR',
            node: {
              type: 'COIL_TMR',
              operand: addr.device.normalized,
              preset: 0,
              presetOperand: reg.normalized,
            },
          },
          normalizedText: `TMR ${addr.device.normalized} ${reg.normalized}`,
        };
      } catch (err) {
        return {
          ok: false,
          error: {
            code: 'INVALID_ADDRESS',
            message: err instanceof Error ? err.message : String(err),
            badToken: rawTokens[2]!,
          },
        };
      }
    }
    const preset = parsePresetToken(
      rawTokens[2]!,
      cmd,
      isTmr ? undefined : addr.device.value,
    );
    if (!preset.ok) return preset;

    return {
      ok: true,
      command: {
        kind: 'OUTPUT',
        mnemonic: cmd,
        node: isTmr
          ? { type: 'COIL_TMR', operand: addr.device.normalized, preset: preset.preset }
          : { type: 'COIL_CNT', operand: addr.device.normalized, preset: preset.preset },
      },
      normalizedText: `${cmd} ${addr.device.normalized} K${preset.preset}`,
    };
  }

  // 6. 單操作數應用指令（SET / RST / PLS / PLF / ALTP）
  if (
    cmd === 'SET' ||
    cmd === 'RST' ||
    cmd === 'PLS' ||
    cmd === 'PLF' ||
    cmd === 'ALTP'
  ) {
    if (rawTokens.length < 2) {
      return {
        ok: false,
        error: {
          code: 'MISSING_OPERAND',
          message: `指令 ${cmd} 缺少目標軟元件（例：${cmd} ${cmd === 'RST' ? 'C0' : 'M0'}）`,
        },
      };
    }
    if (rawTokens.length > 2) {
      return {
        ok: false,
        error: {
          code: 'TOO_MANY_OPERANDS',
          message: `指令 ${cmd} 僅接受 1 個目標軟元件`,
          badToken: rawTokens[2]!,
        },
      };
    }
    const rawOp = rawTokens[1]!;
    const addr = validateOperandToken(rawOp);
    if (!addr.ok) return addr;

    const allowed: ReadonlyArray<DeviceFamily> =
      cmd === 'RST'
        ? ['Y', 'M', 'S', 'T', 'C', 'D', 'Z']
        : cmd === 'PLS' || cmd === 'PLF'
          ? ['Y', 'M']
          : ['Y', 'M', 'S'];

    const writeErr = validateWritableDevice(addr.device, rawOp, allowed, cmd);
    if (writeErr !== null) return { ok: false, error: writeErr };

    const nodeTypeMap = {
      SET: 'COIL_SET',
      RST: 'COIL_RST',
      PLS: 'COIL_PLS',
      PLF: 'COIL_PLF',
      ALTP: 'COIL_ALTP',
    } as const;

    return {
      ok: true,
      command: {
        kind: 'OUTPUT',
        mnemonic: cmd,
        node: {
          type: nodeTypeMap[cmd],
          operand: addr.device.normalized,
        },
      },
      normalizedText: `${cmd} ${addr.device.normalized}`,
    };
  }

  // 7. 雙操作數區間復位（ZRST）
  if (cmd === 'ZRST') {
    if (rawTokens.length < 3) {
      return {
        ok: false,
        error: {
          code: 'MISSING_OPERAND',
          message: '指令 ZRST 需要起始與結束兩個同類型軟元件（例：ZRST M0 M20）',
        },
      };
    }
    if (rawTokens.length > 3) {
      return {
        ok: false,
        error: {
          code: 'TOO_MANY_OPERANDS',
          message: '指令 ZRST 僅接受 2 個操作數（起始與結束軟元件）',
          badToken: rawTokens[3]!,
        },
      };
    }
    const rawStart = rawTokens[1]!;
    const rawEnd = rawTokens[2]!;
    const startAddr = validateOperandToken(rawStart);
    if (!startAddr.ok) return startAddr;
    const endAddr = validateOperandToken(rawEnd);
    if (!endAddr.ok) return endAddr;

    const allowedZrst: ReadonlyArray<DeviceFamily> = ['Y', 'M', 'S', 'T', 'C', 'D', 'Z'];
    const startErr = validateWritableDevice(startAddr.device, rawStart, allowedZrst, 'ZRST');
    if (startErr !== null) return { ok: false, error: startErr };
    const endErr = validateWritableDevice(endAddr.device, rawEnd, allowedZrst, 'ZRST');
    if (endErr !== null) return { ok: false, error: endErr };

    if (startAddr.device.family !== endAddr.device.family) {
      return {
        ok: false,
        error: {
          code: 'INVALID_RANGE',
          message: `ZRST 起始元件 ${startAddr.device.normalized} 與結束元件 ${endAddr.device.normalized} 類型必須一致`,
          badToken: rawEnd,
        },
      };
    }
    if (startAddr.device.value > endAddr.device.value) {
      return {
        ok: false,
        error: {
          code: 'INVALID_RANGE',
          message: `ZRST 起始位址 ${startAddr.device.normalized} 不可大於結束位址 ${endAddr.device.normalized}`,
          badToken: rawEnd,
        },
      };
    }

    return {
      ok: true,
      command: {
        kind: 'OUTPUT',
        mnemonic: 'ZRST',
        node: {
          type: 'COIL_ZRST',
          start: startAddr.device.normalized,
          end: endAddr.device.normalized,
        },
      },
      normalizedText: `ZRST ${startAddr.device.normalized} ${endAddr.device.normalized}`,
    };
  }

  // 7b. 三操作數數值比較指令（CMP S1 S2 D，FNC 10）
  if (cmd === 'CMP') {
    if (rawTokens.length < 4) {
      return {
        ok: false,
        error: {
          code: 'MISSING_OPERAND',
          message: '指令 CMP 需要 3 個操作數：來源 1、來源 2 與起始目標位元（例：CMP K1 C0 M10）',
        },
      };
    }
    if (rawTokens.length > 4) {
      return {
        ok: false,
        error: {
          code: 'TOO_MANY_OPERANDS',
          message: '指令 CMP 僅接受 3 個操作數（例：CMP K1 C0 M10）',
          badToken: rawTokens[4]!,
        },
      };
    }
    try {
      const s1 = assertCmpSourceOperand(rawTokens[1]!);
      const s2 = assertCmpSourceOperand(rawTokens[2]!);
      const [d0] = expandCmpDestinations(rawTokens[3]!);
      return {
        ok: true,
        command: {
          kind: 'OUTPUT',
          mnemonic: 'CMP',
          node: {
            type: 'COIL_CMP',
            s1: s1.normalized,
            s2: s2.normalized,
            dest: d0.normalized,
          },
        },
        normalizedText: `CMP ${s1.normalized} ${s2.normalized} ${d0.normalized}`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        error: {
          code: 'INVALID_ADDRESS',
          message: msg,
          badToken: rawTokens[3]!,
        },
      };
    }
  }

  // 7c. Phase 5.1：MOV / MOVP / DMOV / DMOVP
  const movMatch = MOV_CMD_RE.exec(cmd);
  if (movMatch !== null) {
    const is32Bit = movMatch[1] === 'D';
    const pulse = movMatch[2] === 'P';
    if (rawTokens.length !== 3) {
      return {
        ok: false,
        error: {
          code: rawTokens.length < 3 ? 'MISSING_OPERAND' : 'TOO_MANY_OPERANDS',
          message: `指令 ${cmd} 需要 2 個操作數：來源與目標（例：${cmd} K0 Z0）`,
        },
      };
    }
    try {
      const s = assertWordSourceOperand(rawTokens[1]!, is32Bit, cmd);
      const d = assertWordDestOperand(rawTokens[2]!, is32Bit ? 2 : 1, cmd);
      return {
        ok: true,
        command: {
          kind: 'OUTPUT',
          mnemonic: 'MOV',
          node: {
            type: 'COIL_MOV',
            ...(is32Bit ? { is32Bit: true } : {}),
            ...(pulse ? { pulse: true } : {}),
            s: s.normalized,
            d: d.normalized,
          },
        },
        normalizedText: `${cmd} ${s.normalized} ${d.normalized}`,
      };
    } catch (err) {
      return {
        ok: false,
        error: {
          code: 'INVALID_ADDRESS',
          message: err instanceof Error ? err.message : String(err),
          badToken: rawTokens[2]!,
        },
      };
    }
  }

  // 7d. Phase 5.1：ADD / SUB / MUL / DIV（含 32-bit D 與脈衝 P）
  const mathMatch = MATH_CMD_RE.exec(cmd);
  if (mathMatch !== null) {
    const is32Bit = mathMatch[1] === 'D';
    const mathOp = mathMatch[2] as MathOperator;
    const pulse = mathMatch[3] === 'P';
    if (rawTokens.length !== 4) {
      return {
        ok: false,
        error: {
          code: rawTokens.length < 4 ? 'MISSING_OPERAND' : 'TOO_MANY_OPERANDS',
          message: `指令 ${cmd} 需要 3 個操作數：來源 1、來源 2 與目標（例：${cmd} D121 K20 D12）`,
        },
      };
    }
    try {
      const s1 = assertWordSourceOperand(rawTokens[1]!, is32Bit, cmd);
      const s2 = assertWordSourceOperand(rawTokens[2]!, is32Bit, cmd);
      const wordsNeeded: 1 | 2 | 4 =
        mathOp === 'MUL' || mathOp === 'DIV' ? (is32Bit ? 4 : 2) : is32Bit ? 2 : 1;
      const d = assertWordDestOperand(rawTokens[3]!, wordsNeeded, cmd);
      return {
        ok: true,
        command: {
          kind: 'OUTPUT',
          mnemonic: 'MATH',
          node: {
            type: 'COIL_MATH',
            op: mathOp,
            ...(is32Bit ? { is32Bit: true } : {}),
            ...(pulse ? { pulse: true } : {}),
            s1: s1.normalized,
            s2: s2.normalized,
            d: d.normalized,
          },
        },
        normalizedText: `${cmd} ${s1.normalized} ${s2.normalized} ${d.normalized}`,
      };
    } catch (err) {
      return {
        ok: false,
        error: {
          code: 'INVALID_ADDRESS',
          message: err instanceof Error ? err.message : String(err),
          badToken: rawTokens[3]!,
        },
      };
    }
  }

  // 7e. Phase 5.1：INC / INCP / DEC / DECP
  const incMatch = INC_CMD_RE.exec(cmd);
  if (incMatch !== null) {
    const is32Bit = incMatch[1] === 'D';
    const incOp = incMatch[2] as 'INC' | 'DEC';
    const pulse = incMatch[3] === 'P';
    if (rawTokens.length !== 2) {
      return {
        ok: false,
        error: {
          code: rawTokens.length < 2 ? 'MISSING_OPERAND' : 'TOO_MANY_OPERANDS',
          message: `指令 ${cmd} 需要 1 個目標暫存器（例：${cmd} Z0）`,
        },
      };
    }
    try {
      const d = assertWordDestOperand(rawTokens[1]!, is32Bit ? 2 : 1, cmd);
      return {
        ok: true,
        command: {
          kind: 'OUTPUT',
          mnemonic: 'INC',
          node: {
            type: 'COIL_INC',
            op: incOp,
            ...(is32Bit ? { is32Bit: true } : {}),
            ...(pulse ? { pulse: true } : {}),
            operand: d.normalized,
          },
        },
        normalizedText: `${cmd} ${d.normalized}`,
      };
    } catch (err) {
      return {
        ok: false,
        error: {
          code: 'INVALID_ADDRESS',
          message: err instanceof Error ? err.message : String(err),
          badToken: rawTokens[1]!,
        },
      };
    }
  }

  // 7f. Phase 5.1：定位指令 DDRVI / DDRVA / DZRN（5 詞元）
  if (cmd === 'DDRVI' || cmd === 'DDRVA' || cmd === 'DZRN') {
    if (rawTokens.length !== 5) {
      return {
        ok: false,
        error: {
          code: rawTokens.length < 5 ? 'MISSING_OPERAND' : 'TOO_MANY_OPERANDS',
          message:
            cmd === 'DZRN'
              ? '指令 DZRN 需要 4 個操作數：復歸頻率、爬行頻率、原點 DOG 與脈波輸出（例：DZRN K5000 K333 X2 Y1）'
              : `指令 ${cmd} 需要 4 個操作數：脈波數、頻率、脈波輸出與方向輸出（例：${cmd} D12 D10 Y1 Y5）`,
        },
      };
    }
    try {
      const s1 = assertWordSourceOperand(rawTokens[1]!, true, cmd);
      const s2 = assertWordSourceOperand(rawTokens[2]!, true, cmd);
      if (cmd === 'DZRN') {
        const dogAddr = validateOperandToken(rawTokens[3]!);
        if (!dogAddr.ok) return dogAddr;
        const { device: pulseDev } = resolvePositioningAxis(rawTokens[4]!, 'DZRN');
        return {
          ok: true,
          command: {
            kind: 'OUTPUT',
            mnemonic: 'POS',
            node: {
              type: 'COIL_POS',
              mode: 'DZRN',
              s1: s1.normalized,
              s2: s2.normalized,
              dogIn: dogAddr.device.normalized,
              pulseOut: pulseDev.normalized,
            },
          },
          normalizedText: `DZRN ${s1.normalized} ${s2.normalized} ${dogAddr.device.normalized} ${pulseDev.normalized}`,
        };
      }
      const { device: pulseDev } = resolvePositioningAxis(rawTokens[3]!, cmd);
      const dirAddr = validateOperandToken(rawTokens[4]!);
      if (!dirAddr.ok) return dirAddr;
      const dirErr = validateWritableDevice(dirAddr.device, rawTokens[4]!, ['Y'], cmd);
      if (dirErr !== null) return { ok: false, error: dirErr };
      return {
        ok: true,
        command: {
          kind: 'OUTPUT',
          mnemonic: 'POS',
          node: {
            type: 'COIL_POS',
            mode: cmd,
            s1: s1.normalized,
            s2: s2.normalized,
            pulseOut: pulseDev.normalized,
            dirOut: dirAddr.device.normalized,
          },
        },
        normalizedText: `${cmd} ${s1.normalized} ${s2.normalized} ${pulseDev.normalized} ${dirAddr.device.normalized}`,
      };
    } catch (err) {
      return {
        ok: false,
        error: {
          code: 'INVALID_ADDRESS',
          message: err instanceof Error ? err.message : String(err),
          badToken: rawTokens[3]!,
        },
      };
    }
  }

  // 8. Phase 2.8.5：省略指令名之軟元件簡寫（x0/t0/c0/m0/m8013/s0 -> 常開接點；y0 -> 輸出線圈；t0 k50 / t11 d136 / c0 k3 -> 計時／計數線圈）
  if (SHORTHAND_DEVICE_TOKEN_RE.test(cmd)) {
    const addr = validateOperandToken(rawCmd);
    if (!addr.ok) return addr;

    if (addr.device.family === 'D') {
      return {
        ok: false,
        error: {
          code: 'READONLY_OR_UNSUPPORTED_TARGET',
          message: `資料暫存器 ${addr.device.normalized} 不可作為位元接點或輸出線圈，請改用 X / Y / M / T / C / S`,
          badToken: rawCmd,
        },
      };
    }

    if (rawTokens.length === 2) {
      if (addr.device.family === 'T') {
        if (/^[DZ][0-9]+$/i.test(rawTokens[1]!)) {
          try {
            const reg = assertTimerPresetOperand(rawTokens[1]!);
            return {
              ok: true,
              command: {
                kind: 'OUTPUT',
                mnemonic: 'TMR',
                node: {
                  type: 'COIL_TMR',
                  operand: addr.device.normalized,
                  preset: 0,
                  presetOperand: reg.normalized,
                },
              },
              normalizedText: `OUT ${addr.device.normalized} ${reg.normalized}`,
            };
          } catch (err) {
            return {
              ok: false,
              error: {
                code: 'INVALID_ADDRESS',
                message: err instanceof Error ? err.message : String(err),
                badToken: rawTokens[1]!,
              },
            };
          }
        }
        const preset = parsePresetToken(rawTokens[1]!, 'TMR');
        if (!preset.ok) return preset;
        return {
          ok: true,
          command: {
            kind: 'OUTPUT',
            mnemonic: 'TMR',
            node: {
              type: 'COIL_TMR',
              operand: addr.device.normalized,
              preset: preset.preset,
            },
          },
          normalizedText: `OUT ${addr.device.normalized} K${preset.preset}`,
        };
      }
      if (addr.device.family === 'C') {
        const preset = parsePresetToken(rawTokens[1]!, 'CNT', addr.device.value);
        if (!preset.ok) return preset;
        return {
          ok: true,
          command: {
            kind: 'OUTPUT',
            mnemonic: 'CNT',
            node: {
              type: 'COIL_CNT',
              operand: addr.device.normalized,
              preset: preset.preset,
            },
          },
          normalizedText: `OUT ${addr.device.normalized} K${preset.preset}`,
        };
      }
      return {
        ok: false,
        error: {
          code: 'TOO_MANY_OPERANDS',
          message: `簡寫 ${addr.device.normalized} 不需要額外參數（僅 T / C 簡寫支援常數設定值，例：t0 k50、c0 k3）`,
          badToken: rawTokens[1]!,
        },
      };
    }

    if (rawTokens.length > 2) {
      return {
        ok: false,
        error: {
          code: 'TOO_MANY_OPERANDS',
          message: '簡寫輸入參數過多（接點如 x0、線圈如 y0、計時／計數器如 t0 k50 / c0 k3）',
          badToken: rawTokens[2]!,
        },
      };
    }

    if (addr.device.family === 'Y') {
      return {
        ok: true,
        command: {
          kind: 'OUTPUT',
          mnemonic: 'OUT',
          node: { type: 'COIL_OUT', operand: addr.device.normalized },
        },
        normalizedText: `OUT ${addr.device.normalized}`,
      };
    }

    return {
      ok: true,
      command: {
        kind: 'CONTACT_SERIAL',
        mnemonic: 'LD',
        node: { type: 'CONTACT_NO', operand: addr.device.normalized },
      },
      normalizedText: `LD ${addr.device.normalized}`,
    };
  }

  return {
    ok: false,
    error: {
      code: 'UNKNOWN_COMMAND',
      message: `不支援的指令「${cmd}」（支援 LD/LDI/AND/ANI/OR/ORI/LDP/LDF/ANDP/ANDF/ORP/ORF/INV/OUT/TMR/CNT/SET/RST/PLS/PLF/ALTP/ZRST/STL/RET，或直接簡寫 x0、y0、t0 k50、c0 k3）`,
      badToken: rawCmd,
    },
  };
}

/**
 * Phase 2.8.5：為浮動指令條產生即時動態預覽提示（不改變既有補全與解析行為）。
 */
export function describeCommandPreview(rawInput: string): CommandPreviewHint | null {
  const cleaned = rawInput.replace(/\u3000/g, ' ').trim();
  if (cleaned === '') return null;

  const upper = cleaned.toUpperCase();
  if (upper === 'X') {
    return {
      kind: 'HINT',
      badge: '簡寫提示',
      text: '直接輸入 X0–X37（例：x0）→ 常開接點',
    };
  }
  if (upper === 'Y') {
    return {
      kind: 'HINT',
      badge: '簡寫提示',
      text: '直接輸入 Y0–Y37（例：y0）→ 輸出線圈 (Y)；作接點請輸入 ld y0 / or y0',
    };
  }
  if (upper === 'M') {
    return {
      kind: 'HINT',
      badge: '簡寫提示',
      text: '直接輸入 M0–M499 / M8013 → 常開接點；作線圈請輸入 out m100',
    };
  }
  if (upper === 'T') {
    return {
      kind: 'HINT',
      badge: '簡寫提示',
      text: '輸入 t250 → 接點；輸入 t250 k50 → 100ms 積算計時器 [TMR T250 K50]（5.0s）',
    };
  }
  if (upper === 'C') {
    return {
      kind: 'HINT',
      badge: '簡寫提示',
      text: '輸入 c0 → 計數器常開接點；輸入 c0 k3 → 計數器 [CNT C0 K3]',
    };
  }

  const parsed = parseLadderCommand(cleaned);
  if (!parsed.ok) return null;

  const firstTok = upper.split(/\s+/)[0] ?? '';
  const isShorthand = SHORTHAND_DEVICE_TOKEN_RE.test(firstTok);
  const cmd = parsed.command;

  if (cmd.kind === 'STL_HEADER') {
    return {
      kind: 'READY',
      badge: '步進起點',
      text: `Enter → 步進狀態接點 [STL ${cmd.operand}]`,
    };
  }
  if (cmd.kind === 'STL_RET') {
    return {
      kind: 'READY',
      badge: '步進結束',
      text: 'Enter → 結束步進區間 [RET]',
    };
  }
  if (cmd.kind === 'CONTACT_SERIAL') {
    const node = cmd.node;
    if (node.type === 'INV') {
      return { kind: 'READY', badge: '邏輯反相', text: 'Enter → 運算反相 ─╱─ (INV)' };
    }
    if (node.type === 'CONTACT_CMP') {
      const op = `${node.is32Bit === true ? 'D' : ''}${node.op}`;
      return {
        kind: 'READY',
        badge: '比較接點',
        text: `Enter → 比較接點 [${op} ${node.s1} ${node.s2}]`,
      };
    }
    if (node.type === 'CONTACT_NO') {
      if (isShorthand && node.operand.startsWith('T')) {
        return {
          kind: 'READY',
          badge: '計時接點',
          text: `Enter → 常開接點 ${node.operand}（加輸入 K50 可改建計時器線圈）`,
        };
      }
      if (isShorthand && node.operand.startsWith('C')) {
        return {
          kind: 'READY',
          badge: '計數接點',
          text: `Enter → 常開接點 ${node.operand}（加輸入 K3 可改建計數器線圈）`,
        };
      }
      return { kind: 'READY', badge: '常開接點', text: `Enter → 常開接點 ${node.operand}` };
    }
    if (node.type === 'CONTACT_NC') {
      return { kind: 'READY', badge: '常閉接點', text: `Enter → 常閉接點 /${node.operand}` };
    }
    if (node.type === 'CONTACT_PULSE_UP') {
      return { kind: 'READY', badge: '上升沿', text: `Enter → 上升沿接點 ↑${node.operand}` };
    }
    return { kind: 'READY', badge: '下降沿', text: `Enter → 下降沿接點 ↓${node.operand}` };
  }

  if (cmd.kind === 'CONTACT_PARALLEL') {
    const node = cmd.node;
    if (node.type === 'CONTACT_NO') {
      return { kind: 'READY', badge: '並聯常開', text: `Enter → 並聯常開接點 ${node.operand}` };
    }
    if (node.type === 'CONTACT_NC') {
      return { kind: 'READY', badge: '並聯常閉', text: `Enter → 並聯常閉接點 /${node.operand}` };
    }
    if (node.type === 'CONTACT_PULSE_UP') {
      return { kind: 'READY', badge: '並聯上升沿', text: `Enter → 並聯上升沿接點 ↑${node.operand}` };
    }
    if (node.type === 'CONTACT_PULSE_DOWN') {
      return { kind: 'READY', badge: '並聯下降沿', text: `Enter → 並聯下降沿接點 ↓${node.operand}` };
    }
    if (node.type === 'CONTACT_CMP') {
      const op = `${node.is32Bit === true ? 'D' : ''}${node.op}`;
      return {
        kind: 'READY',
        badge: '並聯比較',
        text: `Enter → 並聯比較接點 [${op} ${node.s1} ${node.s2}]`,
      };
    }
    return null;
  }

  const out = cmd.node;
  switch (out.type) {
    case 'COIL_OUT':
      return {
        kind: 'READY',
        badge: '輸出線圈',
        text:
          isShorthand && out.operand.startsWith('Y')
            ? `Enter → 輸出線圈 (${out.operand})（作接點請打 ld ${out.operand.toLowerCase()} / or ${out.operand.toLowerCase()}）`
            : `Enter → 輸出線圈 (${out.operand})`,
      };
    case 'COIL_TMR': {
      if (out.presetOperand !== undefined) {
        return {
          kind: 'READY',
          badge: '動態計時器',
          text: `Enter → 動態計時器 [OUT ${out.operand} ${out.presetOperand}]（設定值讀自 ${out.presetOperand}）`,
        };
      }
      const idx = Number.parseInt(out.operand.slice(1), 10);
      const spec = getTimerSpec(Number.isNaN(idx) ? 0 : idx);
      const sec = (out.preset * spec.unitMs) / 1000;
      const secText = spec.unitMs === 1 ? `${sec.toFixed(3)}s` : spec.unitMs === 10 ? `${sec.toFixed(2)}s` : `${sec.toFixed(1)}s`;
      return {
        kind: 'READY',
        badge: spec.retentive ? '積算計時器' : '計時器',
        text: `Enter → ${spec.retentive ? '積算計時器' : '計時器'} [TMR ${out.operand} K${out.preset}]（${secText}，${spec.unitMs}ms 基準）`,
      };
    }
    case 'COIL_CNT':
      return {
        kind: 'READY',
        badge: '計數器',
        text: `Enter → 計數器 [CNT ${out.operand} K${out.preset}]`,
      };
    case 'COIL_SET':
      return { kind: 'READY', badge: '置位', text: `Enter → 鎖定置位 [SET ${out.operand}]` };
    case 'COIL_RST':
      return { kind: 'READY', badge: '復位', text: `Enter → 復位清除 [RST ${out.operand}]` };
    case 'COIL_PLS':
      return { kind: 'READY', badge: '上升脈波', text: `Enter → 單週期脈波 [PLS ${out.operand}]` };
    case 'COIL_PLF':
      return { kind: 'READY', badge: '下降脈波', text: `Enter → 單週期脈波 [PLF ${out.operand}]` };
    case 'COIL_ALTP':
      return { kind: 'READY', badge: '交替輸出', text: `Enter → 單鈕交替 [ALTP ${out.operand}]` };
    case 'COIL_ZRST':
      return {
        kind: 'READY',
        badge: '區間復位',
        text: `Enter → 區間復位 [ZRST ${out.start} ${out.end}]`,
      };
    case 'COIL_CMP': {
      let detail = '';
      try {
        const [d0, d1, d2] = expandCmpDestinations(out.dest);
        detail = `（${d0.normalized}:> ${d1.normalized}:= ${d2.normalized}:<）`;
      } catch {
        detail = '';
      }
      return {
        kind: 'READY',
        badge: '數值比較',
        text: `Enter → 比較指令 [CMP ${out.s1} ${out.s2} ${out.dest}]${detail}`,
      };
    }
    case 'COIL_MOV': {
      const op = `${out.is32Bit === true ? 'D' : ''}MOV${out.pulse === true ? 'P' : ''}`;
      return { kind: 'READY', badge: '資料搬移', text: `Enter → [${op} ${out.s} ${out.d}]` };
    }
    case 'COIL_MATH': {
      const op = `${out.is32Bit === true ? 'D' : ''}${out.op}${out.pulse === true ? 'P' : ''}`;
      return {
        kind: 'READY',
        badge: '數值運算',
        text: `Enter → [${op} ${out.s1} ${out.s2} ${out.d}]`,
      };
    }
    case 'COIL_INC': {
      const op = `${out.is32Bit === true ? 'D' : ''}${out.op}${out.pulse === true ? 'P' : ''}`;
      return { kind: 'READY', badge: '遞增／遞減', text: `Enter → [${op} ${out.operand}]` };
    }
    case 'COIL_POS': {
      if (out.mode === 'DZRN') {
        return {
          kind: 'READY',
          badge: '原點復歸',
          text: `Enter → [DZRN ${out.s1} ${out.s2} ${out.dogIn} ${out.pulseOut}]`,
        };
      }
      return {
        kind: 'READY',
        badge: out.mode === 'DDRVA' ? '絕對定位' : '相對定位',
        text: `Enter → [${out.mode} ${out.s1} ${out.s2} ${out.pulseOut} ${out.dirOut}]`,
      };
    }
  }
}

/**
 * 將既有柵格儲存格符號反轉格式化為 GX Works2 直打指令字串（供雙擊就地編輯預填）。
 */
export function formatCellSymbolToCommand(sym: GridCellSymbol, col: number): string {
  if (sym.kind === 'STL') {
    return `STL ${sym.operand}`;
  }
  if (sym.kind === 'RET') {
    return 'RET';
  }
  if (sym.kind === 'CONTACT') {
    const isFirst = col === 0;
    switch (sym.node.type) {
      case 'CONTACT_NO':
        return `${isFirst ? 'LD' : 'AND'} ${sym.node.operand}`;
      case 'CONTACT_NC':
        return `${isFirst ? 'LDI' : 'ANI'} ${sym.node.operand}`;
      case 'CONTACT_PULSE_UP':
        return `${isFirst ? 'LDP' : 'ANDP'} ${sym.node.operand}`;
      case 'CONTACT_PULSE_DOWN':
        return `${isFirst ? 'LDF' : 'ANDF'} ${sym.node.operand}`;
      case 'CONTACT_CMP':
        return `${isFirst ? 'LD' : 'AND'}${sym.node.is32Bit === true ? 'D' : ''}${sym.node.op} ${sym.node.s1} ${sym.node.s2}`;
      case 'INV':
        return 'INV';
    }
  }

  const out = sym.node;
  switch (out.type) {
    case 'COIL_OUT':
      return `OUT ${out.operand}`;
    case 'COIL_TMR':
      return `OUT ${out.operand} ${out.presetOperand ?? `K${out.preset}`}`;
    case 'COIL_CNT':
      return `OUT ${out.operand} K${out.preset}`;
    case 'COIL_SET':
      return `SET ${out.operand}`;
    case 'COIL_RST':
      return `RST ${out.operand}`;
    case 'COIL_PLS':
      return `PLS ${out.operand}`;
    case 'COIL_PLF':
      return `PLF ${out.operand}`;
    case 'COIL_ALTP':
      return `ALTP ${out.operand}`;
    case 'COIL_ZRST':
      return `ZRST ${out.start} ${out.end}`;
    case 'COIL_CMP':
      return `CMP ${out.s1} ${out.s2} ${out.dest}`;
    case 'COIL_MOV':
      return `${out.is32Bit === true ? 'D' : ''}MOV${out.pulse === true ? 'P' : ''} ${out.s} ${out.d}`;
    case 'COIL_MATH':
      return `${out.is32Bit === true ? 'D' : ''}${out.op}${out.pulse === true ? 'P' : ''} ${out.s1} ${out.s2} ${out.d}`;
    case 'COIL_INC':
      return `${out.is32Bit === true ? 'D' : ''}${out.op}${out.pulse === true ? 'P' : ''} ${out.operand}`;
    case 'COIL_POS':
      return out.mode === 'DZRN'
        ? `DZRN ${out.s1} ${out.s2} ${out.dogIn} ${out.pulseOut}`
        : `${out.mode} ${out.s1} ${out.s2} ${out.pulseOut} ${out.dirOut}`;
  }
}
