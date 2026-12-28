import {
  assertCmpSourceOperand,
  assertReadableBitOperand,
  assertValidPreset,
  assertWritableCoilOperand,
  expandCmpDestinations,
  expandZrstRange,
  getTimerSpec,
  normalizeOctalAddress,
  parseDeviceAddress,
  type ParsedCmpSource,
  type ParsedDevice,
} from './devices.js';
import {
  InvalidAddressError,
  VmRuntimeError,
  type CounterState,
  type PlcInstruction,
  type PlcMemory,
  type TimerState,
} from './types.js';

interface CompiledVmInstruction {
  step: number;
  rungIndex: number;
  op: PlcInstruction['op'];
  target?: ParsedDevice;
  targetBitKey?: string;
  preset?: number;
  zrstTargets?: ParsedDevice[];
  cmpS1?: ParsedCmpSource;
  cmpS2?: ParsedCmpSource;
  cmpDests?: [ParsedDevice, ParsedDevice, ParsedDevice];
}

interface StlBlockOwned {
  outTargets: Array<{ dev: ParsedDevice; bitKey: string }>;
  timerIndices: number[];
  pulseSteps: Array<{ step: number; target: ParsedDevice; bitKey: string }>;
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
    },
    S: {},
    T: {},
    C: {},
    D: {},
    edgePrev: {},
    elapsedMs: 0,
    scanCount: 0,
    powered: true,
  };
}

function validateAndPrepareInstruction(inst: PlcInstruction): CompiledVmInstruction {
  const base: CompiledVmInstruction = {
    step: inst.step,
    rungIndex: inst.rungIndex,
    op: inst.op,
  };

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
        ['Y', 'M', 'S', 'T', 'C', 'D'],
        'RST',
        inst.rungIndex,
      );
      return base;
    }

    case 'TMR': {
      if (inst.operand === undefined || inst.preset === undefined) {
        throw new InvalidAddressError(
          inst.operand ?? '',
          '指令 TMR 缺少元件或設定值 K',
          inst.rungIndex,
        );
      }
      base.target = assertWritableCoilOperand(inst.operand, ['T'], 'TMR', inst.rungIndex);
      base.preset = assertValidPreset(inst.preset, 'TMR', inst.rungIndex);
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
      base.preset = assertValidPreset(inst.preset, 'CNT', inst.rungIndex);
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

    case 'ANB':
    case 'ORB':
    case 'MPS':
    case 'MRD':
    case 'MPP':
    case 'INV':
    case 'RET':
    case 'END':
      return base;
  }
}

/**
 * 確定性三菱 FX 堆疊式 PLC 虛擬機（支援雙環境 Node.js / Browser 及完整 STL/RET 步進階梯圖語意）。
 * 嚴格遵守三階段掃描週期，外部注入 dtMs（禁止任何系統時鐘依賴）。
 */
export class PlcVM {
  private readonly program: CompiledVmInstruction[];
  private readonly stlBlocks: Map<number, StlBlockOwned>;
  private readonly hasStlBlocks: boolean;
  private readonly evalStack: boolean[] = [];
  private prevStlActive: Set<number>;
  private mem: PlcMemory;
  /** Phase 3.5：開機冷啟動脈波武裝旗標（初始與 powerCycle() 後為 true，下一次 step() 觸發 M8002） */
  private coldStartPending = true;
  /** Phase 3.5：PLC 目前是否處於受電運作狀態（NFB OFF 時為 false） */
  private powered = true;

  constructor(instructions: ReadonlyArray<PlcInstruction>) {
    this.program = instructions.map(validateAndPrepareInstruction);
    this.stlBlocks = this.indexStlBlocks();
    this.hasStlBlocks = this.stlBlocks.size > 0;
    this.prevStlActive = new Set<number>();
    this.mem = createInitialMemory();
    this.coldStartPending = true;
    this.powered = true;
    this.seedProgramOutputs();
  }

  public reset(): void {
    this.prevStlActive = new Set<number>();
    this.mem = createInitialMemory();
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
   * Phase 4.1：寫入資料暫存器 D0–D255（供 CMP 數值比較測試與未來類比／數值題目使用）。
   */
  public writeDataRegister(index: number, value: number): void {
    if (!Number.isInteger(index) || index < 0 || index > 255) {
      throw new InvalidAddressError(`D${index}`, `無效的資料暫存器位址：D${index}`);
    }
    this.mem.D[index] = Math.trunc(value);
  }

  /**
   * Phase 3.5：NFB 斷電（或失去 PLC AC 供電）語意：
   * - 停止掃描、強制全部 Y 輸出歸零、將 M8000/M8002/M8011~M8014 置為 false（同步熄滅階梯圖監控電力流）；
   * - 停用計時器驅動線圈（en = false），但保留積算計時器 T246–T255 累計值供復電後延續。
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
    for (const timer of Object.values(this.mem.T)) {
      timer.en = false;
    }
    if (Number.isFinite(dtMs) && dtMs > 0) {
      this.mem.elapsedMs += dtMs;
    }
    return { ...this.mem.Y };
  }

  /**
   * Phase 3.5：NFB OFF → ON 真實停電冷重啟語意（對齊三菱 FX3G/FX3U 硬體規格）：
   * - 清除 X、Y、一般輔助繼電器（M0–M499）、步進狀態（S0–S499）、通用計時器（T0–T245）、
   *   一般計數器（C0–C255）與邊緣暫存（edgePrev）；
   * - 依三菱 FX 規格保留積算計時器（T246–T255）之累計值（accMs/presetMs/done），並將 en 置為 false；
   * - 重新武裝開機脈波 M8002，使下一次 step() 觸發單週期初始化（例如 STL 的 M8002 → SET S0）。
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
          map.set(curStl, { outTargets: [], timerIndices: [], pulseSteps: [] });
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
        // 積算型計時器（T246~T255）離開 STL 區間不可自動清除，僅一般通用型計時器（T0~T245）列入 Off-Cleanup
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
          inst.op === 'ALTP'
        ) {
          this.mem.Y[inst.target.normalized] = false;
        }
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
      edgePrev: { ...this.mem.edgePrev },
      elapsedMs: this.mem.elapsedMs,
      scanCount: this.mem.scanCount,
      powered: this.powered,
    };
  }

  private readCmpSourceValue(src: ParsedCmpSource): number {
    if (src.kind === 'CONST') {
      return src.value;
    }
    const dev = src.device;
    switch (dev.family) {
      case 'C':
        return this.mem.C[dev.value]?.acc ?? 0;
      case 'T': {
        const t = this.mem.T[dev.value];
        if (t === undefined) return 0;
        const unit = getTimerSpec(dev.value).unitMs;
        return Math.floor(t.accMs / unit);
      }
      case 'D':
        return this.mem.D[dev.value] ?? 0;
      default:
        return 0;
    }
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
        this.mem.D[dev.value] = 0;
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

  /**
   * 執行單次嚴格三階段 PLC 掃描週期：
   * 1. 輸入取樣（含八進位正規化）與系統特殊繼電器更新
   * 2. 指令逐行執行（跨 Rung 清空堆疊；完整支援三菱 FX STL/RET 延遲復位與離開 Off-Cleanup）
   * 3. 輸出映象區刷新回傳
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

      // 處於非活躍 STL 區間內時跳過指令（不覆蓋其他活躍區間之同名 OUT 線圈）
      if (activeStl !== null && !stlZoneActive) {
        continue;
      }

      // 跨 Rung 切換時強制清空堆疊，確保各階梯運算完全隔離
      if (activeRungIndex !== -1 && inst.rungIndex !== activeRungIndex) {
        stack.length = 0;
      }
      activeRungIndex = inst.rungIndex;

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
            // 三菱 FX 步進區間內 OUT Sb 為狀態轉移（等同 SET Sb 並延遲復位來源 Sa）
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
          const presetMs = (inst.preset ?? 0) * tSpec.unitMs;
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
            // 三菱 FX 積算型計時器（T246~T255）：驅動條件轉 FALSE 時保持目前 accMs 與 done，僅靠 RST/ZRST 歸零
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
          const preset = inst.preset ?? 0;
          const counter = this.getOrCreateCounter(inst.target!.value, preset);
          if (!counter.prevIn && top) {
            counter.acc += 1;
            if (counter.acc >= preset) {
              counter.done = true;
            }
          }
          counter.prevIn = top;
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
          // 嚴格對齊三菱 FX 手冊 FNC 10：驅動條件為 TRUE 時更新 D/D+1/D+2；FALSE 時保持既有狀態不清除
          if (top && inst.cmpS1 && inst.cmpS2 && inst.cmpDests) {
            const v1 = this.readCmpSourceValue(inst.cmpS1);
            const v2 = this.readCmpSourceValue(inst.cmpS2);
            const [dGt, dEq, dLt] = inst.cmpDests;
            this.writeBit(dGt, v1 > v2);
            this.writeBit(dEq, v1 === v2);
            this.writeBit(dLt, v1 < v2);
          }
          break;
        }
      }
    }

    // === 階段 2 收尾：已關閉 STL 狀態區間之普通 OUT / TMR / PLS / PLF 自動清除（保留 SET 與 CNT） ===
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
