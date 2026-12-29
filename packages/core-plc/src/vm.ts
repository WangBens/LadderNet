import {
  assertCmpSourceOperand,
  assertReadableBitOperand,
  assertTimerPresetOperand,
  assertValidPreset,
  assertWordDestOperand,
  assertWordSourceOperand,
  assertWritableCoilOperand,
  expandCmpDestinations,
  expandZrstRange,
  getTimerSpec,
  HSC_COUNTERS,
  MAX_D_GENERAL,
  normalizeOctalAddress,
  parseDeviceAddress,
  resolvePositioningAxis,
  toInt16,
  toInt32,
  type ParsedCmpSource,
  type ParsedDevice,
} from './devices.js';
import {
  InvalidAddressError,
  VmRuntimeError,
  type CounterState,
  type PlcInstruction,
  type PlcMemory,
  type PositioningAxisTelemetry,
  type TimerState,
} from './types.js';

interface CompiledVmInstruction {
  step: number;
  rungIndex: number;
  op: PlcInstruction['op'];
  target?: ParsedDevice;
  targetBitKey?: string;
  preset?: number;
  presetReg?: ParsedDevice;
  zrstTargets?: ParsedDevice[];
  cmpS1?: ParsedCmpSource;
  cmpS2?: ParsedCmpSource;
  cmpDests?: [ParsedDevice, ParsedDevice, ParsedDevice];
  is32Bit?: boolean;
  posAxis?: 1 | 2;
  dirTarget?: ParsedDevice;
}

interface StlBlockOwned {
  outTargets: Array<{ dev: ParsedDevice; bitKey: string }>;
  timerIndices: number[];
  pulseSteps: Array<{ step: number; target: ParsedDevice; bitKey: string }>;
  edgeResetSteps: number[];
}

interface PositioningAxisRuntime {
  axis: 1 | 2;
  activeStep: number | null;
  mode: 'IDLE' | 'DDRVI' | 'DDRVA' | 'DZRN';
  busy: boolean;
  targetPulses: number;
  freqHz: number;
  direction: 1 | -1 | 0;
  dzrnPhase: 'SEEK_DOG' | 'CREEP_OFF_DOG' | 'DONE';
  pulseFrac: number;
  pulsesDeltaThisScan: number;
  completeLatchedStep: number | null;
  ownsM8029: boolean;
}

const MAX_PULSE_FREQ_HZ = 100000;

const normalizedXCache = new Map<string, string | null>();
function normalizeInputX(rawKey: string): string | null {
  let cached = normalizedXCache.get(rawKey);
  if (cached === undefined) {
    cached = normalizeOctalAddress(rawKey, 'X');
    if (normalizedXCache.size < 512) {
      normalizedXCache.set(rawKey, cached);
    }
  }
  return cached;
}

function deviceBitKey(dev: ParsedDevice): string {
  return `${dev.family}:${dev.normalized}`;
}

function createInitialMemory(): PlcMemory {
  return {
    X: {},
    Y: {},
    M: {
      8000: true,
      8002: false,
      8011: false,
      8012: false,
      8013: false,
      8014: false,
      8029: false,
      8340: false,
      8343: false,
      8344: false,
      8349: false,
      8350: false,
      8353: false,
      8354: false,
      8359: false,
    },
    S: {},
    T: {},
    C: {},
    D: {
      8340: 0,
      8341: 0,
      8350: 0,
      8351: 0,
    },
    Z: {},
    edgePrev: {},
    elapsedMs: 0,
    scanCount: 0,
    powered: true,
  };
}

function createAxisRuntime(axis: 1 | 2): PositioningAxisRuntime {
  return {
    axis,
    activeStep: null,
    mode: 'IDLE',
    busy: false,
    targetPulses: 0,
    freqHz: 0,
    direction: 0,
    dzrnPhase: 'DONE',
    pulseFrac: 0,
    pulsesDeltaThisScan: 0,
    completeLatchedStep: null,
    ownsM8029: false,
  };
}

function isContactCmpOp(op: PlcInstruction['op']): boolean {
  return op.startsWith('LD_') || op.startsWith('AND_') || op.startsWith('OR_');
}

function validateAndPrepareInstruction(inst: PlcInstruction): CompiledVmInstruction {
  const base: CompiledVmInstruction = {
    step: inst.step,
    rungIndex: inst.rungIndex,
    op: inst.op,
  };

  if (isContactCmpOp(inst.op)) {
    if (inst.s1 === undefined || inst.s2 === undefined) {
      throw new InvalidAddressError('', `比較接點 ${inst.op} 缺少來源操作數`, inst.rungIndex);
    }
    const is32 = inst.is32Bit === true;
    base.is32Bit = is32;
    base.cmpS1 = assertWordSourceOperand(inst.s1, is32, inst.op, inst.rungIndex);
    base.cmpS2 = assertWordSourceOperand(inst.s2, is32, inst.op, inst.rungIndex);
    return base;
  }

  switch (inst.op) {
    case 'LD':
    case 'LDI':
    case 'AND':
    case 'ANI':
    case 'OR':
    case 'ORI':
    case 'LDP':
    case 'LDF':
    case 'ANDP':
    case 'ANDF':
    case 'ORP':
    case 'ORF': {
      if (inst.operand === undefined) {
        throw new InvalidAddressError('', `指令 ${inst.op} 缺少操作數`, inst.rungIndex);
      }
      base.target = assertReadableBitOperand(inst.operand, inst.rungIndex);
      return base;
    }

    case 'OUT':
    case 'SET':
    case 'ALTP': {
      if (inst.operand === undefined) {
        throw new InvalidAddressError('', `指令 ${inst.op} 缺少操作數`, inst.rungIndex);
      }
      base.target = assertWritableCoilOperand(inst.operand, ['Y', 'M', 'S'], inst.op, inst.rungIndex);
      base.targetBitKey = deviceBitKey(base.target);
      return base;
    }

    case 'STL': {
      if (inst.operand === undefined) {
        throw new InvalidAddressError('', '指令 STL 缺少步進狀態元件（S0–S599）', inst.rungIndex);
      }
      base.target = assertWritableCoilOperand(inst.operand, ['S'], 'STL', inst.rungIndex);
      return base;
    }

    case 'PLS':
    case 'PLF': {
      if (inst.operand === undefined) {
        throw new InvalidAddressError('', `指令 ${inst.op} 缺少操作數`, inst.rungIndex);
      }
      base.target = assertWritableCoilOperand(inst.operand, ['Y', 'M'], inst.op, inst.rungIndex);
      base.targetBitKey = deviceBitKey(base.target);
      return base;
    }

    case 'RST': {
      if (inst.operand === undefined) {
        throw new InvalidAddressError('', '指令 RST 缺少操作數', inst.rungIndex);
      }
      base.target = assertWritableCoilOperand(
        inst.operand,
        ['Y', 'M', 'S', 'T', 'C', 'D', 'Z'],
        'RST',
        inst.rungIndex,
      );
      return base;
    }

    case 'TMR': {
      if (inst.operand === undefined) {
        throw new InvalidAddressError('', '指令 TMR 缺少計時器元件', inst.rungIndex);
      }
      base.target = assertWritableCoilOperand(inst.operand, ['T'], 'TMR', inst.rungIndex);
      if (inst.presetOperand !== undefined) {
        base.presetReg = assertTimerPresetOperand(inst.presetOperand, inst.rungIndex);
        base.preset = 0;
      } else if (inst.preset !== undefined) {
        base.preset = assertValidPreset(inst.preset, 'TMR', inst.rungIndex);
      } else {
        throw new InvalidAddressError(
          inst.operand,
          '指令 TMR 缺少設定值 K 或暫存器 D',
          inst.rungIndex,
        );
      }
      return base;
    }

    case 'CNT': {
      if (inst.operand === undefined || inst.preset === undefined) {
        throw new InvalidAddressError(
          inst.operand ?? '',
          '指令 CNT 缺少元件或設定值 K',
          inst.rungIndex,
        );
      }
      base.target = assertWritableCoilOperand(inst.operand, ['C'], 'CNT', inst.rungIndex);
      base.preset = assertValidPreset(inst.preset, 'CNT', inst.rungIndex, base.target.value);
      return base;
    }

    case 'ZRST': {
      if (inst.operand === undefined || inst.endOperand === undefined) {
        throw new InvalidAddressError(
          inst.operand ?? '',
          '指令 ZRST 缺少起始或結束元件',
          inst.rungIndex,
        );
      }
      base.zrstTargets = expandZrstRange(inst.operand, inst.endOperand, inst.rungIndex);
      return base;
    }

    case 'CMP': {
      if (inst.s1 === undefined || inst.s2 === undefined || inst.operand === undefined) {
        throw new InvalidAddressError(
          inst.operand ?? '',
          '指令 CMP 缺少來源或目標操作數（格式：CMP S1 S2 D）',
          inst.rungIndex,
        );
      }
      base.cmpS1 = assertCmpSourceOperand(inst.s1, inst.rungIndex);
      base.cmpS2 = assertCmpSourceOperand(inst.s2, inst.rungIndex);
      base.cmpDests = expandCmpDestinations(inst.operand, inst.rungIndex);
      return base;
    }

    case 'MOV':
    case 'MOVP':
    case 'DMOV':
    case 'DMOVP': {
      if (inst.s1 === undefined || inst.operand === undefined) {
        throw new InvalidAddressError('', `指令 ${inst.op} 缺少來源或目標操作數`, inst.rungIndex);
      }
      const is32 = inst.op.startsWith('D');
      base.is32Bit = is32;
      base.cmpS1 = assertWordSourceOperand(inst.s1, is32, inst.op, inst.rungIndex);
      base.target = assertWordDestOperand(inst.operand, is32 ? 2 : 1, inst.op, inst.rungIndex);
      return base;
    }

    case 'ADD':
    case 'ADDP':
    case 'DADD':
    case 'DADDP':
    case 'SUB':
    case 'SUBP':
    case 'DSUB':
    case 'DSUBP':
    case 'MUL':
    case 'MULP':
    case 'DMUL':
    case 'DMULP':
    case 'DIV':
    case 'DIVP':
    case 'DDIV':
    case 'DDIVP': {
      if (inst.s1 === undefined || inst.s2 === undefined || inst.operand === undefined) {
        throw new InvalidAddressError('', `指令 ${inst.op} 缺少來源或目標操作數`, inst.rungIndex);
      }
      const is32 =
        inst.op.startsWith('DA') ||
        inst.op.startsWith('DS') ||
        inst.op.startsWith('DM') ||
        inst.op.startsWith('DD');
      const isMulDiv = inst.op.includes('MUL') || inst.op.includes('DIV');
      const wordsNeeded: 1 | 2 | 4 = isMulDiv ? (is32 ? 4 : 2) : is32 ? 2 : 1;
      base.is32Bit = is32;
      base.cmpS1 = assertWordSourceOperand(inst.s1, is32, inst.op, inst.rungIndex);
      base.cmpS2 = assertWordSourceOperand(inst.s2, is32, inst.op, inst.rungIndex);
      base.target = assertWordDestOperand(inst.operand, wordsNeeded, inst.op, inst.rungIndex);
      return base;
    }

    case 'INC':
    case 'INCP':
    case 'DINC':
    case 'DINCP':
    case 'DEC':
    case 'DECP':
    case 'DDEC':
    case 'DDECP': {
      if (inst.operand === undefined) {
        throw new InvalidAddressError('', `指令 ${inst.op} 缺少目標操作數`, inst.rungIndex);
      }
      const is32 = inst.op.startsWith('DI') || inst.op.startsWith('DD');
      base.is32Bit = is32;
      base.target = assertWordDestOperand(inst.operand, is32 ? 2 : 1, inst.op, inst.rungIndex);
      return base;
    }

    case 'DDRVI':
    case 'DDRVA': {
      if (
        inst.s1 === undefined ||
        inst.s2 === undefined ||
        inst.operand === undefined ||
        inst.dirOperand === undefined
      ) {
        throw new InvalidAddressError(
          '',
          `指令 ${inst.op} 缺少脈波數、頻率、脈波輸出或方向輸出`,
          inst.rungIndex,
        );
      }
      base.is32Bit = true;
      base.cmpS1 = assertWordSourceOperand(inst.s1, true, inst.op, inst.rungIndex);
      base.cmpS2 = assertWordSourceOperand(inst.s2, true, inst.op, inst.rungIndex);
      const { axis, device } = resolvePositioningAxis(inst.operand, inst.op, inst.rungIndex);
      base.posAxis = axis;
      base.target = device;
      base.dirTarget = assertWritableCoilOperand(inst.dirOperand, ['Y'], inst.op, inst.rungIndex);
      return base;
    }

    case 'DZRN': {
      if (
        inst.s1 === undefined ||
        inst.s2 === undefined ||
        inst.operand === undefined ||
        inst.dirOperand === undefined
      ) {
        throw new InvalidAddressError(
          '',
          '指令 DZRN 缺少復歸速度、爬行速度、原點 DOG 輸入或脈波輸出',
          inst.rungIndex,
        );
      }
      base.is32Bit = true;
      base.cmpS1 = assertWordSourceOperand(inst.s1, true, 'DZRN', inst.rungIndex);
      base.cmpS2 = assertWordSourceOperand(inst.s2, true, 'DZRN', inst.rungIndex);
      base.dirTarget = assertReadableBitOperand(inst.dirOperand, inst.rungIndex);
      const { axis, device } = resolvePositioningAxis(inst.operand, 'DZRN', inst.rungIndex);
      base.posAxis = axis;
      base.target = device;
      return base;
    }

    case 'ANB':
    case 'ORB':
    case 'MPS':
    case 'MRD':
    case 'MPP':
    case 'INV':
    case 'RET':
    case 'END':
      return base;

    default:
      return base;
  }
}

/**
 * 確定性三菱 FX 堆疊式 PLC 虛擬機（支援雙環境 Node.js / Browser、STL/RET 步進、
 * 16/32 位元二補數四則運算、C253 高速計數器與雙軸 DDRVI/DDRVA/DZRN 脈波定位）。
 * 嚴格遵守三階段掃描週期，外部注入 dtMs（禁止任何系統時鐘依賴）。
 */
export class PlcVM {
  private readonly program: CompiledVmInstruction[];
  private readonly stlBlocks: Map<number, StlBlockOwned>;
  private readonly hasStlBlocks: boolean;
  private readonly evalStack: boolean[] = [];
  private prevStlActive: Set<number>;
  private mem: PlcMemory;
  private axes: Record<1 | 2, PositioningAxisRuntime>;
  private coldStartPending = true;
  private powered = true;

  constructor(instructions: ReadonlyArray<PlcInstruction>) {
    this.program = instructions.map(validateAndPrepareInstruction);
    this.stlBlocks = this.indexStlBlocks();
    this.hasStlBlocks = this.stlBlocks.size > 0;
    this.prevStlActive = new Set<number>();
    this.mem = createInitialMemory();
    this.axes = { 1: createAxisRuntime(1), 2: createAxisRuntime(2) };
    this.coldStartPending = true;
    this.powered = true;
    this.seedProgramOutputs();
  }

  public reset(): void {
    this.prevStlActive = new Set<number>();
    this.mem = createInitialMemory();
    this.axes = { 1: createAxisRuntime(1), 2: createAxisRuntime(2) };
    this.coldStartPending = true;
    this.powered = true;
    this.seedProgramOutputs();
  }

  public isPowered(): boolean {
    return this.powered;
  }

  /**
   * Phase 4.1：HMI 通訊寫入內部輔助繼電器（嚴格僅限一般 M0–M499，禁止寫入實體 X/Y 或特殊繼電器 M8000+）。
   */
  public writeHmiBit(addr: string, value: boolean): void {
    const parsed = parseDeviceAddress(addr.trim().toUpperCase());
    if (parsed === null || parsed.family !== 'M' || parsed.isSpecial) {
      throw new InvalidAddressError(
        addr,
        `HMI 僅允許寫入一般內部輔助繼電器 M0–M499，禁止寫入：${addr}`,
      );
    }
    this.mem.M[parsed.value] = value;
  }

  /**
   * Phase 5.1：HMI 數值輸入寫入資料暫存器（嚴格僅限一般暫存器 D0–D599，禁止寫入 D8340/D8350 等系統暫存器）。
   */
  public writeHmiRegister(addr: string, value: number, is32Bit = false): void {
    const parsed = parseDeviceAddress(addr.trim().toUpperCase());
    if (parsed === null || parsed.family !== 'D' || parsed.isSpecial) {
      throw new InvalidAddressError(
        addr,
        `HMI 僅允許寫入一般資料暫存器 D0–D${MAX_D_GENERAL}，禁止寫入：${addr}`,
      );
    }
    if (is32Bit) {
      if (parsed.value + 1 > MAX_D_GENERAL) {
        throw new InvalidAddressError(
          addr,
          `HMI 32 位元暫存器 ${parsed.normalized} 超出 D${MAX_D_GENERAL} 上限`,
        );
      }
      this.writeInt32D(parsed.value, value);
    } else {
      this.mem.D[parsed.value] = toInt16(value);
    }
  }

  /**
   * 寫入資料暫存器（支援 D0–D599，以及 D8340/D8350 系統位置初始化；嚴守二補數規則）。
   */
  public writeDataRegister(index: number, value: number, is32Bit = false): void {
    const isGeneral = Number.isInteger(index) && index >= 0 && index <= MAX_D_GENERAL;
    const isSpecialAxis = index === 8340 || index === 8350;
    if (!isGeneral && !isSpecialAxis) {
      throw new InvalidAddressError(`D${index}`, `無效的資料暫存器位址：D${index}`);
    }
    if (is32Bit || isSpecialAxis) {
      if (isGeneral && index + 1 > MAX_D_GENERAL) {
        throw new InvalidAddressError(`D${index}`, `32 位元暫存器 D${index} 超出範圍`);
      }
      this.writeInt32D(index, value);
    } else {
      this.mem.D[index] = toInt16(value);
    }
  }

  /**
   * 讀取資料暫存器（16-bit 或 32-bit 有號二補數）。
   */
  public readDataRegister(index: number, is32Bit = false): number {
    if (is32Bit) {
      return this.readInt32D(index);
    }
    return toInt16(this.mem.D[index] ?? 0);
  }

  /**
   * Phase 5.1：饋入 2 相高速計數器（C253）有號格數脈波（由電子手搖輪 MPG 驅動）。
   * 僅於 PLC 受電且 C253 線圈為驅動狀態（prevIn === true）時計數。
   */
  public feedHscTicks(counterIndex: number, signedDelta: number): void {
    if (!this.powered || !HSC_COUNTERS.has(counterIndex)) return;
    if (!Number.isFinite(signedDelta) || signedDelta === 0) return;
    const counter = this.mem.C[counterIndex];
    if (counter === undefined || !counter.prevIn) return;
    counter.acc = toInt32(counter.acc + Math.trunc(signedDelta));
    counter.done = counter.acc >= counter.preset;
  }

  /**
   * Phase 5.1：取得軸一／軸二最近一掃描週期之定位脈波遙測資料（供物理滑台與黑箱評分使用）。
   */
  public getAxisTelemetry(axis: 1 | 2): PositioningAxisTelemetry {
    const st = this.axes[axis];
    const posReg = axis === 1 ? 8340 : 8350;
    return {
      axis,
      mode: st.mode,
      busy: st.busy,
      pulsesDelta: st.pulsesDeltaThisScan,
      currentPulses: this.readInt32D(posReg),
      freqHz: st.freqHz,
      direction: st.direction,
      dzrnCreeping: st.mode === 'DZRN' && st.dzrnPhase === 'CREEP_OFF_DOG',
    };
  }

  /**
   * Phase 3.5：NFB 斷電（或失去 PLC AC 供電）語意。
   */
  public powerOff(dtMs = 0): Record<string, boolean> {
    this.powered = false;
    this.mem.powered = false;
    this.mem.X = {};
    for (const key of Object.keys(this.mem.Y)) {
      this.mem.Y[key] = false;
    }
    this.mem.M[8000] = false;
    this.mem.M[8002] = false;
    this.mem.M[8011] = false;
    this.mem.M[8012] = false;
    this.mem.M[8013] = false;
    this.mem.M[8014] = false;
    this.mem.M[8029] = false;
    this.mem.M[8340] = false;
    this.mem.M[8350] = false;
    for (const axisId of [1, 2] as const) {
      this.stopAxis(axisId, false);
      this.axes[axisId].pulsesDeltaThisScan = 0;
    }
    for (const timer of Object.values(this.mem.T)) {
      timer.en = false;
    }
    if (Number.isFinite(dtMs) && dtMs > 0) {
      this.mem.elapsedMs += dtMs;
    }
    return { ...this.mem.Y };
  }

  /**
   * Phase 3.5 / 5.1：NFB OFF → ON 真實停電冷重啟語意：
   * - 清除 X、Y、一般 M、S、通用 T、C（含 C253）、D、Z 與軸定位狀態機；
   * - 保留積算計時器 T246–T255 累計值；
   * - 重新武裝開機脈波 M8002。
   */
  public powerCycle(): void {
    const preservedTimers: Record<number, TimerState> = {};
    for (const [key, tState] of Object.entries(this.mem.T)) {
      const idx = Number(key);
      if (getTimerSpec(idx).retentive) {
        preservedTimers[idx] = {
          en: false,
          accMs: tState.accMs,
          presetMs: tState.presetMs,
          done: tState.done,
        };
      }
    }

    const prevElapsedMs = this.mem.elapsedMs;
    const prevScanCount = this.mem.scanCount;

    this.prevStlActive = new Set<number>();
    this.mem = createInitialMemory();
    this.mem.T = preservedTimers;
    this.mem.elapsedMs = prevElapsedMs;
    this.mem.scanCount = prevScanCount;
    this.mem.powered = true;
    this.axes = { 1: createAxisRuntime(1), 2: createAxisRuntime(2) };
    this.powered = true;
    this.coldStartPending = true;
    this.seedProgramOutputs();
  }

  private indexStlBlocks(): Map<number, StlBlockOwned> {
    const map = new Map<number, StlBlockOwned>();
    let curStl: number | null = null;

    for (const inst of this.program) {
      if (inst.op === 'STL' && inst.target !== undefined) {
        curStl = inst.target.value;
        if (!map.has(curStl)) {
          map.set(curStl, {
            outTargets: [],
            timerIndices: [],
            pulseSteps: [],
            edgeResetSteps: [],
          });
        }
        continue;
      }
      if (inst.op === 'RET' || inst.op === 'END') {
        curStl = null;
        continue;
      }
      if (curStl === null) continue;

      const owned = map.get(curStl)!;
      if (inst.op === 'OUT' && inst.target !== undefined && inst.target.family !== 'S') {
        owned.outTargets.push({
          dev: inst.target,
          bitKey: inst.targetBitKey ?? deviceBitKey(inst.target),
        });
      } else if (inst.op === 'TMR' && inst.target !== undefined) {
        if (
          !getTimerSpec(inst.target.value).retentive &&
          !owned.timerIndices.includes(inst.target.value)
        ) {
          owned.timerIndices.push(inst.target.value);
        }
      } else if ((inst.op === 'PLS' || inst.op === 'PLF') && inst.target !== undefined) {
        owned.pulseSteps.push({
          step: inst.step,
          target: inst.target,
          bitKey: inst.targetBitKey ?? deviceBitKey(inst.target),
        });
      } else if (
        inst.op === 'LDP' ||
        inst.op === 'LDF' ||
        inst.op === 'ANDP' ||
        inst.op === 'ANDF' ||
        inst.op === 'ORP' ||
        inst.op === 'ORF' ||
        inst.op === 'ALTP' ||
        inst.op.endsWith('P')
      ) {
        owned.edgeResetSteps.push(inst.step);
      }
    }

    return map;
  }

  private seedProgramOutputs(): void {
    for (const inst of this.program) {
      if (inst.target?.family === 'Y') {
        if (
          inst.op === 'OUT' ||
          inst.op === 'SET' ||
          inst.op === 'RST' ||
          inst.op === 'PLS' ||
          inst.op === 'PLF' ||
          inst.op === 'ALTP' ||
          inst.op === 'DDRVI' ||
          inst.op === 'DDRVA' ||
          inst.op === 'DZRN'
        ) {
          this.mem.Y[inst.target.normalized] = false;
        }
      }
      if (inst.dirTarget?.family === 'Y') {
        this.mem.Y[inst.dirTarget.normalized] = false;
      }
      if (inst.op === 'ZRST' && inst.zrstTargets !== undefined) {
        for (const dev of inst.zrstTargets) {
          if (dev.family === 'Y') {
            this.mem.Y[dev.normalized] = false;
          }
        }
      }
      if (inst.op === 'CMP' && inst.cmpDests !== undefined) {
        for (const dev of inst.cmpDests) {
          if (dev.family === 'Y') {
            this.mem.Y[dev.normalized] = false;
          }
        }
      }
    }
  }

  public getMemorySnapshot(): PlcMemory {
    const timers: Record<number, TimerState> = {};
    for (const [k, v] of Object.entries(this.mem.T)) {
      timers[Number(k)] = { ...v };
    }
    const counters: Record<number, CounterState> = {};
    for (const [k, v] of Object.entries(this.mem.C)) {
      counters[Number(k)] = { ...v };
    }
    return {
      X: { ...this.mem.X },
      Y: { ...this.mem.Y },
      M: { ...this.mem.M },
      S: { ...this.mem.S },
      T: timers,
      C: counters,
      D: { ...this.mem.D },
      Z: { ...(this.mem.Z ?? {}) },
      edgePrev: { ...this.mem.edgePrev },
      elapsedMs: this.mem.elapsedMs,
      scanCount: this.mem.scanCount,
      powered: this.powered,
    };
  }

  private readInt16D(index: number): number {
    return toInt16(this.mem.D[index] ?? 0);
  }

  private readInt32D(index: number): number {
    const low = (this.mem.D[index] ?? 0) & 0xffff;
    const high = (this.mem.D[index + 1] ?? 0) & 0xffff;
    return (low | (high << 16)) | 0;
  }

  private writeInt16D(index: number, value: number): void {
    this.mem.D[index] = toInt16(value);
  }

  private writeInt32D(index: number, value: number): void {
    const i32 = toInt32(value);
    this.mem.D[index] = toInt16(i32 & 0xffff);
    this.mem.D[index + 1] = toInt16((i32 >>> 16) & 0xffff);
  }

  private readWordSource(src: ParsedCmpSource, is32Bit: boolean): number {
    if (src.kind === 'CONST') {
      return is32Bit ? toInt32(src.value) : toInt16(src.value);
    }
    const dev = src.device;
    switch (dev.family) {
      case 'C': {
        const acc = this.mem.C[dev.value]?.acc ?? 0;
        return is32Bit || HSC_COUNTERS.has(dev.value) ? toInt32(acc) : toInt16(acc);
      }
      case 'T': {
        const t = this.mem.T[dev.value];
        if (t === undefined) return 0;
        const ticks = Math.floor(t.accMs / getTimerSpec(dev.value).unitMs);
        return is32Bit ? toInt32(ticks) : toInt16(ticks);
      }
      case 'D':
        return is32Bit ? this.readInt32D(dev.value) : this.readInt16D(dev.value);
      case 'Z':
        return toInt16(this.mem.Z?.[dev.value] ?? 0);
      default:
        return 0;
    }
  }

  private writeWordDest(dev: ParsedDevice, value: number, is32Bit: boolean): void {
    if (dev.family === 'Z') {
      if (this.mem.Z === undefined) this.mem.Z = {};
      this.mem.Z[dev.value] = toInt16(value);
      return;
    }
    if (dev.family === 'D') {
      if (is32Bit) {
        this.writeInt32D(dev.value, value);
      } else {
        this.writeInt16D(dev.value, value);
      }
      return;
    }
    throw new VmRuntimeError(`不允許數值寫入軟元件 ${dev.normalized}`);
  }

  private readBit(dev: ParsedDevice): boolean {
    switch (dev.family) {
      case 'X':
        return this.mem.X[dev.normalized] ?? false;
      case 'Y':
        return this.mem.Y[dev.normalized] ?? false;
      case 'M':
        return this.mem.M[dev.value] ?? false;
      case 'S':
        return this.mem.S[dev.value] ?? false;
      case 'T':
        return this.mem.T[dev.value]?.done ?? false;
      case 'C':
        return this.mem.C[dev.value]?.done ?? false;
      case 'D':
      case 'Z':
        return false;
    }
  }

  private writeBit(dev: ParsedDevice, value: boolean): void {
    switch (dev.family) {
      case 'Y':
        this.mem.Y[dev.normalized] = value;
        return;
      case 'M':
        this.mem.M[dev.value] = value;
        return;
      case 'S':
        this.mem.S[dev.value] = value;
        return;
      default:
        throw new VmRuntimeError(`不允許位元寫入軟元件 ${dev.normalized}`);
    }
  }

  private resetDevice(dev: ParsedDevice): void {
    switch (dev.family) {
      case 'Y':
        this.mem.Y[dev.normalized] = false;
        return;
      case 'M':
        this.mem.M[dev.value] = false;
        return;
      case 'S':
        this.mem.S[dev.value] = false;
        return;
      case 'T': {
        const existing = this.mem.T[dev.value];
        this.mem.T[dev.value] = {
          en: false,
          accMs: 0,
          presetMs: existing?.presetMs ?? 0,
          done: false,
        };
        return;
      }
      case 'C': {
        const existing = this.mem.C[dev.value];
        this.mem.C[dev.value] = {
          prevIn: existing?.prevIn ?? false,
          acc: 0,
          preset: existing?.preset ?? 0,
          done: false,
        };
        return;
      }
      case 'D':
        if (dev.value === 8340 || dev.value === 8350) {
          this.writeInt32D(dev.value, 0);
        } else {
          this.mem.D[dev.value] = 0;
        }
        return;
      case 'Z':
        if (this.mem.Z === undefined) this.mem.Z = {};
        this.mem.Z[dev.value] = 0;
        return;
      case 'X':
        throw new VmRuntimeError(`不允許復位輸入元件 ${dev.normalized}`);
    }
  }

  private getOrCreateTimer(index: number, presetMs: number): TimerState {
    let state = this.mem.T[index];
    if (state === undefined) {
      state = { en: false, accMs: 0, presetMs, done: false };
      this.mem.T[index] = state;
    } else {
      state.presetMs = presetMs;
    }
    return state;
  }

  private getOrCreateCounter(index: number, preset: number): CounterState {
    let state = this.mem.C[index];
    if (state === undefined) {
      state = { prevIn: false, acc: 0, preset, done: false };
      this.mem.C[index] = state;
    } else {
      state.preset = preset;
    }
    return state;
  }

  private popStack(stack: boolean[], inst: CompiledVmInstruction): boolean {
    const val = stack.pop();
    if (val === undefined) {
      throw new VmRuntimeError(
        `指令 ${inst.op} 發生堆疊下溢（Stack Underflow）`,
        inst.step,
        inst.rungIndex,
      );
    }
    return val;
  }

  private peekStack(stack: boolean[], inst: CompiledVmInstruction): boolean {
    const val = stack[stack.length - 1];
    if (val === undefined) {
      throw new VmRuntimeError(
        `指令 ${inst.op} 讀取空運算堆疊`,
        inst.step,
        inst.rungIndex,
      );
    }
    return val;
  }

  private stopAxis(axisId: 1 | 2, keepLatch: boolean): void {
    const st = this.axes[axisId];
    const busyBit = axisId === 1 ? 8340 : 8350;
    const pulseY = axisId === 1 ? 'Y0' : 'Y1';
    st.busy = false;
    st.mode = 'IDLE';
    st.freqHz = 0;
    st.direction = 0;
    st.pulseFrac = 0;
    st.activeStep = null;
    if (!keepLatch) {
      st.completeLatchedStep = null;
      if (st.ownsM8029) {
        this.mem.M[8029] = false;
        st.ownsM8029 = false;
      }
    }
    this.mem.M[busyBit] = false;
    if (this.mem.Y[pulseY] !== undefined) {
      this.mem.Y[pulseY] = false;
    }
  }

  private executePositioning(
    inst: CompiledVmInstruction,
    driven: boolean,
    dtMs: number,
    drivenPosSteps: Set<number>,
  ): void {
    const axisId = inst.posAxis!;
    const st = this.axes[axisId];
    const busyBit = axisId === 1 ? 8340 : 8350;
    const fwdLimBit = axisId === 1 ? 8343 : 8353;
    const revLimBit = axisId === 1 ? 8344 : 8354;
    const stopBit = axisId === 1 ? 8349 : 8359;
    const posReg = axisId === 1 ? 8340 : 8350;
    const pulseY = axisId === 1 ? 'Y0' : 'Y1';
    const dirY = inst.op === 'DZRN' ? (axisId === 1 ? 'Y4' : 'Y5') : inst.dirTarget!.normalized;

    if (!driven) {
      if (st.activeStep === inst.step) {
        this.stopAxis(axisId, false);
      } else if (st.completeLatchedStep === inst.step) {
        st.completeLatchedStep = null;
        if (st.ownsM8029) {
          this.mem.M[8029] = false;
          st.ownsM8029 = false;
        }
      }
      return;
    }

    drivenPosSteps.add(inst.step);

    // 若本指令已完成且驅動條件尚未轉 OFF，保持完成鎖定不重複啟動
    if (st.completeLatchedStep === inst.step) {
      return;
    }

    // 同一軸已有其他定位指令正在輸出脈波時不搶佔（對齊 FX3U 單軸互斥）
    if (st.busy && st.activeStep !== null && st.activeStep !== inst.step) {
      return;
    }

    const fwdLimit = this.mem.M[fwdLimBit] === true;
    const revLimit = this.mem.M[revLimBit] === true;
    const stopCmd = this.mem.M[stopBit] === true;

    const curPos = this.readInt32D(posReg);

    // 啟動初始化（上升沿）
    if (st.activeStep !== inst.step) {
      st.completeLatchedStep = null;
      this.mem.M[8029] = false;
      this.axes[1].ownsM8029 = false;
      this.axes[2].ownsM8029 = false;

      if (inst.op === 'DZRN') {
        const highHz = Math.min(
          MAX_PULSE_FREQ_HZ,
          Math.max(0, this.readWordSource(inst.cmpS1!, true)),
        );
        const creepHz = Math.min(
          MAX_PULSE_FREQ_HZ,
          Math.max(0, this.readWordSource(inst.cmpS2!, true)),
        );
        if (highHz <= 0 || creepHz <= 0 || stopCmd || revLimit) {
          st.completeLatchedStep = inst.step;
          return;
        }
        const dogNow = this.readBit(inst.dirTarget!);
        st.activeStep = inst.step;
        st.mode = 'DZRN';
        st.busy = true;
        st.direction = -1;
        st.dzrnPhase = dogNow ? 'CREEP_OFF_DOG' : 'SEEK_DOG';
        st.freqHz = dogNow ? creepHz : highHz;
        st.pulseFrac = 0;
        this.mem.M[busyBit] = true;
      } else {
        const rawS1 = this.readWordSource(inst.cmpS1!, true);
        const rawHz = Math.min(
          MAX_PULSE_FREQ_HZ,
          Math.max(0, this.readWordSource(inst.cmpS2!, true)),
        );
        const target = inst.op === 'DDRVI' ? toInt32(curPos + rawS1) : toInt32(rawS1);
        const diff = target - curPos;
        if (diff === 0) {
          // 目標即當前位置：當掃描立即完成並發 M8029
          st.activeStep = null;
          st.busy = false;
          st.mode = 'IDLE';
          st.freqHz = 0;
          st.direction = 0;
          st.completeLatchedStep = inst.step;
          st.ownsM8029 = true;
          this.mem.M[busyBit] = false;
          this.mem.M[8029] = true;
          return;
        }
        const dir: 1 | -1 = diff > 0 ? 1 : -1;
        if (rawHz <= 0 || stopCmd || (dir === 1 && fwdLimit) || (dir === -1 && revLimit)) {
          st.completeLatchedStep = inst.step;
          return;
        }
        st.activeStep = inst.step;
        st.mode = inst.op === 'DDRVI' ? 'DDRVI' : 'DDRVA';
        st.busy = true;
        st.targetPulses = target;
        st.freqHz = rawHz;
        st.direction = dir;
        st.pulseFrac = 0;
        this.mem.M[busyBit] = true;
      }
    }

    // 執行中檢查停止與極限保護
    if (
      stopCmd ||
      (st.direction === 1 && fwdLimit) ||
      (st.direction === -1 && revLimit)
    ) {
      st.completeLatchedStep = inst.step;
      this.stopAxis(axisId, true);
      return;
    }

    if (st.mode === 'DZRN') {
      const highHz = Math.min(
        MAX_PULSE_FREQ_HZ,
        Math.max(1, this.readWordSource(inst.cmpS1!, true)),
      );
      const creepHz = Math.min(
        MAX_PULSE_FREQ_HZ,
        Math.max(1, this.readWordSource(inst.cmpS2!, true)),
      );
      const dogNow = this.readBit(inst.dirTarget!);

      if (st.dzrnPhase === 'SEEK_DOG') {
        if (dogNow) {
          st.dzrnPhase = 'CREEP_OFF_DOG';
          st.freqHz = creepHz;
        } else {
          st.freqHz = highHz;
        }
      } else if (st.dzrnPhase === 'CREEP_OFF_DOG') {
        if (!dogNow) {
          // 偵測 DOG 下降沿：立即停止、歸零 D8340/D8350 並發 M8029
          this.writeInt32D(posReg, 0);
          st.pulsesDeltaThisScan = 0;
          st.completeLatchedStep = inst.step;
          st.ownsM8029 = true;
          this.stopAxis(axisId, true);
          this.mem.M[8029] = true;
          return;
        }
        st.freqHz = creepHz;
      }

      const rawPulses = (st.freqHz * dtMs) / 1000 + st.pulseFrac;
      const emit = Math.floor(rawPulses);
      st.pulseFrac = rawPulses - emit;
      const signedDelta = -emit;
      if (signedDelta !== 0) {
        this.writeInt32D(posReg, toInt32(curPos + signedDelta));
      }
      st.pulsesDeltaThisScan = signedDelta;
      this.mem.M[busyBit] = true;
      this.mem.Y[pulseY] = emit > 0;
      this.mem.Y[dirY] = false; // 逆轉（往左）
      return;
    }

    // DDRVI / DDRVA 推進
    const remaining = st.targetPulses - curPos;
    if (remaining === 0) {
      st.pulsesDeltaThisScan = 0;
      st.completeLatchedStep = inst.step;
      st.ownsM8029 = true;
      this.stopAxis(axisId, true);
      this.mem.M[8029] = true;
      return;
    }

    const dir: 1 | -1 = remaining > 0 ? 1 : -1;
    st.direction = dir;
    const rawPulses = (st.freqHz * dtMs) / 1000 + st.pulseFrac;
    const maxStep = Math.floor(rawPulses);
    st.pulseFrac = rawPulses - maxStep;
    const absRem = Math.abs(remaining);
    const emit = Math.min(absRem, maxStep);
    const signedDelta = dir * emit;
    const nextPos = toInt32(curPos + signedDelta);
    this.writeInt32D(posReg, nextPos);
    st.pulsesDeltaThisScan = signedDelta;
    this.mem.Y[pulseY] = emit > 0;
    this.mem.Y[dirY] = dir > 0;

    if (nextPos === st.targetPulses) {
      st.completeLatchedStep = inst.step;
      st.ownsM8029 = true;
      // 保留本掃描 pulsesDeltaThisScan 供物理滑台走到終點，並於同掃描點亮 M8029
      st.busy = false;
      st.mode = 'IDLE';
      st.freqHz = 0;
      st.direction = 0;
      st.pulseFrac = 0;
      st.activeStep = null;
      this.mem.M[busyBit] = false;
      this.mem.M[8029] = true;
    } else {
      this.mem.M[busyBit] = true;
    }
  }

  /**
   * 執行單次嚴格三階段 PLC 掃描週期。
   */
  public step(
    inputs: Record<string, boolean>,
    dtMs: number,
  ): Record<string, boolean> {
    if (!Number.isFinite(dtMs) || dtMs < 0) {
      throw new VmRuntimeError(`無效的時間步長 dtMs：${String(dtMs)}`);
    }

    // === 階段 1：輸入取樣與系統特殊繼電器更新 ===
    const nextX: Record<string, boolean> = {};
    for (const rawKey in inputs) {
      const normalized = normalizeInputX(rawKey);
      if (normalized === null) {
        throw new InvalidAddressError(
          rawKey,
          `vm.step 輸入包含無效的八進位輸入位址：${rawKey}（合法範圍 X0~X37，禁止 8/9）`,
        );
      }
      nextX[normalized] = Boolean(inputs[rawKey]);
    }
    this.mem.X = nextX;

    if (this.mem.scanCount > 0) {
      this.mem.elapsedMs += dtMs;
    }

    const elapsedMs = this.mem.elapsedMs;
    const memM = this.mem.M;
    this.powered = true;
    this.mem.powered = true;
    memM[8000] = true;
    memM[8002] = this.coldStartPending;
    this.coldStartPending = false;
    memM[8011] = Math.floor(elapsedMs / 5) % 2 === 0;
    memM[8012] = Math.floor(elapsedMs / 50) % 2 === 0;
    memM[8013] = Math.floor(elapsedMs / 500) % 2 === 0;
    memM[8014] = Math.floor(elapsedMs / 30000) % 2 === 0;

    this.axes[1].pulsesDeltaThisScan = 0;
    this.axes[2].pulsesDeltaThisScan = 0;
    const drivenPosSteps = new Set<number>();

    // === 階段 2：指令執行 ===
    const stack = this.evalStack;
    stack.length = 0;
    let activeRungIndex = -1;
    let activeStl: number | null = null;
    let stlZoneActive = true;

    const hasStlBlocks = this.hasStlBlocks;
    let pendingStlReset: Set<number> | null = null;
    let enteredActiveStlThisScan: Set<number> | null = null;
    let mainBusOutWritten: Set<string> | null = null;
    let mainBusTimersDriven: Set<number> | null = null;
    let stlOutWritten: Map<number, Set<string>> | null = null;
    let stlTimersDriven: Map<number, Set<number>> | null = null;

    if (hasStlBlocks) {
      pendingStlReset = new Set<number>();
      enteredActiveStlThisScan = new Set<number>();
      mainBusOutWritten = new Set<string>();
      mainBusTimersDriven = new Set<number>();
      stlOutWritten = new Map<number, Set<string>>();
      stlTimersDriven = new Map<number, Set<number>>();
    }

    const program = this.program;
    const progLen = program.length;
    for (let i = 0; i < progLen; i += 1) {
      const inst = program[i]!;
      const op = inst.op;

      if (op === 'END') {
        if (activeStl !== null && pendingStlReset !== null && pendingStlReset.has(activeStl)) {
          this.mem.S[activeStl] = false;
          pendingStlReset.delete(activeStl);
        }
        stack.length = 0;
        activeStl = null;
        stlZoneActive = true;
        break;
      }

      if (op === 'STL') {
        if (activeStl !== null && pendingStlReset !== null && pendingStlReset.has(activeStl)) {
          this.mem.S[activeStl] = false;
          pendingStlReset.delete(activeStl);
        }
        stack.length = 0;
        activeRungIndex = inst.rungIndex;
        activeStl = inst.target!.value;
        stlZoneActive = this.mem.S[activeStl] === true;
        if (stlZoneActive && enteredActiveStlThisScan !== null) {
          enteredActiveStlThisScan.add(activeStl);
        }
        continue;
      }

      if (op === 'RET') {
        if (activeStl !== null && pendingStlReset !== null && pendingStlReset.has(activeStl)) {
          this.mem.S[activeStl] = false;
          pendingStlReset.delete(activeStl);
        }
        stack.length = 0;
        activeRungIndex = inst.rungIndex;
        activeStl = null;
        stlZoneActive = true;
        continue;
      }

      if (activeStl !== null && !stlZoneActive) {
        continue;
      }

      if (activeRungIndex !== -1 && inst.rungIndex !== activeRungIndex) {
        stack.length = 0;
      }
      activeRungIndex = inst.rungIndex;

      if (isContactCmpOp(op)) {
        const is32 = inst.is32Bit === true;
        const v1 = this.readWordSource(inst.cmpS1!, is32);
        const v2 = this.readWordSource(inst.cmpS2!, is32);
        const suffix = op.slice(op.indexOf('_') + 1);
        const cmpRes =
          suffix === 'EQ'
            ? v1 === v2
            : suffix === 'NE'
              ? v1 !== v2
              : suffix === 'GT'
                ? v1 > v2
                : suffix === 'GE'
                  ? v1 >= v2
                  : suffix === 'LT'
                    ? v1 < v2
                    : v1 <= v2;
        if (op.startsWith('LD_')) {
          stack.push(cmpRes);
        } else if (op.startsWith('AND_')) {
          const a = this.popStack(stack, inst);
          stack.push(a && cmpRes);
        } else {
          const a = this.popStack(stack, inst);
          stack.push(a || cmpRes);
        }
        continue;
      }

      switch (op) {
        case 'LD': {
          stack.push(this.readBit(inst.target!));
          break;
        }
        case 'LDI': {
          stack.push(!this.readBit(inst.target!));
          break;
        }
        case 'AND': {
          const a = this.popStack(stack, inst);
          stack.push(a && this.readBit(inst.target!));
          break;
        }
        case 'ANI': {
          const a = this.popStack(stack, inst);
          stack.push(a && !this.readBit(inst.target!));
          break;
        }
        case 'OR': {
          const a = this.popStack(stack, inst);
          stack.push(a || this.readBit(inst.target!));
          break;
        }
        case 'ORI': {
          const a = this.popStack(stack, inst);
          stack.push(a || !this.readBit(inst.target!));
          break;
        }
        case 'LDP':
        case 'LDF': {
          const val = this.readBit(inst.target!);
          const prev = this.mem.edgePrev[inst.step] ?? false;
          const edge = op === 'LDP' ? !prev && val : prev && !val;
          this.mem.edgePrev[inst.step] = val;
          stack.push(edge);
          break;
        }
        case 'ANDP':
        case 'ANDF': {
          const val = this.readBit(inst.target!);
          const prev = this.mem.edgePrev[inst.step] ?? false;
          const edge = op === 'ANDP' ? !prev && val : prev && !val;
          this.mem.edgePrev[inst.step] = val;
          const a = this.popStack(stack, inst);
          stack.push(a && edge);
          break;
        }
        case 'ORP':
        case 'ORF': {
          const val = this.readBit(inst.target!);
          const prev = this.mem.edgePrev[inst.step] ?? false;
          const edge = op === 'ORP' ? !prev && val : prev && !val;
          this.mem.edgePrev[inst.step] = val;
          const a = this.popStack(stack, inst);
          stack.push(a || edge);
          break;
        }
        case 'ANB': {
          const b = this.popStack(stack, inst);
          const a = this.popStack(stack, inst);
          stack.push(a && b);
          break;
        }
        case 'ORB': {
          const b = this.popStack(stack, inst);
          const a = this.popStack(stack, inst);
          stack.push(a || b);
          break;
        }
        case 'INV': {
          const top = this.peekStack(stack, inst);
          stack[stack.length - 1] = !top;
          break;
        }
        case 'MPS': {
          stack.push(this.peekStack(stack, inst));
          break;
        }
        case 'MRD': {
          this.popStack(stack, inst);
          stack.push(this.peekStack(stack, inst));
          break;
        }
        case 'MPP': {
          this.popStack(stack, inst);
          break;
        }
        case 'OUT': {
          const top = this.peekStack(stack, inst);
          const target = inst.target!;
          if (activeStl !== null && target.family === 'S') {
            if (top) {
              this.writeBit(target, true);
              if (target.value !== activeStl && pendingStlReset !== null) {
                pendingStlReset.add(activeStl);
              }
            }
          } else {
            this.writeBit(target, top);
            if (hasStlBlocks) {
              const key = inst.targetBitKey ?? deviceBitKey(target);
              if (activeStl === null) {
                mainBusOutWritten!.add(key);
              } else {
                let set = stlOutWritten!.get(activeStl);
                if (set === undefined) {
                  set = new Set<string>();
                  stlOutWritten!.set(activeStl, set);
                }
                set.add(key);
              }
            }
          }
          break;
        }
        case 'SET': {
          const top = this.peekStack(stack, inst);
          if (top) {
            const target = inst.target!;
            this.writeBit(target, true);
            if (
              activeStl !== null &&
              target.family === 'S' &&
              target.value !== activeStl &&
              pendingStlReset !== null
            ) {
              pendingStlReset.add(activeStl);
            }
          }
          break;
        }
        case 'RST': {
          const top = this.peekStack(stack, inst);
          if (top) {
            this.resetDevice(inst.target!);
          }
          break;
        }
        case 'TMR': {
          const top = this.peekStack(stack, inst);
          const timerIdx = inst.target!.value;
          const tSpec = getTimerSpec(timerIdx);
          const rawTicks =
            inst.presetReg !== undefined
              ? Math.max(
                  0,
                  inst.presetReg.family === 'Z'
                    ? toInt16(this.mem.Z?.[inst.presetReg.value] ?? 0)
                    : this.readInt16D(inst.presetReg.value),
                )
              : (inst.preset ?? 0);
          const presetMs = rawTicks * tSpec.unitMs;
          const timer = this.getOrCreateTimer(timerIdx, presetMs);
          if (hasStlBlocks && !tSpec.retentive) {
            if (activeStl === null) {
              mainBusTimersDriven!.add(timerIdx);
            } else {
              let set = stlTimersDriven!.get(activeStl);
              if (set === undefined) {
                set = new Set<number>();
                stlTimersDriven!.set(activeStl, set);
              }
              set.add(timerIdx);
            }
          }
          if (top) {
            timer.en = true;
            if (presetMs === 0) {
              timer.accMs = 0;
              timer.done = true;
            } else {
              timer.accMs = Math.min(timer.accMs + dtMs, presetMs);
              timer.done = timer.accMs >= presetMs;
            }
          } else if (tSpec.retentive) {
            timer.en = false;
          } else {
            timer.en = false;
            timer.accMs = 0;
            timer.done = false;
          }
          break;
        }
        case 'CNT': {
          const top = this.peekStack(stack, inst);
          const cIdx = inst.target!.value;
          const preset = inst.preset ?? 0;
          const counter = this.getOrCreateCounter(cIdx, preset);
          if (HSC_COUNTERS.has(cIdx)) {
            // 兩相高速計數器 C253：線圈僅負責啟用計數，實際脈波由 feedHscTicks() 驅動
            counter.prevIn = top;
            counter.done = counter.acc >= preset;
          } else {
            if (!counter.prevIn && top) {
              counter.acc += 1;
              if (counter.acc >= preset) {
                counter.done = true;
              }
            }
            counter.prevIn = top;
          }
          break;
        }
        case 'PLS':
        case 'PLF': {
          const top = this.peekStack(stack, inst);
          const prev = this.mem.edgePrev[inst.step] ?? false;
          const edge = op === 'PLS' ? !prev && top : prev && !top;
          this.mem.edgePrev[inst.step] = top;
          const target = inst.target!;
          this.writeBit(target, edge);
          if (hasStlBlocks) {
            const key = inst.targetBitKey ?? deviceBitKey(target);
            if (activeStl === null) {
              mainBusOutWritten!.add(key);
            } else {
              let set = stlOutWritten!.get(activeStl);
              if (set === undefined) {
                set = new Set<string>();
                stlOutWritten!.set(activeStl, set);
              }
              set.add(key);
            }
          }
          break;
        }
        case 'ALTP': {
          const top = this.peekStack(stack, inst);
          const prev = this.mem.edgePrev[inst.step] ?? false;
          if (!prev && top) {
            this.writeBit(inst.target!, !this.readBit(inst.target!));
          }
          this.mem.edgePrev[inst.step] = top;
          break;
        }
        case 'ZRST': {
          const top = this.peekStack(stack, inst);
          if (top && inst.zrstTargets !== undefined) {
            for (const dev of inst.zrstTargets) {
              this.resetDevice(dev);
            }
          }
          break;
        }
        case 'CMP': {
          const top = this.peekStack(stack, inst);
          if (top && inst.cmpS1 && inst.cmpS2 && inst.cmpDests) {
            const v1 = this.readWordSource(inst.cmpS1, false);
            const v2 = this.readWordSource(inst.cmpS2, false);
            const [dGt, dEq, dLt] = inst.cmpDests;
            this.writeBit(dGt, v1 > v2);
            this.writeBit(dEq, v1 === v2);
            this.writeBit(dLt, v1 < v2);
          }
          break;
        }
        case 'MOV':
        case 'MOVP':
        case 'DMOV':
        case 'DMOVP': {
          const top = this.peekStack(stack, inst);
          const isPulse = op.endsWith('P');
          let fire = top;
          if (isPulse) {
            const prev = this.mem.edgePrev[inst.step] ?? false;
            fire = !prev && top;
            this.mem.edgePrev[inst.step] = top;
          }
          if (fire) {
            const is32 = inst.is32Bit === true;
            const val = this.readWordSource(inst.cmpS1!, is32);
            this.writeWordDest(inst.target!, val, is32);
          }
          break;
        }
        case 'ADD':
        case 'ADDP':
        case 'DADD':
        case 'DADDP':
        case 'SUB':
        case 'SUBP':
        case 'DSUB':
        case 'DSUBP':
        case 'MUL':
        case 'MULP':
        case 'DMUL':
        case 'DMULP':
        case 'DIV':
        case 'DIVP':
        case 'DDIV':
        case 'DDIVP': {
          const top = this.peekStack(stack, inst);
          const isPulse = op.endsWith('P');
          let fire = top;
          if (isPulse) {
            const prev = this.mem.edgePrev[inst.step] ?? false;
            fire = !prev && top;
            this.mem.edgePrev[inst.step] = top;
          }
          if (fire) {
            const is32 = inst.is32Bit === true;
            const v1 = this.readWordSource(inst.cmpS1!, is32);
            const v2 = this.readWordSource(inst.cmpS2!, is32);
            const dest = inst.target!;
            if (op.includes('ADD')) {
              this.writeWordDest(dest, v1 + v2, is32);
            } else if (op.includes('SUB')) {
              this.writeWordDest(dest, v1 - v2, is32);
            } else if (op.includes('MUL')) {
              if (is32) {
                // 32×32 → 64-bit 有號乘積：低 32 位存 (D, D+1)，高 32 位存 (D+2, D+3)
                const prod = BigInt(v1) * BigInt(v2);
                const low32 = Number(BigInt.asIntN(32, prod));
                const high32 = Number(BigInt.asIntN(32, prod >> 32n));
                this.writeInt32D(dest.value, low32);
                this.writeInt32D(dest.value + 2, high32);
              } else {
                // 16×16 → 32-bit 有號乘積：存 (D, D+1)
                this.writeInt32D(dest.value, v1 * v2);
              }
            } else {
              // DIV / DDIV（除數為 0 時安全略過）
              if (v2 !== 0) {
                const q = Math.trunc(v1 / v2);
                const r = v1 - q * v2;
                if (is32) {
                  // 嚴守三菱 FX 手冊：DDIV 商存 (D, D+1)，餘數存 (D+2, D+3)
                  this.writeInt32D(dest.value, q);
                  this.writeInt32D(dest.value + 2, r);
                } else {
                  this.writeInt16D(dest.value, q);
                  this.writeInt16D(dest.value + 1, r);
                }
              }
            }
          }
          break;
        }
        case 'INC':
        case 'INCP':
        case 'DINC':
        case 'DINCP':
        case 'DEC':
        case 'DECP':
        case 'DDEC':
        case 'DDECP': {
          const top = this.peekStack(stack, inst);
          const isPulse = op.endsWith('P');
          let fire = top;
          if (isPulse) {
            const prev = this.mem.edgePrev[inst.step] ?? false;
            fire = !prev && top;
            this.mem.edgePrev[inst.step] = top;
          }
          if (fire) {
            const is32 = inst.is32Bit === true;
            const delta = op.includes('INC') ? 1 : -1;
            const dest = inst.target!;
            if (dest.family === 'Z') {
              const cur = toInt16(this.mem.Z?.[dest.value] ?? 0);
              this.writeWordDest(dest, cur + delta, false);
            } else {
              const cur = is32 ? this.readInt32D(dest.value) : this.readInt16D(dest.value);
              this.writeWordDest(dest, cur + delta, is32);
            }
          }
          break;
        }
        case 'DDRVI':
        case 'DDRVA':
        case 'DZRN': {
          const top = this.peekStack(stack, inst);
          this.executePositioning(inst, top, dtMs, drivenPosSteps);
          break;
        }
      }
    }

    // === 階段 2.5：清理因 STL 關閉而未再執行之定位指令軸狀態，並於當掃描即時落實急停／極限旗標 ===
    for (const axisId of [1, 2] as const) {
      const st = this.axes[axisId];
      const fwdLimBit = axisId === 1 ? 8343 : 8353;
      const revLimBit = axisId === 1 ? 8344 : 8354;
      const stopBit = axisId === 1 ? 8349 : 8359;
      if (st.activeStep !== null && !drivenPosSteps.has(st.activeStep)) {
        this.stopAxis(axisId, false);
      } else if (
        st.busy &&
        (this.mem.M[stopBit] === true ||
          (st.direction === 1 && this.mem.M[fwdLimBit] === true) ||
          (st.direction === -1 && this.mem.M[revLimBit] === true))
      ) {
        st.completeLatchedStep = st.activeStep;
        this.stopAxis(axisId, true);
      } else if (
        st.completeLatchedStep !== null &&
        !drivenPosSteps.has(st.completeLatchedStep)
      ) {
        st.completeLatchedStep = null;
        if (st.ownsM8029) {
          this.mem.M[8029] = false;
          st.ownsM8029 = false;
        }
      }
    }

    // === 階段 2 收尾：已關閉 STL 狀態區間之普通 OUT / TMR / PLS / PLF 自動清除（保留 SET、CNT 與積算 T） ===
    if (hasStlBlocks) {
      const stillActiveOutKeys = new Set<string>(mainBusOutWritten!);
      const stillActiveTimers = new Set<number>(mainBusTimersDriven!);

      for (const s of this.stlBlocks.keys()) {
        if (this.mem.S[s] === true) {
          for (const k of stlOutWritten!.get(s) ?? []) {
            stillActiveOutKeys.add(k);
          }
          for (const t of stlTimersDriven!.get(s) ?? []) {
            stillActiveTimers.add(t);
          }
        }
      }

      for (const [s, owned] of this.stlBlocks.entries()) {
        const isActiveNow = this.mem.S[s] === true;
        if (!isActiveNow && (this.prevStlActive.has(s) || enteredActiveStlThisScan!.has(s))) {
          for (const entry of owned.outTargets) {
            if (!stillActiveOutKeys.has(entry.bitKey)) {
              this.writeBit(entry.dev, false);
            }
          }
          for (const tIdx of owned.timerIndices) {
            if (!stillActiveTimers.has(tIdx)) {
              const existing = this.mem.T[tIdx];
              this.mem.T[tIdx] = {
                en: false,
                accMs: 0,
                presetMs: existing?.presetMs ?? 0,
                done: false,
              };
            }
          }
          for (const pulse of owned.pulseSteps) {
            this.mem.edgePrev[pulse.step] = false;
            if (!stillActiveOutKeys.has(pulse.bitKey)) {
              this.writeBit(pulse.target, false);
            }
          }
          for (const eStep of owned.edgeResetSteps) {
            this.mem.edgePrev[eStep] = false;
          }
        }
      }

      const nextPrevActive = new Set<number>();
      for (const s of this.stlBlocks.keys()) {
        if (this.mem.S[s] === true) {
          nextPrevActive.add(s);
        }
      }
      this.prevStlActive = nextPrevActive;
    }

    // === 階段 3：輸出刷新 ===
    this.mem.scanCount += 1;
    return { ...this.mem.Y };
  }
}
