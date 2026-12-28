export type ConditionNode =
  | { type: 'SERIES'; children: ConditionNode[] }
  | { type: 'PARALLEL'; children: ConditionNode[] }
  | { type: 'CONTACT_NO'; operand: string }          // LD / AND / OR
  | { type: 'CONTACT_NC'; operand: string }          // LDI / ANI / ORI
  | { type: 'CONTACT_PULSE_UP'; operand: string }    // LDP / ANDP / ORP
  | { type: 'CONTACT_PULSE_DOWN'; operand: string }  // LDF / ANDF / ORF
  | { type: 'INV' };                                 // 邏輯反轉

export type OutputNode =
  | { type: 'COIL_OUT'; operand: string }                  // OUT Y0 / M0 / S0
  | { type: 'COIL_SET'; operand: string }                  // SET Y0 / M0 / S0
  | { type: 'COIL_RST'; operand: string }                  // RST Y0 / M0 / T0 / C0 / S0 / D0
  | { type: 'COIL_PLS'; operand: string }                  // PLS M10 / Y0
  | { type: 'COIL_PLF'; operand: string }                  // PLF M11 / Y0
  | { type: 'COIL_TMR'; operand: string; preset: number }  // TMR T0 K50 (100ms 基準)
  | { type: 'COIL_CNT'; operand: string; preset: number }  // CNT C0 K3
  | { type: 'COIL_ALTP'; operand: string }                      // ALTP M0 / Y0 / S0（上升沿交替）
  | { type: 'COIL_ZRST'; start: string; end: string }           // ZRST M0 M20
  | { type: 'COIL_CMP'; s1: string; s2: string; dest: string }; // Phase 4.1：CMP K1 C0 M10 (FNC 10)

export interface OutputBranch {
  condition?: ConditionNode; // 選填：該輸出分支獨有的前置串聯條件
  output: OutputNode;
}

export interface LadderRung {
  rungIndex: number;
  comment?: string;
  /** Phase 2.8：若設定（例如 "S0"），表示於左母線掛載步進接點 [STL Sx] 開啟步進狀態區間 */
  stlState?: string;
  /** Phase 2.8：若為 true，表示獨立的 [RET] 步進結束階梯（返回主母線） */
  isRet?: boolean;
  condition: ConditionNode | null; // null 表示直接連接左母線／步進副母線（等同恆通 M8000 / true）
  outputs: OutputBranch[];
}

export interface LadderProgram {
  rungs: LadderRung[];
}

export type Opcode =
  // MVP 16 核心指令
  | 'LD' | 'LDI' | 'AND' | 'ANI' | 'OR' | 'ORI'
  | 'ANB' | 'ORB'
  | 'OUT' | 'SET' | 'RST' | 'TMR' | 'CNT' | 'PLS' | 'PLF'
  | 'END'
  // 編譯器與工乙實戰必備延伸指令
  | 'MPS' | 'MRD' | 'MPP'
  | 'LDP' | 'LDF' | 'ANDP' | 'ANDF' | 'ORP' | 'ORF'
  | 'INV' | 'ALTP' | 'ZRST' | 'CMP'
  // Phase 2.8：三菱 FX 步進階梯圖指令
  | 'STL' | 'RET';

export interface PlcInstruction {
  step: number;        // 指令步序（0-based）
  rungIndex: number;   // 所屬階梯圖行號（供 Phase 3 Program Slicer 使用）
  op: Opcode;
  operand?: string;    // 例如 "X0", "Y0", "M0", "T0", "C0"（CMP 時為起始目標 D，如 "M10"）
  preset?: number;     // TMR / CNT 的 K 常數值
  endOperand?: string; // ZRST 的結束元件
  s1?: string;         // CMP 來源 1（K / C / T / D）
  s2?: string;         // CMP 來源 2（K / C / T / D）
}

export interface TimerState {
  en: boolean;       // 本週期驅動條件
  accMs: number;     // 累計時間（毫秒）
  presetMs: number;  // 設定時間（K * 100ms）
  done: boolean;     // 達設定值導通狀態
}

export interface CounterState {
  prevIn: boolean;   // 上一掃描週期驅動條件（用於上升沿判定）
  acc: number;       // 當前計數值
  preset: number;    // 設定計數值 K
  done: boolean;     // 達設定值導通狀態
}

export interface PlcMemory {
  X: Record<string, boolean>;        // X0~X37（八進位）
  Y: Record<string, boolean>;        // Y0~Y37（八進位）
  M: Record<number, boolean>;        // M0~M255 + 特殊繼電器 M8000, M8002, M8011~M8014
  S: Record<number, boolean>;        // S0~S99（預留步進狀態）
  T: Record<number, TimerState>;     // T0~T63（100ms 基準）
  C: Record<number, CounterState>;   // C0~C63（16-bit 計數器）
  D: Record<number, number>;         // D0~D255（預留資料暫存器）
  edgePrev: Record<number, boolean>; // 以 instruction.step 為鍵，儲存邊緣偵測上一週期狀態
  elapsedMs: number;                 // 累計模擬時間（ms）
  scanCount: number;                 // 累計掃描次數
  /** Phase 3.5：PLC 受電狀態（NFB OFF 或失去 AC 供電時為 false，全輸出歸零且停止掃描） */
  powered?: boolean;
}

export class CompileError extends Error {
  public readonly rungIndex?: number;

  constructor(message: string, rungIndex?: number) {
    super(message);
    this.name = 'CompileError';
    this.rungIndex = rungIndex;
  }
}

export class InvalidAddressError extends CompileError {
  public readonly address: string;

  constructor(address: string, message?: string, rungIndex?: number) {
    super(message ?? `無效的 PLC 軟元件位址：${address}`, rungIndex);
    this.name = 'InvalidAddressError';
    this.address = address;
  }
}

export class VmRuntimeError extends Error {
  public readonly step?: number;
  public readonly rungIndex?: number;

  constructor(message: string, step?: number, rungIndex?: number) {
    super(message);
    this.name = 'VmRuntimeError';
    this.step = step;
    this.rungIndex = rungIndex;
  }
}
