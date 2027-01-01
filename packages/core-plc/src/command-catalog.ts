import type { ContactCellNode } from './grid-types.js';
import type { OutputNode } from './types.js';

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
  | 'POS'
  | 'DSW'
  | 'ADPRW';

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

export const SHORTHAND_DEVICE_PREFIX_RE = /^[XYMTCSDZ][0-9]/;
export const SHORTHAND_DEVICE_TOKEN_RE = /^[XYMTCSDZ][0-9]+$/;

/**
 * GX Works2 指令直打自動補全完整目錄（接點、並聯接點、線圈與應用／定位指令）。
 * 排序特意將 OUT / OUT T / OUT C 置於 OR 系列之前，使輸入 "o" 時優先呈現常用輸出與並聯清單。
 */
export const LADDER_COMMAND_CATALOG: ReadonlyArray<LadderCommandCatalogEntry> = [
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
  {
    keyword: 'DSW',
    insertText: 'DSW ',
    category: 'APP',
    symbol: '[DSW]',
    syntax: 'DSW <X起始> <Y選位起始> <目標D> <K1/K2>',
    example: 'DSW X14 Y10 D0 K1',
    description: '4 位數 BCD 指撥開關讀取（FNC 72）',
  },
  {
    keyword: 'ADPRW',
    insertText: 'ADPRW ',
    category: 'APP',
    symbol: '[ADPRW]',
    syntax: 'ADPRW <站號> <指令碼> <位址> <筆數> <目的D>',
    example: 'ADPRW H1 H3 K2306 H2 D100',
    description: 'MODBUS RTU 主站讀寫（FNC 276）',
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
  'DSW',
  'ADPRW',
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
  /** F8 應用指令模式：輸入框空白時直接展示常用應用指令 */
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
