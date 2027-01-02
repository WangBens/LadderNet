import {
  assertCmpSourceOperand,
  assertDswBlockOperand,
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
  LATCHED_C_START,
  LATCHED_D_END,
  LATCHED_D_START,
  LATCHED_M_START,
  LATCHED_S_START,
  MAX_C,
  MAX_D_GENERAL,
  MAX_M_GENERAL,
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
  type ModbusSlaveDevice,
  type PlcCommChannelStatus,
  type PlcInstruction,
  type PlcMemory,
  type PositioningAxisTelemetry,
  type TimerState,
} from './types.js';
import {
  createCommRuntime,
  executeAdprwInstruction,
  executeDswInstruction,
  rtcClockToElapsedMs,
  syncRtcRegisters,
  type PlcCommRuntime,
} from './vm-comm.js';
import {
  buildAxisTelemetry,
  createAxisRuntime,
  executePositioningInstruction,
  finalizeScanAxes,
  stopAxisRuntime,
  type PositioningAxisRuntime,
} from './vm-axis.js';
import {
  evaluateContactComparison,
  executeIncDecInstruction,
  executeMathInstruction,
  executeMovInstruction,
  readInt16D,
  readInt32D,
  readWordSource,
  writeInt16D,
  writeInt32D,
  writeWordDest,
  type CompiledVmInstruction,
} from './vm-math.js';

interface StlBlockOwned {
  outTargets: Array<{ dev: ParsedDevice; bitKey: string }>;
  timerIndices: number[];
  pulseSteps: Array<{ step: number; target: ParsedDevice; bitKey: string }>;
  edgeResetSteps: number[];
}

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
  const mem: PlcMemory = {
    X: {},
    Y: {},
    M: {
      8000: true,
      8002: false,
      8003: false,
      8011: false,
      8012: false,
      8013: false,
      8014: false,
      8029: false,
      8034: false,
      8340: false,
      8343: false,
      8344: false,
      8349: false,
      8350: false,
      8353: false,
      8354: false,
      8359: false,
      8411: true,
    },
    S: {},
    T: {},
    C: {},
    D: {
      8340: 0,
      8341: 0,
      8350: 0,
      8351: 0,
      8400: 0,
      8401: 0,
      8420: 0,
      8421: 0,
    },
    Z: {},
    edgePrev: {},
    elapsedMs: 0,
    rtcElapsedMs: 0,
    scanCount: 0,
    powered: true,
  };
  syncRtcRegisters(mem, 0);
  return mem;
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

    case 'DSW': {
      if (
        inst.s1 === undefined ||
        inst.s2 === undefined ||
        inst.operand === undefined ||
        (inst.preset !== 1 && inst.preset !== 2)
      ) {
        throw new InvalidAddressError(
          '',
          '指令 DSW 缺少操作數（格式：DSW X14 Y10 D0 K1）',
          inst.rungIndex,
        );
      }
      base.dswInputStart = assertDswBlockOperand(inst.s1, 'X', inst.rungIndex);
      base.dswStrobeStart = assertDswBlockOperand(inst.s2, 'Y', inst.rungIndex);
      base.target = assertWordDestOperand(
        inst.operand,
        inst.preset === 2 ? 2 : 1,
        'DSW',
        inst.rungIndex,
      );
      base.preset = inst.preset;
      return base;
    }

    case 'ADPRW': {
      if (
        inst.s1 === undefined ||
        inst.s2 === undefined ||
        inst.s3 === undefined ||
        inst.s4 === undefined ||
        inst.operand === undefined
      ) {
        throw new InvalidAddressError(
          '',
          '指令 ADPRW 缺少操作數（格式：ADPRW H1 H3 K2306 H2 D100）',
          inst.rungIndex,
        );
      }
      base.cmpS1 = assertWordSourceOperand(inst.s1, false, 'ADPRW', inst.rungIndex);
      base.cmpS2 = assertWordSourceOperand(inst.s2, false, 'ADPRW', inst.rungIndex);
      base.cmpS3 = assertWordSourceOperand(inst.s3, false, 'ADPRW', inst.rungIndex);
      base.cmpS4 = assertWordSourceOperand(inst.s4, false, 'ADPRW', inst.rungIndex);
      base.target = assertWordDestOperand(inst.operand, 1, 'ADPRW', inst.rungIndex);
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
      throw new VmRuntimeError(
        `不支援或未知的 PLC 指令：${String(inst.op)}`,
        inst.step,
        inst.rungIndex,
      );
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
  private readonly posStepOwnerStl: Map<number, number>;
  private readonly hasStlBlocks: boolean;
  private readonly evalStack: boolean[] = [];
  private prevStlActive: Set<number>;
  private mem: PlcMemory;
  private axes: Record<1 | 2, PositioningAxisRuntime>;
  private comm: PlcCommRuntime;
  private coldStartPending = true;
  private powered = true;

  constructor(instructions: ReadonlyArray<PlcInstruction>) {
    this.program = instructions.map(validateAndPrepareInstruction);
    const indexed = this.indexStlBlocks();
    this.stlBlocks = indexed.blocks;
    this.posStepOwnerStl = indexed.posStepOwnerStl;
    this.hasStlBlocks = this.stlBlocks.size > 0;
    this.prevStlActive = new Set<number>();
    this.mem = createInitialMemory();
    this.axes = { 1: createAxisRuntime(1), 2: createAxisRuntime(2) };
    this.comm = createCommRuntime();
    this.coldStartPending = true;
    this.powered = true;
    this.seedProgramOutputs();
  }

  public reset(): void {
    this.prevStlActive = new Set<number>();
    this.mem = createInitialMemory();
    this.axes = { 1: createAxisRuntime(1), 2: createAxisRuntime(2) };
    this.comm.adprwOwnsM8029 = false;
    this.comm.adprwDrivenThisScan = false;
    this.coldStartPending = true;
    this.powered = true;
    this.seedProgramOutputs();
  }

  /**
   * Phase 6.1：完整硬體清空重置（清除含停電保持區 M500–M1023 / S500–S599 / C100–C199 / C253 / D200–D511 / T246–T255 與 RTC）。
   */
  public hardReset(): void {
    this.reset();
  }

  /**
   * Phase 6.1：註冊零 DOM Modbus RTU 從站（例如 FBs-1HLC5 秤重模組）。
   */
  public registerModbusSlave(slave: ModbusSlaveDevice): void {
    this.comm.modbusSlaves.set(slave.stationId, slave);
  }

  /**
   * Phase 6.1：由外部接線層注入 RS-485 與 4 位 BCD 指撥開關健康狀態。
   */
  public setCommChannelStatus(status: PlcCommChannelStatus): void {
    this.comm.hasExternalCommWiring = true;
    this.comm.commStatus = { ...status };
  }

  /**
   * Phase 6.1：由物理機台模型注入 4 位 BCD 指撥開關數值（0..9999）。
   */
  public setDswValue(value: number): void {
    this.comm.dswValue = Number.isFinite(value) ? Math.trunc(value) : 0;
  }

  /**
   * 確定性設定 FX3U 內部即時鐘（D8013–D8019）之起始時分秒（純整數偏移，零系統時鐘依賴）。
   */
  public setRtcClock(hour: number, minute: number, second: number): void {
    syncRtcRegisters(this.mem, rtcClockToElapsedMs(hour, minute, second));
  }

  public isPowered(): boolean {
    return this.powered;
  }

  /**
   * Phase 4.1：HMI 通訊寫入內部輔助繼電器（嚴格僅限一般／保持區 M0–M1023，禁止寫入實體 X/Y 或特殊繼電器 M8000+）。
   */
  public writeHmiBit(addr: string, value: boolean): void {
    const parsed = parseDeviceAddress(addr.trim().toUpperCase());
    if (parsed === null || parsed.family !== 'M' || parsed.isSpecial) {
      throw new InvalidAddressError(
        addr,
        `HMI 僅允許寫入內部輔助繼電器 M0–M${MAX_M_GENERAL}，禁止寫入：${addr}`,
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
    return buildAxisTelemetry(this.mem, this.axes, axis);
  }

  /**
   * Phase 3.5 / 6.1：NFB 斷電（或失去 PLC AC 供電）語意：
   * 強制全輸出 OFF、熄滅系統特殊繼電器，並於斷電期間持續推進內部確定性 RTC（D8013–D8019）。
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
    this.mem.M[8003] = false;
    this.mem.M[8011] = false;
    this.mem.M[8012] = false;
    this.mem.M[8013] = false;
    this.mem.M[8014] = false;
    this.mem.M[8029] = false;
    this.mem.M[8034] = false;
    this.mem.M[8340] = false;
    this.mem.M[8350] = false;
    this.mem.M[8411] = false;
    this.comm.adprwOwnsM8029 = false;
    this.comm.adprwDrivenThisScan = false;
    for (const axisId of [1, 2] as const) {
      this.stopAxis(axisId, false);
      this.axes[axisId].pulsesDeltaThisScan = 0;
    }
    for (const timer of Object.values(this.mem.T)) {
      timer.en = false;
    }
    if (Number.isFinite(dtMs) && dtMs > 0) {
      this.mem.elapsedMs += dtMs;
      const nextRtcMs = (this.mem.rtcElapsedMs ?? 0) + dtMs;
      syncRtcRegisters(this.mem, nextRtcMs);
    }
    return { ...this.mem.Y };
  }

  /**
   * Phase 3.5 / 5.1 / 6.1：NFB OFF → ON 真實 FX3U 停電冷重啟語意：
   * - 清除 X、Y、一般區 M0–M499、S0–S499、通用 T0–T245、一般計數器 C0–C99、一般區 D0–D199/D512–D599、Z 與軸定位狀態機；
   * - 保留 FX3U 停電保持區：M500–M1023、S500–S599、C100–C199 / C253、D200–D511 與積算計時器 T246–T255；
   * - 依 outageDurationMs 推進確定性內部即時鐘 D8013–D8019，並重新武裝開機脈波 M8002。
   */
  public powerCycle(outageDurationMs = 0): void {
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

    const preservedCounters: Record<number, CounterState> = {};
    for (const [key, cState] of Object.entries(this.mem.C)) {
      const idx = Number(key);
      if ((idx >= LATCHED_C_START && idx <= MAX_C) || HSC_COUNTERS.has(idx)) {
        preservedCounters[idx] = {
          prevIn: false,
          acc: cState.acc,
          preset: cState.preset,
          done: cState.done,
        };
      }
    }

    const preservedLatchedM: Record<number, boolean> = {};
    for (const [key, val] of Object.entries(this.mem.M)) {
      const idx = Number(key);
      if (idx >= LATCHED_M_START && idx <= MAX_M_GENERAL && val === true) {
        preservedLatchedM[idx] = true;
      }
    }

    const preservedLatchedS: Record<number, boolean> = {};
    for (const [key, val] of Object.entries(this.mem.S)) {
      const idx = Number(key);
      if (idx >= LATCHED_S_START && val === true) {
        preservedLatchedS[idx] = true;
      }
    }

    const preservedLatchedD: Record<number, number> = {};
    for (const [key, val] of Object.entries(this.mem.D)) {
      const idx = Number(key);
      if (idx >= LATCHED_D_START && idx <= LATCHED_D_END) {
        preservedLatchedD[idx] = val;
      }
    }

    const safeOutageMs =
      Number.isFinite(outageDurationMs) && outageDurationMs > 0 ? outageDurationMs : 0;
    const prevElapsedMs = this.mem.elapsedMs + safeOutageMs;
    const prevRtcMs = (this.mem.rtcElapsedMs ?? this.mem.elapsedMs) + safeOutageMs;
    const prevScanCount = this.mem.scanCount;

    this.prevStlActive = new Set<number>();
    this.mem = createInitialMemory();
    this.mem.T = preservedTimers;
    this.mem.C = preservedCounters;
    Object.assign(this.mem.M, preservedLatchedM);
    Object.assign(this.mem.S, preservedLatchedS);
    Object.assign(this.mem.D, preservedLatchedD);
    this.mem.elapsedMs = prevElapsedMs;
    this.mem.scanCount = prevScanCount;
    syncRtcRegisters(this.mem, prevRtcMs);
    this.mem.powered = true;
    this.axes = { 1: createAxisRuntime(1), 2: createAxisRuntime(2) };
    this.comm.adprwOwnsM8029 = false;
    this.comm.adprwDrivenThisScan = false;
    this.powered = true;
    this.coldStartPending = true;
    this.seedProgramOutputs();
  }

  private indexStlBlocks(): {
    blocks: Map<number, StlBlockOwned>;
    posStepOwnerStl: Map<number, number>;
  } {
    const map = new Map<number, StlBlockOwned>();
    const posStepOwnerStl = new Map<number, number>();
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

      if (inst.op === 'DDRVI' || inst.op === 'DDRVA' || inst.op === 'DZRN') {
        posStepOwnerStl.set(inst.step, curStl);
      }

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

    return { blocks: map, posStepOwnerStl };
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
      rtcElapsedMs: this.mem.rtcElapsedMs ?? this.mem.elapsedMs,
      scanCount: this.mem.scanCount,
      powered: this.powered,
    };
  }

  private readInt16D(index: number): number {
    return readInt16D(this.mem, index);
  }

  private readInt32D(index: number): number {
    return readInt32D(this.mem, index);
  }

  private writeInt16D(index: number, value: number): void {
    writeInt16D(this.mem, index, value);
  }

  private writeInt32D(index: number, value: number): void {
    writeInt32D(this.mem, index, value);
  }

  private readWordSource(src: ParsedCmpSource, is32Bit: boolean): number {
    return readWordSource(this.mem, src, is32Bit);
  }

  private writeWordDest(dev: ParsedDevice, value: number, is32Bit: boolean): void {
    writeWordDest(this.mem, dev, value, is32Bit);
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

  private resetDevice(dev: ParsedDevice, resetCountersThisScan?: Set<number>): void {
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
        resetCountersThisScan?.add(dev.value);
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
    stopAxisRuntime(this.mem, this.axes, axisId, keepLatch);
  }

  private executePositioning(
    inst: CompiledVmInstruction,
    driven: boolean,
    dtMs: number,
    drivenPosSteps: Set<number>,
  ): void {
    executePositioningInstruction(
      this.mem,
      this.axes,
      inst,
      driven,
      dtMs,
      drivenPosSteps,
      (dev) => this.readBit(dev),
    );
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
      syncRtcRegisters(this.mem, (this.mem.rtcElapsedMs ?? 0) + dtMs);
    } else {
      syncRtcRegisters(this.mem, this.mem.rtcElapsedMs ?? 0);
    }

    const elapsedMs = this.mem.elapsedMs;
    const memM = this.mem.M;
    this.powered = true;
    this.mem.powered = true;
    memM[8000] = true;
    memM[8002] = this.coldStartPending;
    memM[8003] = !memM[8002];
    this.coldStartPending = false;
    memM[8411] = true;
    // Phase 6.1：dtMs >= 10ms（如標準 20ms）時採 scanCount 奇偶交替防 10ms 取樣混疊，確保 LDP M8011 穩定週期觸發
    memM[8011] = dtMs >= 10 ? this.mem.scanCount % 2 === 0 : Math.floor(elapsedMs / 5) % 2 === 0;
    memM[8012] = Math.floor(elapsedMs / 50) % 2 === 0;
    memM[8013] = Math.floor(elapsedMs / 500) % 2 === 0;
    memM[8014] = Math.floor(elapsedMs / 30000) % 2 === 0;

    this.axes[1].pulsesDeltaThisScan = 0;
    this.axes[2].pulsesDeltaThisScan = 0;
    this.comm.adprwDrivenThisScan = false;
    const drivenPosSteps = new Set<number>();

    // === 階段 2：指令執行 ===
    const stack = this.evalStack;
    stack.length = 0;
    let mpsDepth = 0;
    let activeRungIndex = -1;
    let activeStl: number | null = null;
    let stlZoneActive = true;
    const resetCountersThisScan = new Set<number>();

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
        mpsDepth = 0;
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
        mpsDepth = 0;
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
        mpsDepth = 0;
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
        mpsDepth = 0;
      }
      activeRungIndex = inst.rungIndex;

      if (isContactCmpOp(op)) {
        const is32 = inst.is32Bit === true;
        const cmpRes = evaluateContactComparison(this.mem, inst);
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
          mpsDepth += 1;
          if (mpsDepth > 11) {
            throw new VmRuntimeError(
              `MPS 分支堆疊深度超過三菱 FX3U 硬體上限（最多 11 層，目前第 ${mpsDepth} 層）`,
              inst.step,
              inst.rungIndex,
            );
          }
          stack.push(this.peekStack(stack, inst));
          break;
        }
        case 'MRD': {
          this.popStack(stack, inst);
          stack.push(this.peekStack(stack, inst));
          break;
        }
        case 'MPP': {
          if (mpsDepth > 0) {
            mpsDepth -= 1;
          }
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
            this.resetDevice(inst.target!, resetCountersThisScan);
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
          if (resetCountersThisScan.has(cIdx)) {
            // 對齊三菱 FX3U 實機：同掃描 RST/ZRST C 有效時，封鎖後續 CNT 上升沿計數
            counter.acc = 0;
            counter.done = false;
            counter.prevIn = top;
          } else if (HSC_COUNTERS.has(cIdx)) {
            // 兩相高速計數器 C253：線圈僅負責啟用計數，實際脈波由 feedHscTicks() 驅動
            counter.prevIn = top;
            counter.done = counter.acc >= preset;
          } else {
            // 對齊三菱 FX3U 手冊 §4.6.4：K0 同 K1，達設定值即導通並停止累加
            const effectivePreset = Math.max(1, preset);
            if (!counter.prevIn && top && counter.acc < effectivePreset) {
              counter.acc += 1;
              if (counter.acc >= effectivePreset) {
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
              this.resetDevice(dev, resetCountersThisScan);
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
          executeMovInstruction(this.mem, inst, this.peekStack(stack, inst));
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
          executeMathInstruction(this.mem, inst, this.peekStack(stack, inst));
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
          executeIncDecInstruction(this.mem, inst, this.peekStack(stack, inst));
          break;
        }
        case 'DDRVI':
        case 'DDRVA':
        case 'DZRN': {
          const top = this.peekStack(stack, inst);
          this.executePositioning(inst, top, dtMs, drivenPosSteps);
          break;
        }
        case 'DSW': {
          executeDswInstruction(this.mem, inst, this.peekStack(stack, inst), this.comm);
          break;
        }
        case 'ADPRW': {
          executeAdprwInstruction(this.mem, inst, this.peekStack(stack, inst), this.comm);
          break;
        }
        default: {
          throw new VmRuntimeError(
            `執行期遇到未知的 PLC 指令：${String(op)}`,
            inst.step,
            inst.rungIndex,
          );
        }
      }
    }

    // === 階段 2.5：清理因 STL 關閉而未再執行之定位指令軸狀態與 ADPRW M8029 ===
    if (!this.comm.adprwDrivenThisScan && this.comm.adprwOwnsM8029) {
      this.mem.M[8029] = false;
      this.comm.adprwOwnsM8029 = false;
    }
    finalizeScanAxes(this.mem, this.axes, drivenPosSteps, (step) => {
      const ownerStl = this.posStepOwnerStl.get(step);
      return ownerStl !== undefined && this.mem.S[ownerStl] !== true;
    });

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

    // === 階段 3：輸出刷新（FX3U M8034=ON 時禁止全部實體輸出 Y，不破壞內部 M/S 與 Y 映象區） ===
    this.mem.scanCount += 1;
    if (this.mem.M[8034] === true) {
      const suppressed: Record<string, boolean> = {};
      for (const key of Object.keys(this.mem.Y)) {
        suppressed[key] = false;
      }
      return suppressed;
    }
    return { ...this.mem.Y };
  }
}
