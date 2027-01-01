export type CmpOperator = '=' | '<>' | '>' | '>=' | '<' | '<=';

export type MathOperator = 'ADD' | 'SUB' | 'MUL' | 'DIV';

export type ConditionNode =
  | { type: 'SERIES'; children: ConditionNode[] }
  | { type: 'PARALLEL'; children: ConditionNode[] }
  | { type: 'CONTACT_NO'; operand: string }          // LD / AND / OR
  | { type: 'CONTACT_NC'; operand: string }          // LDI / ANI / ORI
  | { type: 'CONTACT_PULSE_UP'; operand: string }    // LDP / ANDP / ORP
  | { type: 'CONTACT_PULSE_DOWN'; operand: string }  // LDF / ANDF / ORF
  | {
      type: 'CONTACT_CMP';
      op: CmpOperator;
      is32Bit?: boolean;
      s1: string;
      s2: string;
    } // Phase 5.1：16/32 位元接點比較（LD=/LD<>/LDD<> 等）
  | { type: 'INV' };                                 // 邏輯反轉

export type OutputNode =
  | { type: 'COIL_OUT'; operand: string }                  // OUT Y0 / M0 / S0
  | { type: 'COIL_SET'; operand: string }                  // SET Y0 / M0 / S0
  | { type: 'COIL_RST'; operand: string }                  // RST Y0 / M0 / T0 / C0 / S0 / D0 / Z0 / C253
  | { type: 'COIL_PLS'; operand: string }                  // PLS M10 / Y0
  | { type: 'COIL_PLF'; operand: string }                  // PLF M11 / Y0
  | { type: 'COIL_TMR'; operand: string; preset: number; presetOperand?: string }  // TMR T0 K50 或 OUT T11 D136
  | { type: 'COIL_CNT'; operand: string; preset: number }  // CNT C0 K3 或 OUT C253 K2147483647
  | { type: 'COIL_ALTP'; operand: string }                      // ALTP M0 / Y0 / S0（上升沿交替）
  | { type: 'COIL_ZRST'; start: string; end: string }           // ZRST M0 M20 / D500 D599
  | { type: 'COIL_CMP'; s1: string; s2: string; dest: string }  // Phase 4.1：CMP K1 C0 M10 (FNC 10)
  | {
      type: 'COIL_MOV';
      is32Bit?: boolean;
      pulse?: boolean;
      s: string;
      d: string;
    } // Phase 5.1：MOV / MOVP / DMOV / DMOVP
  | {
      type: 'COIL_MATH';
      op: MathOperator;
      is32Bit?: boolean;
      pulse?: boolean;
      s1: string;
      s2: string;
      d: string;
    } // Phase 5.1：ADD / SUB / MUL / DIV 及其 32 位元與脈衝型
  | {
      type: 'COIL_INC';
      op: 'INC' | 'DEC';
      is32Bit?: boolean;
      pulse?: boolean;
      operand: string;
    } // Phase 5.1：INC / INCP / DEC / DECP（支援 Z0–Z7 與 D0–D599）
  | {
      type: 'COIL_POS';
      mode: 'DDRVI' | 'DDRVA';
      s1: string;
      s2: string;
      pulseOut: string;
      dirOut: string;
    } // Phase 5.1：FNC 158 相對定位 DDRVI / FNC 159 絕對定位 DDRVA
  | {
      type: 'COIL_POS';
      mode: 'DZRN';
      s1: string;
      s2: string;
      dogIn: string;
      pulseOut: string;
    } // Phase 5.1：FNC 156 原點復歸 DZRN
  | {
      type: 'COIL_DSW';
      inputStart: string;
      strobeStart: string;
      dest: string;
      groups: 1 | 2;
    } // Phase 6.1：FNC 72 四位數 BCD 指撥開關讀取（5 格輸出）
  | {
      type: 'COIL_ADPRW';
      station: string;
      funcCode: string;
      modbusAddr: string;
      count: string;
      dest: string;
    }; // Phase 6.1：FNC 276 MODBUS RTU 主站讀寫（6 格輸出）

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
  | 'STL' | 'RET'
  // Phase 5.1：16/32 位元接點比較指令
  | 'LD_EQ' | 'LD_NE' | 'LD_GT' | 'LD_GE' | 'LD_LT' | 'LD_LE'
  | 'AND_EQ' | 'AND_NE' | 'AND_GT' | 'AND_GE' | 'AND_LT' | 'AND_LE'
  | 'OR_EQ' | 'OR_NE' | 'OR_GT' | 'OR_GE' | 'OR_LT' | 'OR_LE'
  // Phase 5.1：搬移、四則運算、遞增／遞減與雙軸定位指令
  | 'MOV' | 'MOVP' | 'DMOV' | 'DMOVP'
  | 'ADD' | 'ADDP' | 'DADD' | 'DADDP'
  | 'SUB' | 'SUBP' | 'DSUB' | 'DSUBP'
  | 'MUL' | 'MULP' | 'DMUL' | 'DMULP'
  | 'DIV' | 'DIVP' | 'DDIV' | 'DDIVP'
  | 'INC' | 'INCP' | 'DINC' | 'DINCP'
  | 'DEC' | 'DECP' | 'DDEC' | 'DDECP'
  | 'DDRVI' | 'DDRVA' | 'DZRN'
  // Phase 6.1：指撥開關讀取（FNC 72）與 MODBUS RTU 主站讀寫（FNC 276）
  | 'DSW' | 'ADPRW';

export interface PlcInstruction {
  step: number;        // 指令步序（0-based）
  rungIndex: number;   // 所屬階梯圖行號（供 Phase 3 Program Slicer 使用）
  op: Opcode;
  operand?: string;    // 例如 "X0", "Y0", "M0", "T0", "C0"（定位指令為脈波輸出 Y0/Y1；MOV/四則為目標 D）
  preset?: number;     // TMR / CNT 的 K 常數值
  presetOperand?: string; // Phase 5.1：TMR 動態設定暫存器（例如 D136）
  endOperand?: string; // ZRST 的結束元件
  s1?: string;         // 來源 1（CMP / 接點比較 / MOV / 四則 / 定位 S1 / DSW X 起始 / ADPRW 站號）
  s2?: string;         // 來源 2（CMP / 接點比較 / 四則 / 定位 S2 / DSW Y 選位起始 / ADPRW 指令碼）
  s3?: string;         // Phase 6.1：ADPRW MODBUS 起始位址（S2，例如 K2306）
  s4?: string;         // Phase 6.1：ADPRW 讀寫元件數（S3，例如 H2）
  dirOperand?: string; // Phase 5.1：DDRVI/DDRVA 方向輸出（Y4/Y5）或 DZRN 原點 DOG 輸入（X2）
  is32Bit?: boolean;   // Phase 5.1：接點比較 32 位元旗標
}

/** Phase 6.1：純 TypeScript 零 DOM 之 Modbus RTU 從站介面（供 FBs-1HLC5 等秤重／通訊模組實作） */
export interface ModbusSlaveDevice {
  readonly stationId: number;
  readonly baudRate: number;
  readHoldingRegisters(startAddr: number, count: number): number[] | null;
  writeSingleRegister(addr: number, value: number): boolean;
}

/** Phase 6.1：外部 RS-485 與 4 位 BCD 指撥開關實體接線健康狀態（由 core-wiring 注入 PlcVM） */
export interface PlcCommChannelStatus {
  modulePowered: boolean;
  rs485Connected: boolean;
  polarityReversed: boolean;
  dswWired: boolean;
  dswDataStartX: string | null;
  dswStrobeStartY: string | null;
}

export interface PositioningAxisTelemetry {
  axis: 1 | 2;
  mode: 'IDLE' | 'DDRVI' | 'DDRVA' | 'DZRN';
  busy: boolean;
  /** 本掃描週期實際送出之有號脈波數（>0 正轉向右，<0 逆轉向左） */
  pulsesDelta: number;
  /** 當前 32 位元有號脈波位置（對應 D8340/D8341 或 D8350/D8351） */
  currentPulses: number;
  /** 當前輸出脈波頻率（Hz）；停止時為 0 */
  freqHz: number;
  /** 當前行進方向（1=右/正，-1=左/逆，0=停止） */
  direction: 1 | -1 | 0;
  /** 是否正處於 DZRN 原點 DOG 爬行減速階段 */
  dzrnCreeping: boolean;
}

export interface TimerState {
  en: boolean;       // 本週期驅動條件
  accMs: number;     // 累計時間（毫秒）
  presetMs: number;  // 設定時間（K * 基準 ms）
  done: boolean;     // 達設定值導通狀態
}

export interface CounterState {
  prevIn: boolean;   // 上一掃描週期驅動條件（用於上升沿判定）
  acc: number;       // 當前計數值（C0–C199 為 16-bit；C253 為 32-bit 有號）
  preset: number;    // 設定計數值 K
  done: boolean;     // 達設定值導通狀態
}

export interface PlcMemory {
  X: Record<string, boolean>;        // X0~X37（八進位）
  Y: Record<string, boolean>;        // Y0~Y37（八進位）
  M: Record<number, boolean>;        // M0~M1023（含停電保持 M500~M1023）+ 特殊繼電器 M8000+, M8411
  S: Record<number, boolean>;        // S0~S599（含停電保持 S500~S599）
  T: Record<number, TimerState>;     // T0~T255（含通用與積算計時器 T246~T255）
  C: Record<number, CounterState>;   // C0~C199（C100~C199 停電保持）+ C253（32-bit 停電保持高速計數器）
  D: Record<number, number>;         // D0~D599（含停電保持 D200~D511）+ D8013~D8019, D8340/D8350, D8400/D8420
  Z?: Record<number, number>;        // Phase 5.1：Z0~Z7（16-bit 有號變址暫存器）
  edgePrev: Record<number, boolean>; // 以 instruction.step 為鍵，儲存邊緣偵測上一週期狀態
  elapsedMs: number;                 // 累計模擬時間（ms）
  /** Phase 6.1：確定性內部即時鐘累計毫秒（斷電期間仍持續推進以驅動 D8013–D8019） */
  rtcElapsedMs?: number;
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
